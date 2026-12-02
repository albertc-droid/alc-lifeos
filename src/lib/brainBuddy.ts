// "Sort with Buddy" (v1.21.0): Buddy suggests a home for each note in the Inbox. Every suggestion is a card on its
// note; nothing moves until "Do it" (the user's pick: suggest, I confirm). Suggestions live on this device only.
import { create } from 'zustand';
import { askAI } from './ai';
import { inboxNotes } from './brain';
import { BUDDY_TOOLS, parseAction, type ActionItem } from './buddy';
import { applyAction } from './buddyChat';
import { addDays } from './dates';
import { tap } from './haptics';
import { selectAreas, selectGoals, selectNotes, selectTasks, today, uid, useStore } from './store';

export const useSort = create<{ busy: boolean; error: string | null; byNote: Record<string, ActionItem>; note: string | null }>(
  () => ({ busy: false, error: null, byNote: {}, note: null }),
);

const SORT_SYSTEM = `You are Buddy, the assistant inside the user's life app. You help them empty their notes inbox (their second brain). For each note listed under INBOX, call file_note exactly once with the best home for it:
- "task" for anything they need to do (start the title with a verb; add a due date only if the note says when),
- "reading" for a book, article, video, podcast or link to read or watch later,
- "spark" for something that lights them up or they'd love to do for fun,
- "journal" for feelings, reflections or something that happened,
- "goal" only for a big aim that needs many steps,
- "note" to keep it as reference or an idea, filed under a life area.
Pick a life area whenever one clearly fits, using the exact names given. Keep their words; titles short. A note with only a photo or voice note and no words: "note". Then reply with one short, warm sentence (no list).`;

/** Ask Buddy for a home for every note in the Inbox (up to 20). */
export async function sortInbox(): Promise<void> {
  const st = useSort.getState();
  if (st.busy) return;
  const s = useStore.getState();
  const notes = inboxNotes(selectNotes(s)).slice(0, 20);
  if (!notes.length) return;
  useSort.setState({ busy: true, error: null, note: null });
  const d = today();
  const context = [
    `TODAY: ${d} (tomorrow ${addDays(d, 1)})`,
    `LIFE AREAS: ${selectAreas(s).map((a) => a.name).join('; ')}`,
    `ACTIVE GOALS: ${selectGoals(s).filter((g) => g.status === 'active').map((g) => g.title).join('; ') || 'none'}`,
    'INBOX:',
    ...notes.map((n) => {
      const media = (n.media ?? []).map((m) => (m.kind === 'photo' ? 'a photo' : 'a voice note')).join(', ');
      return `- n:${n.id} "${n.text.replace(/\s+/g, ' ').trim().slice(0, 400)}"${n.tags?.length ? ` #${n.tags.join(' #')}` : ''}${media ? ` [with ${media}]` : ''}`;
    }),
  ].join('\n');
  try {
    const reply = await askAI({
      system: `${SORT_SYSTEM}\n\n---\n${context}`,
      messages: [{ role: 'user', content: 'Sort my inbox, please.' }],
      tools: BUDDY_TOOLS.filter((x) => x.name === 'file_note'),
      effort: 'low',
    });
    const s2 = useStore.getState();
    const data = { areas: selectAreas(s2), tasks: selectTasks(s2), goals: selectGoals(s2), notes: Object.values(s2.notes ?? {}) };
    const byNote: Record<string, ActionItem> = {};
    for (const c of reply.calls) {
      const action = parseAction(c.name, c.input, data);
      if (action?.kind === 'file_note' && !byNote[action.noteId]) byNote[action.noteId] = { id: c.id || uid(), name: c.name, input: c.input, action, status: 'pending' };
    }
    const n = Object.keys(byNote).length;
    useSort.setState({
      byNote,
      note: n ? (reply.text.trim().split('\n')[0].slice(0, 200) || `Ideas for ${n} note${n === 1 ? '' : 's'} below.`) : null,
      error: n ? null : 'Buddy didn’t come back with suggestions. Try again?',
    });
  } catch (e) {
    useSort.setState({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    useSort.setState({ busy: false });
  }
}

/** "Do it" (with the card's text possibly edited) or "Skip" on a note's suggestion. */
export function decideSort(noteId: string, yes: boolean, edited?: string): void {
  const item = useSort.getState().byNote[noteId];
  if (!item || item.status !== 'pending') return;
  let action = item.action;
  if (yes && edited?.trim() && action.kind === 'file_note') action = { ...action, title: edited.trim() };
  if (yes) { tap(); applyAction(action, today()); }
  useSort.setState((s) => ({ byNote: { ...s.byNote, [noteId]: { ...item, action, status: yes ? 'done' : 'skipped' } } }));
}
