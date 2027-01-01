#!/bin/sh
# Starts a phone without a window and keeps it on.
set -eu
avd=$ANDROID_AVD_HOME/phone.avd
mkdir -p "$avd"
cat >"$ANDROID_AVD_HOME/phone.ini" <<END
avd.ini.encoding=UTF-8
path=$avd
target=android-37.0
END
# A Pixel: 1080 x 2400 at 420 dpi is 411 x 914 for the page.
cat >"$avd/config.ini" <<END
AvdId=phone
abi.type=x86_64
avd.ini.displayname=phone
disk.dataPartition.size=4G
hw.accelerometer=yes
hw.audioInput=no
hw.battery=yes
hw.cpu.arch=x86_64
hw.cpu.ncore=4
hw.gpu.enabled=yes
hw.gpu.mode=swiftshader_indirect
hw.keyboard=yes
hw.mainKeys=no
hw.lcd.density=420
hw.lcd.height=2400
hw.lcd.width=1080
hw.ramSize=3072
image.sysdir.1=system-images/android-37.0/default/x86_64/
tag.display=Default Android System Image
tag.id=default
target=android-37.0
END
# `-a`: what `adb forward` opens can be reached from outside the container.
adb -a nodaemon server >/dev/null 2>&1 &
exec emulator -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on
