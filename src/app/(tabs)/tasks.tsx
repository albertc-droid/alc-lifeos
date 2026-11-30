import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { QuickAdd } from '@/components/QuickAdd';
import { Btn, Card, Chip, Empty, Field, Row, Screen, TaskRow } from '@/components/ui';
import { filterTasks, selectAreas, selectGoals, selectTasks, today, useStore, type TaskFilter } from '@/lib/store';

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

  return (
    <Screen
      title="Tasks"
      sub={`${open.length} open${overdue ? ` · ${overdue} overdue` : ''} · capture fast, sort later`}
      right={<Btn small label="New" icon="add" onPress={() => router.push('/task')} />}
    >
      <Card>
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
        <Field value={q} onChangeText={setQ} placeholder="Search tasks" accessibilityLabel="Search tasks" clearButtonMode="while-editing" />
      </Card>

      <Card>
        {list.length ? (
          list.map((x) => (
            <TaskRow
              key={x.id}
              task={x}
              area={areas.find((a) => a.id === x.areaId)}
              goal={goals.find((g) => g.id === x.goalId)}
              today={d}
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
        {filter === 'done' && list.length > 0 ? <Row><Empty text={`${list.length} completed`} /></Row> : null}
      </Card>
    </Screen>
  );
}
