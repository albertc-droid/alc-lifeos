import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { QuickAdd } from '@/components/QuickAdd';
import { Btn, Chip, Empty, Field, Screen, Section, TaskRow } from '@/components/ui';
import { filterTasks, selectAreas, selectGoals, selectTasks, today, useStore, type TaskFilter } from '@/lib/store';
import { KeyBadge, badgeKey } from '@/components/Shortcuts';

const FILTERS: { key: TaskFilter; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Next 14 days' },
  { key: 'inbox', label: 'Inbox' },
  { key: 'all', label: 'All open' },
  { key: 'done', label: 'Done' },
];

export default function Tasks() {
  const d = today();
  const tasks = useStore(useShallow(selectTasks));
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const toggleTask = useStore((s) => s.toggleTask);
  const [filter, setFilter] = useState<TaskFilter>('today');
  const [area, setArea] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const query = q.trim().toLowerCase();
  const list = filterTasks(tasks, filter, d)
    .filter((x) => !area || x.areaId === area)
    .filter((x) => !query || x.title.toLowerCase().includes(query) || (x.notes ?? '').toLowerCase().includes(query));

  const open = tasks.filter((x) => !x.done);
  const overdue = open.filter((x) => x.due && x.due < d).length;
  const label = FILTERS.find((f) => f.key === filter)!.label;

  return (
    <Screen
      eyebrow="Capture fast, sort later"
      title="Tasks"
      sub={`${open.length} open${overdue ? ` · ${overdue} overdue` : ''}`}
      right={<KeyBadge k={badgeKey('task')}><Btn small label="New" icon="add" onPress={() => router.push('/task')} /></KeyBadge>}
    >
      <View style={{ gap: 12 }}>
        <QuickAdd />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} count={filterTasks(tasks, f.key, d).length} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All areas" active={!area} onPress={() => setArea(null)} />
          {areas.map((a) => (
            <Chip key={a.id} label={a.name} color={a.color} active={area === a.id} onPress={() => setArea(area === a.id ? null : a.id)} />
          ))}
        </ScrollView>
        <KeyBadge k={badgeKey('search')} at="inside"><Field value={q} onChangeText={setQ} placeholder="Search tasks" accessibilityLabel="Search tasks" clearButtonMode="while-editing" /></KeyBadge>
      </View>

      <Section label={label} meta={list.length ? String(list.length) : undefined}>
        {list.length ? (
          list.map((x, i) => (
            <TaskRow
              key={x.id}
              task={x}
              area={areas.find((a) => a.id === x.areaId)}
              goal={goals.find((g) => g.id === x.goalId)}
              today={d}
              last={i === list.length - 1}
              onToggle={() => toggleTask(x.id)}
            />
          ))
        ) : (
          <Empty text={
            query ? 'No tasks match that search.'
              : filter === 'today' ? 'Clear for today. Check your inbox or upcoming list.'
              : filter === 'inbox' ? 'Inbox zero. Anything without a date lands here.'
              : filter === 'done' ? 'Nothing finished yet — the first tick is the best one.'
              : 'Nothing here.'
          } />
        )}
      </Section>
    </Screen>
  );
}
