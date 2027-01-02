#!/usr/bin/env bash
# The Android upload check (.github/workflows/android-check.yml), on an emulator that is already running:
#   scripts/android-check.sh Buddy.apk 36
# A real 60 MB upload to a pretend Google on this computer. Buddy is left, the connection dropped, he is swiped away
# and then killed; opened again, he must find out by himself that every byte arrived.
set -u
APK=$1; API=$2; ID=com.albertcdroid.lifeos; BAD=0
mkdir -p shots
say() { echo "::notice::android $API: $*"; }
bad() { echo "::error::android $API: $*"; BAD=1; }
state() { curl -s -m 5 http://localhost:8199/state | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).$1" 2>/dev/null; }
got() { local g; g=$(state got); echo "${g:-0}"; }
pid() { adb shell pidof "$ID" | tr -d '\r'; }
shot() { adb exec-out screencap -p > "shots/$API-$1.png" || true; }
# Do the bytes keep coming? $1 = what is going on, $2 = seconds
coming() { local a b; a=$(got); sleep "$2"; b=$(got); say "$1: $a then $b bytes, $2 s apart"; [ "$b" -gt "$a" ]; }

node scripts/pretend-google.mjs 8199 163840 > google.log 2>&1 & GOOGLE=$!
adb root > /dev/null 2>&1; adb wait-for-device
# 13: with every permission; newer: as after a fresh install, where nobody allowed notifications.
if [ "$API" -lt 34 ]; then adb install -g "$APK"; else adb install "$APK"; fi || bad "could not install"
adb logcat -c; adb logcat -v time > logcat.txt 2>&1 & LOGGER=$!
adb shell am start -W -n "$ID/.MainActivity" | tail -3
for _ in $(seq 60); do [ "$(got)" -gt 0 ] && break; sleep 2; done
shot 1-open
[ "$(got)" -gt 0 ] && say "upload started" || bad "the upload never started"
[ -n "$(pid)" ] || bad "Buddy is not running"
adb shell dumpsys notification --noredact | grep -q "Sending to Google Drive" && say "the notification is there" || say "no notification in the list"
if [ "$API" -ge 34 ]; then adb shell dumpsys jobscheduler | grep -A30 "$ID/com.albertcdroid.buddysend" | grep -iE "user.?init|priority|Running for|flags" | head -5; fi

adb shell input keyevent KEYCODE_HOME; sleep 5
coming "Buddy left" 20 || bad "the upload stopped when Buddy was left"
if [ "$API" -lt 34 ]; then adb shell cmd statusbar expand-notifications; sleep 3; shot 2-note; adb shell cmd statusbar collapse; fi

adb shell svc wifi disable; adb shell svc data disable; sleep 20
adb shell svc wifi enable; adb shell svc data enable; sleep 45
coming "connection back after 20 s without" 20 || bad "the upload did not go on when the connection was back"

adb shell input keyevent KEYCODE_SLEEP; sleep 5
coming "screen off" 20 || bad "the upload stopped with the screen off"
adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 2

# Swipe Buddy away in the app switcher.
read -r W H < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
adb shell input keyevent KEYCODE_APP_SWITCH; sleep 4; shot 3-recents
inlist() { adb shell dumpsys activity recents | grep -q "Recent #.*$ID"; }
# The first swipe may only close a tip that Android shows over the app switcher, and a busy emulator can miss a few more.
for MS in 200 200 120 300 150 250; do adb shell input swipe $((W/2)) $((H/2)) $((W/2)) $((H/20)) "$MS"; sleep 4; inlist || break; done
shot 4-swiped
inlist && bad "could not swipe Buddy away, so that was not tested" || say "swiped away"
coming "swiped away" 20 || bad "the upload stopped when Buddy was swiped away"

# Android 14 and newer stop a long upload after a while and let it go on later: pretend that time is up.
if [ "$API" -ge 34 ]; then
  adb shell cmd jobscheduler timeout "$ID" 7201; sleep 45
  coming "time was up, and it went on" 20 || bad "the upload did not go on after Android's time limit"
fi

# What Android does when it runs out of memory.
P=$(pid); [ -n "$P" ] && adb shell kill -9 $P; sleep 40
coming "killed" 20 && say "carried on by itself after being killed" || say "waits for Buddy to be opened after being killed"

adb shell am start -W -n "$ID/.MainActivity" | tail -3
for _ in $(seq 130); do grep -qE 'sim-upload: (FINISHED|FAILED)' logcat.txt && break; sleep 3; done
shot 5-again
WANT=$(node -e 'const n=60*1048576+123,b=Buffer.alloc(n);for(let i=0;i<n;i++)b[i]=(i*31+(i>>12))&255;console.log(require("crypto").createHash("sha256").update(b).digest("hex"))')
say "requests were $(state "requests.join(', ')")"
grep -oE '(sim-upload: |BuddySend *\( *[0-9]+\): ).{0,160}' logcat.txt | awk '!s[$0]++' | head -50
if grep -q 'sim-upload: FINISHED as D1' logcat.txt && [ "$(state hash)" = "$WANT" ]; then say "all of it arrived, byte for byte"
else bad "the upload did not finish properly (got $(got))"; cat google.log | tail -30; fi
if grep -qE "FATAL EXCEPTION|ANR in $ID" logcat.txt; then bad "Buddy crashed"; grep -A25 -E "FATAL EXCEPTION|ANR in $ID" logcat.txt | head -60; fi
sleep 5; adb shell dumpsys notification --noredact | grep -q "Sending to Google Drive" && bad "the notification stayed behind"
for f in shots/"$API"-*.png; do [ -s "$f" ] || continue; echo "PIC-BEGIN $(basename "$f")"; base64 -w 2000 "$f"; echo "PIC-END $(basename "$f")"; done
kill "$GOOGLE" "$LOGGER" 2>/dev/null
exit $BAD
