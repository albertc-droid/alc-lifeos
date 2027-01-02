# Program: Claude Code + local models bridge

## Buddy inside Claude (v1.84.0): built, replaces Option B below
A custom connector in Claude (web, desktop, phone) that works on the user's real Buddy. Claude offered it on 2027-01-02; user: "Build read and write".
- **Logic:** `src/lib/connector.ts`, pure and tested (`tests/connector.test.ts`): each tool takes a `Book` (the records, today, now) and gives an answer or the records to write. It reuses the app's own rules: `tidyRepeats` (a finished round brings the very record every phone would make), `countMove`, `repeatFrom`, `parseNoteLine`.
- **Server:** Edge Function `mcp` (Verify JWT off; it checks the login itself). Official MCP library + `@supabase/server`. It uses **no service key**: every call runs as the user, under the database rules. A write only lands if the record is still the version that was read (`updated_at` must match), else it is worked out again, up to 3 times. Deploy from the repo root so `src/lib` is packed with it: `supabase functions deploy mcp --use-api --no-verify-jwt`.
- **Tools:** read: `get_today`, `list_tasks`, `get_habits`, `get_goals`, `get_why`. Change: `add_task`, `move_tasks`, `finish_tasks`, `edit_task`, `tick_habit`, `save_note`. Move and finish take many ids, so "everything overdue" is one approval. The ones that change something existing are marked destructive, so Claude can ask first (the user's own Claude setting decides).
- **Database rules** (`migrations/2027-01-02_claude_connector.sql`): a connected app's login carries `client_id`; restrictive policies then allow reading `areas, tasks, habits, goals, telos` and the one `prefs` record `clock`, adding `tasks, notes`, changing `tasks, habits`, and nothing else: no deletes (soft ones too), no Storage. **A new collection is closed to Claude until it is added there.** The big three sits on the check-in beside the mood, so `big_three(day)` hands over only that.
- **Time zone:** the server has no clock of its own, so each device notes its zone in `prefs` → `clock` (`keepTimeZone` in `store.ts`) when Buddy opens.
- **Sign-in:** Supabase's OAuth server (beta). Claude is registered by hand as the only app (public client, callback `https://claude.ai/api/mcp/auth_callback`, id in `CLAUDE_CLIENT_ID`); **open registration stays off**, so nobody else can ask for access. The price is one more thing to paste. The "Allow Claude?" page is `src/app/oauth/consent.tsx` (website only; the service worker leaves `/oauth/` alone so it is always the newest).
- **Settings → Buddy in Claude** (`src/components/ClaudeLink.tsx`): steps, address, client ID, connected since, Disconnect. Hidden while `CLAUDE_CLIENT_ID` is empty. After Disconnect a login Claude still holds lasts up to an hour.
- **Known gaps:** a task with a time added by Claude buzzes only once Buddy has been opened on the phone after it. Opening a finished repeating task again leaves taking back its next round to the app. Edge Functions other than `mcp` (Drive, pay, the AI ones) don't look at `client_id`; only Claude's servers hold such a login, but a check there would be a second lock.

The user has Claude Code and several local models installed. Aim: the app stays the daily front end; Claude Code and local models use the same data, so every AI session knows the user's goals.

## Option A: TELOS.md file (simplest, do first)
- The app exports `TELOS.md` (Why screen sections + active goals + area scores/targets).
- Save it at e.g. `~/LifeOS/TELOS.md` and reference it from `~/.claude/CLAUDE.md` with an `@~/LifeOS/TELOS.md` import, so every Claude Code session starts with it.
- Optional: a small script (`scripts/export-telos.ts`) pulls from Supabase and rewrites the file nightly.
- Optional: borrow only the TELOS and Interview skill ideas from danielmiessler/LifeOS. **Don't run its full installer**: it pre-approves ~167 actions (edits in ~/Projects and ~/Downloads, sed/tee/mv/chmod, cat on any file, WebFetch). If trying it, review `settings.system.json` first.

## Option B: LifeOS MCP server (real two-way)
- `mcp/` folder in the repo: a TypeScript stdio MCP server using the user's own Supabase login. Store the refresh token locally; avoid the service-role key.
- Tools: `get_telos`, `get_today` (big three, due tasks, habits), `list_tasks(filter)`, `add_task(text)` (reuses `parseQuickAdd`), `complete_task(id)`, `log_friction(text)`, `week_summary(week)`.
- Register: `claude mcp add lifeos -- bun run mcp/server.ts`.
- Then, from any Claude Code session: "move everything overdue to Saturday", "what should I focus on today given my goals?"
- Write tools must go through the same `items` table rules (bump `updatedAt`, soft delete).

## Local models
Good fits (private, free, run in the background):
- Journal and friction summaries; monthly clustering of friction themes.
- The interview and coach when the user picks "Local" (see why-layer §3).
- Quick-add fallback when the regex parser finds nothing (optional).
Keep Claude for the weekly coach by default (better judgement); the user decides per feature.

Connection: OpenAI-compatible endpoint (Ollama `/v1`, LM Studio `:1234/v1`). The web build on the same computer can call `localhost`; the phone needs the computer's LAN address.

**Built (v1.4.0, 2026-11-30):** Buddy and the weekly coach can run on a local model: Settings → Buddy → Local model (`src/lib/ai.ts`: `POST {url}/chat/completions` with Buddy's tools in OpenAI format, retried without tools if the model can't use them; `GET {url}/models` for Check connection). The browser needs CORS allowed: Ollama `OLLAMA_ORIGINS="https://<the Vercel address>"` (or `*`), LM Studio → Developer → Enable CORS. Works from the website on the same computer; the iPhone web app can't reach it (HTTPS page → HTTP LAN address is blocked), and the Android app would need cleartext HTTP allowed.

## Open questions
- Which models and runner (Ollama / LM Studio / llama.cpp), and on which machine?
- Mac, Windows or Linux for the Claude Code side?
