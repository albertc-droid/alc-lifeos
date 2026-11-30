import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Card, Chip, ConfirmBtn, Field, Muted, Row, Screen } from '@/components/ui';
import { addDays, dayInitial, toDate } from '@/lib/dates';
import { rate, streak } from '@/lib/stats';
import { selectAreas, selectHabits, today, uid, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

const DAYS = 14;

export default function Habits() {
  const t = useTheme();
  const d = today();
  const habits = useStore(useShallow(selectHabits));
  const areas = useStore(useShallow(selectAreas));
  const { toggleHabit, upsert, remove } = useStore.getState();
  const [name, setName] = useState('');
  const [areaId, setAreaId] = useState<string | null>(null);

  const days = Array.from({ length: DAYS }, (_, i) => addDays(d, i - DAYS + 1));
  const doneToday = habits.filter((h) => h.log[d]).length;

  const add = () => {
    if (!name.trim()) return;
    upsert('habits', { id: uid(), name: name.trim(), areaId, log: {}, order: habits.length, createdAt: Date.now(), updatedAt: Date.now() });
    setName('');
  };

  return (
    <Screen title="Habits" sub={habits.length ? `Today: ${doneToday} of ${habits.length} done · tap any day to fix the record` : 'Small things, done daily, compound.'}>
      <Card title="New habit" hint="Make it so small you can't say no: “10 push-ups”, not “get fit”.">
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} onSubmitEditing={add} placeholder="Read 10 pages" accessibilityLabel="Habit name" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!name.trim()} />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(areaId === a.id ? null : a.id)} />)}
        </ScrollView>
      </Card>

      {habits.map((h) => {
        const c = areas.find((a) => a.id === h.areaId)?.color ?? t.good;
        return (
          <Card key={h.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: t.ink, fontSize: 17, fontWeight: '700', flex: 1 }}>{h.name}</Text>
              <Muted>{streak(h.log, d)}-day streak · {Math.round(rate(h.log, d) * 100)}% / 30d</Muted>
            </Row>
            <EndScroller>
              {days.map((day) => {
                const on = !!h.log[day];
                const isToday = day === d;
                return (
                  <Pressable
                    key={day}
                    onPress={() => toggleHabit(h.id, day)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${h.name} on ${day}`}
                    style={{ width: 40, alignItems: 'center', gap: 4 }}
                  >
                    <Text style={{ fontSize: 12, color: isToday ? t.ink : t.mute, fontWeight: isToday ? '800' : '500' }}>{dayInitial(day)}</Text>
                    <View style={{
                      width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: on ? c : 'transparent', borderWidth: isToday ? 2 : 1, borderColor: on ? c : isToday ? t.ink : t.line,
                    }}>
                      <Text style={{ fontSize: 12, color: on ? '#fff' : t.mute }}>{toDate(day).getDate()}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </EndScroller>
            <Row style={{ justifyContent: 'flex-end' }}>
              <ConfirmBtn label="Delete" onConfirm={() => remove('habits', h.id)} />
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}

/** Horizontal strip that starts scrolled to the right, so today is always visible on phones. */
function EndScroller({ children }: { children: ReactNode }) {
  const ref = useRef<ScrollViewInstance>(null);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
      onContentSizeChange={() => ref.current?.scrollToEnd({ animated: false })}
    >
      {children}
    </ScrollView>
  );
}
