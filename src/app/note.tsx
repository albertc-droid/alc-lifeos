import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, TextInput, View, type ScrollViewInstance, type TextInputInstance, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { AttachBar, MediaStrip } from '@/components/Brain';
import { Sheet } from '@/components/Sheet';
import { Btn, Chip, ConfirmBtn, Empty, Field, GlassIconButton, Muted, RemoveX, Row, Screen, Section, T } from '@/components/ui';
import { BECAME, joinNote, newHashtags, splitNote } from '@/lib/brain';
import { fileNote, patchNote, removeNote, smooth, turnNote, type TurnInto } from '@/lib/brainActions';
import { fmtLong } from '@/lib/dates';
import { tap, tick } from '@/lib/haptics';
import { forgetMedia } from '@/lib/media';
import { continueList, indent, insertDivider, moveLines, outdent, toggleBullet, toggleQuote, type Edit, type Sel } from '@/lib/noteFormat';
import { selectAreas, uid, useStore } from '@/lib/store';
import type { Media, Note } from '@/lib/types';
import { font, PAGE, useTheme } from '@/theme';

const TURN: { as: TurnInto; label: string }[] = [
  { as: 'task', label: 'Task' }, { as: 'goal', label: 'Goal' }, { as: 'journal', label: 'Journal entry' },
  { as: 'reading', label: 'Reading list' }, { as: 'spark', label: 'Spark' },
];

