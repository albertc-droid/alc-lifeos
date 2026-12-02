import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace, Thinking } from '@/components/Buddy';
import { scoreCard } from '@/components/ScoreCards';
import { Btn, Check, Row, Screen, T } from '@/components/ui';
import { askAI } from '@/lib/ai';
import {
  answersText, DRAFT_TOOL, draftSystem, FOLLOWUP_SYSTEM, jsonFromText, parseDraft, parseFollowUp, plainDraft, QUESTIONS, wantsFollowUp, type Draft,
} from '@/lib/interview';
import { useInterview } from '@/lib/interviewStore';
import { selectAreas, selectGoals, selectHabits, selectTelos, uid, useStore } from '@/lib/store';
import { TELOS_SECTIONS, telosText } from '@/lib/telos';
import { font, type, useTheme } from '@/theme';

type Phase = 'questions' | 'drafting' | 'review' | 'saved';

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

/**
 * The Buddy interview (v1.13.0): ten questions as cards (like the journal guides), with up to three short follow-ups
 * from Buddy, then Buddy drafts the Why, area scores, goals, habits and sparks; nothing is saved until the user ticks
 * what to keep. Progress stays on this device (interviewStore). Without AI: "Use my answers as they are".
 */
export default function Interview() {
  const t = useTheme();
  const iv = useInterview();
  const areas = useStore(useShallow(selectAreas));
  const [phase, setPhase] = useState<Phase>('questions');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const n = QUESTIONS.length;
  const step = iv.step;
  const end = step >= n;

  const next = async () => {
    const q = QUESTIONS[step];
    const ans = iv.answers[q.id];
    if (wantsFollowUp(ans, iv.followUps)) {
      setBusy(true);
      let f: string | null = null;
      try {
        const r = await withTimeout(askAI({ system: FOLLOWUP_SYSTEM, messages: [{ role: 'user', content: `Question: ${q.q}\nTheir answer: ${ans!.a.trim()}` }], effort: 'low' }), 20_000);
        f = parseFollowUp(r.text);
      } catch { /* no follow-up when Buddy can't be reached; the interview goes on */ }
      setBusy(false);
      iv.setAnswer(q.id, { followQ: f ?? '' });
      if (f) { iv.countFollowUp(); return; }
    }
    iv.go(step + 1);
  };

  const draftIt = async () => {
    setErr(null); setPhase('drafting');
    try {
      const s = useStore.getState();
      const r = await askAI({
        system: draftSystem(areas, { goals: selectGoals(s).filter((g) => g.status === 'active').map((g) => g.title), habits: selectHabits(s).map((h) => h.name) }),
        messages: [{ role: 'user', content: answersText(iv.answers) }],
        tools: [DRAFT_TOOL],
        effort: 'medium',
        brain: 'deep',
      });
      const call = r.calls.find((c) => c.name === DRAFT_TOOL.name);
      const d = parseDraft(call?.input ?? jsonFromText(r.text), areas);
      if (!d) throw new Error('Buddy couldn’t turn this into a draft. Try again, or use your answers as they are.');
      setDraft(d); setPhase('review');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e)); setPhase('questions');
    }
  };

  return (
    <Screen eyebrow="Buddy interview · about 15 minutes" title="Your Why" back>
      {phase === 'drafting' ? (
        <View style={[scoreCard(t), { gap: 14, alignItems: 'flex-start' }]}>
          <Thinking />
          <T v="small" c="mute">Buddy is reading your answers and drafting your Why. This can take up to a minute.</T>
        </View>
      ) : phase === 'review' && draft ? (
        <Review draft={draft} onSaved={() => { iv.reset(); setPhase('saved'); }} onBack={() => setPhase('questions')} />
      ) : phase === 'saved' ? (
        <View style={[scoreCard(t), { gap: 14, alignItems: 'center', paddingVertical: 28 }]}>
          <BuddyFace size={72} />
          <Text style={[type.title, { color: t.ink, textAlign: 'center' }]} accessibilityRole="header">Saved.</Text>
          <T v="body" c="ink2" style={{ textAlign: 'center' }}>Your Why is at the top of Goals. Buddy and your weekly coach read it from now on.</T>
          <Btn label="Go to Goals" icon="arrow-forward" onPress={() => router.replace('/goals')} />
        </View>
      ) : step < 0 ? (
        <View style={[scoreCard(t), { gap: 14 }]}>
          <Row style={{ gap: 12 }}>
            <BuddyFace size={44} />
            <Text style={[type.title, { color: t.ink, flex: 1 }]} accessibilityRole="header">Let’s write down what your life is about.</Text>
          </Row>
          <T v="body" c="ink2">Ten questions, one at a time. Write as much or as little as you like, skip anything. Buddy may ask a short follow-up now and then. At the end Buddy drafts your Why and a small plan, and you choose what to keep.</T>
          <Row wrap>
            <Btn label="Start" icon="arrow-forward" onPress={() => iv.go(0)} />
          </Row>
        </View>
      ) : end ? (
        <View style={[scoreCard(t), { gap: 14 }]}>
          <Text style={[type.title, { color: t.ink }]} accessibilityRole="header">That’s everything.</Text>
          <T v="body" c="ink2">Buddy will draft your Why, scores for your life areas, a few goals, habits and sparks. Nothing is saved until you choose.</T>
          {err ? <T v="small" c="ember">{err}</T> : null}
          <Row wrap>
            <Btn label="Draft my Why" icon="sparkles-outline" onPress={() => void draftIt()} />
            <Btn kind="ghost" label="Use my answers as they are" onPress={() => { setDraft(plainDraft(iv.answers)); setPhase('review'); }} />
          </Row>
          <Btn small kind="quiet" icon="arrow-back" label="Back to the questions" onPress={() => iv.go(n - 1)} />
        </View>
      ) : (
        <QuestionCard step={step} busy={busy} onNext={() => void next()} />
      )}
      {step >= 0 && phase === 'questions' ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Btn small kind="quiet" label="Start over" a11y="Start the interview over" onPress={() => { iv.reset(); setErr(null); }} />
        </View>
      ) : null}
    </Screen>
  );
}

