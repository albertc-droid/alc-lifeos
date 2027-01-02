#!/usr/bin/env bash
# The Android pull check (.github/workflows/android-pull.yml), on an emulator that is already running:
#   scripts/android-pull.sh Buddy.apk 36
# Real swipes on the real app: a page must rest at its own top (the room above it out of sight), a short pull opens search,
# a long one brings Little Buddy in, pushing back does nothing, and a hard fling to the top stops there.
set -u
APK=$1; API=$2; ID=com.albertcdroid.lifeos; BAD=0
mkdir -p shots
say() { echo "::notice::android $API: $*"; }
bad() { echo "::error::android $API: $*"; BAD=1; }
shot() { adb exec-out screencap -p > "shots/$API-$1.png" || true; }
# Every line Buddy has said about pulls so far, and the ones since the last mark.
MARK=0
lines() { grep -oE 'sim-pull: [^"]*' logcat.txt | tr -d '\r'; }
mark() { sleep 0.5; MARK=$(lines | wc -l); }
new() { lines | tail -n +$((MARK + 1)); }
heard() { for _ in $(seq 20); do new | grep -q "$1" && return 0; sleep 0.5; done; return 1; }
# Where a word on the screen is: "left top right bottom", empty if it isn't there.
where() {
  for _ in 1 2 3 4; do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb exec-out cat /sdcard/ui.xml > ui.xml 2>/dev/null
    python3 - "$1" <<'PY' && return
import re,sys
x=open('ui.xml',encoding='utf8',errors='ignore').read()
m=re.search(r'(?:text|content-desc)="%s[^"]*"[^>]*?bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"' % re.escape(sys.argv[1]),x)
if not m: sys.exit(1)
print(*m.groups())
PY
    sleep 1
  done
}
top() { where "$1" | cut -d' ' -f2; }

adb root > /dev/null 2>&1; adb wait-for-device
adb install -g "$APK" || bad "could not install"
adb logcat -c; adb logcat -v time > logcat.txt 2>&1 & LOGGER=$!
read -r W H < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
DP=$(adb shell wm density | tail -1 | grep -oE '[0-9]+'); X=$((W / 2)); Y0=$((H * 32 / 100))
px() { echo $(($1 * DP / 160)); }
open() { adb shell am start -W -a android.intent.action.VIEW -d "lifeos://$1" "$ID" > /dev/null; sleep "${2:-4}"; }
# A slow finger: down, on to each place (in points below where it started), and up only when told.
finger() { local c="input motionevent DOWN $X $Y0"; for d in "$@"; do c="$c; input motionevent MOVE $X $((Y0 + $(px "$d")))"; LAST=$((Y0 + $(px "$d"))); done; adb shell "$c"; }
up() { adb shell input motionevent UP "$X" "$LAST"; }
rests() { local t; t=$(top "$1"); if [ -n "$t" ] && [ $((t - $2)) -lt 4 ] && [ $(($2 - t)) -lt 4 ]; then say "$3: the page is at its top"; else bad "$3: \"$1\" is at ${t:-nowhere}, not $2"; shot "wrong-$RANDOM"; fi; }

adb shell am start -W -n "$ID/.MainActivity" | tail -3
# The test build makes a big file when it starts; let it finish first.
for _ in $(seq 60); do grep -qE 'sim-upload: (start|FAILED)' logcat.txt && break; sleep 2; done; sleep 10
shot 0-today
open goals 6; shot 1-goals
T=$(top Goals); say "screen $W x $H at $DP, \"Goals\" starts at ${T:-nowhere}"
if [ -z "$T" ]; then bad "no Goals page"; T=0; fi
[ "$T" -gt "$(px 24)" ] && [ "$T" -lt "$(px 150)" ] || bad "the page doesn't start at its own top"
open tasks; U=$(top Tasks); shot 2-tasks; say "\"Tasks\" starts at ${U:-nowhere}"
adb shell input swipe "$X" $((H * 7 / 10)) "$X" $((H * 3 / 10)) 400; sleep 2; say "a short page after a swipe up: $(top Tasks)"
open goals

say "--- a long, slow pull"; mark
finger 10 30 60 90 120 150 180 210 240 260; sleep 1; shot 3-hanging; up; sleep 0.4; shot 4-in; sleep 0.8; shot 5-plays
heard 'buddy is in' && say "$(new | head -1)" || bad "a long pull did not bring Buddy in: $(new | tr '\n' ';')"
heard 'buddy is out' || bad "Buddy did not leave"; sleep 1; rests Goals "$T" "after Buddy"

say "--- a short pull"; mark
finger 10 30 50 70 90 105; sleep 0.5; shot 6-magnifier; up
heard 'search' && say "$(new | head -1)" || bad "a short pull did not open search: $(new | tr '\n' ';')"
sleep 3; shot 7-search; adb shell input keyevent KEYCODE_BACK; sleep 1; [ -n "$(where Goals)" ] || { adb shell input keyevent KEYCODE_BACK; sleep 2; }
open goals; rests Goals "$T" "after search"

