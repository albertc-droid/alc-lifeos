import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, TextInput, View } from 'react-native';
import type { Guide } from '@/lib/journal';
import { font, radius, type, useTheme } from '@/theme';
import { Btn, Row, T } from './ui';

type Answer = { q: string; a: string };

/**
 * A guided session as cards, one question at a time (like Stoic): progress, question, hint, answer, Back / Skip / Next.
 * `step` = index of the open card, or 'summary' (every answer as a card; tap one to edit it).
 */
export function GuideCards({ guide, answers, step, onStep, onAnswer }: {
  guide: Guide; answers: Answer[]; step: number | 'summary'; onStep: (s: number | 'summary') => void; onAnswer: (i: number, a: string) => void;
}) {
  const t = useTheme();
  const n = answers.length;
  const hintOf = (q: string) => guide.questions.find((g) => g.q === q)?.hint;

  if (step === 'summary') {
    const done = answers.filter((x) => x.a.trim()).length;
    return (
      <View style={{ gap: 12 }}>
        <T v="small" c="mute">{done === n ? 'All answered.' : `${done} of ${n} answered.`} Tap a card to change it.</T>
        {answers.map((x, i) => (
          <Pressable key={x.q} onPress={() => onStep(i)} accessibilityRole="button" accessibilityLabel={`Edit: ${x.q}`}
            style={({ pressed }) => [card(t), { gap: 8, opacity: pressed ? 0.85 : 1 }]}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T v="quote" style={{ flex: 1, fontSize: 18, lineHeight: 24 }}>{x.q}</T>
              <Ionicons name="create-outline" size={16} color={t.mute} style={{ marginTop: 4 }} />
            </Row>
            {x.a.trim() ? <T v="body" selectable>{x.a}</T> : <T v="small" c="faint">Skipped</T>}
          </Pressable>
        ))}
      </View>
    );
  }

  const i = step;
  const x = answers[i];
  const last = i === n - 1;
  const next = () => onStep(last ? 'summary' : i + 1);
  return (
    <View style={[card(t), { gap: 16, paddingTop: 16 }]}>
      <View style={{ gap: 8 }}>
        <T v="meta" c="mute">{i + 1} of {n}</T>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {answers.map((_, j) => (
            <View key={j} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: j <= i ? t.ink : t.field }} />
          ))}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <T v="title" accessibilityRole="header">{x.q}</T>
        {hintOf(x.q) ? <T v="small" c="mute">{hintOf(x.q)}</T> : null}
      </View>
      <TextInput
        key={x.q} // a fresh input per card, so it takes focus
        autoFocus multiline value={x.a} onChangeText={(v) => onAnswer(i, v)}
        accessibilityLabel={x.q} placeholder="Write here…" placeholderTextColor={t.faint}
        style={[type.body, { fontSize: 17, lineHeight: 25, minHeight: 120, textAlignVertical: 'top', color: t.ink, fontFamily: font.sans,
          borderTopWidth: 1, borderColor: t.line, paddingTop: 12 }, { outlineStyle: 'none' } as object]}
      />
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 4 }}>
          {i > 0 ? <Btn small kind="quiet" icon="arrow-back" label="Back" a11y="Previous question" onPress={() => onStep(i - 1)} /> : null}
          {!x.a.trim() ? <Btn small kind="quiet" label="Skip" a11y="Skip this question" onPress={next} /> : null}
        </Row>
        <Btn small icon={last ? 'checkmark' : 'arrow-forward'} label={last ? 'Finish' : 'Next'} onPress={next} />
      </Row>
    </View>
  );
}

const card = (t: ReturnType<typeof useTheme>) => ({
  backgroundColor: t.block, borderRadius: radius.xl, padding: 18, borderWidth: t.dark ? 1 : 0, borderColor: t.line,
});
