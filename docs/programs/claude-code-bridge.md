# Program: Claude Code + local models bridge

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
