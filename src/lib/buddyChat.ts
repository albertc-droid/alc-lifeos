// Talking to Buddy: send a message, read the reply, and do a suggested change once the user taps "Do it".
import { router } from 'expo-router';
import { askAI, lookUp, type AiReply } from './ai';
import { BUDDY_SYSTEM, LEAN_NOTE, LOOKUP_RULES, MAX_LOOKUPS, brainFor, buddyContext, buddyTools, lookupQuery, lookupResultMessage, parseAction, stripIds, toApiMessages, type ActionItem, type ApiMessage, type BuddyAction, type ChatMsg, type LookupDone } from './buddy';
import { useBuddy } from './buddyStore';
import { replyNote } from './fallback';
import { matchSource } from './bigThree';
import { addRead, addNote, fileNote, patchNote, turnNote } from './brainActions';
import { addDays } from './dates';
import { tap } from './haptics';
import { selectAreas, selectGoals, selectHabits, selectTasks, today, uid, useStore } from './store';
import { usePhoneCache } from './phoneEvents';

export { useBuddy } from './buddyStore';

/** The plain-text snapshot of LifeOS right now (what Buddy knows). Journal text only with the chat's journal switch. */
export function lifeSnapshot(day: string, includeEntries = useBuddy.getState().readJournal, lean = false): string {
  const s = useStore.getState();
  return buddyContext(
    {
      areas: Object.values(s.areas), tasks: Object.values(s.tasks), goals: Object.values(s.goals), habits: Object.values(s.habits),
      journal: Object.values(s.journal), reviews: Object.values(s.reviews), entries: Object.values(s.entries),
      friction: Object.values(s.friction), sparks: Object.values(s.sparks), telos: s.telos.main, health: Object.values(s.health ?? {}), people: Object.values(s.people ?? {}),
      money: {
        money: s.money?.main, spends: Object.values(s.spends ?? {}), bills: Object.values(s.bills ?? {}), pots: Object.values(s.pots ?? {}),
        wants: Object.values(s.wants ?? {}), worth: Object.values(s.worth ?? {}), journal: s.journal,
      },
      time: {
        blocks: Object.values(s.blocks ?? {}), focus: Object.values(s.focus ?? {}), plans: Object.values(s.plans ?? {}),
        events: (usePhoneCache.getState().byDate[today()] ?? []).filter((e) => e.mins > 0),
      },
      brain: { notes: Object.values(s.notes ?? {}), reads: Object.values(s.reads ?? {}) },
    },
    { now: new Date(), day, today: today(), includeEntries, lean },
  );
}

/** Buddy's personality + the snapshot of LifeOS, as of right now. */
export function buddySystem(day: string, lookups = lookupsOn()): string {
  const context = lifeSnapshot(day);
  return `${BUDDY_SYSTEM}${lookups ? `\n\n${LOOKUP_RULES}` : ''}\n\n---\nSNAPSHOT OF THEIR LIFEOS RIGHT NOW (from the app; read-only):\n\n${context}`;
}

/**
 * The short version for the free backup services (v1.25.0): Buddy's personality, a note on what a backup can't do, and a lean
 * snapshot. No journal text, whatever the chat's journal switch says, and no lookup rules (lookups need Claude's key anyway).
 */
export function buddyLeanSystem(day: string): string {
  return `${BUDDY_SYSTEM}\n\n${LEAN_NOTE}\n\n---\nSNAPSHOT OF THEIR LIFEOS RIGHT NOW (short version; read-only):\n\n${lifeSnapshot(day, false, true)}`;
}

/** Settings → Buddy → Online lookups (on unless switched off). */
export const lookupsOn = () => useBuddy.getState().lookups !== false;

export async function sendToBuddy(text: string, day: string): Promise<void> {
  const b = useBuddy.getState();
  const msg = text.trim();
  if (!msg || b.busy) return;
  b.push({ id: uid(), role: 'user', text: msg, at: Date.now() });
  await runBuddy(day);
}

/** Ask again after an error: drops the error and resends the same conversation. */
export async function retryBuddy(day: string): Promise<void> {
  const b = useBuddy.getState();
  if (b.busy) return;
  b.chat.filter((m) => m.error).forEach((m) => b.drop(m.id));
  await runBuddy(day);
}