const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;
const ios = Platform.OS === 'ios';

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const timeOf = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * One note as a full page to write in (v1.26.0, user: "I much prefer the notes app in iOS, where I can type in a larger
 * page"). A big serif title line, then the body filling the screen; photos and voice notes in a toolbar that rides on
 * the keyboard; area, tags, turn into, file and delete behind ⋯. Saves as you type.
 * Params: `id` (open a note), or `new=1` (+ `filed=1`, `areaId`) for a fresh one, only stored once it has something in it.
 */
export default function NotePage() {
  const params = useLocalSearchParams<{ id?: string; new?: string; filed?: string; areaId?: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [id] = useState(() => params.id ?? uid());
  const n = useStore((s) => s.notes?.[id]);
  const fresh = params.new === '1';
  // Fixed for the life of the page: the text as it was, for "new #tags", and the start values of a fresh note.
  const [start] = useState(() => ({
    text: n?.text ?? '', createdAt: n?.createdAt ?? Date.now(), filed: params.filed === '1', areaId: params.areaId || null,
  }));
  const [{ title, body }, setParts] = useState(() => splitNote(n?.text ?? ''));
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState(false);
  const titleRef = useRef<TextInputInstance>(null);
  const bodyRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const geo = useRef({ viewH: 0, bodyY: 0, y: 0, caretAtEnd: true });
  const [titleH, setTitleH] = useState(0);
  const [viewH, setViewH] = useState(0);
  // Formatting (v1.27.0): where the cursor is in the body, and a selection to put back after a tool changes the text.
  const [inBody, setInBody] = useState(false);
  const sel = useRef<Sel>({ start: 0, end: 0 });
  const pending = useRef<Sel | null>(null);
  const [shared, setShared] = useState<string | null>(null);

  const write = (nextTitle: string, nextBody: string, media?: Media[]) => {
    setParts({ title: nextTitle, body: nextBody });
    const text = joinNote(nextTitle, nextBody);
    const cur = useStore.getState().notes[id];
    if (cur && !cur.deleted) patchNote(id, media ? { text, media } : { text });
    else if (text.trim() || media?.length) {
      // A fresh note is stored on its first letter (or photo), never empty.
      const note: Note = {
        id, text, areaId: start.areaId, tags: [], filed: start.filed, media: media ?? [],
        createdAt: start.createdAt, updatedAt: Date.now(),
      };
      useStore.getState().upsert('notes', note);
    }
  };

  // Website: grow both fields with their text (phones do this by themselves).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    for (const r of [titleRef, bodyRef]) {
      const el = r.current as unknown as HTMLTextAreaElement | null;
      if (!el?.style) continue;
      el.style.height = '0px';
      el.style.height = `${el.scrollHeight}px`;
    }
  });

  // Put the cursor back where a formatting tool left it, once the new text is on screen.
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    sel.current = p;
    const r = bodyRef.current as unknown as { setSelection?: (a: number, b: number) => void; setSelectionRange?: (a: number, b: number) => void } | null;
    if (Platform.OS === 'web') r?.setSelectionRange?.(p.start, p.end);
    else r?.setSelection?.(p.start, p.end);
  });

  // Leaving: new #words become tags (the area if one is named), and a note emptied out isn't kept.
  useEffect(() => () => {
    const cur = useStore.getState().notes[id];
    if (!cur || cur.deleted) return;
    if (!cur.text.trim() && !cur.media?.length && !cur.became) { removeNote(id); return; }
    const found = newHashtags(start.text, cur.text, selectAreas(useStore.getState()));
    const tags = [...new Set([...(cur.tags ?? []), ...found.tags])];
    if (found.tags.some((x) => !(cur.tags ?? []).includes(x)) || (found.areaId && !cur.areaId)) {
      patchNote(id, { tags, ...(found.areaId && !cur.areaId ? { areaId: found.areaId } : {}) });
    }
  }, []);

  if (!fresh && (!n || n.deleted)) return <Screen title="Not found" back><Empty text="This note isn't here any more." /></Screen>;

  const media = n?.media ?? [];
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/notes'));
  // Flip what's stored now, not what this screen last drew: two quick taps (or a sync landing between them) can't
  // both read the old value and leave the pin where it was.
  const togglePin = () => {
    const cur = useStore.getState().notes[id];
    if (!cur || cur.deleted) return;
    tap();
    patchNote(id, { pinned: !cur.pinned });
  };
  const done = () => { Keyboard.dismiss(); titleRef.current?.blur(); bodyRef.current?.blur(); };
  // Moving from the title to the body blurs one field before the other focuses: don't flash Done in between.
  const settle = () => setTimeout(() => setEditing(!!(titleRef.current?.isFocused() || bodyRef.current?.isFocused())), 60);
  const onTitle = (v: string) => {
    // Return in the title goes to the body (a pasted block too: its first line stays the title).
    const i = v.indexOf('\n');
    if (i < 0) { write(v, body); return; }
    write(v.slice(0, i), v.slice(i + 1) + (body ? (v.slice(i + 1) ? '\n' : '') + body : ''));
    bodyRef.current?.focus();
  };
  const onBody = (v: string) => {
    // Return on a bullet or quote line starts the next one the same way; return on an empty one ends the list.
    const c = continueList(body, v, sel.current.start);
    if (c) { pending.current = c.sel; write(title, c.text); return; }
    write(title, v);
  };
  const apply = (f: (text: string, s: Sel) => Edit) => {
    const r = f(body, sel.current);
    tick();
    if (r.text !== body) write(title, r.text);
    pending.current = r.sel;
    bodyRef.current?.focus();
  };
  const share = async () => {
    const text = joinNote(title, body).trim();
    if (!text) return;
    try {
      const nav = Platform.OS === 'web' ? (globalThis as { navigator?: { share?: unknown; clipboard?: { writeText: (x: string) => Promise<void> } } }).navigator : undefined;
      if (Platform.OS !== 'web' || nav?.share) { await Share.share({ message: text, title: title || undefined }); return; }
      await nav?.clipboard?.writeText(text);
      setShared('Copied');
    } catch {
      setShared(Platform.OS === 'web' ? 'Couldn\'t copy' : null);
    }
    setTimeout(() => setShared(null), 2000);
  };
  // Typing at the end of a long note: keep the line you're on above the keyboard.
  const follow = (h: number) => {
    const g = geo.current;
    if (!g.caretAtEnd || !g.viewH) return;
    const want = g.bodyY + h + 40 - g.viewH;
    if (want > g.y) scrollRef.current?.scrollTo({ y: want, animated: true });
  };
  const fill = Math.max(220, viewH - titleH - 120);
  const stamp = `${fmtLong(dayOf(start.createdAt))} at ${timeOf(start.createdAt)}`;
  const where = !n ? (start.filed ? 'Notes' : 'Inbox') : n.filed ? null : 'Inbox';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.ground }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      {/* Top bar: back, then pin and ⋯, and Done while the keyboard is up. */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <GlassIconButton icon="chevron-back" label="Back" onPress={leave} />
        <View style={{ flex: 1 }} />
        {/* Website: a click here must not take the cursor out of the note. It used to, and the blur hid Done, which slid
            these buttons sideways between press and release, so the click missed: the pin looked stuck (v1.28.1). */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
          {...(Platform.OS === 'web' ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : {})}>
        {n ? <GlassIconButton icon={n.pinned ? 'pin' : 'pin-outline'} label={n.pinned ? 'Pinned. Tap to unpin' : 'Pin note'} onPress={togglePin} on={!!n.pinned} /> : null}
        {n && (title || body) ? <GlassIconButton icon="share-outline" label="Share note" onPress={() => void share()} /> : null}
        {n ? <GlassIconButton icon="ellipsis-horizontal" label="Note options" onPress={() => { done(); setDetails(true); }} /> : null}
        {editing ? (
          <Pressable onPress={done} accessibilityRole="button" accessibilityLabel="Done" hitSlop={6}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: t.ember, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Ionicons name="checkmark" size={24} color="#fff" />
          </Pressable>
        ) : null}
        </View>
      </View>

      <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode={ios ? 'interactive' : 'none'}
        scrollEventThrottle={32}
        onScroll={(e) => { geo.current.y = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { geo.current.viewH = e.nativeEvent.layout.height; setViewH(e.nativeEvent.layout.height); }}
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 40 }}>
        <View style={{ maxWidth: PAGE, width: '100%', alignSelf: 'center' }}>
          {/* "Pinned" leads the date line in ember while the note is pinned, so it shows without looking at the top bar. */}
          <Row style={{ justifyContent: 'center', gap: 4, marginBottom: 14 }}>
            {n?.pinned ? (
              <>
                <Ionicons name="pin" size={12} color={t.ember} />
                <T v="meta" style={{ color: t.ember }}>Pinned</T>
                <T v="meta" c="mute">·</T>
              </>
            ) : null}
            <T v="meta" c="mute" style={{ textAlign: 'center' }}>{where ? `${where} · ` : ''}{stamp}</T>
          </Row>
          <TextInput ref={titleRef} value={title} onChangeText={onTitle} multiline scrollEnabled={false} autoFocus={fresh && !title}
            placeholder="Title" placeholderTextColor={t.faint} accessibilityLabel="Note title" autoCapitalize="sentences"
            onFocus={() => { setEditing(true); setInBody(false); }} onBlur={settle}
            onContentSizeChange={(e) => setTitleH(e.nativeEvent.contentSize.height)}
            style={[{ fontFamily: font.serifMedium, fontSize: 30, lineHeight: 36, letterSpacing: -0.4, color: t.ink, padding: 0, paddingVertical: 4 },
              webNoOutline]} />
          <View onLayout={(e) => { geo.current.bodyY = e.nativeEvent.layout.y; }}>
            <TextInput ref={bodyRef} value={body} multiline scrollEnabled={false} autoFocus={fresh && !!title && !body}
              placeholder={title || media.length ? '' : 'Start writing…'} placeholderTextColor={t.faint} accessibilityLabel="Note" autoCapitalize="sentences"
              onChangeText={onBody}
              onFocus={() => { setEditing(true); setInBody(true); }} onBlur={settle}
              onSelectionChange={(e) => { sel.current = e.nativeEvent.selection; geo.current.caretAtEnd = e.nativeEvent.selection.end >= body.length - 1; }}
              onKeyPress={(e) => { if (e.nativeEvent.key === 'Backspace' && !body) titleRef.current?.focus(); }}
              onContentSizeChange={(e) => follow(e.nativeEvent.contentSize.height)}
              textAlignVertical="top"
              style={[{ fontFamily: font.sans, fontSize: 17, lineHeight: 26, color: t.ink, padding: 0, paddingTop: 10, minHeight: fill },
                webNoOutline]} />
          </View>
          {media.length ? (
            <View style={{ marginTop: 16 }}>
              <MediaStrip media={media} onRemove={(m) => { forgetMedia(m); smooth(); patchNote(id, { media: media.filter((x) => x.id !== m.id) }); }} />
            </View>
          ) : null}
          {n?.became ? (
            <Row style={{ gap: 6, marginTop: 16 }}>
              <T v="small" c="mute">Turned into: {BECAME[n.became.kind]}</T>
              <Btn small kind="quiet" icon="open-outline" label="Open" onPress={() => openBecame(n)} />
            </Row>
          ) : null}
        </View>
      </ScrollView>

      {/* Toolbar: rides on the keyboard while typing, sits above the home bar otherwise. In the body it's the
          formatting bar (like Apple Notes), with photo, camera and voice at its end. */}
      <View style={{ borderTopWidth: 1, borderColor: t.lineSoft, paddingHorizontal: editing && inBody ? 8 : 16, paddingTop: 8, paddingBottom: editing ? 8 : Math.max(insets.bottom, 12), backgroundColor: t.ground }}>
        <View style={{ maxWidth: PAGE, width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {editing && inBody ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flex: 1 }}
              contentContainerStyle={{ alignItems: 'center', gap: 2 }}>
              <Tool label="Bulleted list" onPress={() => apply(toggleBullet)}><Ionicons name="list" size={22} color={t.ink} /></Tool>
              <Tool label="Outdent" onPress={() => apply(outdent)}><Indent out /></Tool>
              <Tool label="Indent" onPress={() => apply(indent)}><Indent /></Tool>
              <Tool label="Move line up" onPress={() => apply((x, s2) => moveLines(x, s2, -1))}><Ionicons name="arrow-up" size={20} color={t.ink} /></Tool>
              <Tool label="Move line down" onPress={() => apply((x, s2) => moveLines(x, s2, 1))}><Ionicons name="arrow-down" size={20} color={t.ink} /></Tool>
              <Tool label="Quote" onPress={() => apply(toggleQuote)}><Quote /></Tool>
              <Tool label="Divider line" onPress={() => apply(insertDivider)}><Ionicons name="remove-outline" size={24} color={t.ink} /></Tool>
              <View style={{ width: 1, height: 22, backgroundColor: t.line, marginHorizontal: 6 }} />
              <AttachBar compact onAdd={(m) => { smooth(); write(title, body, [...(useStore.getState().notes[id]?.media ?? []), ...m]); }} />
            </ScrollView>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                <AttachBar compact onAdd={(m) => { smooth(); write(title, body, [...(useStore.getState().notes[id]?.media ?? []), ...m]); }} />
              </View>
              <Muted style={{ fontSize: 12 }}>{shared ?? (n ? wordsLabel(joinNote(title, body)) : '')}</Muted>
            </>
          )}
        </View>
      </View>

      {details && n ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDetails(false)} statusBarTranslucent>
          <Sheet inModal title="Note" onClose={() => setDetails(false)}>
            <Details n={n} onGone={() => { setDetails(false); leave(); }} />
          </Sheet>
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** A formatting button: 40 × 38, ink icon, instant press feedback. */
function Tool({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ width: 42, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** Three lines and a small arrow: indent (arrow left of the lines, pointing in) or outdent (arrow right, pointing out). */
function Indent({ out }: { out?: boolean }) {
  const t = useTheme();
  const arrow = <Ionicons name={out ? 'caret-back' : 'caret-forward'} size={10} color={t.ink} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      {out ? null : arrow}
      <View style={{ gap: 3 }}>
        {[16, 12, 16].map((w, i) => <View key={i} style={{ width: w, height: 2, borderRadius: 1, backgroundColor: t.ink, alignSelf: out ? 'flex-start' : 'flex-end' }} />)}
      </View>
      {out ? arrow : null}
    </View>
  );
}

/** A quote bar beside a block of text. */
function Quote() {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: t.ink }} />
      <View style={{ width: 13, height: 12, borderRadius: 3, backgroundColor: t.ink, opacity: 0.85 }} />
    </View>
  );
}

