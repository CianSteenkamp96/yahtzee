#!/bin/sh
# Runs Gradle in the container of this folder, on the `dist/` that is there. Such as:
#   scripts/android/gradle.sh assembleTrial
set -eu
here=$(cd "$(dirname "$0")" && pwd)
docker build --quiet --tag yahtzee-android-build --target build "$here" >/dev/null
exec docker run --rm --user "$(id -u):$(id -g)" --volume "$here/../..:/app" --volume yahtzee-android-gradle:/gradle \
  --workdir /app/android yahtzee-android-build ./gradlew --no-daemon --console plain "$@"