function QuestionCard({ step, busy, onNext }: { step: number; busy: boolean; onNext: () => void }) {
  const t = useTheme();
  const iv = useInterview();
  const q = QUESTIONS[step];
  const ans = iv.answers[q.id];
  const n = QUESTIONS.length;
  const input = [type.body, { fontSize: 17, lineHeight: 25, minHeight: 110, textAlignVertical: 'top' as const, color: t.ink, fontFamily: font.sans,
    borderTopWidth: 1, borderColor: t.line, paddingTop: 12 }, { outlineStyle: 'none' } as object];
  return (
    <View style={[scoreCard(t), { gap: 16, paddingTop: 16 }]}>
      <View style={{ gap: 8 }}>
        <T v="meta" c="mute">{step + 1} of {n}</T>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {QUESTIONS.map((x, j) => <View key={x.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: j <= step ? t.ink : t.field }} />)}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <T v="title" accessibilityRole="header">{q.q}</T>
        <T v="small" c="mute">{q.hint}</T>
      </View>
      <TextInput key={q.id} autoFocus={!ans?.a} multiline value={ans?.a ?? ''} onChangeText={(v) => iv.setAnswer(q.id, { a: v })}
        accessibilityLabel={q.q} placeholder="Write here…" placeholderTextColor={t.faint} style={input} />
      {ans?.followQ ? (
        <View style={{ gap: 10 }}>
          <Row style={{ gap: 10, alignItems: 'flex-start' }}>
            <BuddyFace size={26} />
            <T v="quote" style={{ flex: 1, fontSize: 17, lineHeight: 24 }}>{ans.followQ}</T>
          </Row>
          <TextInput key={`${q.id}-f`} autoFocus multiline value={ans.followA ?? ''} onChangeText={(v) => iv.setAnswer(q.id, { followA: v })}
            accessibilityLabel={`Buddy asks: ${ans.followQ}`} placeholder="Your answer (optional)…" placeholderTextColor={t.faint} style={[...input, { minHeight: 80 }]} />
        </View>
      ) : null}
      {busy ? <Thinking /> : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 4 }}>
          {step > 0 ? <Btn small kind="quiet" icon="arrow-back" label="Back" a11y="Previous question" onPress={() => iv.go(step - 1)} /> : null}
          {!ans?.a?.trim() ? <Btn small kind="quiet" label="Skip" a11y="Skip this question" onPress={() => iv.go(step + 1)} /> : null}
        </Row>
        <Btn small icon={step === n - 1 ? 'checkmark' : 'arrow-forward'} label={step === n - 1 ? 'Finish' : 'Next'} disabled={busy}
          a11y={step === n - 1 ? 'Finish the questions' : 'Next question'} onPress={onNext} />
      </Row>
    </View>
  );
}

