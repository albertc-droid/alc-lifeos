import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { Btn, Chip, Row } from '@/components/ui';
import { dayPart, feelingsFor, streakLine, weekDots, type DayPart } from '@/lib/checkin';
import { useClock } from '@/lib/clock';
import { dayInitial } from '@/lib/dates';
import { checkInWritten, isEmptyEntry, journalStreak, toggleIn } from '@/lib/journal';
import { MOODS } from '@/lib/labels';
import { selectEntries, today, useStore } from '@/lib/store';
import { type, useTheme } from '@/theme';

type Step = 'mood' | 'feelings' | 'done';

/**
 * Daily pop-up check-in (like Stoic): "How are you feeling?" on a slider, then the feelings words that fit,
 * then the streak. Opened once each morning and evening by the tabs layout (useCheckinPopup); saves to today's check-in.
 */
export default function CheckIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const d = today();
  const hour = useClock((s) => s.hour);
  const eveningFrom = useStore((s) => s.settings.eveningFrom);
  const part: DayPart = dayPart(hour, eveningFrom) ?? 'evening';
  const j = useStore((s) => s.journal[d]);
  const entries = useStore(useShallow(selectEntries));
  const journalMap = useStore((s) => s.journal);
  const { patchJournal } = useStore.getState();

  const [step, setStep] = useState<Step>('mood');
  const [mood, setMood] = useState(j?.mood ?? 3);
  const [feelings, setFeelings] = useState<string[]>(j?.feelings ?? []);

  const mark = (status: 'done' | 'skipped') => ({ popups: { ...useStore.getState().journal[d]?.popups, [part]: status } });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const skip = () => { if (step === 'mood') patchJournal(d, mark('skipped')); close(); };
  const saveMood = () => { patchJournal(d, { mood, ...mark('done') }); setStep('feelings'); };
  const saveFeelings = () => { patchJournal(d, { feelings }); setStep('done'); };

  const written = useMemo(() => {
    const set = new Set(entries.filter((e) => !isEmptyEntry(e)).map((e) => e.date));
    Object.values(journalMap).filter((x) => !x.deleted && checkInWritten(x)).forEach((x) => set.add(x.date));
    return set;
  }, [entries, journalMap]);
  const streak = journalStreak(written, d);

  const openGuide = () => {
    const existing = entries.find((e) => e.kind === part && e.date === d);
    router.replace({ pathname: '/entry', params: existing ? { id: existing.id } : { kind: part, date: d } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.ground, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' }}>
        <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
          <Text style={[type.eyebrow, { color: t.mute }]}>{part === 'morning' ? 'Morning check-in' : 'Evening check-in'}</Text>
          <Pressable onPress={step === 'done' ? close : skip} accessibilityRole="button" accessibilityLabel={step === 'done' ? 'Close' : 'Skip check-in'} hitSlop={8}
            style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : t.block })}>
            <Ionicons name="close" size={18} color={t.mute} />
          </Pressable>
        </Row>

        {step === 'mood' ? (
          <>
            <Text style={[type.title, { color: t.ink, textAlign: 'center', marginTop: 28 }]} accessibilityRole="header">How are you feeling?</Text>
            <View style={{ flex: 1, justifyContent: 'center', gap: 28 }}>
              <View style={{ alignItems: 'center', gap: 2 }}>
                <Text style={[type.body, { color: t.mute }]}>I’m feeling</Text>
                <Text style={[type.display, { color: t.ink }]} accessibilityLiveRegion="polite">{MOODS[mood - 1]}</Text>
              </View>
              <MoodSlider value={mood} onChange={setMood} />
            </View>
            <View style={{ gap: 6, alignItems: 'center' }}>
              <Wide><Btn label="Continue" onPress={saveMood} /></Wide>
              <Btn kind="quiet" label="Skip" a11y="Skip check-in" onPress={skip} />
            </View>
          </>
        ) : step === 'feelings' ? (
          <>
            <Text style={[type.title, { color: t.ink, textAlign: 'center', marginTop: 28 }]} accessibilityRole="header">
              Which is closest to what you’re feeling right now?
            </Text>
            <Text style={[type.small, { color: t.mute, textAlign: 'center', marginTop: 8 }]}>Pick any that fit.</Text>
            <View style={{ flex: 1, justifyContent: 'center' }}>
              <Row wrap style={{ justifyContent: 'center', gap: 8 }}>
                {feelingsFor(mood).map((f) => (
                  <Chip key={f} label={f} accessibilityRole="checkbox" active={feelings.includes(f)} onPress={() => setFeelings((x) => toggleIn(x, f))} />
                ))}
              </Row>
            </View>
            <View style={{ gap: 6, alignItems: 'center' }}>
              <Wide><Btn label={feelings.length ? 'Next' : 'Next without words'} icon="arrow-forward" onPress={saveFeelings} /></Wide>
              <Btn kind="quiet" icon="arrow-back" label="Back" a11y="Back to mood" onPress={() => setStep('mood')} />
            </View>
          </>
        ) : (
          <>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <BuddyFace size={96} />
              <Text style={[type.title, { color: t.ink, textAlign: 'center' }]} accessibilityRole="header">
                {streak > 0 ? `${streak}-day streak.` : 'Checked in.'}
              </Text>
              <Text style={[type.body, { color: t.ink2, textAlign: 'center', maxWidth: 300 }]}>{streakLine(streak)}</Text>
              <Row style={{ gap: 10, marginTop: 10 }}>
                {weekDots(written, d).map((x) => (
                  <View key={x.date} style={{ alignItems: 'center', gap: 6 }} accessibilityLabel={`${x.date}${x.on ? ', checked in' : ''}`}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: x.on ? t.ember : 'transparent',
                      borderWidth: x.on ? 0 : 1.5, borderColor: x.today ? t.ink : t.field }} />
                    <Text style={[type.meta, { color: x.today ? t.ink : t.mute }]}>{dayInitial(x.date)}</Text>
                  </View>
                ))}
              </Row>
            </View>
            <View style={{ gap: 6, alignItems: 'center' }}>
              <Wide><Btn label="Done" icon="checkmark" onPress={close} /></Wide>
              <Btn kind="ghost" icon="book-outline" label={part === 'morning' ? 'Morning journal' : 'Reflect before sleep'} onPress={openGuide} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

