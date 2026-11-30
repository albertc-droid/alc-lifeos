# Status

_Last updated: 2026-11-30 (third chat: redesign build, docs moved into the repo)_

## Where things stand
**Code: [albertc-droid/alc-lifeos](https://github.com/albertc-droid/alc-lifeos) (public, branch `main`). The app code is at commit `f9f9668` (redesign), pushed 2026-11-30. The next commit adds these docs under `docs/` and a root `CLAUDE.md`; no app code changed.**

- v0.1 (commit `6fc9381`): Today, Tasks, Goals, Habits, Weekly review + coach, Settings, task editor, quick-add parser, local storage, Supabase sync code, coach Edge Function, daily reminder. Details in `programs/app.md`.
- Why layer part 1 (commit `a4c4221`): target scores, Sparks, friction log, fed into the coach. See `programs/why-layer.md`.
- **Redesign built (2026-11-30, commit `f9f9668`):** Notion × Stoic look with Liquid Glass controls. Tokens + bundled Newsreader/Inter, `<Glass>` (iOS 26 GlassView / web backdrop blur / solid on Android), floating glass tab bar + capture button on phones, glass sidebar ≥ 900 px, quick-capture sheet (task / bugged me / spark, ⌘K), task editor as a glass sheet, **evening mode** (default 18:00–04:00: dark, tonight's question, tomorrow's big three), Settings → Appearance + evening hour, every screen restyled. Also fixed: screen-reader state on the web (`aria-*` instead of `accessibilityState`), named icon buttons. See `programs/design.md`.
- Verified 2026-11-30: typecheck clean, 14/14 tests, web export builds, Playwright click-through 31/31 (390×844 light, system dark, evening, next-morning carry-over, 1280 desktop with ⌘K/Escape), 0 console errors, data persists across reload.
- **Docs now live in the repo too** (`docs/claude/`, `docs/programs/`), mirrored with the Project; root `CLAUDE.md` points Claude Code at them.
- **Not done yet:** running in Expo Go on a phone (iOS glass and Android look unverified on device), Supabase project setup, deploying the coach function, EAS builds, hosting the website.

## Next, in order
1. **Run it on the user's phone in Expo Go** (iPhone and, if available, Android). Check: Liquid Glass tab bar and sheets on iOS 26+, fonts, evening mode, keyboard over sheets. On Android decide whether to wire real blur (`BlurTargetView` + `blurTarget`, see design.md) or keep the solid surface. Needs the user's computer and phone.
2. **Why layer, part 2**: the Why screen (TELOS) as a collapsible "Why" section at the top of Goals, folding the Sparks toggle into it; mission/problems/strategies into the coach summary; optional `telosRef` on goals; TELOS.md export. Add `telos` to `COLLECTIONS`/`Entities`. Build it in the new UI kit (Section, Toggle, Callout, Field `bare`).
3. **Interview** with an AI provider switch: Claude via an Edge Function, or a local model.
4. **Claude Code bridge**: TELOS.md export first, then an MCP server. See `programs/claude-code-bridge.md`.
5. Later: Supabase sync live, app icon in the new style, home-screen widget, HealthKit/Health Connect, EAS builds, local-model clustering of friction themes.

## Open questions for the user
- Design defaults taken in the build (change any): UI monochrome + ember, **app icon still evergreen**; evening mode at **18:00** (Settings: Off or 17–21:00). Want a new icon? Sunset-based evening instead of a set hour?
- Which local models are installed, and through what (Ollama, LM Studio, llama.cpp)? On which machine?
- Should journal and friction entries stay local-only, going only to local models, for privacy? (Friction currently syncs and is included in the coach summary sent to Claude.)
- Where should the Why screen live: inside the Goals tab (recommended) or its own tab?
