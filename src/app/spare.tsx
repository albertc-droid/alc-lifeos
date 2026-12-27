import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { LayoutAnimation, Platform, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { scoreCard } from '@/components/ScoreCards';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Chip, Muted, Row, T } from '@/components/ui';
import { success, tick } from '@/lib/haptics';
import { SPARE_CHOICES, spareIdeas, type SpareIdea } from '@/lib/spare';
import { spareData } from '@/lib/spareData';
import { today, useStore } from '@/lib/store';
import { startFocus } from '@/lib/timeActions';
import { useTheme } from '@/theme';

/** "I've got 20 minutes" (v1.53.0): one suggestion at a time, with a button that starts it. */
export default function Spare() {
  const t = useTheme();
  const { mins: asked } = useLocalSearchParams<{ mins?: string }>();
  const [mins, setMins] = useState(() => Math.max(1, Math.min(240, Number(asked) || 20)));
  const [at, setAt] = useState(0);
  const d = today();
  // Re-pick when anything behind it changes (a task ticked, a habit done).
  useStore(useShallow((s) => [s.tasks, s.habits, s.people, s.reads, s.notes, s.journal, s.entries]));
  const ideas = spareIdeas(mins, spareData(d), d);
  const idea = ideas.length ? ideas[at % ideas.length] : null;
  const soft = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); };
  const choices = SPARE_CHOICES.includes(mins) ? SPARE_CHOICES : [...SPARE_CHOICES, mins].sort((a, b) => a - b);

  const go = (i: SpareIdea) => {
    if (i.kind === 'person') router.replace({ pathname: '/person', params: { id: i.id! } });
    else if (i.kind === 'notes') router.replace({ pathname: '/notes', params: { tab: 'inbox' } });
    else if (i.kind === 'journal') router.replace({ pathname: '/entry', params: { kind: 'free', date: d } });
    else {
      // A timer for the rest: the task keeps its link, so the minutes count toward its area.
      const task = i.kind === 'task' ? useStore.getState().tasks[i.id!] : undefined;
      startFocus({ mins: Math.max(5, i.mins), title: task?.title ?? i.title, taskId: task?.id ?? null, areaId: task?.areaId ?? null });
      router.replace('/focus');
    }
  };
  const done = (i: SpareIdea) => {
    soft(); success();
    if (i.kind === 'task') useStore.getState().toggleTask(i.id!);
    else useStore.getState().toggleHabit(i.id!, d);
    setAt(0);
  };

  return (
    <Sheet title="Got a few minutes?" onClose={() => closeSheet()}>
      <Row wrap style={{ gap: 6 }}>
        {choices.map((m) => <Chip key={m} label={`${m} min`} active={m === mins} onPress={() => { soft(); tick(); setMins(m); setAt(0); }} />)}
      </Row>
      {idea ? (
        <>
          <View style={[scoreCard(t), { gap: 8 }]} accessibilityLiveRegion="polite">
            <T v="label" c="mute">{`About ${idea.mins} min`}</T>
            <T v="title" accessibilityRole="header">{idea.title}</T>
            <T v="small" c="ink2">{idea.why}</T>
          </View>
          <Row wrap>
            <Btn icon={idea.kind === 'task' || idea.kind === 'habit' || idea.kind === 'read' ? 'play' : 'arrow-forward'}
              label={idea.kind === 'task' || idea.kind === 'habit' || idea.kind === 'read' ? 'Start the timer' : 'Open it'} onPress={() => go(idea)} />
            {idea.kind === 'task' || idea.kind === 'habit' ? <Btn kind="ghost" icon="checkmark" label="Done already" onPress={() => done(idea)} /> : null}
            {ideas.length > 1 ? <Btn kind="quiet" icon="shuffle" label="Something else" onPress={() => { soft(); tick(); setAt(at + 1); }} /> : null}
          </Row>
          {ideas.length > 1 ? <Muted>{`${(at % ideas.length) + 1} of ${ideas.length} things that fit.`}</Muted> : null}
        </>
      ) : <Muted>Nothing on your lists is asking for these minutes. Stretch, breathe, stare out a window. That counts.</Muted>}
    </Sheet>
  );
}