say "--- pulled, then pushed back"; mark
finger 10 30 90 150 210 250 200 140 80 40 30; up; sleep 2 # back to where the page began to move
new | grep -qE 'search|buddy' && bad "pushing back did something: $(new | tr '\n' ';')" || say "$(new | head -1)"
rests Goals "$T" "after pushing back"

say "--- quick flicks down from the top"
adb shell screenrecord --size 540x1200 --bit-rate 3000000 --time-limit 20 /sdcard/flick.mp4 & REC=$!
sleep 2; mark; adb shell input swipe "$X" "$Y0" "$X" $((Y0 + $(px 90))) 80; heard search && say "a short flick: $(new | head -1)" || bad "a short flick did not open search: $(new | tr '\n' ';')"
# Long and not too quick: the emulator draws about 10 pictures a second, and Android leaves out what the finger does before the
# first one (up to 130 ms of it, measured), so a short quick one can lose a third of its way here. A real phone draws 60 or more.
open goals 5; mark; adb shell input swipe "$X" "$Y0" "$X" $((Y0 + $(px 400))) 450; heard 'buddy is in' && say "a long flick: $(new | head -1)" || bad "a long flick did not bring Buddy in: $(new | tr '\n' ';')"
wait $REC
adb pull /sdcard/flick.mp4 shots/flick.mp4 > /dev/null
open goals 6; rests Goals "$T" "after the flicks"

say "--- down the page and flung back up, hard" # on the Hub: a finger that starts on a text box doesn't always scroll
open hub; V=$(top Hub); mark
adb shell input swipe "$X" $((H * 8 / 10)) "$X" $((H * 4 / 10)) 200; sleep 2; D=$(top Hub); say "down the page: Hub at $D"
[ "$D" -lt "$V" ] || [ "$D" -gt $((H / 2)) ] || bad "the page did not scroll down" # low on the screen = only the tab is left of that name
adb shell screenrecord --size 540x1200 --bit-rate 3000000 --time-limit 6 /sdcard/fling.mp4 & REC=$!
sleep 2; adb shell input swipe "$X" $((H * 3 / 10)) "$X" $((H * 8 / 10)) 90; wait $REC; adb pull /sdcard/fling.mp4 shots/fling.mp4 > /dev/null
new | grep -qE 'search|buddy' && bad "a fling back to the top did something: $(new | tr '\n' ';')" || say "nothing opened"
rests Hub "$V" "after the fling"
adb shell input swipe "$X" $((H * 3 / 10)) "$X" $((H * 8 / 10)) 90; heard buddy && say "the next pull works" || bad "after a fling to the top the next pull did nothing: $(new | tr '\n' ';')"
heard 'buddy is out'; open goals

say "--- the tab you're on brings you to the top"
adb shell input swipe "$X" $((H * 8 / 10)) "$X" $((H * 2 / 10)) 150; sleep 2
mapfile -t TAB < <(python3 - <<'PY'
import re
x=open('ui.xml',encoding='utf8',errors='ignore').read()
b=[tuple(map(int,m)) for m in re.findall(r'(?:text|content-desc)="Goals[^"]*"[^>]*?bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"',x)]
b=max(b,key=lambda r:r[1]); print((b[0]+b[2])//2); print((b[1]+b[3])//2)
PY
)
adb shell input tap "${TAB[0]}" "${TAB[1]}"; sleep 3; rests Goals "$T" "after tapping the tab"

say "--- a task is still easy to tap and a finger on the page doesn't get stuck"
open hub; V=$(top Hub); mark; finger 10 40 90 150 210 250; up; heard 'buddy is out' || bad "no Buddy on the Hub"; sleep 1; rests Hub "$V" "the Hub after Buddy"

[ -n "$(adb shell pidof "$ID")" ] || bad "Buddy is not running any more"
if grep -qE "FATAL EXCEPTION|ANR in $ID" logcat.txt; then bad "Buddy crashed"; grep -A25 -E "FATAL EXCEPTION|ANR in $ID" logcat.txt | head -60; fi
lines | head -60
for f in shots/"$API"-*.png; do [ -s "$f" ] || continue; n=$(basename "$f" .png).jpg; convert "$f" -resize 400x -quality 80 "shots/$n" 2>/dev/null || cp "$f" "shots/$n"; echo "PIC-BEGIN $n"; base64 -w 2000 "shots/$n"; echo "PIC-END $n"; done
for f in flick fling; do [ -s shots/$f.mp4 ] || continue; echo "PIC-BEGIN $API-$f.mp4.jpg"; base64 -w 2000 shots/$f.mp4; echo "PIC-END $API-$f.mp4.jpg"; done
kill "$LOGGER" 2>/dev/null
exit $BAD
