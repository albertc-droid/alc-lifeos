# LifeOS — start here

LifeOS is a personal life operating system: tasks, goals, habits, journal and a weekly review with an AI coach. It is **one Expo (React Native) codebase** that runs as a website and as iPhone and Android apps. A planned bridge lets Claude Code and local models use the same data.

## How to talk to the user (read first)
The user is **not an engineer and not fluent in code**. In every reply:
- Use plain, everyday words. When a technical term can't be avoided, explain it in a few words the first time (e.g. "a secret: a hidden setting GitHub keeps for the build").
- Do the technical work yourself wherever a tool allows it. Only hand over what truly needs the user (their accounts, passwords, phones, approvals), and say why.
- Guide those steps **one at a time, numbered**: which website or app, exactly what to click or type (button names in **bold**), what to copy from where, and what they should see when it worked. Give a command only when there's no click-through way, in its own copy-paste block, and say where to type it.
- Say what to do if a step looks different or fails ("send me a screenshot" is fine).
- Lead with the outcome ("your app is ready to install"), not the mechanics. Keep code, file names and commit hashes out of the main message unless the user needs them.

## Reading order for every chat
1. This file.
2. `claude/STATUS.md`: what exists, what's next, open questions. (`claude/STATUS-ARCHIVE.md` is the full history: search it when needed, don't read it through.)
3. The `programs/` doc for whatever the task touches:
   - `programs/app.md`: the Expo app (screens, data model, sync, coach, how to run, verify and ship).
   - `programs/design.md`: the look (Notion × Stoic × Liquid Glass, same on iOS, Android and desktop): tokens, glass, nav, sheets, UI kit. **Any UI work follows it.**
   - `programs/why-layer.md`: Why layer (target scores, sparks, friction log done; Why screen, interview next).
   - `programs/claude-code-bridge.md`: connecting LifeOS data to Claude Code and local models.
4. `claude/DECISIONS.md` when a choice is being revisited.

The docs are the source of truth. If memory notes disagree with them, the docs win.

## Where the docs live
The same docs exist in two places, kept identical:
- the claude.ai **Project "LifeOS"** (`claude/…`, `programs/…`), read by chats in the Project;
- the repo, under **`docs/claude/…` and `docs/programs/…`**, read by any Claude Code session in the repo (the root `CLAUDE.md` points here), so nothing needs attaching by hand.

## Where the code is
**GitHub: [albertc-droid/alc-lifeos](https://github.com/albertc-droid/alc-lifeos)** (public, branch `main`). A chat that changes code clones it (attach the repo to the session with push access; no zip needed), commits on the session's working branch, pushes it, then **opens a pull request into `main` and merges it straight away** (user's standing rule, 2026-11-30; merge commit, not squash, so the commit hashes STATUS names stay valid). STATUS names the commit it describes. The repo is public: never commit `.env`, API keys or exported personal data, and keep personal details out of the docs.

## Working rules
- **Every update gets a version number** (user's rule, 2026-11-30): bump `expo.version` in `app.json` (middle number for features, last number for fixes and small changes), add an entry at the top of `CHANGELOG.md` (version, date, plain-words summary for the user), and set the one-line "what's new" in `src/lib/release.ts` (shown in the "Buddy was updated" note; a test checks its version). The app shows it in Settings and the desktop sidebar; `npm test` fails if `app.json` and the newest CHANGELOG entry disagree. Docs-only changes don't need a bump. Tell the user the new version number when an update ships.
- **A Buddy fix covers every AI route** (user's rule, 2026-12-17: "Next time if we do a fix for either the local model or free routes, apply to all so that we don't have to do the same thing twice"): a fix found on one route (local model, Groq, Cloudflare, OpenRouter, Claude) is built so it works whichever one answers, best in the app (`buddyChat.ts`, `parseAction`) rather than one function or one brain. If a route truly can't take it, say which and why in the PR and STATUS.
- **Stay with the checks until they finish** (user's rule, 2026-12-18: "can you check periodically on them? this is wasting time"): never end a turn while GitHub checks (Android build, iPhone build, `sim`) are running or queued; nothing wakes the session when they finish. Stay in the turn and look every 1 to 2 minutes (`sleep 60` to `120` in Bash, then `gh api repos/albertc-droid/alc-lifeos/commits/<sha>/check-runs`) until they finish, then merge if all are green, or fix (or re-run a missing-runner or cancelled job once) and keep watching. Same after the merge for the main builds. In Duet, an hourly check also nudges any thread left idle waiting on checks.
- **Buttery smooth UI** (user's standing wish, 2026-12-01): every element should feel buttery smooth (motion, not jumps; soft springs; instant press feedback; haptic ticks on phones). Details and how in `programs/design.md` → Direction.
- **Never merge before the simulator checks finish** (user's rule, 2026-12-02): a PR that touches app code is merged only when **every** check on its latest commit has finished green: the Android build, the iPhone build **and the iPhone simulator check (`sim`)**, not just the builds. A check still running or queued means wait (see the next rule); a failed `sim` means the app crashes on a phone, so fix it first. Docs-only PRs have no such checks. Why: 1.22.0 was merged on green builds while `sim` was still running; it had caught a crash at launch that then broke the user's iPhone.
- Verify before calling anything done: `npm run typecheck`, `npm test`, `npm run build:web`, plus a click-through of the web build at phone size (390×844) in light, dark and evening mode, and at desktop width (1280). Inactive tab screens stay mounted on web, so scope click-through locators to the visible screen and use exact role names (details in `programs/app.md`).
- Expo SDK 58: check the current Expo docs (docs.expo.dev, `.md` URLs) before using an Expo API. Install packages with `npx expo install` (`EXPO_OFFLINE=1` when the version server is unreachable).
- Every synced record type must be in `COLLECTIONS` (src/lib/types.ts) **and** in the `collection` check constraint in `supabase/schema.sql`. A new type needs a file in `supabase/migrations/`.
- Keep API keys out of the app. AI calls to Claude go through a Supabase Edge Function. Local models are called directly from the device.
- UI uses the tokens and kit in `programs/design.md`; screen-reader state uses `aria-*` props (React Native Web ignores `accessibilityState`).

## Handoff (do this before ending any chat that changed code, the server, a decision or the plan)
1. Update `claude/STATUS.md`: what was done (with date), what's next in order, open questions. **Keep it under about 15 KB**: move the oldest release to `claude/STATUS-ARCHIVE.md` (its last section says how).
2. Update the `programs/` doc(s) for every area touched (files, data model, behaviour).
3. Append any new decision to `claude/DECISIONS.md` (date, decision, why).
4. **Write the changed docs to both places**: the Project and the repo's `docs/` (same content).
5. If code or docs changed, commit, push the branch, **open a PR into `main` and merge it** (no need to ask) **once all its checks have finished green, the iPhone simulator check included** (Working rules), and note in STATUS which commit and version it describes. App changes also bump the version and CHANGELOG (Working rules). After the merge, log the release (merge commit, version, Android build) in STATUS with a docs-only PR, and merge that too.
6. Tell the user what the next chat should be and what to attach.
