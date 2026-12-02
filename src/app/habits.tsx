import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Chip, ConfirmBtn, Field, Row, Screen, Section, T, Tag } from '@/components/ui';
import { addDays, dayInitial, toDate } from '@/lib/dates';
import { rate, streak } from '@/lib/stats';
import { selectAreas, selectHabits, today, uid, useStore } from '@/lib/store';
import { type, useTheme } from '@/theme';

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
    <Screen eyebrow="Small things, daily" title="Habits" back
      sub={habits.length ? `Today: ${doneToday} of ${habits.length} done · tap any day to fix the record` : 'Small things, done daily, compound.'}>
      <Section label="New habit" hint="Make it so small you can’t say no: “10 push-ups”, not “get fit”." gap={10}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} onSubmitEditing={add} placeholder="Read 10 pages" accessibilityLabel="Habit name" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!name.trim()} />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(areaId === a.id ? null : a.id)} />)}
        </ScrollView>
      </Section>

      {habits.map((h) => {
        const area = areas.find((a) => a.id === h.areaId);
        const n = streak(h.log, d);
        return (
          <View key={h.id} style={{ gap: 10, paddingTop: 20, borderTopWidth: 1, borderColor: t.line }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T v="bodyMedium" style={{ fontSize: 17 }}>{h.name}</T>
                <Row style={{ gap: 6 }}>
                  {area ? <Tag label={area.name} color={area.color} /> : null}
                  <T v="meta" c={n > 0 ? 'ink2' : 'mute'}>{n}-day streak · {Math.round(rate(h.log, d) * 100)}% over 30 days</T>
                </Row>
              </View>
              <ConfirmBtn label="" a11y={`Delete ${h.name}`} confirmLabel="Delete?" onConfirm={() => remove('habits', h.id)} />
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
                    aria-checked={on}
                    accessibilityLabel={`${h.name} on ${day}`}
                    style={{ width: 40, alignItems: 'center', gap: 4 }}
                  >
                    <Text style={[isToday ? type.metaMedium : type.meta, { color: isToday ? t.ink : t.mute }]}>{dayInitial(day)}</Text>
                    <View style={{
                      width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: on ? t.ink : 'transparent', borderWidth: isToday && !on ? 1.5 : 1, borderColor: on ? t.ink : isToday ? t.ink : t.field,
                    }}>
                      <Text style={[type.meta, { color: on ? t.onInk : t.mute }]}>{toDate(day).getDate()}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </EndScroller>
          </View>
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
