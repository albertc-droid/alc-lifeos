# Status

_Last updated: 2027-01-02. Newest version: **1.81.0**. Keep this file short: see **Keeping it short** at the end._

## Right now
- **Live:** the website (Vercel, from `main`) and both phone apps. GitHub Releases: Android `apk-…` (newest = "latest"), iPhone `ios-…` (also `ios-newest`).
- **Runtimes** (a phone gets over-the-air updates only while its installed version has the same one): iPhone `beb9a813…` (since 1.69.2, which the user installed), Android `75f605da…` (since 1.74.0). **The Android phone needs one reinstall for 1.74.0 if that hasn't been done; until then it gets no updates.**
- **Server (Supabase "LifeOS", Singapore, free tier):** functions `buddy`, `buddy-free`, `lookup`, `transcribe`, `receipt` (version 14), `health`, `pay`, `drive`; table `items` with every collection in `COLLECTIONS`. All migrations in `supabase/migrations/` have been run live.
- **AI order (the user's pick):** local model → Groq → Gemini → Cloudflare → OpenRouter → Claude last. Their Anthropic account was out of credit on 2026-12-26.
- **iPhone install:** Sideloadly with a spare free Apple ID, renewed weekly by itself; no app group, so the home-screen widgets there have no data (the user chose to leave them for now). Details in `programs/app.md` → Install on phones.
- GitHub often has no macOS runner free: re-run a missing-runner job once, and stay with the checks (START-HERE → Working rules).

## Latest releases
- **Five toys (2027-01-02, v1.81.0).** User: "Ideas or refinements for buddy?" → "Do all" (nine). Routines, field missions, bet against Buddy, the museum, the time machine; per `programs/app.md` → Five toys; DECISIONS 2027-01-02. Released together with 1.80.0. JS only, no database or server change, so over the air. Verified: typecheck, 502 tests (15 new), web build, click-through 224 checks (phone light / dark / evening, desktop, and a pretend Tuesday for the bet). **Not tried** on a real phone: haptics, the screen staying on during a routine, photos in the time machine. **Next: ask the user to open the envelope on Today, and on Monday to take Buddy's bet.**
- **Three refinements (2027-01-02, v1.80.0).** Restore from a backup, trips in other currencies, birthdays a week ahead; per `programs/app.md` → Three refinements. Verified: 12 new tests, click-through 122 checks (pretend local AI). **Not tried** on a real phone: picking a backup file, the heads-up, a real foreign receipt. **No live exchange rate:** the user types it once per trip (the rate services can't be reached from the cloud sandbox). **Next: ask the user to save a full backup, delete a test task and restore it on the iPhone.**
- **People and Trips tiles always open their list (2027-01-02, v1.79.1).** Another chat's (PR #236, merge `c92eb63`): the Hub's People tile kept opening one person, so the list was out of reach. That person or trip is on the tile's button now.
- **Little Buddy (2027-01-02, v1.79.0).** User, with a recording of Claude's app: "I want something like the cute claude code crab inside buddy!". On the iPhone a long pull on a tab page brings out a pixel Buddy who hangs, drops in, plays while everything syncs and leaps out; a short pull still opens search (the user first offered to keep that on the Hub only, then said two lengths "could work too"). Per `programs/app.md` → Little Buddy. Renumbered from 1.71.0 as other chats released first. JS only, no database or server change, so over the air **to iPhones on 1.69.2** (older ones need that reinstall first). Verified: typecheck, 474 tests, web build, page sweep (phone light / dark / evening, desktop), and the pull filmed in a browser copy with a made-up iPhone scroll: long, short, pushed back, twice running, late at night, Reduce Motion; the gap held at 76 points; on GitHub's iPhone simulator he drops in, plays and leaves (pictures looked at). **Not tried** on a real iPhone: the feel of the two lengths. The claude.ai Project copy of the docs was not updated (no tool for it here). **Released** as merge `39b12c6` (PR #235; Android build, iPhone build and `sim` all green on `afd694f` before merging, `sim` walking through 41 steps). Android `apk-353`, iPhone `ios-320` (also `ios-newest`), both main builds passed with their over-the-air check (runtimes unchanged: ios `beb9a813…`, android `75f605da…`). **Next: ask the user whether search and Buddy ever get mixed up. Offered, not built:** him on Android and the website, his hats.
- **Arrange the Hub (2027-01-01, v1.78.0).** User: "I think the tiles in the hub tab should be movable like arranging an iphone's home screen". Hold, drag, Done; pinning is part of it now (drag up top, or the pin badge). Per `programs/app.md` → Arranging the Hub, `programs/design.md` → Arranging the Hub; DECISIONS 2027-01-01. JS only, no database or server change. Numbered 1.78.0 because 1.72.0, 1.74.0 and 1.77.0 merged first. Verified: typecheck, 469 tests, web build, click-through 38/38 with real touch and mouse events (phone light / dark / evening, desktop, Reduce Motion). On GitHub's iPhone simulator the walk opens the Hub and arranges it (pictures looked at: the tiles glide and settle, pins and Done show), but it can't drag. **Not tried** on a real phone: the feel, the haptics, scrolling at the edges. The claude.ai Project copy of the docs was not updated (no tool for it here). **Next: ask the user to hold a tile on the iPhone, drag it past the bottom edge, and pin one by dragging it up.** **Released** as merge `36884d6` (PR #241; Android build, iPhone build and `sim` all green on `981ca20` before merging, the two iPhone ones after one re-run each for a missing macOS runner). Android `apk-349`, iPhone `ios-316` (also `ios-newest`), both main builds passed with their over-the-air check (runtimes unchanged: ios `beb9a813…`, android `75f605da…`, so the Android phone needs the 1.74.0 reinstall first).

## Waiting for the user to try
Nobody has confirmed these on a real phone yet. Ask about one or two at a time, never the whole list.
- Snap a real poster or booking; "Dinner with <someone>" in the calendar (1.72.0).
- A video from Android with Buddy left (1.74.0); opening a Drive file on another device, and deleting one (1.47.0).
- Holding a Hub tile and dragging it past the edge (1.78.0); Buddy's own tab bar (1.77.0).
- Snapping a receipt from the Log a spend sheet (1.68.0); a real bill split from a photo (1.50.0).
- The double-tap payment Shortcut on a real payment (1.53.0); the New Year reset (1.52.0); saving "Download my stuff" on the iPhone (1.61.0).
- App lock: the other phone, and relocking after time away (1.62.0).

Confirmed by the user so far: Send to Buddy (1.67.1), the sheets' feel (1.65.0), a real video to Drive from the iPhone (1.69.2), Done / Snooze on reminders (1.48.0), a real receipt (1.46.0), app lock's Cancel (1.62.0), Liquid Glass (1.18.1).

## Next
Nothing is half-built. Pick with the user:
- Offered and still open: bank statement import (parked: "Let's skip the bank statement for now"), Buddy inside Claude / the Claude Code bridge (`programs/claude-code-bridge.md`), Web Push reminders for the website, Health Connect for Android, Kindle highlight import, one line a day, subscription detective, warranty box, a live exchange rate.
- **Shelved, don't suggest:** "Spring clean" (hiding unused parts), the Buddy-style Money look.

## Open questions for the user
- OpenRouter's free models run on other companies' servers: keep it on?
- iPhone home-screen widgets: leave them, try AltStore / SideStore, a paid Apple Developer account, or widgets that fetch their own data?
- Should Buddy's chats sync across devices?
- Should journal and friction entries stay off the server (local models only)?
- Android's app is signed with the public debug key: switch to a private one later? (Costs one reinstall.)

## Keeping it short
This file is read at the start of **every** chat, so its size costs the user part of every session (it had grown to 228 KB). Keep it under about 15 KB:
- **Latest releases** holds the newest five or six, a few lines each: what, the user's words, what was verified, what wasn't, what to ask next. How things work goes in `programs/`.
- When adding one, **move the oldest to `STATUS-ARCHIVE.md`** (top of "Moved here later"). Move, never delete.
- Build numbers and merge commits are on GitHub; note them only when something about them is unusual.