/** Tick what to keep, then save. Why sections you already wrote start unticked, so nothing is overwritten by accident. */
function Review({ draft, onSaved, onBack }: { draft: Draft; onSaved: () => void; onBack: () => void }) {
  const t = useTheme();
  const telos = useStore(selectTelos);
  const areas = useStore(useShallow(selectAreas));
  const initial = useMemo(() => {
    const k = new Set<string>();
    for (const s of TELOS_SECTIONS) if (draft.telos[s.key] && !telosText(telos, s.key)) k.add(`telos:${s.key}`);
    draft.areas.forEach((a) => k.add(`area:${a.areaId}`));
    draft.goals.forEach((_, i) => k.add(`goal:${i}`));
    draft.habits.forEach((_, i) => k.add(`habit:${i}`));
    draft.sparks.forEach((_, i) => k.add(`spark:${i}`));
    return k;
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const [keep, setKeep] = useState(initial);
  const flip = (k: string) => setKeep((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x; });

  const save = () => {
    const s = useStore.getState();
    const now = Date.now();
    for (const sec of TELOS_SECTIONS) if (keep.has(`telos:${sec.key}`) && draft.telos[sec.key]) s.setTelos(sec.key, draft.telos[sec.key]!);
    for (const a of draft.areas) if (keep.has(`area:${a.areaId}`)) s.patch('areas', a.areaId, { score: a.now, target: a.target });
    draft.goals.forEach((g, i) => {
      if (keep.has(`goal:${i}`)) s.upsert('goals', { id: uid(), title: g.title, why: g.why, areaId: g.areaId, target: null, status: 'active', milestones: [], createdAt: now, updatedAt: now });
    });
    draft.habits.forEach((h, i) => {
      if (keep.has(`habit:${i}`)) s.upsert('habits', { id: uid(), name: h.name, areaId: h.areaId, log: {}, order: selectHabits(s).length + i, createdAt: now, updatedAt: now });
    });
    draft.sparks.forEach((sp, i) => { if (keep.has(`spark:${i}`)) s.addSpark(sp); });
    onSaved();
  };

  const Item = ({ k, title, body }: { k: string; title: string; body?: string }) => (
    <Pressable onPress={() => flip(k)} accessibilityRole="checkbox" aria-checked={keep.has(k)} accessibilityLabel={`Keep: ${title}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 4, alignItems: 'flex-start', paddingVertical: 6, opacity: pressed ? 0.75 : 1 })}>
      <View pointerEvents="none"><Check done={keep.has(k)} onPress={() => {}} label={title} /></View>
      <View style={{ flex: 1, gap: 2, paddingTop: 10 }}>
        <T v="smallMedium">{title}</T>
        {body ? <T v="small" c="ink2">{body}</T> : null}
      </View>
    </Pressable>
  );
  const group = (label: string, children: React.ReactNode) => (
    <View style={{ gap: 2 }}>
      <T v="label" c="mute" accessibilityRole="header">{label}</T>
      {children}
    </View>
  );

  return (
    <View style={{ gap: 22 }}>
      <View style={[scoreCard(t), { gap: 6 }]}>
        <Row style={{ gap: 10 }}><BuddyFace size={32} /><Text style={[type.title, { color: t.ink, flex: 1 }]} accessibilityRole="header">Here’s your draft.</Text></Row>
        <T v="small" c="mute">Untick anything you don’t want. You can edit all of it later on Goals.</T>
      </View>
      {group('Your Why', TELOS_SECTIONS.filter((s) => draft.telos[s.key]).map((s) => (
        <Item key={s.key} k={`telos:${s.key}`} title={s.label + (telosText(telos, s.key) ? ' (replaces what you wrote)' : '')} body={draft.telos[s.key]} />
      )))}
      {draft.areas.length ? group('Life areas, now → target', draft.areas.map((a) => {
        const cur = areas.find((x) => x.id === a.areaId);
        return <Item key={a.areaId} k={`area:${a.areaId}`} title={`${a.name}: ${a.now} → ${a.target}`} body={cur ? `Was ${cur.score} → ${cur.target ?? 8}` : undefined} />;
      })) : null}
      {draft.goals.length ? group('Goals for the next 12 weeks', draft.goals.map((g, i) => <Item key={i} k={`goal:${i}`} title={g.title} body={g.why} />)) : null}
      {draft.habits.length ? group('Daily habits', draft.habits.map((h, i) => <Item key={i} k={`habit:${i}`} title={h.name} />)) : null}
      {draft.sparks.length ? group('Sparks', draft.sparks.map((sp, i) => <Item key={i} k={`spark:${i}`} title={sp} />)) : null}
      <Row wrap>
        <Btn label={`Save what I ticked (${keep.size})`} icon="checkmark" disabled={!keep.size} onPress={save} />
        <Btn kind="quiet" icon="arrow-back" label="Back to my answers" onPress={onBack} />
      </Row>
    </View>
  );
}
