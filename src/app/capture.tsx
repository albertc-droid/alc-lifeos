import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Platform, Pressable, Text, View, type TextStyle } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { GrowInput } from '@/components/Buddy';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Row, Tag, type IconName } from '@/components/ui';
import { MicButton, useVoice, VoiceBar, voiceBusy } from '@/components/Voice';
import { useBuddy } from '@/lib/buddyStore';
import { readShare, takeShared } from '@/lib/share';
import { useSyncStatus } from '@/lib/sync';
import { syncConfigured } from '@/lib/supabase';
import { appendSpoken, voiceAllowed } from '@/lib/voiceText';
import { findByLink, isUrl, parseNoteLine, parseReadLine, sharedText } from '@/lib/brain';
import { addNote, addRead } from '@/lib/brainActions';
import { dueLabel } from '@/lib/dates';
import { tap, tick } from '@/lib/haptics';
import { parseQuickAdd } from '@/lib/quickAdd';
import { quickAddOptions, selectAreas, today, useStore } from '@/lib/store';
import { repeatText } from '@/lib/repeat';
import { withClock } from '@/lib/timeWords';
import type { Area, Read } from '@/lib/types';
import { parseFriction, parseSpark } from '@/lib/why';
import { font, radius, type, useTheme } from '@/theme';

type Kind = 'task' | 'note' | 'friction' | 'spark';

const KINDS: { value: Kind; label: string; icon: IconName; iconOn: IconName; placeholder: string; example: string; done: string; a11y: string }[] = [
  { value: 'task', label: 'Task', icon: 'checkbox-outline', iconOn: 'checkbox', placeholder: 'What needs doing?', example: 'Try “Pay rent fri 9am #money !1”', done: 'Add', a11y: 'New task' },
  { value: 'note', label: 'Note', icon: 'bulb-outline', iconOn: 'bulb', placeholder: 'What’s on your mind?', example: 'Ideas land in your inbox. Paste a link to save it for later.', done: 'Save', a11y: 'New note' },
  { value: 'friction', label: 'Bugged', icon: 'flash-outline', iconOn: 'flash', placeholder: 'What bugged you?', example: 'One line. It shows up in Sunday’s review.', done: 'Log', a11y: 'Something bugged me' },
  { value: 'spark', label: 'Spark', icon: 'sparkles-outline', iconOn: 'sparkles', placeholder: 'What lights you up?', example: 'One spark comes back on Today each day.', done: 'Save', a11y: 'New spark' },
];

/** Capture is one line, so a pasted or typed line break becomes a space. */
const oneLine = (v: string) => v.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
/** The shared text, as sent: held by +native-intent on phones; the website reads its own address. */
const arrived = () => takeShared() ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? readShare(window.location.href) : null);
const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;

const smooth = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(180, 'easeInEaseOut', 'opacity')); };

/** What capture understood from the line so far, as chips (area in its colour, day, priority, where it goes). */
function useChips(kind: Kind, text: string, areas: Area[], verbatim: boolean, listed: Read | undefined, only: boolean): { label: string; color?: string }[] {
  const d = today();
  return useMemo(() => {
    if (!text.trim()) return [];
    const area = (id?: string | null) => areas.find((a) => a.id === id);
    const out: { label: string; color?: string }[] = [];
    const withArea = (id?: string | null) => { const a = area(id); if (a) out.push({ label: a.name, color: a.color }); };
    if (kind === 'task') {
      const p = parseQuickAdd(oneLine(text), areas, d, quickAddOptions(useStore.getState().settings));
      withArea(p.areaId);
      if (p.due) out.push({ label: withClock(dueLabel(p.due, d).text, p.time) });
      if (p.repeat) out.push({ label: repeatText(p.repeat) });
      if (p.priority === 1) out.push({ label: 'High priority' });
      else if (p.priority === 3) out.push({ label: 'Low priority' });
      if (!p.due) out.push({ label: 'Inbox' });
    } else if (kind === 'note') {
      const link = isUrl(text.trim().split(/\s+/).pop() ?? '') ? parseReadLine(text, areas) : null;
      if (listed && only) out.push({ label: `${listed.status === 'done' ? 'Already read' : 'Already on your list'} · ${listed.title}` });
      else if (link && !listed) { out.push({ label: `Reading list · ${link.title}` }); withArea(link.areaId); }
      else {
        const p = verbatim ? { areaId: null, tags: [] as string[] } : parseNoteLine(text, areas);
        out.push({ label: 'Notes inbox' });
        if (listed) out.push({ label: 'Link already on your list' });
        withArea(p.areaId);
        p.tags.forEach((x) => out.push({ label: `#${x}` }));
      }
    } else if (kind === 'friction') {
      withArea(parseFriction(text, areas).areaId);
      out.push({ label: 'This week’s review' });
    } else {
      const c = parseSpark(text).category;
      if (c) out.push({ label: `#${c}` });
    }
    return out;
  }, [kind, text, areas, d, verbatim, listed, only]);
}

