import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Jot, newNote, NoteRow } from '@/components/Brain';
import { ActionCard } from '@/components/Buddy';
import { Btn, Callout, Chip, Empty, Field, GlassIconButton, Muted, Row, Screen, Section, Segmented, T, Tag } from '@/components/ui';
import { fmtWhere, inboxNotes, kindLabel, liveHighlights, READ_KINDS, searchBrain } from '@/lib/brain';
import { addRead, listedRead, fileNote, patchHighlight, smooth, turnNote } from '@/lib/brainActions';
import { decideSort, sortInbox, useSort } from '@/lib/brainBuddy';
import { useBuddy } from '@/lib/buddyStore';
import { selectAreas, selectNotes, selectReads, useStore } from '@/lib/store';
import { useSyncStatus } from '@/lib/sync';
import type { Note, Read } from '@/lib/types';
import { useTheme } from '@/theme';
import { KeyBadge, badgeKey } from '@/components/Shortcuts';

type Tab = 'inbox' | 'notes' | 'reading' | 'highlights';

/**
 * Second brain (v1.21.0): the Inbox (jot, sort by hand or with Buddy), all notes by area and tag, the reading list,
 * and every highlight. Search covers all of it.
 */
export default function Notes() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const notes = useStore(useShallow(selectNotes));
  const reads = useStore(useShallow(selectReads));
  const inbox = inboxNotes(notes);
  const valid = (v?: string): v is Tab => v === 'inbox' || v === 'notes' || v === 'reading' || v === 'highlights';
  const [tab, setTab] = useState<Tab>(valid(params.tab) ? params.tab : inbox.length ? 'inbox' : 'notes');
  useEffect(() => { if (valid(params.tab)) setTab(params.tab); }, [params.tab]);
  const [q, setQ] = useState('');
  const hl = reads.reduce((n, r) => n + liveHighlights(r).length, 0);

  const tabs: { value: Tab; label: string }[] = [
    { value: 'inbox', label: inbox.length ? `Inbox ${inbox.length}` : 'Inbox' }, { value: 'notes', label: 'Notes' },
    { value: 'reading', label: 'Reading' }, { value: 'highlights', label: 'Highlights' },
  ];
  return (
    <Screen eyebrow="Second brain" title="Notes" back right={<KeyBadge k={badgeKey('note')}><GlassIconButton icon="create-outline" label="New note" onPress={() => newNote()} /></KeyBadge>}
      sub={[`${notes.length} note${notes.length === 1 ? '' : 's'}`, `${reads.length} on the reading list`, hl ? `${hl} highlight${hl === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}>
      <KeyBadge k={badgeKey('search')} at="inside"><Field value={q} onChangeText={setQ} placeholder="Search notes, reading and highlights" accessibilityLabel="Search your second brain" returnKeyType="search" /></KeyBadge>
      {q.trim() ? <Results q={q} notes={notes} reads={reads} /> : (
        <>
          <Segmented label="Second brain section" value={tab} options={tabs} onChange={(v) => { smooth(); setTab(v); }} />
          {tab === 'inbox' ? <InboxTab inbox={inbox} /> : tab === 'notes' ? <NotesTab notes={notes} /> : tab === 'reading' ? <ReadingTab reads={reads} /> : <HighlightsTab reads={reads} />}
        </>
      )}
    </Screen>
  );
}

function Results({ q, notes, reads }: { q: string; notes: Note[]; reads: Read[] }) {
  const r = useMemo(() => searchBrain(q, notes, reads), [q, notes, reads]);
  if (!r.notes.length && !r.reads.length && !r.highlights.length) return <Empty text="Nothing matches yet." />;
  return (
    <View style={{ gap: 24 }}>
      {r.notes.length ? <Section label={`Notes · ${r.notes.length}`} gap={0}>{r.notes.map((n) => <NoteRow key={n.id} n={n} />)}</Section> : null}
      {r.reads.length ? <Section label={`Reading · ${r.reads.length}`} gap={0}>{r.reads.map((x) => <ReadRow key={x.id} r={x} />)}</Section> : null}
      {r.highlights.length ? <Section label={`Highlights · ${r.highlights.length}`} gap={14}>{r.highlights.map(({ read, h }) => <HighlightItem key={h.id} r={read} hid={h.id} />)}</Section> : null}
    </View>
  );
}

// ---------- Inbox ----------

function InboxTab({ inbox }: { inbox: Note[] }) {
  const sort = useSort();
  const provider = useBuddy((s) => s.provider);
  const signedOut = useSyncStatus((s) => s.status === 'signed-out' || s.status === 'off');
  const canAsk = provider === 'local' || !signedOut;
  const pending = inbox.filter((n) => sort.byNote[n.id]?.status === 'pending').length;
  return (
    <View style={{ gap: 20 }}>
      <Jot />
      {inbox.length ? (
        <Callout icon="sparkles-outline" right={canAsk ? <Btn small kind="ghost" label={sort.busy ? 'Thinking…' : pending ? 'Ask again' : 'Sort with Buddy'} disabled={sort.busy} onPress={() => void sortInbox()} /> : undefined}>
          <T v="small" c="ink2">{sort.error ?? sort.note ?? (canAsk
            ? 'Buddy can suggest a home for each note. Nothing moves until you say so.'
            : 'Sign in under Settings to let Buddy suggest a home for each note.')}</T>
        </Callout>
      ) : null}
      <Section label={inbox.length ? `To sort · ${inbox.length}` : 'To sort'} gap={0}>
        {inbox.length ? inbox.map((n) => <InboxItem key={n.id} n={n} />)
          : <Empty text="Inbox zero. Jot anything above, or from the + button, and sort it when you have a minute." />}
      </Section>
    </View>
  );
}

const TURN: { as: 'task' | 'journal' | 'reading' | 'spark'; label: string }[] = [
  { as: 'task', label: '→ Task' }, { as: 'journal', label: '→ Journal' }, { as: 'reading', label: '→ Reading' }, { as: 'spark', label: '→ Spark' },
];

/** An inbox note with one-tap filing: an area, "keep", or turn it into something; Buddy's suggestion when there is one. */
function InboxItem({ n }: { n: Note }) {
  const areas = useStore(useShallow(selectAreas));
  const item = useSort((s) => s.byNote[n.id]);
  const [more, setMore] = useState(false);
  return (
    <NoteRow n={n} right={
      <View style={{ gap: 8, paddingTop: 4 }}>
        {item ? <ActionCard item={item} onDecide={(yes, edited) => decideSort(n.id, yes, edited)} /> : null}
        {!item || item.status !== 'done' ? (
          <Row wrap style={{ gap: 6 }}>
            <Chip label="Keep" onPress={() => fileNote(n.id)} />
            {TURN.map((x) => <Chip key={x.as} label={x.label} onPress={() => turnNote(n.id, x.as)} />)}
            <Chip label={more ? 'Less' : 'File under…'} onPress={() => { smooth(); setMore((v) => !v); }} />
          </Row>
        ) : null}
        {more ? (
          <Row wrap style={{ gap: 6 }}>
            {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} onPress={() => fileNote(n.id, a.id)} />)}
          </Row>
        ) : null}
      </View>
    } />
  );
}

// ---------- Notes ----------

function NotesTab({ notes }: { notes: Note[] }) {
  const areas = useStore(useShallow(selectAreas));
  const [area, setArea] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => [...new Set(notes.flatMap((n) => n.tags ?? []))].sort(), [notes]);
  const used = areas.filter((a) => notes.some((n) => n.areaId === a.id));
  const list = notes.filter((n) => (!area || n.areaId === area) && (!tag || n.tags?.includes(tag)));
  const inArea = areas.find((a) => a.id === area);
  return (
    <View style={{ gap: 16 }}>
      <NewNoteRow label={inArea ? `New note in ${inArea.name}` : 'New note'} onPress={() => newNote(area)} />
      {used.length || tags.length ? (
        <Row wrap style={{ gap: 6 }}>
          {used.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={area === a.id} onPress={() => { smooth(); setArea(area === a.id ? null : a.id); }} />)}
          {tags.map((x) => <Chip key={x} label={`#${x}`} active={tag === x} onPress={() => { smooth(); setTag(tag === x ? null : x); }} />)}
        </Row>
      ) : null}
      <Section gap={0}>
        {list.length ? list.map((n) => <NoteRow key={n.id} n={n} />)
          : <Empty text={notes.length ? 'No notes with that filter.' : 'No notes yet. Tap New note for a full page to write in. (Quick jots on Today or from the + land in the Inbox to sort later.)'} />}
      </Section>
    </View>
  );
}

