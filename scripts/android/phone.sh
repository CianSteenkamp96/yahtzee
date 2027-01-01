#!/bin/sh
# Starts an Android phone without a window, and waits until it is on. Tests reach the page in the app on
# ANDROID_PORT, only from this computer. A second phone needs another port and another ANDROID_PHONE. `scripts/android/phone.sh stop` throws the phone away.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
name=${ANDROID_PHONE:-yahtzee-android-phone}
docker rm --force "$name" >/dev/null 2>&1 || true
if [ "${1:-}" = stop ]; then exit 0; fi

docker build --quiet --tag yahtzee-android-emulator --target emulator "$here" >/dev/null
docker run --detach --name "$name" --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /dev/kvm)" \
  --device /dev/kvm --publish "127.0.0.1:${ANDROID_PORT:-5470}:9222" yahtzee-android-emulator start-emulator >/dev/null
for _ in $(seq 150); do
  sleep 2
  if [ "$(docker exec "$name" adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then exit 0; fi
  if [ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]; then break; fi
done
echo 'The phone did not start:' >&2
docker logs --tail 40 "$name" >&2 || true
exit 1
