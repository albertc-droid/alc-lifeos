// Talking to Buddy: send a message, read the reply, and do a suggested change once the user taps "Do it".
import { router } from 'expo-router';
import { askAI, lookUp, type AiReply } from './ai';
import { ACTS_NOW, BUDDY_SYSTEM, LEAN_NOTE, LOOKUP_RULES, MAX_ACTS, MAX_LOOKUPS, actsNow, gatherCalls, linkAbroad, linkReading, linkSpendsToDrift, type ActionData, brainFor, buddyContext, buddyTools, lookupQuery, mayActOn, lookupResultMessage, parseAction, stripIds, toApiMessages, type ActionItem, type ApiMessage, type BuddyAction, type ChatMsg, type LookupDone, type Undo } from './buddy';
import { useBuddy } from './buddyStore';
import { replyNote } from './fallback';
import { matchSource } from './bigThree';
import { addRead, listedRead, addNote, fileNote, patchNote, removeNote, turnNote } from './brainActions';
import { getMoney } from './moneyActions';
import { cancelFocusEnd } from './notifications';
import { getRunning, startFocus } from './timeActions';
import { addDays } from './dates';
import { addItems } from './checklist';
import { aboutMoney, convertLine, curOf, stuckOnRate } from './abroad';
import { currentTrip } from './trips';
import { historyAnswer, historyAsk, type HistoryAsk } from './history';
import { affordAsk, affordBrief, affordReply, canAfford, priceReply, type AffordAsk } from './afford';
import { addToLog } from './drift';
import { hasJot, latest, matchPerson, newCatchUp, undoPerson, type PersonUndo } from './people';
import type { Person } from './types';
import { coinResult, eggSaid, MEMENTO_LINES, niceThing, type Said } from './eggs';
import { findEgg, wear } from './eggStore';
import { fmtMoney } from './money';
import { spareAsk, spareIdeas, spareReply } from './spare';
import { experimentSaid } from './experiment';
import { gearLine, gearState, usedSaid } from './gear';
import { routineSaid, routinesIn, sizeText } from './routines';
import { spareData } from './spareData';
import { moneyWeather, SKY_NAME, weatherAsk, weatherHeadline, weatherTip } from './weather';
import { givesAway, hasPrivate, privateFactSaid, sameFact } from './facts';
import { newDate, renewed } from './renewals';
import { openDebts, settled } from './split';
import { tap } from './haptics';
import { morningTime, selectAreas, selectGoals, selectHabits, selectTasks, today, uid, useStore } from './store';
import { minuteOf } from './time';
import { usePhoneCache } from './phoneEvents';

export { useBuddy } from './buddyStore';

/** The plain-text snapshot of LifeOS right now (what Buddy knows). Journal text only with the chat's journal switch. */
export function lifeSnapshot(day: string, includeEntries = useBuddy.getState().readJournal, lean = false, local = false): string {
  const s = useStore.getState();
  return buddyContext(
    {
      areas: Object.values(s.areas), tasks: Object.values(s.tasks), goals: Object.values(s.goals), habits: Object.values(s.habits),
      journal: Object.values(s.journal), reviews: Object.values(s.reviews), entries: Object.values(s.entries),
      friction: Object.values(s.friction), sparks: Object.values(s.sparks), telos: s.telos.main, health: Object.values(s.health ?? {}), people: Object.values(s.people ?? {}),
      money: {
        money: s.money?.main, spends: Object.values(s.spends ?? {}), incomes: Object.values(s.incomes ?? {}), bills: Object.values(s.bills ?? {}), pots: Object.values(s.pots ?? {}),
        wants: Object.values(s.wants ?? {}), worth: Object.values(s.worth ?? {}), journal: s.journal,
      },
      time: {
        blocks: Object.values(s.blocks ?? {}), focus: Object.values(s.focus ?? {}), plans: Object.values(s.plans ?? {}),
        events: (usePhoneCache.getState().byDate[today()] ?? []).filter((e) => e.mins > 0),
      },
      brain: { notes: Object.values(s.notes ?? {}), reads: Object.values(s.reads ?? {}) },
      drift: Object.values(s.drift ?? {}),
      assets: Object.values(s.assets ?? {}),
      trips: Object.values(s.trips ?? {}),
      decisions: Object.values(s.decisions ?? {}),
      experiments: Object.values(s.experiments ?? {}),
      facts: Object.values(s.facts ?? {}),
      said: useBuddy.getState().chat.filter((m) => m.role === 'user').slice(-3).map((m) => m.home ?? m.text).join('\n'),
    },
    { now: new Date(), day, today: today(), includeEntries, lean, local },
  );
}

