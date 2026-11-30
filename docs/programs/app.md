# Program: the LifeOS app (Expo)

_State as of 2026-11-30 (v0.1 + Why layer part 1 + redesign + email/password sign-in and schema grants). Repo: github.com/albertc-droid/alc-lifeos._

## Stack
Expo SDK 58, React Native 0.88, Expo Router (file routes in `src/app`; tabs from `expo-router/js-tabs`), TypeScript, Zustand + AsyncStorage persistence, react-native-svg, expo-notifications, @supabase/supabase-js, **expo-font + @expo-google-fonts/newsreader + @expo-google-fonts/inter (per-weight imports), expo-glass-effect, expo-blur (installed, not yet used)**. Path alias `@/*` → `src/*`. Pure lib files import siblings with `.ts` extensions so Node can run the tests (`allowImportingTsExtensions`).

## Look
See `programs/design.md` (tokens in `src/tokens.ts`, hooks in `src/theme.ts`, `<Glass>`, `NavBar`, `Sheet`, UI kit). Components read tokens only.

## Screens
| Route | File | What it does |
|---|---|---|
| Today | `src/app/(tabs)/index.tsx` | **Morning:** spark callout (+ "Another"), big three, On deck (+ inline add, inbox suggestions, done today), habit pills with streaks, check-in (mood, energy, win, grateful, "Something bugged me"), wheel + biggest gaps + set-a-goal nudge. **Evening** (Settings hour → 04:00): tonight's question (→ win) + grateful, mood, friction, **tomorrow's big three** (tomorrow's journal), "Today's list" toggle |
| Tasks | `(tabs)/tasks.tsx` | Quick add, filters (Today / Next 14 days / Inbox / All open / Done), area chips, search |
| Goals | `(tabs)/goals.tsx` | Sparks toggle (add, edit on blur, remove), goal pages: why, target date, days left, steps, progress, linked open tasks, "+ Task", achieved/reopen, delete. `?area=<id>` opens the new-goal form with that area |
| Habits | `(tabs)/habits.tsx` | Add habit, 14-day editable grid (scrolled to today), streak, 30-day rate |
| Review | `(tabs)/review.tsx` | Glass week switcher, 4 stats, friction log for the week, reflections, coach (Edge Function) + "Share to Claude app", wheel with now/target steppers, recent journal |
| Capture | `src/app/capture.tsx` (sheet) | Task / Bugged me / Spark one-liners; parser preview; "More details" → task editor. Opened by the glass + button or ⌘/Ctrl+K |
| Task editor | `src/app/task.tsx` (sheet) | Title, due chips/date, area, priority, energy, goal, notes, delete; params `id` or `goalId`/`areaId`/`title` |
| Settings | `src/app/settings.tsx` | **Appearance (System/Light/Dark) + evening hour**, areas (rename, recolour, add, delete), daily reminder, sync sign-in (**email + password: Sign in / Create account**), JSON export (all `COLLECTIONS`) |

Shared UI: `src/components/ui.tsx` (T, Screen, Section, Divider, Callout, Toggle, Btn, GlassIconButton, ConfirmBtn (two-tap delete, since Alert doesn't work on web), Field, Chip, Segmented, Row, Check, Progress, Tag, AreaTag, Scale, TaskRow, RemoveX), `Glass.tsx`, `NavBar.tsx`, `Sheet.tsx`, `QuickAdd.tsx` (+ `useQuickPreview`), `Wheel.tsx` (+ `WheelLegend`, `compact`), `Gaps.tsx`.

## Data model (`src/lib/types.ts`)
Every record has `id`, `updatedAt` (ms) and `deleted?` (soft delete so removals sync).
- `areas`: name, color, score 1–10, target 1–10 (optional; missing = 8), order. Starter six have fixed ids (`area-health`, `area-work`, `area-growth`, `area-people`, `area-money`, `area-fun`).
- `tasks`: title, notes, areaId, goalId, due (YYYY-MM-DD), priority 1–3, energy, done, doneAt.
- `goals`: title, why, areaId, target, milestones[{id,title,done,doneAt}], status active/achieved.
- `habits`: name, areaId, log {date: 1}, order.
- `journal`: id = date; mood, energy (1–5), big3[3], win, grateful, notes.
- `reviews`: id = Monday date; wins, friction, focus, coach.
- `sparks`: text, category (from a trailing `#word`), createdAt.
- `friction`: text, date (YYYY-MM-DD), areaId (from a `#tag` matching an area), createdAt.
- Device settings (not synced, `store.settings`): reminders, sync cursors, `seeded`, **`appearance?`** ('system' default) and **`eveningFrom?`** (hour or null; missing = 18).

## Logic
- `src/lib/quickAdd.ts`: `#tag` → area, `!1–3` → priority, today / tomorrow / weekday / next week / in N days / ISO date → due. Exports `matchArea`.
- `src/lib/why.ts`: `targetOf`, `biggestGaps`, `gapNeedingGoal`, `pickSpark`, `parseSpark`, `parseFriction`, `frictionInWeek`.
- **`src/lib/evening.ts`**: `isEveningHour(hour, from)` (from → 04:00; null = off), `EVENING_DEFAULT = 18`, `EVENING_QUESTION`. **`src/lib/clock.ts`**: shared current hour (one 30 s timer).
- `src/lib/stats.ts`, `src/lib/store.ts`, `src/lib/coach.ts`, `src/lib/sync.ts`, `src/lib/notifications.ts`: persist key `lifeos-v1`, sync iterates `COLLECTIONS`, coach via Edge Function. **`sync.ts` sign-in: `signIn(email, password)`, `createAccount(email, password)` (errors with a hint if Supabase still requires email confirmation), `signOut`**; both sign-ins reset the cursors for a full push + pull.

## Server (`supabase/`)
`schema.sql` (`items` table, **explicit grants to `authenticated`, none to `anon`**, LWW trigger, RLS; constraint allows `areas, tasks, goals, habits, journal, reviews, telos, sparks, friction`), `migrations/2026-11-30_why_layer.sql`, **`migrations/2026-11-30_grants.sql`**, `functions/coach/index.ts`. Supabase Auth: Email provider on, **Confirm email off**; turn off "Allow new users to sign up" after the user's account exists. The live project is in Singapore (ap-southeast-1); the URL and publishable key go in the git-ignored `.env`. `.env`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`.

## Run, verify, ship
- `git clone https://github.com/albertc-droid/alc-lifeos && cd alc-lifeos && npm install && npx expo start` (Expo Go on the phone, `w` for web).
- `npm run typecheck`, `npm test` (14 tests), `npm run build:web`.
- Click-through: serve `dist/` with a single-page fallback and drive it with Playwright + Chrome. Set the time with `page.clock.set_fixed_time(...)` (09:00 for morning, 20:00 for evening) and carry data between contexts with `storage_state`. Inactive tab screens stay mounted on web, so scope locators to visible elements and use **exact** role names (Today's "Mood: Low" vs the sheet's "Low"). Wait for the sheet's "Task" radio before typing into capture. The 2026-11-30 run: 31 checks (morning light, system dark, evening, next-morning carry-over of tomorrow's big three, desktop 1280 with ⌘K/Escape), 0 console errors.
- Web hosting: `vercel.json` / `public/_redirects`.
- Phones: `eas.json` profiles. Change `com.yourname.lifeos` in `app.json` first. Private install only (no store listing); options and constraints (Apple US$99/yr without a Mac, Android developer verification in Indonesia) are in STATUS Next 1.

## Known limits
- Dates are typed as text or picked from chips; no native date picker yet.
- No undo after delete (two-tap confirm or ×).
- Sync is last-writer-wins per record.
- Checked on an iPhone in Expo Go (2026-11-30, all good). Runs only through Expo Go + the PC dev server until a standalone build is made (see STATUS Next 1). Android glass is a near-solid surface (see design.md).
- Long single-line inline fields (e.g. a spark with a long #tag) clip at the right edge instead of wrapping.
