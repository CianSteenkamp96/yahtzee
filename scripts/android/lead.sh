#!/bin/sh
# For a rehearsal, in the container of the phone: our own site answers there under the real address for updates, so an
# app that nobody can look into takes a version that is not online yet. Only this phone believes it, and it is thrown away.
#   lead.sh dice.example.com
set -eu
cd /tmp/rehearsal
new='-newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes'
openssl req -x509 $new -keyout root.key -out root.pem -days 30 -subj /CN=rehearsal 2>/dev/null
openssl req $new -keyout site.key -out site.csr -subj /CN=site 2>/dev/null
echo "subjectAltName=DNS:$1" >names
openssl x509 -req -in site.csr -CA root.pem -CAkey root.key -CAcreateserial -days 30 -extfile names -out site.pem 2>/dev/null
openssl pkcs12 -export -inkey site.key -in site.pem -certfile root.pem -name key -out site.p12 -passout pass:rehearsal
java Site.java files site.p12 rehearsal >site.log 2>&1 &
for _ in $(seq 100); do
  if bash -c 'exec 3<>/dev/tcp/127.0.0.1/8443' 2>/dev/null; then break; fi
  sleep 0.2
done

cat >on-phone.sh <<'END'
set -e
cd /data/local/tmp
mkdir roots
mount -t tmpfs tmpfs roots
cp /apex/com.android.conscrypt/cacerts/* roots/
cp root.pem "roots/$1.0"
cp /system/etc/hosts hosts
echo "127.0.0.1 $2" >>hosts
chmod 644 hosts roots/*
chcon u:object_r:system_file:s0 hosts
chcon u:object_r:system_security_cacerts_file:s0 roots roots/*
# What every app comes from. An app that is just starting has that name too, and is gone a moment later. Only the real one was started by
# process 1.
zygote=$(pgrep -P 1 -f '^zygote64') || { echo 'There is no zygote64 on this phone' >&2; exit 1; }
# For Android itself, for what looks up names, and for the apps.
for process in 1 $(pidof netd) $zygote; do
  nsenter -t "$process" -m -- mount --bind /data/local/tmp/roots /apex/com.android.conscrypt/cacerts
  nsenter -t "$process" -m -- mount --bind /data/local/tmp/hosts /system/etc/hosts
done
END
# A phone that has just started can refuse this for a moment, and it goes away for a moment when it does not.
for _ in $(seq 30); do
  adb root >/dev/null 2>&1 || true
  sleep 2
  if [ "$(timeout 10 adb shell id -u 2>/dev/null)" = 0 ]; then break; fi
done
adb push root.pem on-phone.sh /data/local/tmp/ >/dev/null
adb shell sh /data/local/tmp/on-phone.sh "$(openssl x509 -in root.pem -noout -subject_hash_old)" "$1"
adb reverse tcp:443 tcp:8443 >/dev/null
