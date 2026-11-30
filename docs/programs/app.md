# Program: the LifeOS app (Expo)

_State as of 2026-11-30 (v0.1 + Why layer part 1 + redesign + email/password sign-in and schema grants + iPhone PWA and Android APK setup, commit `e0076f6`). Repo: github.com/albertc-droid/alc-lifeos._

## Stack
Expo SDK 58, React Native 0.88, Expo Router (file routes in `src/app`; tabs from `expo-router/js-tabs`), TypeScript, Zustand + AsyncStorage persistence, react-native-svg, expo-notifications, @supabase/supabase-js, **expo-font + @expo-google-fonts/newsreader + @expo-google-fonts/inter (per-weight imports), expo-glass-effect, expo-blur (installed, not yet used)**, expo-system-ui (standalone Android builds follow system dark mode), workbox-cli (dev; PWA service worker). Path alias `@/*` → `src/*`. Pure lib files import siblings with `.ts` extensions so Node can run the tests (`allowImportingTsExtensions`).

## Look
See `programs/design.md` (tokens in `src/tokens.ts`, hooks in `src/theme.ts`, `<Glass>`, `NavBar`, `Sheet`, UI kit). Components read tokens only.

## Screens
| Route | File | What it does |
|---|---|---|
| Today | `src/app/(tabs)/index.tsx` | **Morning:** spark callout (+ "Another"), big three, On deck (+ inline add, inbox suggestions, done today), habit pills with streaks, check-in (mood, energy, win, grateful, "Something bugged me"), wheel + biggest gaps + set-a-goal nudge. **Evening** (Settings hour → 04:00): tonight's question (→ win) + grateful, mood, friction, **tomorrow's big three** (tomorrow's journal), "Today's list" toggle |
| Tasks | `(tabs)/tasks.tsx` | Quick add, filters (Today / Next 14 days / Inbox / All open / Done), area chips, search |
| Goals | `(tabs)/goals.tsx` | Sparks toggle (add, edit on blur, remove), goal pages: why, target date, days left, steps, progress, linked open tasks, "+ Task", achieved/reopen, delete. `?area=<id>` opens the new-goal form with that area |
| Habits | `(tabs)/habits.tsx` | Add habit, 14-day editable grid (scrolled to today), streak, 30-day rate |
| Journal (tab) | `(tabs)/journal.tsx` | Sub line: writing streak (days with an entry or a written check-in, ending today or yesterday) + entry count. Write / Morning / Evening buttons (the one for the time of day is filled; a guide done today shows ✓ and reopens it), today's quote (Reflect on it / Another), Weekly review card (this week's numbers + "Open weekly review"), search, timeline grouped by day (Today / Yesterday / date; that day's check-in mood, win, grateful; entries newest first, tap to edit), "Show older" every 14 days. Wide: quote + weekly review in the side column |
| Entry | `src/app/entry.tsx` (stack page) | Params `id`, or `kind` (`free` / `morning` / `evening` / `quote`) + `date` (+ `quote`, `by`). Free: rotating prompt ("Another prompt", "No prompt") + body. Guides: intro, then **cards one question at a time** (`src/components/GuideCards.tsx`: "n of 4" + progress bar, serif question, hint, answer box, Back / Skip / Next, Finish on the last) ending in a **summary** of all answers as cards (tap one to edit that question); reopening a guide entry starts on the summary. The page's Done / Delete row shows on the summary only (the back arrow saves and leaves at any time). Quote: the quote + "What does this mean for you today?" + body. Saves as you type; a new entry is only stored once it has words, and one emptied out is removed on leaving. Done / Delete (two taps) |
| Weekly review | `src/app/review.tsx` (stack page, back button; was the Review tab) | Glass week switcher, 4 stats, friction log for the week, reflections, coach (Edge Function) + "Share to Claude app", wheel with now/target steppers. Opened from Journal and Today's "Rescore" |
| Capture | `src/app/capture.tsx` (sheet) | Task / Bugged me / Spark one-liners; parser preview; "More details" → task editor. Opened by the glass + button or ⌘/Ctrl+K |
| Task editor | `src/app/task.tsx` (sheet) | Title, due chips/date, area, priority, energy, goal, notes, delete; params `id` or `goalId`/`areaId`/`title` |
| Settings | `src/app/settings.tsx` | **Appearance (System/Light/Dark) + evening hour**, areas (rename, recolour, add, delete), daily reminder (native only; on web a note says reminders work in the Android app), sync sign-in (**email + password: Sign in / Create account**), JSON export (all `COLLECTIONS`) |

Shared UI: `src/components/ui.tsx` (T, Screen, Section, Divider, Callout, Toggle, Btn, GlassIconButton, ConfirmBtn (two-tap delete, since Alert doesn't work on web), Field, Chip, Segmented, Row, Check, Progress, Tag, AreaTag, Scale, TaskRow, RemoveX), `Glass.tsx`, `NavBar.tsx`, `Sheet.tsx`, `QuickAdd.tsx` (+ `useQuickPreview`), `Wheel.tsx` (+ `WheelLegend`, `compact`), `Gaps.tsx`.

## Data model (`src/lib/types.ts`)
Every record has `id`, `updatedAt` (ms) and `deleted?` (soft delete so removals sync).
- `areas`: name, color, score 1–10, target 1–10 (optional; missing = 8), order. Starter six have fixed ids (`area-health`, `area-work`, `area-growth`, `area-people`, `area-money`, `area-fun`).
- `tasks`: title, notes, areaId, goalId, due (YYYY-MM-DD), priority 1–3, energy, done, doneAt.
- `goals`: title, why, areaId, target, milestones[{id,title,done,doneAt}], status active/achieved.
- `habits`: name, areaId, log {date: 1}, order.
- `journal`: id = date; mood, energy (1–5), big3[3], win, grateful, notes.
- `reviews`: id = Monday date; wins, friction, focus, coach.
- **`entries`** (Journal tab): date, createdAt, kind (`free` / `morning` / `evening` / `quote`), prompt?, body?, answers? (`[{q, a}]`, question stored with the answer), quote? (`{text, by}`). Several a day; the daily check-in stays in `journal`. Not sent to the coach.
- `sparks`: text, category (from a trailing `#word`), createdAt.
- `friction`: text, date (YYYY-MM-DD), areaId (from a `#tag` matching an area), createdAt.
- Device settings (not synced, `store.settings`): reminders, sync cursors, `seeded`, **`appearance?`** ('system' default) and **`eveningFrom?`** (hour or null; missing = 18).

## Logic
- **`src/lib/journal.ts`** (pure, tested): `PROMPTS` + `pickPrompt(seed, offset)`, `GUIDES` (morning: good day / in my control / what might go wrong / who I want to be; evening: Seneca's review: did well / fell short / do differently / letting go), `QUOTES` (27 Stoic lines with sources) + `pickQuote(date, offset)`, `entryText`, `isEmptyEntry`, `checkInWritten`, `journalStreak`, `matchesQuery`, `groupDays`. **`src/lib/useJournalDay.ts`**: the day being written about (before 04:00 = yesterday) and which guide to suggest (04–12 morning, 17–04 evening, else free).
- `src/lib/quickAdd.ts`: `#tag` → area, `!1–3` → priority, today / tomorrow / weekday / next week / in N days / ISO date → due. Exports `matchArea`.
- `src/lib/why.ts`: `targetOf`, `biggestGaps`, `gapNeedingGoal`, `pickSpark`, `parseSpark`, `parseFriction`, `frictionInWeek`.
- **`src/lib/evening.ts`**: `isEveningHour(hour, from)` (from → 04:00; null = off), `EVENING_DEFAULT = 18`, `EVENING_QUESTION`. **`src/lib/clock.ts`**: shared current hour (one 30 s timer).
- `src/lib/stats.ts`, `src/lib/store.ts`, `src/lib/coach.ts`, `src/lib/sync.ts`, `src/lib/notifications.ts`: persist key `lifeos-v1`, sync iterates `COLLECTIONS`, coach via Edge Function. **`sync.ts` sign-in: `signIn(email, password)`, `createAccount(email, password)` (errors with a hint if Supabase still requires email confirmation), `signOut`**; both sign-ins reset the cursors for a full push + pull. Syncs on start, on foreground, 3 s after edits and, on web, on the browser's `online` event. **Pushes per collection:** a collection the server refuses with a check-constraint error (`23514`, i.e. its migration hasn't been run) is skipped, the push cursor isn't advanced (so it goes next time), and Settings shows which collection is waiting.
- **`src/lib/keyboard.ts`**: `useKeyboardOpen()` (native: Keyboard will/did show/hide; web: a focused input/textarea). NavBar hides on phones while it's true.
- **`src/lib/pwa.ts`**: `registerServiceWorker()` (called in `_layout.tsx`; web production builds only, never `__DEV__`/native), `setThemeColor(color)` (the root layout keeps `<meta name=theme-color>` on `t.ground`, so light/dark/evening tint the status bar).

## Server (`supabase/`)
`schema.sql` (`items` table, **explicit grants to `authenticated`, none to `anon`**, LWW trigger, RLS; constraint allows `areas, tasks, goals, habits, journal, reviews, telos, sparks, friction, entries`), `migrations/2026-11-30_why_layer.sql`, **`migrations/2026-11-30_grants.sql`**, **`migrations/2026-11-30b_journal_entries.sql`** (adds `entries`), `functions/coach/index.ts`. Supabase Auth: Email provider on, **Confirm email off**; turn off "Allow new users to sign up" after the user's account exists. The live project is in Singapore (ap-southeast-1); the URL and publishable key go in the git-ignored `.env`. `.env`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`.

## Run, verify, ship
- `git clone https://github.com/albertc-droid/alc-lifeos && cd alc-lifeos && npm install && npx expo start` (Expo Go on the phone, `w` for web).
- `npm run typecheck`, `npm test` (18 tests), `npm run build:web`.
- Click-through: serve `dist/` with a single-page fallback and drive it with Playwright + Chrome. Set the time with `page.clock.set_fixed_time(...)` (09:00 for morning, 20:00 for evening) and carry data between contexts with `storage_state`. Inactive tab screens stay mounted on web, so scope locators to visible elements and use **exact** role names (Today's "Mood: Low" vs the sheet's "Low"). Wait for the sheet's "Task" radio before typing into capture. The 2026-11-30 run: 31 checks (morning light, system dark, evening, next-morning carry-over of tomorrow's big three, desktop 1280 with ⌘K/Escape), 0 console errors.
- Web hosting: `vercel.json` (build `npm run build:web`, output `dist`, SPA rewrite **except `/_expo/`, `/assets/`, `/icons/`** (a missing app file must 404, not come back as index.html), `no-cache` on `sw.js` and `manifest.json`, immutable `/_expo/static/*`) / `public/_redirects` (Netlify).

## Install on phones (private: no stores, no Apple fee; see DECISIONS 2026-11-30)
**iPhone: home-screen web app (PWA).**
- Files: `public/index.html` (the HTML template Expo uses because `web.output` is `single`; `+html.tsx` only applies to static/server output): manifest link, `apple-touch-icon`, `apple-mobile-web-app-capable`, title, status-bar style **`default`** (the bar sits outside the page and takes `theme-color`; `black-translucent` would put white text on the light page), `viewport-fit=cover` (react-native-safe-area-context reads `env(safe-area-inset-*)` on web), body background per `prefers-color-scheme` before JS loads. `public/manifest.json` (standalone, portrait, icons 192/512 + maskable 512). `public/icons/` (from `scripts/make-icons.py`).
- **One web bundle:** `app.json` sets the expo-router plugin's `asyncRoutes: false`. SDK 58 splits web routes into lazy chunks by default; with the service worker's `skipWaiting` + `cleanupOutdatedCaches`, a page still running the old version lost its old chunks when an update landed, so opening a not-yet-loaded route (Write, an entry, the weekly review) fetched a deleted chunk, got index.html back and crashed to a blank screen (seen on the iPhone 2026-11-30; reproduced and fixed). Route chunks were only ~30 KB in total.
- **Root `ErrorBoundary`** in `src/app/_layout.tsx`: "Something went wrong. Your data is safe." + Reload (a full reload on web, which also picks up the newest version; `retry()` on native).
- Service worker: `npm run build:web` = `expo export --platform web && workbox generateSW workbox-config.js` → `dist/sw.js`. Precaches every html/js/ttf/png/ico/json file (`globIgnores` overridden, because Expo puts the fonts under `dist/assets/node_modules/` and Workbox skips `node_modules` by default), `navigateFallback: /index.html`, `skipWaiting` + `clientsClaim`. `src/lib/pwa.ts` registers it after `load`, calls `registration.update()` whenever the app returns to the foreground, and when a new worker takes over reloads right away if the app is hidden, else on the next return (never under the user's fingers).
- Deploy: Vercel project from the repo (preset "Other"), env vars `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY` (inlined at build time, like `.env`). Safari → Share → Add to Home Screen. The home-screen app has its own storage: sign in again there. Home-screen apps are exempt from Safari's 7-day storage cap.
- Gaps: CSS glass, not native Liquid Glass; no daily reminder (needs Web Push); no iOS splash images (launch shows the plain ground colour).
- Verify locally: serve `dist/` with an SPA fallback on `localhost` (service workers need a secure context; localhost counts), Playwright with `serviceWorkers: 'allow'`, reload once so the page is controlled, then `context.setOffline(true)` and reload / deep-link. `document.fonts.check()` returns true for unknown fonts, so check `document.fonts` entries with `status === 'loaded'` instead. Update test: change `dist/index.html`, rerun `workbox generateSW`, fire `visibilitychange`. **Mid-session update test:** build A and B (change a string in a route), serve A, reload so the worker controls the page, swap the served folder to B, fire `visibilitychange`, wait, then navigate to another route: it must render (it went blank before the one-bundle fix).

**Android: APK built by GitHub Actions** (`.github/workflows/android-apk.yml`; no Expo account needed).
- `app.json`: `android.package` and `ios.bundleIdentifier` = **`com.albertcdroid.lifeos`**; adaptive icon on ink `#1F1E1C`; notification colour ember `#C2492A`.
- The workflow: `npm ci` → sets `android.versionCode` to the run number (so each build installs over the last) → `npx expo prebuild --platform android` → `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a` (Node 22, JDK 17, Gradle 9.4 from the template) → uploads `LifeOS.apk` to the run (7 days) and, except on pull requests, publishes a GitHub Release `apk-<run>` marked latest.
- When it runs: every push to `main` that changes more than `docs/**` / `*.md`; pull requests (test build, not published; offline-only if the secrets are missing); the **Run workflow** button on the Actions tab.
- Needs repository secrets `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (Settings → Secrets and variables → Actions). A publishing run without them stops at the first step with a message saying so.
- Signing: the standard React Native debug key that `expo prebuild` copies into `android/app/debug.keystore`. Same key every build, so updates install over the old app; the trade-off is in DECISIONS.
- Phone link to the newest build: `https://github.com/albertc-droid/alc-lifeos/releases/latest/download/LifeOS.apk`. Install: open that link on the phone (Android may route an app from an unverified developer through its slower "advanced" install flow, part of the developer verification enforced in Indonesia since 30 Sep 2026), or `adb install -r LifeOS.apk` from the PC.
- Claude Code cloud sessions can't read Actions logs or set secrets (the proxy blocks `/actions` paths), and can't build Android locally (Google's SDK download host is blocked). They see the build result as a check on the pull request (`subscribe_pr_activity`; annotations via `repos/…/check-runs/{id}/annotations`). First green run: 2026-11-30, 14 min.
- EAS still works as an alternative (`eas.json`: every profile names its EAS environment; `preview` = internal APK; `EXPO_PUBLIC_` values via `eas env:set --environment preview --visibility plaintext`). Not used for now.
- Check config without a build: `npx expo prebuild --platform android --no-install`, then delete `android/` and undo the `package.json` script changes prebuild makes.

**Icons:** `python3 scripts/make-icons.py` (Pillow, after `npm install`, uses the bundled Newsreader 500) redraws `assets/icon.png`, `assets/favicon.png`, the three `assets/android-icon-*.png` and `public/icons/*`. Mark: ink square, paper-coloured serif "L", ember full stop.

## Known limits
- Dates are typed as text or picked from chips; no native date picker yet.
- No undo after delete (two-tap confirm or ×).
- Sync is last-writer-wins per record.
- Checked on an iPhone in Expo Go (2026-11-30, all good). The PWA and the APK are built and checked in the cloud sandbox only; not yet on a phone (see STATUS Next 1). Android glass is a near-solid surface (see design.md).
- Keyboard: `Screen` (ui.tsx) wraps its ScrollView in a `KeyboardAvoidingView` (`padding` on Android, where edge-to-edge means the window never resizes for the keyboard) and sets `automaticallyAdjustKeyboardInsets` (iOS); `Sheet` uses `padding` on both. Seen on a real Android phone 2026-11-30: without it the capture sheet sat behind the keyboard.
- Journal v1: no photos, no bookmarks, no lock screen; the coach doesn't read entries.
- Daily reminder only in native builds (Android APK, Expo Go), not in the web / iPhone home-screen app.
- Long single-line inline fields (e.g. a spark with a long #tag) clip at the right edge instead of wrapping.
