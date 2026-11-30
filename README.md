# Buddy: a LifeOS

Your personal operating system for growth, tasks, goals and work. One codebase, three apps: **website, iPhone, Android** (Expo SDK 58 + Expo Router).

| Screen | What it does |
|---|---|
| **Today** | Big three, tasks due today, one-tap habits, spark of the day, mood/energy check-in, "Something bugged me" friction log, wheel of life with your biggest gaps |
| **Tasks** | Natural-language quick add, Today / Next 14 days / Inbox / All / Done, area filter, search, full editor |
| **Goals** | Sparks (what lights you up), 12-week goals with a "why", milestones, progress, linked tasks |
| **Habits** | 14-day grid you can edit, streaks, 30-day consistency |
| **Journal** | Free writing with prompts, Stoic morning and evening guides, a daily Stoic quote, your streak and a searchable timeline. The weekly review (stats, friction log, reflection, AI coach, wheel of life) opens from here |
| **Buddy** | The mascot as an AI assistant: tap Buddy (above the + on phones, in the desktop sidebar) to chat. Knows your tasks, goals, habits, check-ins, weekly review and journal patterns; suggests changes as cards you confirm. Claude (through your own Supabase Edge Function) or a local model |
| **Settings** | Life areas, daily reminder, cross-device sync, Buddy's AI (Claude or local), JSON export |

**Quick add syntax:** `Book dentist fri #health !1`
- `#tag` puts the task in a life area (matches the start of any word: `#rel` → Relationships)
- `!1` / `!2` / `!3` sets priority (1 = high)
- `today`, `tomorrow`, `mon`…`sun`, `next week`, `in 3 days` and `2026-12-24` set the due date

Everything works offline and is saved on the device. Sync is optional.

---

## 1. Run it (5 minutes)

Needs [Node.js 20+](https://nodejs.org).

```bash
cd lifeos
npm install
npx expo start
```

- **Phone:** install **Expo Go** from the App Store or Play Store and scan the QR code.
- **Browser:** press `w`.

## 2. Turn on sync (phone ⇄ web), ~10 minutes

1. Create a free project at [supabase.com](https://supabase.com).
2. **SQL Editor** → paste `supabase/schema.sql` → **Run** (confirm the "destructive operations" warning; it's the `drop … if exists` lines). This creates one `items` table with row-level security, so each account only sees its own data, and grants signed-in users access (new Supabase projects no longer do that automatically). (Ran an older `schema.sql` already? Run the files in `supabase/migrations/` in name order instead.)
3. **Authentication → Sign In / Providers:** keep **Email** enabled and turn **off** "Confirm email", then **Save**. LifeOS signs in with email + password, so no email is ever sent (free projects can't edit Supabase's auth emails without custom SMTP).
4. Copy `.env.example` to `.env` and fill in the URL and **Publishable key** from **Project Settings → API Keys**.
5. Restart `npx expo start`, then **Settings → Create account** on the first device and **Sign in** on the others.
6. Once your account exists, turn **off** "Allow new users to sign up" in the same Supabase screen so nobody else can make an account on your project.

How sync works: there's one row per record. When two devices edit the same record, the newer edit wins. A server-side trigger makes sure an older edit never overwrites a newer one. The app syncs on launch, when you return to it, and 3 seconds after each change.

## 3. Turn on Buddy and the AI coach (optional)

Buddy (the in-app assistant) and the weekly coach run on Claude through one Supabase Edge Function, `buddy`, so your Anthropic API key never ships inside the app. Deploy it with **Verify JWT off** (the function checks the caller's login itself):

```bash
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase functions deploy buddy --no-verify-jwt
```

Or use a model on your own computer instead: **Settings → Buddy → Local model** (Ollama or LM Studio, OpenAI-compatible `/v1` address). For the website to reach Ollama, start it with your site's address allowed, e.g. `OLLAMA_ORIGINS="https://your-site.vercel.app" ollama serve`; in LM Studio turn on **Enable CORS**.

No API key? **Journal → Open weekly review → Share to Claude app** sends your week summary, with the coaching prompt, to the Claude app on your phone.

## 4. Ship it

**Website + iPhone (home-screen web app):** `npm run build:web` creates `dist/` with a service worker, so the site opens offline. Deploy to Vercel (`vercel.json` included; add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` as environment variables) or Netlify (`public/_redirects`). On the iPhone: open the site in Safari → Share → **Add to Home Screen**, then sign in inside the installed app. (No daily reminder there yet.)

**Android (APK, no store):** GitHub builds it for you (`.github/workflows/android-apk.yml`) every time app code lands on `main`. Add the repository secrets `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` once (Settings → Secrets and variables → Actions), then download the newest build on the phone from **Releases** (`/releases/latest/download/LifeOS.apk`) or run `adb install -r LifeOS.apk` from a PC. EAS (`eas build --profile preview --platform android`) works too.

Using this as your own app? Change `com.albertcdroid.lifeos` in `app.json` first. A native iPhone build needs an Apple Developer account ($99/yr): `eas build --profile production --platform ios`.

Icons: `python3 scripts/make-icons.py` redraws every app, Android and web icon.

## Project map

```
src/app/              screens (Expo Router: each file is a route)
  (tabs)/index.tsx    Today
  (tabs)/tasks.tsx    Tasks
  (tabs)/goals.tsx    Goals
  (tabs)/habits.tsx   Habits
  (tabs)/journal.tsx  Journal: quote, guides, timeline
  entry.tsx           Write / edit a journal entry
  review.tsx          Weekly review + coach
  buddy.tsx           Buddy chat (sheet on phones, panel on desktop)
  task.tsx            Task editor (modal)
  settings.tsx        Areas, reminders, sync, backup
src/lib/
  store.ts            Zustand store, saved to AsyncStorage (works on web too)
  quickAdd.ts         natural-language parser
  stats.ts            streaks, rates, weekly stats
  sync.ts             Supabase push/pull, email + password sign-in
  coach.ts            week summary + coach call
  buddy.ts            Buddy's personality, tools, LifeOS snapshot (pure, tested)
  buddyChat.ts        send / retry / do a confirmed suggestion; buddyStore.ts: chat + settings (device only)
  ai.ts               Claude via the Edge Function, or a local model
  why.ts              target scores, biggest gaps, sparks, friction log
  journal.ts          prompts, Stoic guides and quotes, streak, timeline
  notifications.ts    daily check-in reminder
  pwa.ts              service worker + theme-color for the home-screen web app
src/components/       UI kit, QuickAdd, Wheel (react-native-svg), Gaps, Buddy (face, cards, button)
public/               index.html template, PWA manifest, icons
scripts/make-icons.py draws all icons
supabase/             schema.sql, migrations/, functions/buddy (Claude for Buddy + coach)
tests/                unit tests (npm test)
```

Checks: `npm run typecheck` · `npm test` · `npm run build:web`

## Roadmap (suggested next builds)

1. **Home-screen widgets:** "today's big three" plus a habit tick, via `expo-widgets` / a config plugin.
2. **Auto-logging:** steps and sleep from Apple HealthKit / Android Health Connect turned into auto-ticked habits.
3. **Capture anywhere:** share-sheet "Add to LifeOS", a Telegram/WhatsApp bot that writes to the `items` table, and voice input.
4. **LifeOS MCP server:** expose `items` to Claude so you can say "move everything overdue to Saturday" from any chat.
5. **Calendar:** read Google Calendar and time-block the big three.
6. **Seasons:** 12-week cycles with a quarterly retro and an area-score trend chart.
