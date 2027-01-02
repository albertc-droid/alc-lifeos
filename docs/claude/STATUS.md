# Status

_Last updated: 2027-01-02. Newest version: **1.84.0**. Keep this file short: see **Keeping it short** at the end._

## Right now
- **Live:** the website (Vercel, from `main`) and both phone apps. GitHub Releases: Android `apk-…` (newest = "latest"), iPhone `ios-…` (also `ios-newest`).
- **Runtimes** (a phone gets over-the-air updates only while its installed version has the same one): iPhone `beb9a813…` (since 1.69.2, which the user installed), Android `75f605da…` (since 1.74.0). **The Android phone needs one reinstall for 1.74.0 if that hasn't been done; until then it gets no updates.**
- **Server (Supabase "LifeOS", Singapore, free tier):** functions `buddy`, `buddy-free`, `lookup`, `transcribe`, `receipt` (version 14), `health`, `pay`, `drive`, `mcp` (Claude's connector); OAuth server on, Claude the only registered app, open registration off, Site URL = the website; table `items` with every collection in `COLLECTIONS`. All migrations in `supabase/migrations/` have been run live.
- **AI order (the user's pick):** local model → Groq → Gemini → Cloudflare → OpenRouter → Claude last. Their Anthropic account was out of credit on 2026-12-26.
- **iPhone install:** Sideloadly with a spare free Apple ID, renewed weekly by itself; no app group, so the home-screen widgets there have no data (the user chose to leave them for now). Details in `programs/app.md` → Install on phones.
- GitHub often has no macOS runner free: re-run a missing-runner job once, and stay with the checks (START-HERE → Working rules).

## Latest releases
- **Buddy inside Claude (2027-01-02, v1.84.0).** Claude offered it; user: "Build read and write", then "Put connector live". A custom connector: Claude sees tasks, habits, goals, big three, Why and area names, and can add, move, edit and finish tasks, tick habits and save notes; never delete, never journal, mood, money, people, health, files or saved notes (the database refuses). Per `programs/claude-code-bridge.md` → Buddy inside Claude; DECISIONS 2027-01-02. New function `mcp`, new database rules, OAuth server on. App side is JS only, so over the air. Verified: typecheck, 521 tests (16 new), web build, click-through (phone light / dark / evening, desktop) on a pretend server, and **the whole sign-in and every tool on the live server** with a throwaway account, deleted afterwards. **Not tried:** the real Claude connecting, and the "Allow Claude?" page on the live website (it can't be opened from the cloud). The claude.ai Project copy of the docs was not updated (no tool for it here). **Next: help the user connect Claude (Settings → Buddy in Claude, on a computer), then ask how "what should I focus on today?" went.**
- **A stronger tab bar tap (2027-01-02, v1.83.1).** User, on 1.77.0's light tap: "Stronger would be better". Buddy's own bar now gives a medium impact at the same moments (touch, each new tab); Apple's bar and the rest of the app unchanged. JS only, over the air. Verified: typecheck, 505 tests, web build, tab bar click-through. **Not tried** on a phone (only felt there). **Next: ask whether it's right now; Heavy is the step left.**
- **Little Buddy on Android (2027-01-02, v1.83.0).** User: "Bring Little Buddy to my Android phone too". A long pull on a main page brings him in, a short one opens search, as on the iPhone. Android pages can't stretch, so these have hidden room above them (`ROOM`): **their top is not 0, use `pull.toTop()`**; per `programs/app.md` → Little Buddy; DECISIONS 2027-01-02. JS only, runtimes unchanged, so over the air **to an Android phone on 1.74.0 or newer**. Verified: typecheck, 505 tests, web build, page sweep, and real swipes on Android 13 and 16 emulators (new check `android-pull.yml`, recordings looked at): slow pulls, flicks, pushed back, flung to the top, the tab tapped. **Not tried** on a real phone. The claude.ai Project copy of the docs was not updated (no tool for it here). **Next: ask the user which version Settings shows on the Android phone (the 1.74.0 reinstall), then how the pull feels on both phones: search and Buddy mixed up?**
- **The sidebar scrolls (2027-01-02, v1.82.1).** User, with a screenshot of the website: "i think the side bar view in buddy looks a bit buggy, i can't scroll down to see it". The sidebar was as tall as its rows (719 points) and never scrolled, so a shorter window cut off the end. Now it stops 20 points above the window's bottom; the name and Search stay put, the rest scrolls, with a fade at an edge that has more. Per `programs/design.md` → Navigation. JS only, no database or server change. Verified: typecheck, 504 tests, web build, click-through 46 checks (desktop at five heights, wheel and keyboard, rows unmoved in a tall window; phone light / dark / evening). **Not tried** on an iPad. The claude.ai Project copy of the docs was not updated (no tool for it here). **Released** as merge `14e750f` (PR #255; Android build, iPhone build and `sim` all green before merging). Android `apk-368` (its first try hit a GitHub error 500 while publishing; the re-run went through), iPhone `ios-335`, over-the-air updates live, runtimes unchanged. **Next: ask the user whether the sidebar scrolls for them.**
- **Little Buddy's outfits (2027-01-02, v1.82.0).** User: "Let him wear the hats from his wardrobe". He wears whatever big Buddy has on, all fourteen wearable things (the 1.81.0 prizes too); loose hats lift off while he falls, the nightcap makes him doze. Per `programs/app.md` → Little Buddy. JS only, over the air. Verified: typecheck, 504 tests, web build, page sweep, every outfit filmed in a browser copy, and the party hat seen on GitHub's iPhone simulator. **Not tried** on a real iPhone. The claude.ai Project copy of the docs was not updated (no tool for it here).
- **Five toys (2027-01-02, v1.81.0).** User: "Ideas or refinements for buddy?" → "Do all" (nine). Routines, field missions, bet against Buddy, the museum, the time machine; per `programs/app.md` → Five toys; DECISIONS 2027-01-02. Released together with 1.80.0 as merge `9be2c7a` (PR #246; all six checks green on its final commit, `sim` after one re-run for a missing macOS runner): Android `apk-361`, iPhone `ios-328`, both over-the-air updates live, runtimes unchanged. JS only, no database or server change, so over the air. Verified: typecheck, 502 tests (15 new), web build, click-through 224 checks (phone light / dark / evening, desktop, and a pretend Tuesday for the bet). **Not tried** on a real phone: haptics, the screen staying on during a routine, photos in the time machine. **Next: ask the user to open the envelope on Today, and on Monday to take Buddy's bet.**
- **Three refinements (2027-01-02, v1.80.0).** Restore from a backup, trips in other currencies, birthdays a week ahead; per `programs/app.md` → Three refinements. Verified: 12 new tests, click-through 122 checks (pretend local AI). **Not tried** on a real phone: picking a backup file, the heads-up, a real foreign receipt. **No live exchange rate:** the user types it once per trip (the rate services can't be reached from the cloud sandbox). **Next: ask the user to save a full backup, delete a test task and restore it on the iPhone.**

## Waiting for the user to try
Nobody has confirmed these on a real phone yet. Ask about one or two at a time, never the whole list.
- Snap a real poster or booking; "Dinner with <someone>" in the calendar (1.72.0).
- A video from Android with Buddy left (1.74.0); opening a Drive file on another device, and deleting one (1.47.0).
- Holding a Hub tile and dragging it past the edge (1.78.0); how wide Buddy's own tab bar looks (1.77.0) and its stronger tap (1.83.1).
- Snapping a receipt from the Log a spend sheet (1.68.0); a real bill split from a photo (1.50.0).
- The double-tap payment Shortcut on a real payment (1.53.0); the New Year reset (1.52.0); saving "Download my stuff" on the iPhone (1.61.0).
- App lock: the other phone, and relocking after time away (1.62.0).

Confirmed by the user so far: Send to Buddy (1.67.1), the sheets' feel (1.65.0), a real video to Drive from the iPhone (1.69.2), Done / Snooze on reminders (1.48.0), a real receipt (1.46.0), app lock's Cancel (1.62.0), Liquid Glass (1.18.1).

## Next
Nothing is half-built. Pick with the user:
- Offered and still open: bank statement import (parked: "Let's skip the bank statement for now"), Web Push reminders for the website, Health Connect for Android, Kindle highlight import, one line a day, subscription detective, warranty box, a live exchange rate.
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
