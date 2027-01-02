# What builds and tries the Android app. Everything is pinned by version and hash, except Ubuntu's own
# libraries for the emulator: apt checks those with Ubuntu's signature. Nothing in here is shipped.
#
# `android-sdk-license` is Google's licence for the Android SDK. Building this image accepts it:
# https://developer.android.com/studio/terms

# For `npm` and what it brings, when a release is made. It has nothing of Android.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS page
ENV HOME=/tmp
WORKDIR /app

FROM eclipse-temurin:21-jdk-noble@sha256:94b1944cddd1829ecf6adec6f7b0dd9eb8727320d91309cf053ee9429baf5630 AS base
ENV ANDROID_HOME=/opt/android GRADLE_USER_HOME=/gradle HOME=/home/app
RUN apt-get update -qq && apt-get install -yqq --no-install-recommends unzip >/dev/null && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /gradle "$HOME"; chmod 777 /gradle "$HOME"
WORKDIR /app

FROM base AS build
ADD --checksum=sha256:840b23e827f96e64aea4c89a1194aac3dc5f6bad37edb231c5c795d890330e8d https://dl.google.com/android/repository/platform-37.0_r02.zip /tmp/
ADD --checksum=sha256:5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b https://dl.google.com/android/repository/build-tools_r36_linux.zip /tmp/
RUN set -e; cd /tmp; mkdir -p "$ANDROID_HOME/platforms" "$ANDROID_HOME/build-tools" "$ANDROID_HOME/licenses"; \
    unzip -q platform-37.0_r02.zip -d platform; mv platform/* "$ANDROID_HOME/platforms/android-37.0"; \
    unzip -q build-tools_r36_linux.zip -d tools; mv tools/* "$ANDROID_HOME/build-tools/36.0.0"; \
    echo 24333f8a63b6825ea9c5514f83c2829b004d1fee > "$ANDROID_HOME/licenses/android-sdk-license"; \
    rm -rf /tmp/*
COPY platform.xml /opt/android/platforms/android-37.0/package.xml
ENV PATH=$PATH:/opt/android/build-tools/36.0.0

FROM base AS emulator
RUN apt-get update -qq && apt-get install -yqq --no-install-recommends \
    libasound2t64 libdbus-1-3 libegl1 libfontconfig1 libgl1 libnss3 libpulse0 libvulkan1 libx11-xcb1 libxcb-cursor0 \
    libxcomposite1 libxcursor1 libxdamage1 libxi6 libxkbcommon-x11-0 libxkbfile1 libxrandr2 libxtst6 >/dev/null \
    && rm -rf /var/lib/apt/lists/*
ADD --checksum=sha256:214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1 https://dl.google.com/android/repository/platform-tools_r37.0.3-linux.zip /tmp/
ADD --checksum=sha256:a4405349d8a9c52136ab7861e5331dc40e85574bd91cb8889a298a2ff4c52e26 https://dl.google.com/android/repository/emulator-linux_x64-16970787.zip /tmp/
ADD --checksum=sha256:a80ad9f0f8b487df146df1c1412ee4744ba95dde471b601843b8039616be28d2 https://dl.google.com/android/repository/sys-img/android/x86_64-37.0_r06.zip /tmp/
RUN set -e; cd /tmp; image="$ANDROID_HOME/system-images/android-37.0/default"; mkdir -p "$image"; \
    unzip -q platform-tools_r37.0.3-linux.zip -d "$ANDROID_HOME"; \
    unzip -q emulator-linux_x64-16970787.zip -d "$ANDROID_HOME"; \
    unzip -q x86_64-37.0_r06.zip -d "$image"; rm -rf /tmp/*
COPY start-emulator.sh /usr/local/bin/start-emulator
ENV PATH=$PATH:/opt/android/platform-tools:/opt/android/emulator ANDROID_SDK_ROOT=/opt/android ANDROID_AVD_HOME=/home/app/avd

# The same with an older Android, see phone.sh.
FROM emulator AS older
ARG API FILE SUM
ADD --checksum=sha256:$SUM https://dl.google.com/android/repository/sys-img/android/$FILE /tmp/
RUN set -e; image="$ANDROID_HOME/system-images/android-$API/default"; mkdir -p "$image"; \
    unzip -q "/tmp/$FILE" -d "$image"; chmod -R a+rX "$image"; rm -rf /tmp/*
ENV ANDROID_API=$API