async function runBuddy(day: string): Promise<void> {
  const b = useBuddy.getState();
  b.set({ busy: true });
  try {
    const chat = useBuddy.getState().chat;
    const last = [...chat].reverse().find((m) => m.role === 'user')?.text ?? '';
    const online = lookupsOn();
    const system = buddySystem(day, online);
    const messages: ApiMessage[] = toApiMessages(chat);
    const brain = brainFor(last);
    // Online lookups (v1.24.0): a look_up call runs by itself; its result goes back to the same brain as a user-side
    // message, and Buddy answers with it. At most MAX_LOOKUPS per reply; after that the tool isn't offered any more.
    const lookups: LookupDone[] = [];
    let reply: AiReply;
    for (;;) {
      const canLook = online && lookups.length < MAX_LOOKUPS;
      reply = await askAI({ system, messages, tools: buddyTools(canLook), effort: 'low', brain, lean: () => buddyLeanSystem(day), journal: useBuddy.getState().readJournal });
      const asks = canLook
        ? reply.calls.filter((c) => c.name === 'look_up').map((c) => lookupQuery(c.input)).filter((q): q is string => !!q)
        : [];
      if (!asks.length) break;
      const round: LookupDone[] = [];
      for (const query of [...new Set(asks)].slice(0, MAX_LOOKUPS - lookups.length)) {
        useBuddy.getState().set({ looking: query });
        try {
          round.push({ query, ...(await lookUp(query)) });
        } catch (e) {
          round.push({ query, error: e instanceof Error ? e.message : String(e) });
        }
      }
      useBuddy.getState().set({ looking: null });
      lookups.push(...round);
      messages.push(
        { role: 'assistant', content: [reply.text.trim(), ...round.map((l) => `[look_up "${l.query}"]`)].filter(Boolean).join('\n') },
        { role: 'user', content: lookupResultMessage(round) },
      );
    }
    reply.calls = reply.calls.filter((c) => c.name !== 'look_up');
    const s = useStore.getState();
    const data = { areas: selectAreas(s), tasks: selectTasks(s), goals: selectGoals(s), notes: Object.values(s.notes ?? {}) };
    const actions: ActionItem[] = [];
    for (const c of reply.calls) {
      const action = parseAction(c.name, c.input, data);
      if (action) actions.push({ id: c.id || uid(), name: c.name, input: c.input, action, status: 'pending' });
    }
    // Ids are for tool calls only; take any that slipped into the text back out.
    let text = stripIds(reply.text, [...Object.keys(s.tasks), ...Object.keys(s.goals), ...Object.keys(s.habits), ...Object.keys(s.notes ?? {})]);
    if (reply.refused) text = 'That one’s not something I can help with. Want to talk about something else?';
    else if (!text && !actions.length) text = 'Hmm, I lost my words there. Ask me again?';
    useBuddy.getState().push({
      id: uid(), role: 'buddy', text, at: Date.now(), actions: actions.length ? actions : undefined,
      lookups: lookups.length ? lookups : undefined,
      note: noteFor(reply),
      route: reply.via ? { via: reply.via, ...(reply.model ? { model: reply.model } : {}) } : undefined,
    });
  } catch (e) {
    useBuddy.getState().push({ id: uid(), role: 'buddy', text: '', at: Date.now(), error: e instanceof Error ? e.message : String(e) });
  } finally {
    useBuddy.getState().set({ busy: false, looking: null });
  }
}

/** The faint note under a reply a fallback answered, plus a word on the journal when it was switched on for this chat. */
function noteFor(reply: AiReply): string | undefined {
  const note = replyNote(reply.via, reply.failed);
  if (!note) return undefined;
  const backup = reply.via !== 'claude' && reply.via !== 'local';
  return backup && useBuddy.getState().readJournal ? `${note} Your journal stayed out of it.` : note;
}

/** The user tapped "Do it" (with the card's text possibly edited) or "Skip". */
export function decide(msgId: string, actionId: string, yes: boolean, day: string, edited?: string): void {
  const msg = useBuddy.getState().chat.find((m) => m.id === msgId);
  const item = msg?.actions?.find((a) => a.id === actionId);
  if (!msg || !item || item.status !== 'pending') return;
  let action = item.action;
  if (yes && edited?.trim()) action = withText(action, edited.trim());
  if (yes) { tap(); applyAction(action, day); }
  useBuddy.getState().update(msgId, (m: ChatMsg) => ({
    ...m,
    actions: m.actions?.map((a) => (a.id === actionId ? { ...a, action, status: yes ? 'done' : 'skipped' } : a)),
  }));
}