const wordsLabel = (text: string) => {
  const w = text.trim() ? text.trim().split(/\s+/).length : 0;
  return w ? `${w} word${w === 1 ? '' : 's'} · Saved` : '';
};

function openBecame(n: Note) {
  const b = n.became;
  if (!b) return;
  if (b.kind === 'task') router.push({ pathname: '/task', params: { id: b.id } });
  else if (b.kind === 'entry') router.push({ pathname: '/entry', params: { id: b.id } });
  else if (b.kind === 'read') router.push({ pathname: '/read', params: { id: b.id } });
  else router.push('/goals');
}

/** Behind ⋯: life area, tags, turn it into something, file or back to the inbox, delete. */
function Details({ n, onGone }: { n: Note; onGone: () => void }) {
  const areas = useStore(useShallow(selectAreas));
  const [tag, setTag] = useState('');
  const addTag = () => {
    const x = tag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');
    if (x && !(n.tags ?? []).includes(x)) patchNote(n.id, { tags: [...(n.tags ?? []), x] });
    setTag('');
  };
  return (
    <>
      <Section label="Life area" gap={8}>
        <Row wrap style={{ gap: 6 }}>
          <Chip label="None" active={!n.areaId} onPress={() => patchNote(n.id, { areaId: null })} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={n.areaId === a.id} onPress={() => patchNote(n.id, { areaId: a.id })} />)}
        </Row>
      </Section>

      <Section label="Tags" gap={8} hint="Or type #idea anywhere in the note.">
        {(n.tags ?? []).length ? (
          <Row wrap style={{ gap: 6 }}>
            {(n.tags ?? []).map((x) => (
              <Row key={x} style={{ gap: 0 }}>
                <T v="smallMedium">#{x}</T>
                <RemoveX label={`Remove tag ${x}`} onPress={() => patchNote(n.id, { tags: (n.tags ?? []).filter((y) => y !== x) })} />
              </Row>
            ))}
          </Row>
        ) : null}
        <Field value={tag} onChangeText={setTag} onSubmitEditing={addTag} onBlur={() => { if (tag.trim()) addTag(); }} returnKeyType="done" placeholder="Add a tag" accessibilityLabel="Add a tag" autoCapitalize="none" />
      </Section>

      {!n.became ? (
        <Section label="Turn it into" gap={8} hint={n.media?.length ? 'A journal entry takes the photos and voice notes with it.' : undefined}>
          <Row wrap style={{ gap: 6 }}>
            {TURN.map((x) => <Chip key={x.as} label={x.label} onPress={() => { turnNote(n.id, x.as); }} />)}
          </Row>
        </Section>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        {!n.filed ? <Btn icon="checkmark" label="File it" onPress={() => { fileNote(n.id); onGone(); }} />
          : <Btn kind="ghost" icon="file-tray-outline" label="Back to inbox" onPress={() => patchNote(n.id, { filed: false })} />}
        <ConfirmBtn label="Delete" a11y="Delete note" onConfirm={() => { removeNote(n.id); onGone(); }} />
      </Row>
    </>
  );
}
