import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { LayoutAnimation, Platform, Pressable, View } from 'react-native';
import { BuddyFace, Thinking, useLook } from '@/components/Buddy';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Field, Muted, Row, Tag, T } from '@/components/ui';
import { MicButton, useVoice, VoiceBar, voiceBusy } from '@/components/Voice';
import { askAI } from '@/lib/ai';
import type { BuddyAction, Undo } from '@/lib/buddy';
import { actionData, applyAction, runUndo } from '@/lib/buddyChat';
import { useBuddy } from '@/lib/buddyStore';
import { pad } from '@/lib/dates';
import { DUMP_MAX, dumpSystem, localDump, parseDumpReply, toDrafts, type DumpDraft } from '@/lib/dump';
import { useDump } from '@/lib/dumpStore';
import { privateFactSaid } from '@/lib/facts';
import { success, tap, tick } from '@/lib/haptics';
import { getMoney } from '@/lib/moneyActions';
import { today, uid, useStore } from '@/lib/store';
import { supabase, syncConfigured } from '@/lib/supabase';
import { useSyncStatus } from '@/lib/sync';
import { useJournalDay } from '@/lib/useJournalDay';
import { voiceAllowed } from '@/lib/voiceText';
import { radius, useTheme } from '@/theme';

const soft = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); };

/** Words → items: the AI's list when one answers with a list, else the plain sentence-by-sentence reading. */
async function sortDump(text: string): Promise<{ drafts: DumpDraft[]; plain: boolean }> {
  const data = actionData(text);
  const plain = () => ({ drafts: localDump(text, data), plain: true });
  // Something they marked private stays on the device.
  if (privateFactSaid(text)) return plain();
  const now = new Date();
  const system = dumpSystem({
    today: today(), time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    categories: getMoney().categories.map((c) => c.name),
    drift: Object.values(useStore.getState().drift ?? {}).filter((d) => !d.deleted).map((d) => d.name).slice(0, 30),
  });
  try {
    const r = await askAI({ system, lean: () => system, messages: [{ role: 'user', content: text }], effort: 'low', brain: 'everyday' });
    const list = parseDumpReply(r.text);
    const drafts = list ? toDrafts(list, text, data) : [];
    return drafts.length ? { drafts, plain: false } : plain();
  } catch {
    return plain();
  }
}

/**
 * Brain dump (v1.53.0): talk or type everything on your mind, see it split into pieces, untick what's wrong and keep the
 * rest. One Undo takes it all back.
 */
