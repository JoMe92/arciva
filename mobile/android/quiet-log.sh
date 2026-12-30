#!/bin/bash
# quiet-log.sh PACKAGE: fails if the app writes into the log of the phone what its page asks and says.
# For an app as users get it, which no test can look into. Run it once with an app that does write,
# it has to fail there. The app must be installed, and only one device connected or in ANDROID_SERIAL.
set -euo pipefail
app=${1:?package}
before=$(adb shell getprop log.tag | tr -d '\r')
trap 'adb shell setprop log.tag "${before:-V}"' EXIT
# The questions of the page have the lowest level. Some phones leave it out, and set it back by
# themselves after some seconds. So it is set again and again while the app opens.
all_levels() { adb shell 'for i in $(seq 100); do setprop log.tag V; sleep 0.1; done'; }
adb shell setprop log.tag V
adb shell am force-stop "$app"
begin="begin-$$-$RANDOM"
adb shell log -p v -t ArcivaCheck "$begin"
all_levels &
adb shell am start -W -n "$app/io.github.jome92.arciva.MainActivity" > /dev/null

# The page is there when Android can read its text. It then has asked the app several times.
shown=
for _ in $(seq 60); do
  page=$(adb shell 'uiautomator dump /sdcard/arciva-check.xml > /dev/null 2>&1 && cat /sdcard/arciva-check.xml; rm -f /sdcard/arciva-check.xml' || true)
  # Without -q: it stops reading early, and pipefail counts that as a failure of the first grep.
  if grep -o '<node [^>]*' <<< "$page" | grep -F "package=\"$app\"" | grep -E 'text="[^"]+"' > /dev/null; then shown=1; break; fi
  sleep 1
done
[ -n "$shown" ] || { echo "No page of $app to be seen." >&2; exit 1; }
all_levels
wait
end="end-$$-$RANDOM"
adb shell "setprop log.tag V; log -p v -t ArcivaCheck $end"
sleep 1

pid=$(adb shell pidof "$app" | tr -d '\r')
all=$(adb logcat -d)
grep -qF "$begin" <<< "$all" && grep -qF "$end" <<< "$all" || { echo "The log does not show its lowest level." >&2; exit 1; }
own=$(adb logcat -d --pid="$pid")
[ -n "$own" ] || { echo "The log has nothing at all of $app." >&2; exit 1; }
# Only the number, because the lines are what nobody should read here.
# Capacitor itself says once that it starts, before it has read its settings.
found=$(grep -E ' Capacitor(/[^ :]+)? *:|methodData|callbackId|CONSOLE' <<< "$own" | grep -vc 'Starting BridgeActivity' || true)
[ "$found" = 0 ] || { echo "$app wrote $found lines about its page into the log." >&2; exit 1; }
echo "$app wrote nothing about its page into the log."