/** Quick capture from anywhere: the + menu, C on the website, or a Capture row in search (`text` fills the line in). */
export default function Capture() {
  const t = useTheme();
  // `kind` comes from the Quick capture widget (lifeos://capture?kind=note).
  // `from=share` (v1.67.0): the "Send to Buddy" Shortcut. It starts as a note (a link goes to the reading list) and keeps
  // its line breaks; nothing is saved until they tap the button, so a link can only ever fill the box in.
  const params = useLocalSearchParams<{ kind?: string; text?: string; from?: string; at?: string }>();
  const shared = params.from === 'share';
  const [kind, setKind] = useState<Kind>(KINDS.some((x) => x.value === params.kind) ? (params.kind as Kind) : shared ? 'note' : 'task');
  const [text, setText] = useState(() => (shared ? sharedText(arrived() ?? params.text ?? '') : typeof params.text === 'string' ? params.text : ''));
  // A second share while the sheet is already up.
  useEffect(() => {
    const next = shared ? takeShared() : null;
    if (next !== null) { setText(sharedText(next)); setKind('note'); saved.current = false; }
  }, [params.at]);
  const areas = useStore(useShallow(selectAreas));
  const k = KINDS.find((x) => x.value === kind)!;
  // A link that's on the reading list already (v1.68.1): on its own there's nothing to save, only to open; with words
  // around it, the words are kept as a note.
  const reads = useStore((s) => s.reads);
  const link = kind === 'note' && isUrl(text.trim().split(/\s+/).pop() ?? '');
  const listed = link ? findByLink(Object.values(reads ?? {}), parseReadLine(oneLine(text), areas)?.url) : undefined;
  const only = text.trim().split(/\s+/).filter((w) => !w.startsWith('#')).length === 1;
  const open = !!listed && only;
  const chips = useChips(kind, text, areas, shared, listed, only);
  const ready = !!text.trim();
  // Narrow screens or big text: drop the little icons before any word gets cut.
  const [pickerW, setPickerW] = useState(0);
  const icons = pickerW === 0 || pickerW >= 318;
  // Voice (v1.34.0): what's said is added to the line, so the chips show how it'll be saved before Add.
  const signedOut = useSyncStatus((s) => s.status === 'signed-out');
  const canTalk = useBuddy((x) => voiceAllowed(x)) && syncConfigured && !signedOut;
  const voice = useVoice((said) => setText((cur) => appendSpoken(cur, said)));

  // Enter can arrive twice on the website (key press and submit), so save once.
  const saved = useRef(false);
  const submit = () => {
    if (!ready || saved.current) return;
    if (listed && only) { saved.current = true; tap(); router.replace({ pathname: '/read', params: { id: listed.id } }); return; }
    const s = useStore.getState();
    // A shared message may have kept its lines; only a note holds more than one.
    const line = oneLine(text);
    // Something shared is someone else's words: saved as sent, its #hashtags left where they are.
    const ok = kind === 'task' ? s.quickAdd(line) : kind === 'note' ? (link && !listed ? addRead(line) : addNote(text, [], { verbatim: shared }))
      : kind === 'friction' ? s.logFriction(line, today()) : s.addSpark(line);
    if (ok) { saved.current = true; tap(); closeSheet(); }
  };

  return (
    <Sheet
      title={shared ? 'Send to Buddy' : 'Capture'}
      unsaved={!!text.trim()}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {kind === 'task' ? (
            <Btn kind="quiet" small label="More details" icon="open-outline"
              onPress={() => router.replace({ pathname: '/task', params: { title: text } })} />
          ) : <View />}
          {/* Quiet outline until there's something to save, then the full ink button. */}
          <Btn kind={ready ? 'primary' : 'ghost'} label={open ? 'Open it' : k.done} icon={open ? 'open-outline' : 'arrow-up'} onPress={submit} disabled={!ready} a11y={open ? 'Open the one on your reading list' : `${k.done} ${k.label.toLowerCase()}`} />
        </Row>
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel="What are you capturing?" onLayout={(e) => setPickerW(e.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.l + 2, backgroundColor: t.block }}>
        {KINDS.map((x) => {
          const on = x.value === kind;
          return (
            <Pressable key={x.value} accessibilityRole="radio" aria-checked={on} accessibilityLabel={x.label}
              onPress={() => { if (on) return; tick(); smooth(); setKind(x.value); }}
              style={({ pressed }) => ({
                flexGrow: 1, flexBasis: 'auto', minHeight: 40, borderRadius: radius.l - 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8,
                backgroundColor: on ? t.ink : pressed ? t.selected : 'transparent',
              })}>
              {icons ? <Ionicons name={on ? x.iconOn : x.icon} size={15} color={on ? t.onInk : t.mute} /> : null}
              <Text numberOfLines={1} maxFontSizeMultiplier={1.25} adjustsFontSizeToFit minimumFontScale={0.8}
                style={[on ? type.smallSemi : type.smallMedium, { color: on ? t.onInk : t.mute, flexShrink: 1 }]}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 10 }}>
        {voiceBusy(voice) ? (
          <Row style={{ alignItems: 'center' }}><VoiceBar v={voice} doneLabel="Done talking" doneIcon="checkmark" /></Row>
        ) : (
          // v1.38.1 (the user: "the typing spaces … too small"): a roomy box, two lines tall to start, larger
          // text, growing as you type; the mic sits inside it at the bottom right. Return still saves.
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderColor: t.field, borderRadius: radius.l + 6,
            backgroundColor: t.ground, paddingLeft: 16, paddingRight: canTalk ? 8 : 16 }}>
            <GrowInput
              key={kind}
              min={76}
              max={176}
              autoFocus
              value={text}
              onChangeText={(v) => setText(shared && kind === 'note' ? v : oneLine(v))}
              onSubmitEditing={submit}
              onKeyPress={(e) => {
                // Website: Enter saves (Shift+Enter too: capture is one line).
                const ne = e.nativeEvent as unknown as { key: string; isComposing?: boolean };
                if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.isComposing) {
                  (e as unknown as { preventDefault: () => void }).preventDefault();
                  submit();
                }
              }}
              returnKeyType="done"
              submitBehavior="submit"
              placeholder={k.placeholder}
              placeholderTextColor={t.faint}
              accessibilityLabel={k.a11y}
              maxFontSizeMultiplier={1.4}
              style={[{ flex: 1, fontFamily: font.sans, fontSize: 18, lineHeight: 25, color: t.ink, paddingTop: 13, paddingBottom: 13, textAlignVertical: 'top' }, webNoOutline]}
            />
            {canTalk ? <View style={{ paddingBottom: 8 }}><MicButton quiet size={44} onPress={voice.start} label={`Say the ${k.label.toLowerCase()}`} /></View> : null}
          </View>
        )}
        {chips.length ? (
          <View accessibilityLabel={`Will be saved as: ${chips.map((c) => c.label).join(', ')}`}
            style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, minHeight: 22 }}>
            {chips.map((c) => <Tag key={c.label} label={c.label} color={c.color} />)}
          </View>
        ) : (
          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={[type.meta, { color: t.faint, minHeight: 22, paddingTop: 3 }]}>{k.example}</Text>
        )}
      </View>
    </Sheet>
  );
}
