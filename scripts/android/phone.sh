#!/bin/sh
# Starts an Android phone without a window, and waits until it is on. Tests reach the page in the app on
# ANDROID_PORT, only from this computer. A second phone needs another port and another ANDROID_PHONE. `scripts/android/phone.sh stop` throws the phone away.
#
# It is Android 17. `phone.sh 34` starts Android 14, and 27, 28 and 29 are Android 8.1, 9 and 10, for a change in how we update.
# Only on Android 14 and later is the WebView in the image new enough for our page. On the others, run `older.spec.ts`.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
name=${ANDROID_PHONE:-yahtzee-android-phone}
docker rm --force "$name" >/dev/null 2>&1 || true
if [ "${1:-}" = stop ]; then exit 0; fi

image=yahtzee-android-emulator
case "${1:-}" in
  '') older= ;;
  27) older='x86_64-27_r01.zip 40b5a99b4515c32e06ffd7df4939befb22b83f4df9c6b122b8eea2cfeef553e4' ;;
  28) older='x86_64-28_r04.zip ff6ce81aa1424951a214da5f392f8e12382de46d33c08aeaa5d21caba6a39b62' ;;
  29) older='x86_64-29_r08-linux.zip b5c3fda1f4b4931c30518d342e4ad5f7464945e0cdced3538d4ff2e12f7bf201' ;;
  34) older='x86_64-34_r04.zip b57f6386af25b0fe5488e77196b43c03778c6760e6f4311611d090391b9cb2b3' ;;
  *) echo 'Use 27, 28, 29, 34, or nothing for Android 17' >&2; exit 1 ;;
esac
if [ -z "$older" ]; then
  docker build --quiet --tag "$image" --target emulator "$here" >/dev/null
else
  image=$image-$1
  docker build --quiet --tag "$image" --target older --build-arg "API=$1" --build-arg "FILE=${older% *}" \
    --build-arg "SUM=${older#* }" "$here" >/dev/null
fi
docker run --detach --name "$name" --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /dev/kvm)" \
  --device /dev/kvm --publish "127.0.0.1:${ANDROID_PORT:-5470}:9222" "$image" start-emulator >/dev/null
for _ in $(seq 150); do
  sleep 2
  if [ "$(docker exec "$name" adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then exit 0; fi
  if [ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]; then break; fi
done
echo 'The phone did not start:' >&2
docker logs --tail 40 "$name" >&2 || true
exit 1
