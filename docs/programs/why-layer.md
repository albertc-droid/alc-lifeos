# Program: the Why layer

Ideas borrowed from danielmiessler/LifeOS (TELOS, current → ideal state, interview, Sparks, Errata), adapted to the app. Goal: the app knows *why* you're doing things, and the coach's advice is about your life rather than generic.

**Progress:** Part 1 (§2, §4, §5) done 2026-11-30, commit `a4c4221`. **Part 2 (§1) done 2026-12-01, v1.12.0. Part 3 (§3 interview) done 2026-12-01, v1.13.0.** The quarterly "season" retro is the goals check-in (v1.52.0, app.md → New Year reset). Later: `telosRef` on goals.

## 1. Why screen (TELOS) — DONE (v1.12.0, 2026-12-01)
**As built:** `src/components/WhyCard.tsx` at the top of the Goals tab (user's choice, 2026-12-01): `block` card "WHY" + "n of 7 written"; the mission is a serif bare text box you type straight into; the other six sections (`TELOS_SECTIONS` in `src/lib/telos.ts`: long-term goals, problems to solve, strategies, challenges, beliefs and values, lessons I live by) are rows with a one-line preview (lines joined with " · ") that open to a text box (chevron turns, `LayoutAnimation` on phones), saved as you type via `store.setTelos(key, text)` (dates `sectionUpdated[key]`); "worth a fresh look" in ember after 90 days (`isStale`); the Sparks toggle lives inside the card; "Share my Why" shares `telosMarkdown()` (TELOS.md with `##` sections + Sparks). `telos` added to `COLLECTIONS`, `Entities`, `emptyTables` and the persisted tables (server constraint already allowed it). Buddy's snapshot gets "THEIR WHY" (mission, goals, problems, strategies, challenges, beliefs; ≤300 chars each); the weekly coach's `weekSummary()` starts with mission, problems, strategies. Tests: `tests/telos.test.ts` (3). Not done: `telosRef` on goals (not needed yet).

**Original plan:**
- One record: collection `telos`, id `main`. Fields are short text sections: `mission`, `goals` (narrative, separate from goal cards), `problems`, `strategies`, `challenges`, `beliefs`, `wisdom`, plus `updatedAt` per section (`sectionUpdated: {mission: "2026-11-30", …}`) so the review can flag stale sections (> 90 days).
- Placement (to confirm with the user): a "Why" section at the top of the Goals tab, collapsible, with an edit mode. Keeps the tab bar at 5. **Fold the existing Sparks card (`Sparks` in `goals.tsx`) into it.**
- The coach's `weekSummary()` includes mission + problems + strategies. Each goal card can link to the problem/strategy it serves (optional `telosRef`).
- Export as `TELOS.md` (Markdown with `##` sections). Same shape as Miessler's, so Claude Code can read it (see the bridge doc).
- Server: the DB constraint already allows `telos` (migration `2026-11-30_why_layer.sql`). Only `COLLECTIONS`/`Entities` in `src/lib/types.ts` need it.

## 2. Target scores on the wheel of life — DONE
- `Area.target` (1–10, optional; `targetOf()` defaults to 8). No migration needed (field inside JSON).
- `Wheel.tsx` draws **now** (filled accent) and **target** (dashed outline, ink at 55%), labels read `Name now/target`, with `WheelLegend` below. Under 460 px wide, side labels go two lines (name, then numbers) so they don't clip.
- `Gaps.tsx`: "Biggest gaps: Money 3→10 · Health & body 5→8" (top 2 by `target − score`, ties by wheel order, areas at/above target excluded). If one of those areas has no active goal, a "Set a goal for Money?" button opens Goals with `?area=<id>`, which opens the new-goal form with that area chosen and Sparks collapsed. Shown on Today (wheel card) and Review (wheel card; "No gaps" message when none).
- Review: each area is scored on a **score card** (since v1.6.0): 1–10 tap bars for **Now** and **Target**, one area at a time (was ± steppers).

## 3. Interview — DONE (v1.13.0, 2026-12-01)
**As built (cards, user's choice):** route `/interview` (`src/app/interview.tsx`), opened from the Why card (primary "Let Buddy interview you" while the Why is empty, quiet "Redo with Buddy" after). Intro card → **10 question cards** (`QUESTIONS` in `src/lib/interview.ts`: headline/mission, going well, problems, 3–5 years, what made progress work, what gets in the way, beliefs, which areas feel off/strong, a 12-week win + one daily habit, sparks), styled like the journal guides (progress bar, serif question, hint, borderless answer, Back / Skip / Next). On Next, an answer of 25+ characters may get **one short follow-up** from Buddy (`FOLLOWUP_SYSTEM`, effort low, 20 s timeout, `NONE` = no question; at most `MAX_FOLLOWUPS` = 3 per interview; failures are silent and the interview goes on); it shows under the answer with Buddy's face and its own text box. Progress (answers, step, follow-ups used) persists on the device (`src/lib/interviewStore.ts`, key `lifeos-interview-v1`), so leaving halfway resumes there. End card: **Draft my Why** (`askAI` with `draftSystem()` (life areas + scores, existing goals/habits to avoid), the answers as one message, tool `draft_why`, effort medium; local models without tools: JSON pulled from the text) → `parseDraft()` checks it (literal `\n` in texts → line breaks via `unescapeText`, v1.14.1; known areas only via `areaIdFor`, scores 1–10, ≤3 goals, ≤3 habits, ≤6 sparks, clipped texts) → **review**: tick what to keep (Why sections you already wrote start unticked and say "replaces what you wrote"; everything else ticked) → **Save what I ticked**: `setTelos`, area `score`/`target`, new goals (active, no steps), habits, `addSpark` → "Saved." → Go to Goals; the stored progress is cleared. Without AI: **Use my answers as they are** (`plainDraft()`: answers → mapped Why sections, sparks split on commas). Tests: `tests/interview.test.ts` (4).

**Original plan:**
- Route `/interview`: chat UI, one question at a time, about 10–15 turns: mission → what's going well → problems → strategies → per-area now/target scores → 1–3 goals → 2–3 habits → sparks.
- The final step asks the model for **structured JSON** (telos sections, area scores/targets, draft goals, habits, sparks). Show a review screen where the user ticks what to keep before anything is saved. Sparks save via `addSpark`, targets via `patch('areas', id, { score, target })`.
- AI provider switch: **built with Buddy (v1.4.0, 2026-11-30)**: Settings → Buddy → **Claude** (Edge Function `buddy`: generic `{system, messages, tools?, effort?}`, multi-turn) or **Local model** (OpenAI-compatible URL, e.g. Ollama `http://localhost:11434/v1`, model name), both behind `askAI()` in `src/lib/ai.ts`. The interview can reuse it: its own system prompt, `effort: 'medium'`, and structured output parsed in the app. Local is called directly from the device; the HTTPS web app can reach `http://localhost` on the same computer, but phones can't reach a computer on the LAN from the HTTPS site (mixed content), so Local is a computer-only option for now.
- Re-run every 12 weeks as a "season" retro.

## 4. Sparks — DONE
- Collection `sparks`: `text`, `category` (a trailing `#word` when adding or editing, e.g. "Live music on a weeknight #fun"), `createdAt`.
- Today: `SparkCard` shows one spark, stable for the day (`pickSpark` hashes the date); "Another" steps through the rest (hidden when there's only one). With no sparks, a one-line card links to Goals.
- Goals: collapsible "✦ Sparks (n)" card at the top; add, edit in place (saved on blur, so typing isn't fought by the parser), × to remove. Part 2 moves it under the Why section.

## 5. Friction log (Errata) — DONE
- Collection `friction`: `text`, `date`, `areaId` (a `#tag` that matches an area is removed from the text and files it there; unknown tags stay in the text), `createdAt`.
- Capture: "Something bugged me" field + Log button at the bottom of Today's check-in card. Saved instantly; shows "→ Area" preview while typing and "n logged today".
- Review: "Friction log" card lists the week's entries (date, area, × to remove), above Reflect.
- Coach: `weekSummary()` lists up to 20 entries for the week; the prompt asks the coach to look for repeats.
- Later (optional): a local model clusters repeat themes monthly. Open question: should friction stay local-only?

## Schema
Done in `supabase/schema.sql` (fresh setups) and `supabase/migrations/2026-11-30_why_layer.sql` (existing databases):
```sql
alter table public.items drop constraint if exists items_collection_check;
alter table public.items add constraint items_collection_check
  check (collection in ('areas','tasks','goals','habits','journal','reviews','telos','sparks','friction'));
```

## Build order
Part 1 (§2, §4, §5): done. Part 2: §1 Why screen + coach summary + TELOS.md export (Buddy's snapshot should then include mission/problems/strategies too). Part 3: §3 interview (the provider switch already exists, from Buddy).
