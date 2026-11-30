# Status

_Last updated: 2026-11-30 (fifth chat: phone check passed; install plan decided: Android APK, iPhone as a home-screen web app)_

## Where things stand
**Code: [albertc-droid/alc-lifeos](https://github.com/albertc-droid/alc-lifeos) (public, branch `main`). App code is at `8a531b3` "Backend: email + password sign-in, explicit schema grants" (pushed, confirmed 2026-11-30). This STATUS arrives in a docs-only commit after it, applied on the user's PC as a patch with `git am` (this chat had no push access).**

- v0.1 (commit `6fc9381`): Today, Tasks, Goals, Habits, Weekly review + coach, Settings, task editor, quick-add parser, local storage, Supabase sync code, coach Edge Function, daily reminder. Details in `programs/app.md`.
- Why layer part 1 (commit `a4c4221`): target scores, Sparks, friction log, fed into the coach. See `programs/why-layer.md`.
- Redesign (commit `f9f9668`): Notion × Stoic look with Liquid Glass controls, evening mode, quick-capture sheet. See `programs/design.md`.
- **Backend live (2026-11-30):** Supabase project "LifeOS", free tier, Singapore. `items` table with grants (`authenticated` only), RLS policy "own rows", `items_lww` trigger. Auth: Email provider on, Confirm email off, **sign-ups turned off** (only the user's account exists). Sign-in is email + password (new free projects can't edit auth email templates without custom SMTP).
- Verified 2026-11-30: typecheck clean, 14/14 tests, web export builds, live sync (Supabase shows the user's `areas` and `tasks` rows).
- **Phone check passed (2026-11-30):** run in Expo Go on the iPhone; the user reported everything looks good on the checklist: Liquid Glass tab bar and + up close, Reduce Transparency fallback, capture and task sheets with the keyboard, evening mode (forced hour), sync both ways with the web build. No fixes needed. Android blur: no change requested, stays near-solid.
- Expo Go needs the PC's dev server running (`npx expo start`); the app does not run on its own yet.
- **Not done yet:** a standalone install on the user's phones (see Next 1); coach Edge Function deploy + `ANTHROPIC_API_KEY` secret; hosting the website.

## Next, in order
1. **Install on the user's own phones, no store, no Apple fee** (decided 2026-11-30, see DECISIONS):
   - **Android: APK.** Set the real app id in `app.json` (replace `com.yourname.lifeos`), EAS `preview` profile with `"android": { "buildType": "apk" }`, Supabase URL/key as EAS environment variables (`.env` is git-ignored), build, install on the phone. Indonesia enforces Android developer verification since 30 Sep 2026: install with **ADB from the PC** (unchanged) or register the app under **limited distribution** (personal use, up to 20 devices, no identity check) in the Android Developer Console. Then check the glass bar (near-solid on Android), keyboard over the sheets, reminder notification.
   - **iPhone: home-screen web app (PWA)**, recommended over Expo Go for daily use (Expo Go needs the PC dev server and breaks when Expo Go moves to a new SDK; Apple's free signing via the MacBook expires every 7 days). Work: `public/manifest.json` + icons + iOS meta tags in `src/app/+html.tsx` (standalone display, status bar, safe areas), a Workbox service worker so it opens offline, host the web export (Vercel, `vercel.json` exists), Add to Home Screen. Check on the phone: safe areas round the floating tab bar, keyboard over sheets, data kept after closing. Home-screen web apps are exempt from Safari's 7-day storage cap, and data syncs to Supabase anyway.
   - Gaps on the iPhone PWA: glass is the CSS blur version (as on web), not Apple's native Liquid Glass; the **daily reminder doesn't work** (expo-notifications can't schedule on web). Later option: Web Push from a Supabase scheduled function (works for home-screen web apps on iOS 16.4+).
   - New app icon before building (open question below), since both installs put it on a home screen.
2. **Coach:** deploy `supabase/functions/coach` (dashboard editor or `npx supabase functions deploy coach`), user sets the `ANTHROPIC_API_KEY` secret themselves. Watch for a 401 "Invalid JWT" at the gateway with the new asymmetric signing keys; if so, turn off "Verify JWT" for the function and verify the user's token in code.
3. **Why layer, part 2**: the Why screen (TELOS) at the top of Goals, folding Sparks in; mission/problems/strategies into the coach summary; optional `telosRef` on goals; TELOS.md export. Add `telos` to `COLLECTIONS`/`Entities`.
4. **Interview** with an AI provider switch: Claude via an Edge Function, or a local model.
5. **Claude Code bridge**: TELOS.md export first, then an MCP server. See `programs/claude-code-bridge.md`.
6. Later: app icon in the new style, home-screen widget, HealthKit/Health Connect, local-model clustering of friction themes, hosting the website.

## Open questions for the user
- Design defaults taken in the build (change any): UI monochrome + ember, **app icon still evergreen** (matters now that the app gets a home-screen icon); evening mode at **18:00** (Settings: Off or 17–21:00). Want a new icon? Sunset-based evening instead of a set hour?
- Which local models are installed, and through what (Ollama, LM Studio, llama.cpp)? On which machine?
- Should journal and friction entries stay local-only, going only to local models, for privacy? (Friction currently syncs and is included in the coach summary sent to Claude.)
- Where should the Why screen live: inside the Goals tab (recommended) or its own tab?
- Coach: does the user have (or want) an Anthropic API key for the in-app coach, or stay with "Share to Claude app"?