/** Opens a blank full page, like Apple Notes' compose button. */
function NewNoteRow({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, borderRadius: 14,
        borderWidth: 1, borderColor: t.field, backgroundColor: pressed ? t.selected : t.ground, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.ember, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="create-outline" size={17} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <T v="bodyMedium" numberOfLines={1}>{label}</T>
        <T v="meta" c="mute">A full page to write in</T>
      </View>
      <Ionicons name="chevron-forward" size={14} color={t.faint} />
    </Pressable>
  );
}

// ---------- Reading ----------

function ReadingTab({ reads }: { reads: Read[] }) {
  const [line, setLine] = useState('');
  const [already, setAlready] = useState<Read | null>(null);
  const add = () => {
    const old = listedRead(line); // the same link again (v1.68.1): say so rather than add it twice
    const r = old ?? addRead(line);
    if (r) setLine('');
    setAlready(old ?? null);
  };
  const groups: { label: string; list: Read[] }[] = [
    { label: 'Reading now', list: reads.filter((r) => r.status === 'reading') },
    { label: 'Want to', list: reads.filter((r) => r.status === 'want') },
    { label: 'Done', list: reads.filter((r) => r.status === 'done').sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '')) },
  ];
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 6 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={line} onChangeText={(v) => { setLine(v); if (v) setAlready(null); }} onSubmitEditing={add} returnKeyType="done" placeholder="Meditations by Marcus Aurelius, or paste a link" accessibilityLabel="Add to reading list" autoCapitalize="sentences" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!line.trim()} />
        </Row>
        {already ? (
          <Row style={{ alignItems: 'center' }}>
            <Muted style={{ fontSize: 13, flex: 1 }}>Already on your list: {already.title}</Muted>
            <Btn small kind="quiet" label="Open" a11y="Open the one on your reading list" onPress={() => router.push({ pathname: '/read', params: { id: already.id } })} />
          </Row>
        ) : (
          <Muted style={{ fontSize: 13 }}>“Title by Author”, or a link. Add #article, #video or #podcast if it isn't a book.</Muted>
        )}
      </View>
      {reads.length ? groups.filter((g) => g.list.length).map((g) => (
        <Section key={g.label} label={`${g.label} · ${g.list.length}`} gap={0}>{g.list.map((r) => <ReadRow key={r.id} r={r} />)}</Section>
      )) : <Empty text="Nothing on your list yet. Add the book on your nightstand first." />}
    </View>
  );
}

