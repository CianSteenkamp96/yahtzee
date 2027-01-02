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
  image=$(docker build --quiet --tag "$image" --target emulator "$here")
else
  image=$image-$1
  image=$(docker build --quiet --tag "$image" --target older --build-arg "API=$1" --build-arg "FILE=${older% *}" \
    --build-arg "SUM=${older#* }" "$here")
fi
docker run --detach --name "$name" --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /dev/kvm)" \
  --device /dev/kvm --publish "127.0.0.1:${ANDROID_PORT:-5470}:9222" "$image" start-emulator >/dev/null
is_on() {
  for _ in $(seq 150); do
    sleep 2
    if [ "$(docker exec "$name" adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then return 0; fi
    if [ "$(docker inspect --format '{{.State.Running}}' "$name")" != true ]; then break; fi
  done
  echo 'The phone did not start:' >&2
  docker logs --tail 40 "$name" >&2 || true
  exit 1
}
is_on
if [ -n "$older" ]; then exit 0; fi

# It has no graphics card. On a busy computer drawing can take longer than the 5 seconds after which Android closes an app that does
# not answer. With this it waits 4 times as long: Android has it for emulated phones. It only reads it when it starts.
# The connection of adb can close at every step here, also right after Android started. So each part is tried until it worked, and doing
# it twice does no harm.
docker exec "$name" sh -ec '
  for _ in $(seq 30); do
    timeout 10 adb root >/dev/null 2>&1 || true
    sleep 2
    if [ "$(timeout 10 adb shell id -u 2>/dev/null)" = 0 ] &&
      timeout 60 adb shell "setprop ro.hw_timeout_multiplier 4; stop; setprop sys.boot_completed 0; start"; then exit 0; fi
  done
  echo "The phone did not start again with a longer wait" >&2
  exit 1
'
is_on
# As it was: no test may do more than the shell of a real phone. It is ready after five good answers in a row.
docker exec "$name" sh -ec '
  good=0
  for _ in $(seq 60); do
    sleep 1
    now=$(timeout 10 adb shell "echo \$(id -u) \$(getprop ro.hw_timeout_multiplier)" 2>/dev/null) || now=
    case "$now" in
      "2000 4") good=$((good + 1)); if [ "$good" = 5 ]; then exit 0; fi ;;
      2000*) good=0 ;;
      *) good=0; timeout 10 adb unroot >/dev/null 2>&1 || true ;;
    esac
  done
  case "$now" in
    "2000 4" | "") echo "adb does not stay connected to the phone" >&2 ;;
    2000*) echo "The phone does not wait longer" >&2 ;;
    *) echo "The phone still has root" >&2 ;;
  esac
  exit 1
'
