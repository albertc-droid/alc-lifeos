import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { QuickAdd } from '@/components/QuickAdd';
import { Btn, Chip, Empty, Field, Screen, Section, TaskRow } from '@/components/ui';
import { filterTasks, selectAreas, selectGoals, selectTasks, today, useStore, type TaskFilter } from '@/lib/store';
import { KeyBadge, badgeKey, usePageKey } from '@/components/Shortcuts';
import { pageKeyLabel } from '@/lib/shortcuts';

const FILTERS: { key: TaskFilter; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Next 14 days' },
  { key: 'inbox', label: 'Inbox' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'promised', label: 'Promises' },
  { key: 'all', label: 'All open' },
  { key: 'done', label: 'Done' },
];

/** On the website, room above and right of the chips for their key badges, without moving the row. */
const BADGE_ROOM = Platform.OS === 'web'
  ? { style: { marginTop: -10 }, content: { paddingTop: 10, paddingRight: 10 } }
  : { style: undefined, content: undefined };

export default function Tasks() {
  const d = today();
  const tasks = useStore(useShallow(selectTasks));
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const toggleTask = useStore((s) => s.toggleTask);
  const [filter, setFilter] = useState<TaskFilter>('today');
  const [area, setArea] = useState<string | null>(null);
  // From search ("Waiting on"): open on that list, then forget, so the same link works again.
  const asked = useLocalSearchParams<{ filter?: string }>().filter;
  useEffect(() => {
    if (!asked || !FILTERS.some((f) => f.key === asked)) return;
    setFilter(asked as TaskFilter);
    router.setParams({ filter: undefined });
  }, [asked]);
  const [q, setQ] = useState('');
  // Website: D, U, I, A, X switch the filter tabs (v1.32.0); holding Ctrl shows them on the chips.
  usePageKey('/tasks', (id) => { if (FILTERS.some((f) => f.key === id)) setFilter(id as TaskFilter); });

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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={BADGE_ROOM.style} contentContainerStyle={[{ gap: 8 }, BADGE_ROOM.content]}>
          {FILTERS.map((f) => (
            <KeyBadge key={f.key} k={pageKeyLabel('/tasks', f.key)}>
              <Chip label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} count={filterTasks(tasks, f.key, d).length} />
            </KeyBadge>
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
              : filter === 'waiting' ? 'Nobody owes you anything. Type “Waiting on Leo: the photos” above and it lands here.'
              : filter === 'promised' ? 'No promises outstanding. A clean conscience! Type “I told Leo I’d send the photos” above.'
              : filter === 'done' ? 'Nothing finished yet — the first tick is the best one.'
              : 'Nothing here.'
          } />
        )}
      </Section>
    </Screen>
  );
}