/** The editable text on a card (task title, goal title, habit name, journal prompt). */
export function mainText(a: BuddyAction): string | null {
  switch (a.kind) {
    case 'add_task': case 'add_goal': return a.title;
    case 'add_habit': return a.name;
    case 'start_journal': return a.prompt;
    case 'save_note': return a.text;
    case 'add_reading': return a.title;
    case 'file_note': return a.as === 'note' || a.as === 'journal' ? null : a.title ?? (useStore.getState().notes[a.noteId]?.text.split('\n')[0].trim() ?? null);
    default: return null;
  }
}

function withText(a: BuddyAction, text: string): BuddyAction {
  switch (a.kind) {
    case 'add_task': case 'add_goal': return { ...a, title: text };
    case 'add_habit': return { ...a, name: text };
    case 'start_journal': return { ...a, prompt: text };
    case 'save_note': return { ...a, text };
    case 'add_reading': return { ...a, title: text };
    case 'file_note': return a.as === 'note' || a.as === 'journal' ? a : { ...a, title: text };
    default: return a;
  }
}

export function applyAction(a: BuddyAction, day: string): void {
  const s = useStore.getState();
  const now = Date.now();
  switch (a.kind) {
    case 'add_task':
      s.upsert('tasks', {
        id: uid(), title: a.title, notes: a.notes ?? undefined, areaId: a.areaId, goalId: a.goalId, due: a.due,
        priority: a.priority, done: false, createdAt: now, updatedAt: now,
      });
      return;
    case 'complete_task':
      if (s.tasks[a.taskId] && !s.tasks[a.taskId].done) s.patch('tasks', a.taskId, { done: true, doneAt: today() });
      return;
    case 'move_task':
      if (s.tasks[a.taskId]) s.patch('tasks', a.taskId, { due: a.due });
      return;
    case 'add_goal':
      s.upsert('goals', {
        id: uid(), title: a.title, why: a.why ?? undefined, areaId: a.areaId, target: a.target, status: 'active', createdAt: now, updatedAt: now,
        milestones: a.steps.map((title) => ({ id: uid(), title, done: false })),
      });
      return;
    case 'add_habit':
      s.upsert('habits', { id: uid(), name: a.name, areaId: a.areaId, log: {}, order: selectHabits(s).length, createdAt: now, updatedAt: now });
      return;
    case 'set_big_three': {
      const date = a.day === 'tomorrow' ? addDays(day, 1) : day;
      // Each item links to the task or habit it names; anything new becomes a task for that day (v1.8.0).
      const big3 = [0, 1, 2].map((i) => {
        const title = a.items[i];
        if (!title) return { title: '', done: false, ref: null };
        const st = useStore.getState();
        const ref = matchSource(title, selectTasks(st), selectHabits(st));
        if (ref) return { title, done: false, ref };
        const task = st.quickAdd(title, { due: date });
        return task ? { title: task.title, done: false, ref: { kind: 'task' as const, id: task.id } } : { title, done: false, ref: null };
      });
      s.patchJournal(date, { big3 });
      return;
    }
    case 'plan_blocks':
      for (const b of a.blocks) {
        s.upsert('blocks', {
          id: uid(), date: a.date, start: b.start, mins: b.mins, title: b.title, areaId: b.areaId, focus: b.focus,
          ref: matchSource(b.title, selectTasks(useStore.getState()), selectHabits(useStore.getState())), createdAt: now, updatedAt: now,
        });
      }
      return;
    case 'save_note': {
      const n = addNote(a.text);
      if (n && a.areaId) patchNote(n.id, { areaId: a.areaId });
      return;
    }
    case 'file_note':
      if (a.as === 'note') fileNote(a.noteId, a.areaId ?? undefined);
      else turnNote(a.noteId, a.as, { title: a.title, areaId: a.areaId ?? undefined, due: a.due });
      return;
    case 'add_reading': {
      const r = addRead(a.url ?? a.title, { title: a.title, areaId: a.areaId });
      if (r) useStore.getState().patch('reads', r.id, { by: a.by, kind: a.readKind });
      return;
    }
    case 'start_journal':
      router.push({ pathname: '/entry', params: { kind: 'free', date: day, prompt: a.prompt } });
      return;
  }
}