/** A full-width primary button. */
function Wide({ children }: { children: React.ReactNode }) {
  return <View style={{ alignSelf: 'stretch' }}>{children}</View>;
}

/**
 * Mood slider, Rough → Great in five steps: drag or tap anywhere on the track; the mood words under it are buttons too.
 * Children ignore touches, so positions are always measured on the track itself.
 */
function MoodSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const THUMB = 30;
  const at = (x: number) => {
    if (!w) return;
    const v = Math.round(((x - THUMB / 2) / Math.max(1, w - THUMB)) * 4) + 1;
    const c = Math.max(1, Math.min(5, v));
    if (c !== value) onChange(c);
  };
  const left = ((value - 1) / 4) * Math.max(0, w - THUMB);
  return (
    <View style={{ gap: 10 }}>
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => at(e.nativeEvent.locationX)}
        onResponderMove={(e) => at(e.nativeEvent.locationX)}
        accessible accessibilityRole="adjustable" accessibilityLabel="How are you feeling"
        accessibilityValue={{ min: 1, max: 5, now: value, text: MOODS[value - 1] }}
        aria-valuemin={1} aria-valuemax={5} aria-valuenow={value} aria-valuetext={MOODS[value - 1]}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onChange(Math.max(1, Math.min(5, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
        style={{ height: 44, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ height: 30, borderRadius: 15, backgroundColor: t.block, borderWidth: 1, borderColor: t.field, overflow: 'hidden' }}>
          <View style={{ width: left + THUMB, height: '100%', backgroundColor: t.ink, opacity: 0.85 }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
          backgroundColor: t.ground, borderWidth: 2, borderColor: t.ink, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {MOODS.map((m, i) => (
          <Pressable key={m} onPress={() => onChange(i + 1)} accessibilityRole="button" accessibilityLabel={`Feeling ${m}`} aria-selected={value === i + 1} hitSlop={6}
            style={{ minWidth: 44, alignItems: i === 0 ? 'flex-start' : i === 4 ? 'flex-end' : 'center' }}>
            <Text style={[value === i + 1 ? type.smallSemi : type.small, { color: value === i + 1 ? t.ink : t.faint, fontSize: 12 }]}>{m}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
