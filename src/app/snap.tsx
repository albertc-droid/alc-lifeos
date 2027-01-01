import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Switch, View } from 'react-native';
import { BuddyFace } from '@/components/Buddy';
import { ActionRow } from '@/components/DraftLine';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Muted, Row, T } from '@/components/ui';
import type { Undo } from '@/lib/buddy';
import { actionData, applyAction, runUndo } from '@/lib/buddyChat';
import { success, tap, tick } from '@/lib/haptics';
import { canSnap, keepReceipt, pickReceipt, readAnything, type Photo } from '@/lib/receiptRead';
import { settle } from '@/lib/settle';
import { toSnapDrafts, type SnapDraft } from '@/lib/snap';
import { selectSpends, today, useStore } from '@/lib/store';
import { useJournalDay } from '@/lib/useJournalDay';
import { radius, useTheme } from '@/theme';

type Step = { at: 'start'; msg?: string } | { at: 'reading'; photo: Photo } | { at: 'check'; photo: Photo; drafts: SnapDraft[]; by: string };

/**
 * Snap anything (v1.72.0): a photo or screenshot of a poster, a booking, a parking sign or a warranty card becomes tasks, trips,
 * renewals, spends or notes to tick. Nothing is saved before Keep, and one Undo takes it all back.
 */
export default function Snap() {
  const t = useTheme();
  const { day } = useJournalDay();
  const [step, setStep] = useState<Step>({ at: 'start' });
  const [off, setOff] = useState<Set<string>>(new Set());
  const [kept, setKept] = useState<{ count: number; undo: Undo[]; photo: boolean } | null>(null);
  const keepPhoto = useStore((s) => !!s.settings.keepSnaps);
  // A photo cancelled or replaced while it's being read: its answer is dropped.
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const go = (s: Step) => { settle(); setStep(s); };

  const snap = async (from: 'camera' | 'library') => {
    const mine = ++run.current;
    let photo: Photo | null | 'denied';
    try { photo = await pickReceipt(from); } catch { if (mine === run.current) go({ at: 'start', msg: 'That photo couldn’t be opened. Try another one.' }); return; }
    if (mine !== run.current || photo === null) return;
    if (photo === 'denied') { go({ at: 'start', msg: 'Buddy isn’t allowed to use the camera. Turn it on in the phone’s Settings → Buddy → Camera, or choose a photo.' }); return; }
    setKept(null);
    go({ at: 'reading', photo });
    try {
      const { items, by } = await readAnything(photo);
      if (mine !== run.current) return;
      const drafts = toSnapDrafts(items, { ...actionData(''), said: undefined, today: today(), spends: selectSpends(useStore.getState()) });
      if (!drafts.length) { go({ at: 'start', msg: 'I read it, but found nothing I could keep. Try a closer, sharper photo.' }); return; }
      setOff(new Set(drafts.filter((x) => !x.keep).map((x) => x.key)));
      go({ at: 'check', photo, drafts, by });
      tap();
    } catch (e) {
      if (mine === run.current) go({ at: 'start', msg: e instanceof Error ? e.message : 'Couldn’t read it.' });
    }
  };
  const cancel = () => { run.current++; go({ at: 'start' }); };

  const keeping = step.at === 'check' ? step.drafts.filter((x) => !off.has(x.key)) : [];
  const keep = () => {
    if (step.at !== 'check' || !keeping.length) return;
    success();
    const undo = keeping.map((x) => applyAction(x.action, day)).filter((u): u is Undo => !!u);
    if (keepPhoto) void keepReceipt(step.photo, nameOf(keeping[0]), today(), 'Snapped').catch(() => false);
    setKept({ count: keeping.length, undo, photo: keepPhoto });
    go({ at: 'start' });
  };
  const takeBack = () => {
    if (!kept) return;
    tick(); settle();
    [...kept.undo].reverse().forEach(runUndo);
    setKept(null);
  };

  return (
    <Sheet title="Snap anything" onClose={() => closeSheet()} unsaved={step.at === 'check'}
      footer={step.at === 'check' ? (
        <Row wrap>
          <Btn icon="checkmark" label={keeping.length ? `Keep ${keeping.length}` : 'Keep'} onPress={keep} disabled={!keeping.length} />
          <Btn kind="quiet" icon="refresh" label="Another photo" onPress={() => void snap(canSnap ? 'camera' : 'library')} />
          <Btn kind="quiet" label="Cancel" onPress={cancel} />
        </Row>
      ) : undefined}>
      {step.at === 'start' ? (
        <>
          {kept ? (
            <Row style={{ gap: 10 }}>
              <BuddyFace size={32} />
              <View style={{ flex: 1 }} accessibilityLiveRegion="polite"><T>{`Kept ${kept.count}.${kept.photo ? ' The photo is in Files → Snapped.' : ''}`}</T></View>
              <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={takeBack} />
            </Row>
          ) : <Muted>A concert poster, a flight booking, a parking sign, a warranty card. Show me, and I’ll work out what it’s for.</Muted>}
          <Row wrap>
            {canSnap ? <Btn icon="camera-outline" label="Take a photo" onPress={() => void snap('camera')} /> : null}
            <Btn kind={canSnap ? 'ghost' : 'primary'} icon="image-outline" label="Choose a photo or screenshot" onPress={() => void snap('library')} />
          </Row>
          {step.msg ? <T v="small" c="ember">{step.msg}</T> : null}
          <Muted style={{ fontSize: 13 }}>The photo goes to whichever service reads pictures, and isn’t kept there. Don’t snap passwords or card numbers.</Muted>
        </>
      ) : step.at === 'reading' ? (
        <Row style={{ gap: 14 }}>
          <Thumb photo={step.photo} />
          <View style={{ flex: 1, gap: 8 }} accessibilityLiveRegion="polite">
            <Row style={{ gap: 8 }}><ActivityIndicator color={t.mute} /><T v="bodyMedium">Having a look…</T></Row>
            <View style={{ alignItems: 'flex-start' }}><Btn small kind="quiet" label="Cancel" onPress={cancel} /></View>
          </View>
        </Row>
      ) : (
        <>
          <Row style={{ gap: 14 }}>
            <Thumb photo={step.photo} />
            <Muted style={{ flex: 1 }}>{`Check the dates against the photo. Untick anything I got wrong; nothing is saved until you tap Keep.${step.by ? ` Read by ${step.by}.` : ''}`}</Muted>
          </Row>
          {step.drafts.map((x) => (
            <ActionRow key={x.key} action={x.action} warn={x.warn} on={!off.has(x.key)}
              onToggle={() => { tick(); const next = new Set(off); if (next.has(x.key)) next.delete(x.key); else next.add(x.key); setOff(next); }} />
          ))}
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flex: 1 }}>Keep the photo in Files → Snapped</Muted>
            <Switch value={keepPhoto} onValueChange={(v) => useStore.getState().setSettings({ keepSnaps: v })} accessibilityLabel="Keep the photo in Files" />
          </Row>
        </>
      )}
    </Sheet>
  );
}

function nameOf(x: SnapDraft): string {
  const a = x.action;
  return (a.kind === 'add_task' ? a.title : a.kind === 'add_trip' ? a.name : a.kind === 'renewal' ? a.thing : a.kind === 'log_spend' ? a.note : a.kind === 'save_note' ? a.text.split('\n')[0] : '') || 'Photo';
}

function Thumb({ photo }: { photo: Photo }) {
  const t = useTheme();
  return <Image source={{ uri: photo.uri }} accessibilityLabel="Your photo" resizeMode="cover" style={{ width: 84, height: 112, borderRadius: radius.m, backgroundColor: t.block }} />;
}
