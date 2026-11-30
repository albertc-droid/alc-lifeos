# Status

_Last updated: 2026-11-30 (fifth chat: phone check passed; planning how to install the app on the user's own phones)_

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
1. **Install the app on the user's own phones, no public store listing** (user prefers running it privately, 2026-11-30). Waiting on the user's answers (see Open questions). Options found 2026-11-30:
   - **Android:** EAS `preview` profile builds an APK (free plan: limited low-priority builds per month), or build locally. In Indonesia, since 30 Sep 2026, apps on certified Android devices must be registered by a verified developer; the ways around for a personal app are **ADB install from the PC** (unchanged), Google's **"advanced flow"** for unregistered apps (deliberately slower), or **limited distribution** in the Android Developer Console (hobbyists, up to 20 devices, no identity verification).
   - **iPhone:** without a Mac, cloud builds (EAS) need the paid **Apple Developer Program (US$99/year)**; then an ad hoc internal build or TestFlight. With a Mac, free signing works but the app expires every 7 days.
   - Before any build: change `com.yourname.lifeos` in `app.json`, set the app name/icon, and make sure `.env` values reach the build (EAS environment variables, since `.env` is git-ignored).
   - Later updates without rebuilding: EAS Update (free plan covers one user easily).
2. **Coach:** deploy `supabase/functions/coach` (dashboard editor or `npx supabase functions deploy coach`), user sets the `ANTHROPIC_API_KEY` secret themselves. Watch for a 401 "Invalid JWT" at the gateway with the new asymmetric signing keys; if so, turn off "Verify JWT" for the function and verify the user's token in code.
3. **Why layer, part 2**: the Why screen (TELOS) at the top of Goals, folding Sparks in; mission/problems/strategies into the coach summary; optional `telosRef` on goals; TELOS.md export. Add `telos` to `COLLECTIONS`/`Entities`.
4. **Interview** with an AI provider switch: Claude via an Edge Function, or a local model.
5. **Claude Code bridge**: TELOS.md export first, then an MCP server. See `programs/claude-code-bridge.md`.
6. Later: app icon in the new style, home-screen widget, HealthKit/Health Connect, local-model clustering of friction themes, hosting the website.

## Open questions for the user
- **Install:** Do you have a Mac? Are you willing to pay Apple's US$99/year for a lasting iPhone install? Do you have an Android phone to install on too?
- Design defaults taken in the build (change any): UI monochrome + ember, **app icon still evergreen** (matters now that the app gets a home-screen icon); evening mode at **18:00** (Settings: Off or 17–21:00). Want a new icon? Sunset-based evening instead of a set hour?
- Which local models are installed, and through what (Ollama, LM Studio, llama.cpp)? On which machine?
- Should journal and friction entries stay local-only, going only to local models, for privacy? (Friction currently syncs and is included in the coach summary sent to Claude.)
- Where should the Why screen live: inside the Goals tab (recommended) or its own tab?
- Coach: does the user have (or want) an Anthropic API key for the in-app coach, or stay with "Share to Claude app"?