/** Buddy's personality + the snapshot of LifeOS, as of right now. `local`: for the local model, private facts included. */
export function buddySystem(day: string, lookups = lookupsOn(), local = false): string {
  const context = lifeSnapshot(day, useBuddy.getState().readJournal, false, local);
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

export async function sendToBuddy(text: string, day: string, opts?: { voice?: boolean }): Promise<void> {
  const b = useBuddy.getState();
  const msg = text.trim();
  if (!msg || b.busy) return;
  const secret = privateFactSaid(msg);
  // On a trip: "spent 1200 yen on ramen" becomes money from home before anyone reads it, so every AI route gets it right.
  const there = toHomeMoney(msg);
  const home = there.paid.length ? there.text : msg;
  b.push({ id: uid(), role: 'user', text: msg, at: Date.now(), ...(home !== msg ? { home } : {}), ...(opts?.voice ? { voice: true } : {}), ...(secret ? { sealed: true } : {}) });
  if (secret) { keepPrivate(secret, day, !!opts?.voice); return; }
  const egg = eggSaid(msg);
  if (egg) { answerEgg(egg); return; }
  const noRate = stuckOnRate(msg, there, getMoney().currency);
  if (noRate) { askRate(noRate); return; }
  const asked = affordQuestion(home);
  if (asked) { answerAfford(asked); return; }
  if (weatherAsk(msg)) { answerWeather(); return; }
  const free = spareAsk(msg);
  if (free !== null) { answerSpare(free); return; }
  const trial = experimentSaid(msg, today());
  if (trial) { answerExperiment(trial, day); return; }
  const used = usedSaid(msg, Object.values(useStore.getState().gear ?? {}));
  if (used) { answerUsed(used.gear.id, used.yesterday ? addDays(today(), -1) : today(), day); return; }
  const ritual = routineSaid(msg, routinesIn(useStore.getState().prefs));
  if (ritual) { answerRoutine(ritual); return; }
  const past = historyAsk(msg, today());
  if (past && answerHistory(past)) return;
  await runBuddy(day);
}

/** Amounts in a trip's own money, turned into money from home at the rate on that trip (v1.80.0). */
const toHomeMoney = (text: string) => (aboutMoney(text) ? convertLine(text, Object.values(useStore.getState().trips ?? {}), today(), getMoney().currency) : { text, paid: [], unknown: [] });

function askRate(code: string): void {
  const home = getMoney().currency ?? '';
  const trip = currentTrip(Object.values(useStore.getState().trips ?? {}), today(), 60);
  tap();
  say(`I haven’t logged that: I don’t know what ${curOf(code)?.name ?? code} is worth in ${home}. Set the rate once on your trip and I’ll do the sums from then on. Or tell me what it cost in ${home}.`, {
    open: trip ? { label: `Open ${trip.name}`, path: '/trip', params: { id: trip.id } } : { label: 'Add a trip', path: '/trips' },
  });
}

/** "Can I afford…?", or the price after Buddy asked for it (v1.51.0). */
function affordQuestion(msg: string): AffordAsk | null {
  // The message just pushed is last; the one before it is what it may be answering.
  const prev = useBuddy.getState().chat.at(-2);
  const price = prev?.role === 'buddy' && prev.priceFor !== undefined ? priceReply(msg) : null;
  return price !== null ? { item: prev!.priceFor!, price } : affordAsk(msg);
}

/** The app answers from the Money records by itself: no AI does the sums, and none sees the balances. */
function answerAfford({ item, price }: AffordAsk): void {
  const push = (text: string, more: Partial<ChatMsg> = {}) => useBuddy.getState().push({ id: uid(), role: 'buddy', text, at: Date.now(), ...more });
  const s = useStore.getState();
  const money = getMoney();
  if (s.money?.main?.buddy === false) {
    push('I’m switched off from your money. You can still ask under Money → Actions → Can I afford it?');
    return;
  }
  if (price === null) { push('How much is it?', { priceFor: item }); return; }
  const a = canAfford({
    money: s.money?.main, spends: Object.values(s.spends ?? {}), incomes: Object.values(s.incomes ?? {}), bills: Object.values(s.bills ?? {}),
    pots: Object.values(s.pots ?? {}), wants: Object.values(s.wants ?? {}), worth: Object.values(s.worth ?? {}), journal: s.journal,
  }, item, price, today(), Object.values(s.facts ?? {}).filter((x) => !x.deleted).map((x) => x.text));
  tap();
  push(affordReply(a, today(), money.currency), { brief: affordBrief(a, money.currency), note: 'Worked out by the app from your Money records, not by an AI.' });
}

/** A question about their own past (v1.61.0): added up and looked up on the device. False = leave it to the AI. */
function answerHistory(ask: HistoryAsk): boolean {
  const s = useStore.getState();
  const money = getMoney();
  const text = historyAnswer(ask, {
    tasks: Object.values(s.tasks), habits: Object.values(s.habits), drift: Object.values(s.drift ?? {}), spends: Object.values(s.spends ?? {}),
    people: Object.values(s.people ?? {}), notes: Object.values(s.notes ?? {}), entries: Object.values(s.entries), journal: Object.values(s.journal),
    friction: Object.values(s.friction), decisions: Object.values(s.decisions ?? {}), reads: Object.values(s.reads ?? {}),
    categories: money.categories, currency: money.currency, moneyOff: s.money?.main?.buddy === false,
  }, today());
  if (text === null) return false;
  tap();
  // The answer can hold journal words and amounts, so no AI gets it in the chat history either.
  useBuddy.getState().push({ id: uid(), role: 'buddy', text, at: Date.now(), brief: '[Note from the app: it answered a question about their own records on their device.]', note: 'Looked up on your device, not by an AI.' });
  return true;
}

/** The secret phrases (v1.57.0): the app plays these by itself, no AI asked. */
function answerEgg(egg: Said): void {
  const s = useStore.getState();
  const d = today();
  tap();
  if (egg.kind === 'night') {
    findEgg('nightcap'); wear('nightcap');
    const nice = niceThing({ today: d, journal: s.journal[d], tasks: Object.values(s.tasks), habits: Object.values(s.habits), focus: Object.values(s.focus ?? {}) });
    // `brief`: the nice thing can be their own journal words, which no AI gets from here.
    say(`*yawns* ${nice} Sleep well.`, { brief: '[Note from the app: it said good night back.]' });
  } else if (egg.kind === 'memento') {
    findEgg('wreath'); wear('wreath');
    say(MEMENTO_LINES[Math.floor(Math.random() * MEMENTO_LINES.length)]);
  } else {
    findEgg('coin');
    const flip = coinResult(egg.options, Math.random());
    const action: BuddyAction = { kind: 'decision', title: flip.title, why: 'The coin said so.', expect: null, date: d, reviewOn: addDays(d, 7), areaId: null };
    say(flip.text, { coin: flip.side, actions: [{ id: uid(), name: 'save_note', input: {}, action, status: 'pending' }] });
  }
}

const say = (text: string, more: Partial<ChatMsg> = {}) => useBuddy.getState().push({ id: uid(), role: 'buddy', text, at: Date.now(), ...more });

/** "Will I make it to payday?" (v1.53.0): the app forecasts from the Money records; no AI sees them. */
function answerWeather(): void {
  const s = useStore.getState();
  if (s.money?.main?.buddy === false) { say('I’m switched off from your money. The forecast is still under Money → Actions → Money weather.'); return; }
  const money = getMoney();
  const f = (n: number) => fmtMoney(n, money.currency);
  const w = moneyWeather({
    money: s.money?.main, spends: Object.values(s.spends ?? {}), incomes: Object.values(s.incomes ?? {}), bills: Object.values(s.bills ?? {}),
    pots: Object.values(s.pots ?? {}), wants: Object.values(s.wants ?? {}), worth: Object.values(s.worth ?? {}), journal: s.journal,
  }, today(), Object.values(s.facts ?? {}).filter((x) => !x.deleted).map((x) => x.text));
  tap();
  say(`${weatherHeadline(w, f)}\n\n${weatherTip(w, f)}`, {
    brief: `[Note from the app: it answered this itself from their Money records. Money forecast: ${SKY_NAME[w.sky]}.]`,
    note: 'Worked out by the app from your Money records, not by an AI.',
    open: { label: 'See the forecast', path: '/money', params: { tab: 'weather' } },
  });
}

/** "I've got 20 minutes" (v1.53.0): the app picks by itself. */
function answerSpare(minutes: number): void {
  const day = today();
  tap();
  say(spareReply(minutes, spareIdeas(minutes, spareData(day), day)), {
    brief: '[Note from the app: it suggested something of theirs to do with their spare time.]',
    open: { label: 'Start one', path: '/spare', params: { mins: String(minutes) } },
  });
}

/** "Start an experiment: no coffee after 2pm" (v1.72.0): the app sets it up by itself, so it works on every AI route. */
function answerExperiment(p: { name: string; days: number; start: string }, day: string): void {
  const action: BuddyAction = { kind: 'experiment', ...p };
  const undo = applyAction(action, day);
  tap();
  say(`You’re on. ${p.days} days${p.start === today() ? ', starting today' : ''}. I’ll ask each day whether you stuck to it, then we look at what changed.`, {
    actions: [{ id: uid(), name: 'save_note', input: {}, action, status: 'done', auto: true, undo }],
    open: { label: 'See the experiment', path: '/experiments' },
  });
}

/** "Start my morning" (v1.81.0): the app opens it by itself, so it works on every AI route and offline. */
function answerRoutine(x: NonNullable<ReturnType<typeof routineSaid>>): void {
  tap();
  const brief = '[Note from the app: it offered to start one of their routines.]';
  if ('missing' in x) { say(`You don’t have ${x.missing === 'morning' ? 'a morning' : 'an evening'} routine yet. Want to make one? I’ve got a starter you can bend.`, { brief, open: { label: 'Make a routine', path: '/routines' } }); return; }
  const r = useStore.getState().prefs[x.id]?.routine;
  if (!r?.steps.length) { say('That one has no steps yet.', { brief, open: { label: 'Add steps', path: '/routine', params: { id: x.id } } }); return; }
  say(`${r.name}: ${sizeText(r.steps)}. First up: ${r.steps[0].title}. Ready when you are.`, { brief, open: { label: 'Start', path: '/routine-run', params: { id: x.id } } });
}

/** "Used the air fryer" (v1.72.0): one more use of something they track. No AI is asked, and none hears the price. */
function answerUsed(gearId: string, date: string, day: string): void {
  const g = useStore.getState().gear?.[gearId];
  if (!g) return;
  const action: BuddyAction = { kind: 'used', gearId, name: g.name, date };
  const undo = applyAction(action, day);
  tap();
  const s = useStore.getState();
  const now = s.gear[gearId];
  const st = gearState(now, s.habits, today());
  const f = (n: number) => fmtMoney(n, getMoney().currency);
  say(s.money?.main?.buddy === false || st.per === null ? 'Counted.' : `Counted. That’s ${f(st.per)} a use so far. ${gearLine(now, st, f)}`, {
    actions: [{ id: uid(), name: 'save_note', input: {}, action, status: 'done', auto: true, undo }],
    brief: `[Note from the app: it counted one more use of their ${g.name}.]`,
    open: { label: 'Cost per use', path: '/gear' },
  });
}

/** "Remember privately: …" (v1.45.0): the app keeps it by itself. No AI is asked, so no AI hears it. */
function keepPrivate(text: string, day: string, voice: boolean): void {
  const old = Object.values(useStore.getState().facts ?? {}).find((f) => !f.deleted && sameFact(f.text, text));
  const action: BuddyAction = { kind: 'remember', factId: old?.id ?? null, text, was: null, private: true };
  tap();
  const undo = applyAction(action, day);
  useBuddy.getState().push({
    id: uid(), role: 'buddy', at: Date.now(), sealed: true,
    text: useBuddy.getState().localModel.trim() ? 'Got it. That one stays between you, me and your local model.' : 'Got it, kept private. Only a local model may read it, and none is set up on this device, so for now I can’t use it here.',
    actions: [{ id: uid(), name: 'save_note', input: {}, action, status: 'done', auto: true, undo }],
    ...(voice ? { note: 'You said it aloud, so the speech-to-text service heard it. Type the private ones.' } : {}),
  });
}

/** Ask again after an error: drops the error and resends the same conversation. */
export async function retryBuddy(day: string): Promise<void> {
  const b = useBuddy.getState();
  if (b.busy) return;
  b.chat.filter((m) => m.error).forEach((m) => b.drop(m.id));
  await runBuddy(day);
}

/** What a suggested change is checked against (parseAction): their records, and the words that asked for it. */
export function actionData(said: string): ActionData {
  const s = useStore.getState();
  return { areas: selectAreas(s), tasks: selectTasks(s), goals: selectGoals(s), notes: Object.values(s.notes ?? {}), categories: getMoney().categories, currency: getMoney().currency, debts: openDebts(Object.values(s.spends ?? {})), drift: Object.values(s.drift ?? {}), assets: Object.values(s.assets ?? {}), decisions: Object.values(s.decisions ?? {}), facts: Object.values(s.facts ?? {}), people: Object.values(s.people ?? {}), today: today(), said, now: minuteOf(new Date()), remindAt: morningTime(s.settings) };
}

async function runBuddy(day: string): Promise<void> {
  const b = useBuddy.getState();
  b.set({ busy: true });
  try {
    const chat = useBuddy.getState().chat;
    const mineLast = [...chat].reverse()
      .find((m) => m.role === 'user');
    const last = mineLast?.home ?? mineLast?.text ?? '';
    const online = lookupsOn();
    const system = buddySystem(day, online);
    const messages: ApiMessage[] = toApiMessages(chat);
    // Private facts (v1.45.0): the local model gets its own prompt and history, the only ones that hold them. `messages` and
    // `system` never do, so whoever answers instead of it can't be sent one.
    const facts = Object.values(useStore.getState().facts ?? {});
    const secrets = hasPrivate(facts) || chat.some((m) => m.sealed);
    const local = secrets ? { system: buddySystem(day, online, true), messages: toApiMessages(chat, 30, { local: true }) } : undefined;
    const brain = brainFor(last);
    // Online lookups (v1.24.0): a look_up call runs by itself; its result goes back to the same brain as a user-side
    // message, and Buddy answers with it. At most MAX_LOOKUPS per reply; after that the tool isn't offered any more.
    const lookups: LookupDone[] = [];
    let reply: AiReply;
    for (;;) {
      const canLook = online && lookups.length < MAX_LOOKUPS;
      reply = await askAI({ system, messages, tools: buddyTools(canLook), effort: 'low', brain, lean: () => buddyLeanSystem(day), journal: useBuddy.getState().readJournal, local });
      const asks = canLook
        ? reply.calls.filter((c) => c.name === 'look_up').map((c) => lookupQuery(c.input)).filter((q): q is string => !!q)
        : [];
      if (!asks.length) break;
      const round: LookupDone[] = [];
      for (const query of [...new Set(asks)].slice(0, MAX_LOOKUPS - lookups.length)) {
        if (givesAway(query, facts, last)) {
          round.push({ query: 'a search that would have named something private', error: 'it was stopped, so the private part stayed on your device' });
          continue;
        }
        useBuddy.getState().set({ looking: query });
        try {
          round.push({ query, ...(await lookUp(query)) });
        } catch (e) {
          round.push({ query, error: e instanceof Error ? e.message : String(e) });
        }
      }
      useBuddy.getState().set({ looking: null });
      lookups.push(...round);
      const asked = round.map((l) => `[look_up "${l.query}"]`);
      const wrote = reply.text.trim();
      const results: ApiMessage = { role: 'user', content: lookupResultMessage(round) };
      messages.push({ role: 'assistant', content: [local && reply.via === 'local' ? '' : wrote, ...asked].filter(Boolean).join('\n') }, results);
      local?.messages.push({ role: 'assistant', content: [wrote, ...asked].filter(Boolean).join('\n') }, results);
    }
    reply.calls = reply.calls.filter((c) => c.name !== 'look_up');
    const sealed = !!local && reply.via === 'local';
    // One thing per turn (v1.35.7), the leftover spends (v1.35.9) and the app's notes taken out of the words (v1.38.2): the
    // same steps for every brain, in gatherCalls. Who answered (and the note under the reply) stays the first round's. If a
    // later round fails, what was already done still stands.
    const s = useStore.getState();
    const data = actionData(last);
    const got = await gatherCalls({ text: reply.text, calls: reply.calls, via: reply.via }, last, sealed ? local.messages : messages, (asked) =>
      // A sealed conversation is finished by the local model or by nobody.
      askAI({ ...(sealed ? { system: local.system, onlyLocal: true } : { system }), messages: asked, tools: buddyTools(false), effort: 'low', brain, lean: () => buddyLeanSystem(day), journal: useBuddy.getState().readJournal }),
      (c) => !!parseAction(c.name, c.input, data), data.debts, data.people);
    reply.calls = got.calls;
    reply.text = got.text;
    const actions: ActionItem[] = [];
    let missed = 0;
    let acted = 0;
    const parsed = reply.calls.map((c) => ({ c, action: parseAction(c.name, c.input, data) }));
    // A spend that is a drift item resets it once per message (v1.39.0), whichever brain answered.
    const linked = linkAbroad(linkReading(linkSpendsToDrift(parsed.flatMap((p) => (p.action ? [p.action] : []))), last), toHomeMoney(mineLast?.text ?? ''));
    let n = 0;
    for (const { c, action: raw } of parsed) {
      if (!raw) { if (ACTS_NOW.includes(c.name)) missed++; continue; }
      const action = linked[n++];
      // An idea that may come from their journal isn't for the free services either.
      if (action.kind === 'remember' && !action.factId && useBuddy.getState().readJournal && !(actsNow(c.name, c.input) && mayActOn(action, last))) action.private = true;
      const item: ActionItem = { id: c.id || uid(), name: c.name, input: c.input, action, status: 'pending' };
      // Asked for in so many words (v1.31.0): done straight away, with an Undo on its card. A focus timer that would end the
      // one running, or anything past MAX_ACTS, waits for a tap instead.
      const canAct = actsNow(c.name, c.input) && mayActOn(action, last) && acted < MAX_ACTS && !(action.kind === 'start_focus' && (getRunning() || actions.some((a) => a.auto && a.action.kind === 'start_focus')));
      if (canAct) {
        if (!acted) tap();
        item.undo = applyAction(action, day);
        item.status = 'done';
        item.auto = true;
        acted++;
      }
      actions.push(item);
    }
    // They changed or dropped a private fact in ordinary words ("my salary is 25jt now"): that message is private too from here on.
    if (sealed && actions.some((a) => (a.action.kind === 'remember' || a.action.kind === 'forget') && a.action.private)) {
      const mine = [...useBuddy.getState().chat].reverse().find((m) => m.role === 'user');
      if (mine) useBuddy.getState().update(mine.id, (m) => ({ ...m, sealed: true }));
    }
    // Ids are for tool calls only; take any that slipped into the text back out.
    let text = stripIds(reply.text, [...Object.keys(s.tasks), ...Object.keys(s.goals), ...Object.keys(s.habits), ...Object.keys(s.notes ?? {}), ...Object.keys(s.drift ?? {}), ...Object.values(s.assets ?? {}).flatMap((x) => (x.dates ?? []).map((r) => r.id)), ...Object.keys(s.decisions ?? {}), ...Object.keys(s.facts ?? {})]);
    if (reply.refused) text = 'That one’s not something I can help with. Want to talk about something else?';
    else if (!text && !actions.length) text = 'Hmm, I lost my words there. Ask me again?';
    // The model can't know the link was there already and may say it added it.
    if (actions.length && actions.every((a) => a.action.kind === 'add_reading' && a.action.already)) text = 'That one’s already on your reading list.';
    useBuddy.getState().push({
      id: uid(), role: 'buddy', text, at: Date.now(), actions: actions.length ? actions : undefined, ...(sealed ? { sealed: true } : {}),
      lookups: lookups.length ? lookups : undefined,
      note: [noteFor(reply), missed ? `${missed === 1 ? 'One thing Buddy tried to do' : `${missed} things Buddy tried to do`} didn’t fit your data, so nothing changed for ${missed === 1 ? 'it' : 'them'}.` : null].filter(Boolean).join(' ') || undefined,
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
  let undo: Undo | undefined;
  if (yes) { tap(); undo = applyAction(action, day); }
  useBuddy.getState().update(msgId, (m: ChatMsg) => ({
    ...m,
    actions: m.actions?.map((a) => (a.id === actionId ? { ...a, action, status: yes ? 'done' : 'skipped', ...(undo ? { undo } : {}) } : a)),
  }));
}

/** Undo on a done card (v1.31.0): takes the change back and marks the card "Undone". */
export function undoAction(msgId: string, actionId: string): void {
  const msg = useBuddy.getState().chat.find((m) => m.id === msgId);
  const item = msg?.actions?.find((a) => a.id === actionId);
  if (!item || item.status !== 'done' || !item.undo) return;
  tap();
  runUndo(item.undo);
  useBuddy.getState().update(msgId, (m: ChatMsg) => ({
    ...m,
    actions: m.actions?.map((a) => (a.id === actionId ? { ...a, status: 'undone' } : a)),
  }));
}

/** Take a change back. Records someone has since deleted stay deleted; a focus that already ended keeps its minutes. */
export function runUndo(u: Undo): void {
  const s = useStore.getState();
  for (const p of u.patch ?? []) {
    if ((s[p.coll] as Record<string, unknown>)?.[p.id]) s.patch(p.coll, p.id, p.changes as never);
  }
  for (const r of u.remove ?? []) {
    const rec = (s[r.coll] as Record<string, { deleted?: boolean; endedAt?: number | null }>)?.[r.id];
    if (!rec || rec.deleted) continue;
    if (r.coll === 'focus' && rec.endedAt) continue;
    if (r.coll === 'notes') removeNote(r.id); else s.remove(r.coll, r.id);
  }
  const who = u.person ? useStore.getState().people?.[u.person.id] : undefined;
  if (u.person && who && !who.deleted) {
    const back = undoPerson(who, u.person);
    if (back === 'remove') s.remove('people', who.id); else s.patch('people', who.id, back);
  }
  if (u.focus) void cancelFocusEnd();
  if (u.big3) s.patchJournal(u.big3.date, { big3: u.big3.items as never });
}

/** The editable text on a card (task title, goal title, habit name, journal prompt). */
export function mainText(a: BuddyAction): string | null {
  switch (a.kind) {
    case 'add_task': case 'add_goal': return a.title;
    case 'add_habit': return a.name;
    case 'start_journal': return a.prompt;
    case 'save_note': return a.text;
    case 'decision': return a.title;
    case 'remember': return a.text;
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
    case 'decision': return { ...a, title: text };
    case 'remember': return { ...a, text };
    case 'add_reading': return { ...a, title: text };
    case 'file_note': return a.as === 'note' || a.as === 'journal' ? a : { ...a, title: text };
    default: return a;
  }
}

/** Make the change. Returns how to undo it (nothing for a journal prompt or sorting a note). */
export function applyAction(a: BuddyAction, day: string): Undo | undefined {
  const s = useStore.getState();
  const now = Date.now();
  switch (a.kind) {
    case 'add_task': {
      const id = uid();
      s.upsert('tasks', {
        id, title: a.title, notes: a.notes ?? undefined, areaId: a.areaId, goalId: a.goalId, due: a.due, ...(a.time ? { time: a.time } : {}), ...(a.repeat ? { repeat: a.repeat } : {}),
        priority: a.priority, done: false, createdAt: now, updatedAt: now,
        ...(a.waitingOn ? { waitingOn: a.waitingOn } : {}),
        ...(a.promisedTo ? { promisedTo: a.promisedTo } : {}),
        ...(a.items?.length ? { items: addItems(undefined, a.items, uid) } : {}),
      });
      return { remove: [{ coll: 'tasks', id }] };
    }
    case 'add_items': {
      const t = s.tasks[a.taskId];
      if (!t) return undefined;
      const items = addItems(t.items, a.items, uid);
      if (items.length === (t.items?.length ?? 0)) return undefined;
      s.patch('tasks', a.taskId, { items });
      return { patch: [{ coll: 'tasks', id: a.taskId, changes: { items: t.items ?? [] } }] };
    }
    case 'complete_task':
      if (!s.tasks[a.taskId] || s.tasks[a.taskId].done) return undefined;
      s.patch('tasks', a.taskId, { done: true, doneAt: today() });
      return { patch: [{ coll: 'tasks', id: a.taskId, changes: { done: false, doneAt: null } }] };
    case 'move_task': {
      const t = s.tasks[a.taskId];
      if (!t) return undefined;
      // No day, no reminder (v1.44.0); a new day alone keeps the time.
      const time = a.due === null ? null : a.time === undefined ? t.time ?? null : a.time;
      const usual = t.repeat && a.once && a.due && t.due ? t.usual ?? { due: t.due, time: t.time ?? null } : null;
      // With no day it can't come round: taking the date off stops it too.
      s.patch('tasks', a.taskId, { due: a.due, time, usual, ...(a.due === null ? { repeat: null } : {}) });
      return { patch: [{ coll: 'tasks', id: a.taskId, changes: { due: t.due ?? null, time: t.time ?? null, usual: t.usual ?? null, repeat: t.repeat ?? null } }] };
    }
    case 'repeat_task': {
      const t = s.tasks[a.taskId];
      if (!t) return undefined;
      s.patch('tasks', a.taskId, a.repeat ? { repeat: a.repeat, due: a.due, usual: null, ...(a.time !== undefined ? { time: a.time } : {}) } : { repeat: null, usual: null });
      return { patch: [{ coll: 'tasks', id: a.taskId, changes: { repeat: t.repeat ?? null, due: t.due ?? null, time: t.time ?? null, usual: t.usual ?? null } }] };
    }
    case 'log_spend': {
      const id = uid();
      s.upsert('spends', { id, amount: a.amount, categoryId: a.categoryId, note: a.note || undefined, date: a.date, ...(a.split ? { split: a.split } : {}), ...(a.abroad ? { abroad: a.abroad } : {}), createdAt: now, updatedAt: now });
      // A spend that is a drift item resets it too (v1.39.0); one Undo takes back both.
      const d = a.driftId ? s.drift?.[a.driftId] : undefined;
      if (d && !d.deleted && !(d.log ?? []).includes(a.date)) {
        s.patch('drift', d.id, { log: addToLog(d.log, a.date) });
        return { remove: [{ coll: 'spends', id }], patch: [{ coll: 'drift', id: d.id, changes: { log: d.log ?? [] } }] };
      }
      return { remove: [{ coll: 'spends', id }] };
    }
    case 'split_paid': {
      // Close each debt; Undo puts the splits back as they were.
      const before = new Map<string, unknown>();
      for (const debt of a.debts) {
        const sp = useStore.getState().spends?.[debt.spendId];
        if (!sp?.split || sp.deleted) continue;
        if (!before.has(sp.id)) before.set(sp.id, sp.split);
        s.patch('spends', sp.id, { split: settled(sp.split, debt, a.on || today()) });
      }
      return before.size ? { patch: [...before].map(([id, split]) => ({ coll: 'spends' as const, id, changes: { split } })) } : undefined;
    }
    case 'person': {
      // Looked up again by name: two calls about one new person must not make two of them.
      const old = a.personId ? s.people?.[a.personId] : matchPerson(a.name, Object.values(useStore.getState().people ?? {}))?.person;
      const date = a.date || today();
      const entry = a.note && a.talked ? newCatchUp(uid(), a.talked, date, a.note) : null;
      const jot = a.note && !entry ? { id: uid(), date, text: a.note } : null;
      // A job is filed under its box, dated, so the one before it can still be read (v1.60.0).
      const job = a.job && (!old || old.deleted || a.job !== latest(old, 'job')) ? { id: uid(), date, text: a.job, about: 'job' as const } : null;
      if (!old || old.deleted) {
        const id = uid();
        // No nudge: writing something down about them isn't asking to be reminded to catch up.
        s.upsert('people', { id, name: a.name, relation: null, cadenceDays: null, birthday: null, notes: '', jots: [job, jot].filter((x) => !!x), log: entry ? [entry] : [], createdAt: now, updatedAt: now });
        return { person: { id, created: true, log: entry?.id, jot: jot?.id, jobJot: job?.id } };
      }
      const changes: Partial<Person> = {};
      const undo: PersonUndo = { id: old.id, created: false };
      if (entry && !(old.log ?? []).some((c) => c.date === entry.date && c.note === entry.note)) { changes.log = [...(old.log ?? []), entry]; undo.log = entry.id; }
      const added = [job, jot && !hasJot(old, jot.text) ? jot : null].filter((x) => !!x);
      if (added.length) changes.jots = [...(old.jots ?? []), ...added];
      undo.jobJot = job?.id;
      if (jot && added.some((x) => x.id === jot.id)) undo.jot = jot.id;
      s.patch('people', old.id, changes);
      return { person: undo };
    }
    case 'log_income': {
      const id = uid();
      s.upsert('incomes', { id, amount: a.amount, note: a.note || undefined, date: a.date, createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'incomes', id }] };
    }
    case 'start_focus': {
      const title = a.title ?? (a.taskId ? s.tasks[a.taskId]?.title ?? null : null);
      const f = startFocus({ mins: a.mins, title, taskId: a.taskId, areaId: a.taskId ? s.tasks[a.taskId]?.areaId ?? null : null });
      return { remove: [{ coll: 'focus', id: f.id }], focus: true };
    }
    case 'add_goal': {
      const id = uid();
      s.upsert('goals', {
        id, title: a.title, why: a.why ?? undefined, areaId: a.areaId, target: a.target, status: 'active', createdAt: now, updatedAt: now,
        milestones: a.steps.map((title) => ({ id: uid(), title, done: false })),
      });
      return { remove: [{ coll: 'goals', id }] };
    }
    case 'add_habit': {
      const id = uid();
      s.upsert('habits', { id, name: a.name, areaId: a.areaId, log: {}, order: selectHabits(s).length, createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'habits', id }] };
    }
    case 'set_big_three': {
      const date = a.day === 'tomorrow' ? addDays(day, 1) : day;
      const before = s.journalFor(date).big3 ?? [];
      const made: string[] = [];
      // Each item links to the task or habit it names; anything new becomes a task for that day (v1.8.0).
      const big3 = [0, 1, 2].map((i) => {
        const title = a.items[i];
        if (!title) return { title: '', done: false, ref: null };
        const st = useStore.getState();
        const ref = matchSource(title, selectTasks(st), selectHabits(st));
        if (ref) return { title, done: false, ref };
        const task = st.quickAdd(title, { due: date });
        if (task) made.push(task.id);
        return task ? { title: task.title, done: false, ref: { kind: 'task' as const, id: task.id } } : { title, done: false, ref: null };
      });
      s.patchJournal(date, { big3 });
      return { big3: { date, items: before }, remove: made.map((id) => ({ coll: 'tasks' as const, id })) };
    }
    case 'plan_blocks': {
      const ids: string[] = [];
      for (const b of a.blocks) {
        const id = uid();
        ids.push(id);
        s.upsert('blocks', {
          id, date: a.date, start: b.start, mins: b.mins, title: b.title, areaId: b.areaId, focus: b.focus,
          ref: matchSource(b.title, selectTasks(useStore.getState()), selectHabits(useStore.getState())), createdAt: now, updatedAt: now,
        });
      }
      return { remove: ids.map((id) => ({ coll: 'blocks' as const, id })) };
    }
    case 'save_note': {
      const n = addNote(a.text);
      if (n && a.areaId) patchNote(n.id, { areaId: a.areaId });
      return n ? { remove: [{ coll: 'notes', id: n.id }] } : undefined;
    }
    case 'file_note':
      if (a.as === 'note') fileNote(a.noteId, a.areaId ?? undefined);
      else turnNote(a.noteId, a.as, { title: a.title, areaId: a.areaId ?? undefined, due: a.due });
      return undefined;
    case 'add_reading': {
      // Already there (v1.68.1): add nothing, and give no Undo, which would remove the one they had.
      const old = listedRead(a.url ?? a.title);
      if (old) { a.already = old.id; return undefined; }
      const r = addRead(a.url ?? a.title, { title: a.title, areaId: a.areaId });
      if (r) useStore.getState().patch('reads', r.id, { by: a.by, kind: a.readKind });
      return r ? { remove: [{ coll: 'reads', id: r.id }] } : undefined;
    }
    case 'add_trip': {
      const id = uid();
      s.upsert('trips', { id, name: a.name, from: a.from, to: a.to, budget: null, ...(a.notes ? { notes: a.notes } : {}), createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'trips', id }] };
    }
    case 'experiment': {
      const id = uid();
      s.upsert('experiments', { id, name: a.name, start: a.start, days: a.days, checks: {}, verdict: null, createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'experiments', id }] };
    }
    case 'used': {
      const g = s.gear?.[a.gearId];
      if (!g || g.deleted) return undefined;
      s.patch('gear', g.id, { log: { ...g.log, [a.date]: (g.log?.[a.date] ?? 0) + 1 } });
      return { patch: [{ coll: 'gear', id: g.id, changes: { log: g.log ?? {} } }] };
    }
    case 'log_done': {
      const d = a.driftId ? s.drift?.[a.driftId] : undefined;
      if (d && !d.deleted) {
        s.patch('drift', d.id, { log: addToLog(d.log, a.date), ...(a.everyDays ? { everyDays: a.everyDays } : {}) });
        return { patch: [{ coll: 'drift', id: d.id, changes: { log: d.log ?? [], everyDays: d.everyDays ?? null } }] };
      }
      const id = uid();
      s.upsert('drift', { id, name: a.name, everyDays: a.everyDays, log: [a.date], areaId: null, createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'drift', id }] };
    }
    case 'renewal': {
      // Renewals (v1.38.0): a new date, a changed date, or one renewed. Undo puts the thing's dates back as they were.
      const ex = a.assetId ? s.assets?.[a.assetId] : undefined;
      if (ex && !ex.deleted) {
        const dates = ex.dates ?? [];
        const known = a.dateId ? dates.find((x) => x.id === a.dateId) : undefined;
        const next = known
          ? dates.map((x) => (x.id !== known.id ? x : a.renewedOn
            ? renewed({ ...x, everyMonths: a.everyMonths ?? x.everyMonths ?? null }, a.renewedOn, a.due)
            : { ...x, due: a.due, everyMonths: a.everyMonths ?? x.everyMonths ?? null }))
          : [...dates, newDate(uid(), ex.kind, a.due, { label: a.label, everyMonths: a.everyMonths })];
        s.patch('assets', ex.id, { dates: next });
        return { patch: [{ coll: 'assets', id: ex.id, changes: { dates } }] };
      }
      const id = uid();
      s.upsert('assets', { id, name: a.thing, kind: a.assetKind, dates: [newDate(uid(), a.assetKind, a.due, { label: a.label, everyMonths: a.everyMonths })], createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'assets', id }] };
    }
    case 'decision': {
      // Decision journal (v1.40.0): kept with a day to look back.
      const id = uid();
      s.upsert('decisions', {
        id, title: a.title, why: a.why ?? undefined, expect: a.expect ?? undefined, date: a.date || today(), reviewOn: a.reviewOn,
        areaId: a.areaId, review: null, createdAt: now, updatedAt: now,
      });
      return { remove: [{ coll: 'decisions', id }] };
    }
    case 'remember': {
      // Buddy's memory (v1.45.0): a new fact, or one of theirs in new words.
      const f = a.factId ? s.facts?.[a.factId] : undefined;
      if (f && !f.deleted) {
        s.patch('facts', f.id, { text: a.text, private: a.private ?? !!f.private });
        return { patch: [{ coll: 'facts', id: f.id, changes: { text: f.text, private: !!f.private } }] };
      }
      const id = uid();
      s.upsert('facts', { id, text: a.text, ...(a.private ? { private: true } : {}), createdAt: now, updatedAt: now });
      return { remove: [{ coll: 'facts', id }] };
    }
    case 'forget': {
      if (!s.facts?.[a.factId] || s.facts[a.factId].deleted) return undefined;
      s.remove('facts', a.factId);
      return { patch: [{ coll: 'facts', id: a.factId, changes: { deleted: false } }] };
    }
    case 'decision_review': {
      const x = s.decisions?.[a.decisionId];
      if (!x || x.deleted) return undefined;
      s.patch('decisions', x.id, { review: { on: a.on || today(), outcome: a.outcome, ...(a.note ? { note: a.note } : {}), again: x.review?.again ?? null } });
      return { patch: [{ coll: 'decisions', id: x.id, changes: { review: x.review ?? null } }] };
    }
    case 'start_journal':
      router.push({ pathname: '/entry', params: { kind: 'free', date: day, prompt: a.prompt } });
      return undefined;
  }
}
