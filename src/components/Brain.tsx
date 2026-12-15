import Ionicons from '@expo/vector-icons/Ionicons';
import {
  requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState,
  RecordingPresets, type RecordingOptions,
} from 'expo-audio';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Modal, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { candKey, fmtSecs, fmtWhere, inboxNotes, kindLabel, noteTitle, resurfaceCandidates } from '@/lib/brain';
import { addNote, ensureResurface, nextResurface, patchHighlight, patchNote, smooth } from '@/lib/brainActions';
import { tap, tick } from '@/lib/haptics';
import { addPhotos, addVoice, useMediaUri } from '@/lib/media';
import { selectAreas, selectNotes, selectReads, useStore } from '@/lib/store';
import type { Media, Note } from '@/lib/types';
import { radius, useTheme } from '@/theme';
import { Btn, Chip, Field, Muted, Row, Section, T, Tag } from './ui';

const native = Platform.OS !== 'web';

// ---------- photos ----------

/** A photo thumbnail; tap opens it full screen. */
export function PhotoThumb({ m, size = 76, onRemove }: { m: Media; size?: number; onRemove?: () => void }) {
  const t = useTheme();
  const uri = useMediaUri(m);
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => uri && uri !== 'missing' && setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Photo. Tap to open"
        style={({ pressed }) => ({ width: size, height: size, borderRadius: radius.m, overflow: 'hidden', backgroundColor: t.block, opacity: pressed ? 0.85 : 1,
          alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.line })}>
        {uri && uri !== 'missing' ? <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="cover" accessibilityIgnoresInvertColors />
          : uri === 'missing' ? <Ionicons name="cloud-upload-outline" size={18} color={t.faint} accessibilityLabel="Still uploading from another device" />
            : <ActivityIndicator size="small" color={t.faint} />}
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove photo" hitSlop={8}
          style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={13} color={t.onInk} />
        </Pressable>
      ) : null}
      {open && uri && uri !== 'missing' ? <PhotoViewer uri={uri} m={m} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

function PhotoViewer({ uri, m, onClose }: { uri: string; m: Media; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: native }).start(); }, []);
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', opacity: fade }}>
        <Pressable style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 }} onPress={onClose} accessibilityLabel="Close photo">
          <Image source={{ uri }} resizeMode="contain" accessibilityIgnoresInvertColors
            style={{ width: '100%', height: '100%', maxWidth: m.w ?? undefined, maxHeight: m.h ?? undefined }} />
        </Pressable>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}
          style={{ position: 'absolute', top: insets.top + 12, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

// ---------- voice ----------

/** Play a voice note: play / pause, a thin progress line, time. */
export function VoicePlayer({ m, onRemove }: { m: Media; onRemove?: () => void }) {
  const t = useTheme();
  const uri = useMediaUri(m);
  const ready = uri && uri !== 'missing' ? uri : null;
  const player = useAudioPlayer(ready ? { uri: ready } : null);
  const st = useAudioPlayerStatus(player);
  const total = st.duration > 0 ? st.duration : m.secs ?? 0;
  useEffect(() => { if (st.didJustFinish) { player.seekTo(0); player.pause(); } }, [st.didJustFinish]);
  const toggle = () => {
    if (!ready) return;
    tap();
    if (st.playing) player.pause();
    else { void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {}); player.play(); }
  };
  const pct = total ? Math.min(1, st.currentTime / total) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: t.field, borderRadius: radius.l, paddingVertical: 8, paddingLeft: 8, paddingRight: 12, minWidth: 200, flexShrink: 1, backgroundColor: t.ground }}>
      <Pressable onPress={toggle} disabled={!ready} accessibilityRole="button" accessibilityLabel={st.playing ? 'Pause voice note' : `Play voice note, ${fmtSecs(m.secs ?? 0)}`}
        style={({ pressed }) => ({ width: 34, height: 34, borderRadius: 17, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center', opacity: !ready ? 0.35 : pressed ? 0.8 : 1 })}>
        {uri === null ? <ActivityIndicator size="small" color={t.onInk} /> : <Ionicons name={st.playing ? 'pause' : 'play'} size={16} color={t.onInk} style={{ marginLeft: st.playing ? 0 : 2 }} />}
      </Pressable>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: t.line, overflow: 'hidden' }}>
          <View style={{ width: `${pct * 100}%`, height: 3, backgroundColor: t.ember }} />
        </View>
        <T v="meta" c="mute">{uri === 'missing' ? 'Still uploading from another device' : st.playing || st.currentTime > 0 ? `${fmtSecs(st.currentTime)} / ${fmtSecs(total)}` : `Voice note · ${fmtSecs(total)}`}</T>
      </View>
      {onRemove ? (
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove voice note" hitSlop={8}>
          <Ionicons name="close" size={16} color={t.faint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Web: record as MP4/AAC where the browser can (plays on iPhones too), else WebM. */
function recordingOptions(): { opts: RecordingOptions; ext: string } {
  const base: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };
  if (Platform.OS !== 'web') return { opts: base, ext: 'm4a' };
  const MR = (globalThis as { MediaRecorder?: { isTypeSupported?: (t: string) => boolean } }).MediaRecorder;
  const mp4 = !!MR?.isTypeSupported?.('audio/mp4');
  return { opts: { ...base, web: { mimeType: mp4 ? 'audio/mp4' : 'audio/webm', bitsPerSecond: 64000 } }, ext: mp4 ? 'm4a' : 'webm' };
}
const MAX_SECS = 300;

/** Recording in progress: a breathing ember dot, the time, Cancel and Done. Starts recording as soon as it shows. */
export function VoiceRecorder({ onDone, onClose }: { onDone: (m: Media) => void; onClose: () => void }) {
  const t = useTheme();
  const [{ opts, ext }] = useState(recordingOptions);
  const rec = useAudioRecorder(opts);
  const st = useAudioRecorderState(rec, 250);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;
  const started = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await requestRecordingPermissionsAsync();
        if (!p.granted) { if (alive) setProblem(native ? 'Buddy can\'t use the microphone. Allow it in your phone\'s Settings → Buddy → Microphone.' : 'Your browser didn\'t allow the microphone.'); return; }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await rec.prepareToRecordAsync();
        if (!alive) return;
        rec.record();
        started.current = true;
        tick();
      } catch (e) {
        if (alive) setProblem(`Couldn't start recording${e instanceof Error && e.message ? `: ${e.message}` : '.'}`);
      }
    })();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: native }),
    ]));
    loop.start();
    return () => {
      alive = false; loop.stop();
      if (started.current) { started.current = false; void rec.stop().catch(() => {}); }
      void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, []);

  const secs = st.durationMillis / 1000;
  const finish = async () => {
    if (!started.current || saving) return;
    setSaving(true);
    try {
      started.current = false;
      await rec.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = rec.uri ?? st.url;
      if (!uri) throw new Error('no file');
      const m = await addVoice(uri, Math.max(secs, 1), ext);
      tap();
      onDone(m);
    } catch {
      setProblem('That recording didn\'t save. Try again?');
      setSaving(false);
    }
  };
  useEffect(() => { if (secs >= MAX_SECS) void finish(); }, [secs >= MAX_SECS]);

  if (problem) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.l, backgroundColor: t.block }}>
        <Ionicons name="mic-off-outline" size={18} color={t.ember} />
        <T v="small" c="ink2" style={{ flex: 1 }}>{problem}</T>
        <Btn small kind="quiet" label="Close" onPress={onClose} />
      </View>
    );
  }
  return (
    <View accessibilityLabel={`Recording, ${fmtSecs(secs)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.l, backgroundColor: t.block }}>
      <Animated.View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.ember, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] }} />
      <T v="bodyMedium" style={{ fontVariant: ['tabular-nums'] }}>{fmtSecs(secs)}</T>
      <T v="meta" c="mute" style={{ flex: 1 }}>{secs > MAX_SECS - 30 ? `Stops at ${fmtSecs(MAX_SECS)}` : 'Recording…'}</T>
      <Btn small kind="quiet" label="Cancel" onPress={onClose} />
      <Btn small icon="checkmark" label={saving ? 'Saving' : 'Done'} disabled={saving || !st.isRecording} onPress={() => void finish()} />
    </View>
  );
}

// ---------- attach + show ----------

/** Photo / Camera / Voice buttons. New items come back through `onAdd`. */
export function AttachBar({ onAdd, compact }: { onAdd: (m: Media[]) => void; compact?: boolean }) {
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photos = async (from: 'library' | 'camera') => {
    setNote(null); setBusy(true);
    try {
      const r = await addPhotos(from);
      if (r === 'denied') setNote('Buddy can\'t use the camera. Allow it in your phone\'s Settings → Buddy → Camera.');
      else if (r.length) { tap(); onAdd(r); }
    } catch {
      setNote('That photo didn\'t load. Try another?');
    } finally { setBusy(false); }
  };
  if (recording) return <VoiceRecorder onDone={(m) => { setRecording(false); onAdd([m]); }} onClose={() => setRecording(false)} />;
  return (
    <View style={{ gap: 6 }}>
      <Row wrap style={{ gap: 4 }}>
        <Btn small kind="ghost" icon="image-outline" label={compact ? '' : 'Photo'} a11y="Add a photo" disabled={busy} onPress={() => void photos('library')} />
        {native ? <Btn small kind="ghost" icon="camera-outline" label={compact ? '' : 'Camera'} a11y="Take a photo" disabled={busy} onPress={() => void photos('camera')} /> : null}
        <Btn small kind="ghost" icon="mic-outline" label={compact ? '' : 'Voice'} a11y="Record a voice note" disabled={busy} onPress={() => { setNote(null); setRecording(true); }} />
        {busy ? <ActivityIndicator size="small" /> : null}
      </Row>
      {note ? <Muted>{note}</Muted> : null}
    </View>
  );
}

/** Photos as a row of thumbnails, then voice notes. */
export function MediaStrip({ media, onRemove, size }: { media?: Media[]; onRemove?: (m: Media) => void; size?: number }) {
  const photos = (media ?? []).filter((m) => m.kind === 'photo');
  const voices = (media ?? []).filter((m) => m.kind === 'voice');
  if (!photos.length && !voices.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {photos.length ? (
        <Row wrap style={{ gap: 8 }}>
          {photos.map((m) => <PhotoThumb key={m.id} m={m} size={size} onRemove={onRemove ? () => onRemove(m) : undefined} />)}
        </Row>
      ) : null}
      {voices.map((m) => <VoicePlayer key={m.id} m={m} onRemove={onRemove ? () => onRemove(m) : undefined} />)}
    </View>
  );
}

// ---------- rows ----------

/** A note in a list: title, two lines of the rest, media icons, area and tags. Tap opens it. */
export function NoteRow({ n, right }: { n: Note; right?: React.ReactNode }) {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const area = areas.find((a) => a.id === n.areaId);
  const title = noteTitle(n.text) || (n.media?.length ? (n.media[0].kind === 'voice' ? 'Voice note' : 'Photo') : 'Note');
  const rest = n.text.trim().split('\n').slice(1).join(' ').trim();
  const photos = (n.media ?? []).filter((m) => m.kind === 'photo');
  const voices = (n.media ?? []).filter((m) => m.kind === 'voice');
  return (
    <Pressable onPress={() => router.push({ pathname: '/note', params: { id: n.id } })} accessibilityRole="button" accessibilityLabel={`${n.pinned ? 'Pinned note' : 'Note'}: ${title}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: t.lineSoft, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ gap: 6 }}>
          {n.pinned ? <Ionicons name="pin" size={15} color={t.ember} accessibilityLabel="Pinned" /> : null}
          <T v="bodyMedium" numberOfLines={2} style={{ flex: 1 }}>{title}</T>
        </Row>
        {rest ? <T v="small" c="mute" numberOfLines={2}>{rest}</T> : null}
        <Row wrap style={{ gap: 6 }}>
          {n.pinned ? <Tag label="Pinned" color={t.ember} /> : null}
          {voices.length ? <Tag label={`🎙 ${fmtSecs(voices[0].secs ?? 0)}${voices.length > 1 ? ` +${voices.length - 1}` : ''}`} /> : null}
          {area ? <Tag label={area.name} color={area.color} /> : null}
          {(n.tags ?? []).map((x) => <Tag key={x} label={`#${x}`} />)}
          {n.became ? <Tag label={`→ ${{ task: 'Task', goal: 'Goal', entry: 'Journal', spark: 'Spark', read: 'Reading list' }[n.became.kind]}`} /> : null}
        </Row>
        {right}
      </View>
      {photos[0] ? <PhotoThumb m={photos[0]} size={56} /> : null}
    </Pressable>
  );
}

