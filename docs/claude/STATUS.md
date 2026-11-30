# Status

_Last updated: 2026-11-30 (fourth chat: Supabase backend set up, sign-in switched to email + password)_

## Where things stand
**Code: [albertc-droid/alc-lifeos](https://github.com/albertc-droid/alc-lifeos) (public, branch `main`). This STATUS describes the commit "Backend: email + password sign-in, explicit schema grants" (applied and pushed from the user's PC as a patch, because this chat had no push access).**

- v0.1 (commit `6fc9381`): Today, Tasks, Goals, Habits, Weekly review + coach, Settings, task editor, quick-add parser, local storage, Supabase sync code, coach Edge Function, daily reminder. Details in `programs/app.md`.
- Why layer part 1 (commit `a4c4221`): target scores, Sparks, friction log, fed into the coach. See `programs/why-layer.md`.
- Redesign (commit `f9f9668`): Notion × Stoic look with Liquid Glass controls, evening mode, quick-capture sheet. See `programs/design.md`.
- **Backend live (2026-11-30):** Supabase project "LifeOS", free tier, Singapore. `items` table created with grants (`authenticated` only), RLS policy "own rows" and the `items_lww` trigger (all checked with a query). Auth: Email provider on, **Confirm email off**. Sign-ups still **on** until the user creates their account.
- **Two Supabase platform changes found and handled:** (1) new projects no longer auto-grant new public tables to the API roles, so `schema.sql` now grants explicitly (+ migration `2026-11-30_grants.sql`); (2) new free projects can't edit auth email templates without custom SMTP, so the 6-digit email code was replaced with **email + password** sign-in (Settings → Sign in / Create account).
- Verified 2026-11-30 (in the cloud sandbox, which can't reach the Supabase project): typecheck clean, 14/14 tests, web export builds. **Not yet verified: a real sign-in and sync against the live project.**
- **Not done yet:** running in Expo Go on a phone; coach Edge Function deploy + `ANTHROPIC_API_KEY` secret; EAS builds; hosting the website.

## Next, in order
1. **Finish the backend on the user's PC + phone:** apply the patch (`git am`), push, write `.env`, `npx expo start`, scan in Expo Go, **Settings → Create account**, check rows appear in Supabase → Table Editor → `items`. Then turn **off** "Allow new users to sign up".
2. **Phone check in Expo Go** (same session): Liquid Glass tab bar and sheets on iOS 26+, fonts, evening mode, keyboard over sheets; on Android decide blur vs solid.
3. **Coach:** deploy `supabase/functions/coach` (dashboard editor or `npx supabase functions deploy coach`), user sets the `ANTHROPIC_API_KEY` secret themselves. Watch for a 401 "Invalid JWT" at the gateway with the new asymmetric signing keys; if so, turn off "Verify JWT" for the function and verify the user's token in code.
4. **Why layer, part 2**: the Why screen (TELOS) at the top of Goals, folding Sparks in; mission/problems/strategies into the coach summary; optional `telosRef` on goals; TELOS.md export. Add `telos` to `COLLECTIONS`/`Entities`.
5. **Interview** with an AI provider switch: Claude via an Edge Function, or a local model.
6. **Claude Code bridge**: TELOS.md export first, then an MCP server. See `programs/claude-code-bridge.md`.
7. Later: app icon in the new style, home-screen widget, HealthKit/Health Connect, EAS builds, local-model clustering of friction themes.

## Open questions for the user
- Design defaults taken in the build (change any): UI monochrome + ember, **app icon still evergreen**; evening mode at **18:00** (Settings: Off or 17–21:00). Want a new icon? Sunset-based evening instead of a set hour?
- Which local models are installed, and through what (Ollama, LM Studio, llama.cpp)? On which machine?
- Should journal and friction entries stay local-only, going only to local models, for privacy? (Friction currently syncs and is included in the coach summary sent to Claude.)
- Where should the Why screen live: inside the Goals tab (recommended) or its own tab?
- Coach: does the user have (or want) an Anthropic API key for the in-app coach, or stay with "Share to Claude app"?