function ReadRow({ r }: { r: Read }) {
  const t = useTheme();
  const icon = (READ_KINDS.find((k) => k.value === r.kind)?.icon ?? 'bookmark-outline') as 'book-outline';
  const n = liveHighlights(r).length;
  return (
    <Pressable onPress={() => router.push({ pathname: '/read', params: { id: r.id } })} accessibilityRole="button" accessibilityLabel={`${r.title}${r.by ? ` by ${r.by}` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.lineSoft, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <View style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: t.block, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={t.ink2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="bodyMedium" numberOfLines={2}>{r.title}</T>
        <T v="small" c="mute" numberOfLines={1}>{[r.by, kindLabel(r.kind), r.rating ? '★'.repeat(r.rating) : null, n ? `${n} highlight${n === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}</T>
      </View>
      <Ionicons name="chevron-forward" size={14} color={t.faint} />
    </Pressable>
  );
}

// ---------- Highlights ----------

function HighlightsTab({ reads }: { reads: Read[] }) {
  const [fav, setFav] = useState(false);
  const all = reads.flatMap((r) => (r.highlights ?? []).map((h) => ({ r, h }))).filter(({ h }) => !fav || h.fav).sort((a, b) => b.h.at - a.h.at);
  // Add one here too (v1.24.1): pick what it's from (reading now first), and its page opens with the highlight box ready.
  const rank = { reading: 0, want: 1, done: 2 } as const;
  const from = [...reads].sort((a, b) => rank[a.status] - rank[b.status] || b.updatedAt - a.updatedAt).slice(0, 6);
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 8 }}>
        <T v="small" c="mute">{from.length ? 'Add a highlight from' : 'To keep a highlight, first add what you’re reading in the Reading tab.'}</T>
        {from.length ? (
          <Row wrap style={{ gap: 6 }}>
            {from.map((r) => <Chip key={r.id} label={`+ ${r.title}`} onPress={() => router.push({ pathname: '/read', params: { id: r.id, add: '1' } })} />)}
          </Row>
        ) : null}
      </View>
      <Row style={{ gap: 6 }}>
        <Chip label="All" active={!fav} onPress={() => setFav(false)} />
        <Chip label="♥ Favourites" active={fav} onPress={() => setFav(true)} />
      </Row>
      {all.length ? all.map(({ r, h }) => <HighlightItem key={h.id} r={r} hid={h.id} />)
        : <Empty text={fav ? 'No favourites yet. Tap ♥ on one you love; favourites come back more often.' : 'Highlights you keep from what you read show here, and one comes back on Today each day.'} />}
    </View>
  );
}

function HighlightItem({ r, hid }: { r: Read; hid: string }) {
  const t = useTheme();
  const h = r.highlights.find((x) => x.id === hid);
  if (!h) return null;
  return (
    <View style={{ gap: 6, borderLeftWidth: 2, borderColor: h.fav ? t.ember : t.field, paddingLeft: 14, opacity: h.hidden ? 0.55 : 1 }}>
      <T v="quote" selectable style={{ fontSize: 17, lineHeight: 23 }}>“{h.text}”</T>
      {h.note ? <T v="small" c="ink2">{h.note}</T> : null}
      <Row style={{ gap: 4 }}>
        <Pressable onPress={() => router.push({ pathname: '/read', params: { id: r.id } })} accessibilityRole="link" style={{ flex: 1 }}>
          <T v="meta" c="mute" numberOfLines={1}>{r.title}{h.where ? ` · ${fmtWhere(r.kind, h.where)}` : ''}</T>
        </Pressable>
        {h.hidden ? <Tag label="Not resurfaced" /> : null}
        <Btn small kind="quiet" icon={h.fav ? 'heart' : 'heart-outline'} label="" a11y={h.fav ? 'Unfavourite' : 'Favourite'} onPress={() => patchHighlight(r.id, h.id, { fav: !h.fav })} />
      </Row>
    </View>
  );
}