export default function Dump() {
  const t = useTheme();
  const text = useDump((s) => s.text);
  const setText = useDump((s) => s.set);
  const { day } = useJournalDay();
  const [drafts, setDrafts] = useState<DumpDraft[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [plain, setPlain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState<{ count: number; undo: Undo[]; entry: string | null; words: string } | null>(null);
  const signedOut = useSyncStatus((s) => s.status === 'signed-out');
  const voiceOn = useBuddy((s) => voiceAllowed(s));
  const voice = useVoice((said) => { const cur = useDump.getState().text.trimEnd(); setText(`${cur}${cur ? '\n' : ''}${said}`.slice(0, DUMP_MAX)); });
  const listening = voiceBusy(voice);
  const canTalk = voiceOn && !!supabase && syncConfigured && !signedOut;

  const sort = async () => {
    if (!text.trim() || busy) return;
    tap(); soft(); setBusy(true); setKept(null);
    const r = await sortDump(text.trim());
    soft(); setBusy(false);
    setPlain(r.plain);
    setOff(new Set(r.drafts.filter((x) => !x.keep).map((x) => x.key)));
    setDrafts(r.drafts);
  };

  const keeping = drafts?.filter((x) => !off.has(x.key)) ?? [];
  const keep = () => {
    soft(); success();
    const undo: Undo[] = [];
    let entry: string | null = null;
    for (const d of keeping) {
      if (d.action) { const u = applyAction(d.action, day); if (u) undo.push(u); continue; }
      const now = Date.now();
      entry = uid();
      useStore.getState().upsert('entries', { id: entry, date: day, createdAt: now, updatedAt: now, kind: 'free', body: d.body });
    }
    setKept({ count: keeping.length, undo, entry, words: text });
    setDrafts(null);
    setText('');
  };
  const takeBack = () => {
    if (!kept) return;
    soft(); tick();
    // Newest first, so a record changed twice ends up as it was to begin with.
    [...kept.undo].reverse().forEach(runUndo);
    if (kept.entry) useStore.getState().remove('entries', kept.entry);
    setText(kept.words);
    setKept(null);
  };

  return (
    <Sheet title="Brain dump" onClose={() => closeSheet()}
      footer={drafts ? (
        <Row wrap>
          <Btn icon="checkmark" label={keeping.length ? `Keep ${keeping.length}` : 'Keep'} onPress={keep} disabled={!keeping.length} />
          <Btn kind="quiet" label="Back to my words" onPress={() => { soft(); setDrafts(null); }} />
        </Row>
      ) : undefined}>
      {kept ? (
        <Row style={{ gap: 10 }}>
          <BuddyFace size={32} />
          <View style={{ flex: 1 }} accessibilityLiveRegion="polite"><T>{`Kept ${kept.count}. Head lighter?`}</T></View>
          <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={takeBack} />
        </Row>
      ) : null}
      {busy ? <Thinking /> : drafts ? (
        <>
          <Muted>{plain ? 'No AI could sort this, so I split it sentence by sentence. Untick anything you don’t want.' : 'Untick anything I got wrong. Nothing is saved until you tap Keep.'}</Muted>
          {!drafts.length ? <Muted>I couldn’t find anything to keep in that.</Muted> : null}
          {drafts.map((d) => (
            <DraftRow key={d.key} draft={d} on={!off.has(d.key)}
              onToggle={() => { tick(); const next = new Set(off); if (next.has(d.key)) next.delete(d.key); else next.add(d.key); setOff(next); }} />
          ))}
        </>
      ) : (
        <>
          {!kept ? <Muted>Everything on your mind, in any order: things to do, money spent, ideas, how you feel. I’ll sort it out.</Muted> : null}
          <Field big multiline value={text} onChangeText={(v) => { setText(v.slice(0, DUMP_MAX)); setKept(null); }} accessibilityLabel="Your brain dump"
            placeholder="Spent 45k on coffee. Need to call the bank Monday. Feeling a bit flat…" autoFocus={!text} style={{ minHeight: 140 }} />
          {listening ? <Row style={{ alignItems: 'flex-end', gap: 8 }}><VoiceBar v={voice} doneLabel="Done" doneIcon="checkmark" /></Row> : (
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Btn icon="sparkles-outline" label="Sort it out" onPress={() => void sort()} disabled={!text.trim()} />
              {canTalk ? <MicButton onPress={voice.start} label="Talk it out" /> : null}
            </Row>
          )}
          <Muted style={{ fontSize: 13 }}>Your words go to whichever AI answers, like a chat message. The rest of your life stays out of it.</Muted>
        </>
      )}
    </Sheet>
  );
}

function DraftRow({ draft, on, onToggle }: { draft: DumpDraft; on: boolean; onToggle: () => void }) {
  return draft.action
    ? <ActionRow action={draft.action} on={on} onToggle={onToggle} />
    : <Line icon="book-outline" label="Journal entry" title={draft.body ?? ''} details={[]} on={on} onToggle={onToggle} />;
}

function ActionRow({ action, on, onToggle }: { action: BuddyAction; on: boolean; onToggle: () => void }) {
  const look = useLook(action);
  return <Line icon={look.icon} label={look.label} title={look.title ?? ''} details={look.details} on={on} onToggle={onToggle} />;
}

function Line({ icon, label, title, details, on, onToggle }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; title: string; details: string[]; on: boolean; onToggle: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onToggle} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`${label}: ${title}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: t.field, borderRadius: radius.l, padding: 12, opacity: pressed ? 0.7 : on ? 1 : 0.5 })}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? t.ink : t.mute} />
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ gap: 6 }}>
          <Ionicons name={icon} size={14} color={t.ember} />
          <T v="label" c="mute">{label}</T>
        </Row>
        {title ? <T v="body">{title}</T> : null}
        {details.length ? <Row wrap style={{ gap: 6 }}>{details.map((x) => <Tag key={x} label={x} />)}</Row> : null}
      </View>
    </Pressable>
  );
}