// ---------- Today ----------

/** A fresh note on a full page (v1.26.0). Notes tab: straight into your notes (`filed`), in this area. */
export function newNote(areaId?: string | null, filed = true) {
  router.push({ pathname: '/note', params: { new: '1', ...(filed ? { filed: '1' } : {}), ...(areaId ? { areaId } : {}) } });
}

/** One-line jot with Photo and Voice next to it: everything lands in the Inbox. */
export function Jot({ autoFocus, onSaved, filed, areaId, placeholder, label }: {
  autoFocus?: boolean; onSaved?: (n: Note) => void;
  /** Notes tab: save straight into notes (not the Inbox), in this area unless the line names one. */
  filed?: boolean; areaId?: string | null; placeholder?: string; label?: string;
}) {
  const [text, setText] = useState('');
  const [media, setMedia] = useState<Media[]>([]);
  const save = () => {
    const n = addNote(text, media, { filed, areaId });
    if (n) { setText(''); setMedia([]); onSaved?.(n); }
  };
  const expand = () => {
    if (!text.trim() && !media.length) { newNote(areaId, !!filed); return; }
    const n = addNote(text, media, { filed, areaId });
    if (!n) return;
    setText(''); setMedia([]);
    router.push({ pathname: '/note', params: { id: n.id } });
  };
  return (
    <View style={{ gap: 8 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={text} onChangeText={setText} onSubmitEditing={save} returnKeyType="done" submitBehavior="submit" autoFocus={autoFocus}
            placeholder={placeholder ?? 'Jot an idea… #work #idea'} accessibilityLabel={label ?? 'New note'} />
        </View>
        <Btn label="Save" icon="arrow-up" onPress={save} disabled={!text.trim() && !media.length} />
      </Row>
      <MediaStrip media={media} size={56} onRemove={(m) => setMedia((x) => x.filter((y) => y.id !== m.id))} />
      <Row style={{ gap: 4, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <AttachBar compact onAdd={(m) => { smooth(); setMedia((x) => [...x, ...m]); }} />
        </View>
        {/* v1.26.0: carry on writing on a full page (what's typed so far comes along). */}
        <Btn small kind="quiet" icon="expand-outline" label="Full page" a11y="Write on a full page" onPress={expand} />
      </Row>
    </View>
  );
}

/** The day's resurfaced highlight (or pinned note): quote, where it's from, ♥ / Another / Not again. */
export function Resurfaced({ d }: { d: string }) {
  const t = useTheme();
  const pick = useStore((s) => s.journal[d]?.resurface);
  const read = useStore((s) => (pick?.readId ? s.reads[pick.readId] : undefined));
  const note = useStore((s) => (pick?.kind === 'note' ? s.notes[pick.id] : undefined));
  const h = pick?.kind === 'highlight' ? read?.highlights?.find((x) => x.id === pick.id) : undefined;
  // A note that's no longer pinned, or a highlight marked "Not again", leaves Today at once (even before a new pick).
  if (!pick || (!h && !note) || read?.deleted || note?.deleted || (note && (!note.pinned || !note.text.trim())) || h?.hidden) return null;
  const text = h ? h.text : noteTitle(note!.text, 400);
  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => router.push(h ? { pathname: '/read', params: { id: read!.id } } : { pathname: '/note', params: { id: note!.id } })}
        accessibilityRole="button" accessibilityLabel={`${h ? 'Highlight' : 'Pinned note'}: ${text}. Open`}
        style={({ pressed }) => ({ borderLeftWidth: 2, borderColor: t.ember, paddingLeft: 14, gap: 6, opacity: pressed ? 0.75 : 1 })}>
        <T v="quote" selectable>{h ? `“${text}”` : text}</T>
        <T v="meta" c="mute">{h ? `${read!.title}${read!.by ? ` · ${read!.by}` : ''}${h.where ? ` · ${fmtWhere(read!.kind, h.where)}` : ''}` : 'A note you pinned'}</T>
        {h?.note ? <T v="small" c="ink2">{h.note}</T> : null}
      </Pressable>
      <Row style={{ gap: 2 }}>
        {h ? <Btn small kind="quiet" icon={h.fav ? 'heart' : 'heart-outline'} label={h.fav ? 'Favourite' : 'Love it'} a11y={h.fav ? 'Unfavourite this highlight' : 'Favourite this highlight'}
          onPress={() => { tick(); patchHighlight(read!.id, h.id, { fav: !h.fav }); }} /> : null}
        <Btn small kind="quiet" icon="refresh" label="Another" onPress={() => nextResurface(d)} />
        {h ? <Btn small kind="quiet" icon="eye-off-outline" label="Not again" onPress={() => { patchHighlight(read!.id, h.id, { hidden: true }); nextResurface(d); }} />
          : <Btn small kind="quiet" icon="pin-outline" label="Unpin" onPress={() => { patchNote(note!.id, { pinned: false }); nextResurface(d); }} />}
      </Row>
    </View>
  );
}

/**
 * Today's "Second brain" card (v1.21.0): the day's resurfaced highlight, a jot line (with photo and voice), how many
 * notes wait in the Inbox, and what you're reading now. `compact` (evening): only the highlight.
 */
export function BrainCard({ d, compact }: { d: string; compact?: boolean }) {
  const notes = useStore(useShallow(selectNotes));
  const reads = useStore(useShallow(selectReads));
  const hasPick = useStore((s) => !!s.journal[d]?.resurface);
  // What may come back on Today, as one string, so pinning or unpinning a note (here or on another device) picks again.
  const cands = resurfaceCandidates(reads, notes).map(candKey).sort().join(' ');
  // Pick the day's highlight a moment after opening, so a sync can bring in one another device already picked.
  // With nothing left to show, a pick that's gone stale is cleared (ensureResurface does both).
  useEffect(() => {
    if (!cands && !hasPick) return;
    const id = setTimeout(() => ensureResurface(d), hasPick ? 0 : 2000);
    return () => clearTimeout(id);
  }, [d, cands, hasPick]);
  const inbox = inboxNotes(notes);
  const reading = reads.filter((r) => r.status === 'reading');
  const open = (tab?: string) => router.push(tab ? { pathname: '/notes', params: { tab } } : '/notes');

  if (compact) {
    return hasPick ? <Section label="Worth remembering" gap={10}><Resurfaced d={d} /></Section> : null;
  }
  if (!notes.length && !reads.length) {
    return (
      <Section label="Second brain" gap={8}>
        <T v="small" c="ink2">Catch ideas, notes, photos and voice notes in one place, keep what you read, and Buddy brings a highlight back each day.</T>
        <Jot />
      </Section>
    );
  }
  return (
    <Section label="Second brain" right={<Btn small kind="quiet" label="Notes" icon="bulb-outline" a11y="Open Notes" onPress={() => open()} />} gap={14}>
      <Resurfaced d={d} />
      <Jot />
      <Row wrap style={{ gap: 6 }}>
        {inbox.length ? <Chip label={`${inbox.length} to sort`} onPress={() => open('inbox')} /> : <T v="small" c="mute">Inbox clear.</T>}
        {reading.slice(0, 2).map((r) => (
          <Chip key={r.id} label={`${kindLabel(r.kind) === 'Book' ? '📖' : '▸'} ${r.title}`} onPress={() => router.push({ pathname: '/read', params: { id: r.id, add: '1' } })} />
        ))}
      </Row>
    </Section>
  );
}
