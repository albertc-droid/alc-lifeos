// Today at a glance (v1.22.0), Android: big three + habits, tick right on the widget.
// Runs in the widget's own engine (no imports, no outside values). Android gives no date, so "today" is the
// phone's clock when it draws: on every app change, every tick and every 30 minutes (patches/expo-widgets…).
import { Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll, padding } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { TodayProps } from '@/lib/widgetData';

const TodayWidget = (props: TodayProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const now = new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  const items = ((props && props.days) || {})[key] || null;
  const list = items || [];
  const done = list.filter((x) => x.d).length;
  const shown = list.slice(0, 6);
  const tgt = (t: string) => ({ target: t }) as {};

  return (
    <Column modifiers={[fillMaxSize(), background(ground), cornerRadius(22), paddingAll(14)]}>
      <Button {...tgt('open:lifeos://')} colors={{ containerColor: ground }} modifiers={[fillMaxWidth()]}>
        <Row modifiers={[fillMaxWidth()]}>
          <Text color={ember} style={{ fontSize: 12, fontWeight: '600' }}>TODAY · BUDDY</Text>
          <Text color={mute} style={{ fontSize: 12 }}>{list.length ? '   ' + done + ' of ' + list.length + ' done' : ''}</Text>
        </Row>
      </Button>
      <Spacer modifiers={[height(6)]} />
      {!list.length ? (
        <Column>
          <Text color={ink} style={{ fontSize: 17, fontFamily: 'serif' }}>{items ? 'A clear day.' : 'Open Buddy to load today.'}</Text>
          <Text color={mute} style={{ fontSize: 13 }}>{items ? 'Pick your big three in Buddy.' : 'Your big three and habits show here.'}</Text>
        </Column>
      ) : null}
      {shown.map((it, i) => (
        <Button key={it.k + it.id} {...tgt('tick-' + i)} colors={{ containerColor: ground }} modifiers={[fillMaxWidth(), padding(0, 3, 0, 3)]}
          onClick={() => {
            const nextList = (props.days[key] || []).map((x, j) => (j === i ? { ...x, d: !x.d } : x));
            const nextDays = { ...props.days };
            nextDays[key] = nextList;
            return { days: nextDays, ticks: (props.ticks || []).concat([{ k: it.k, id: it.id, date: key, done: !it.d, at: Date.now() }]) } as never;
          }}>
          <Row modifiers={[fillMaxWidth()]}>
            <Text color={it.d ? ember : mute} style={{ fontSize: 16, fontWeight: '700' }}>{it.d ? '✓  ' : '○  '}</Text>
            <Text color={it.d ? mute : ink} maxLines={1} style={{ fontSize: 15, fontWeight: it.b ? '600' : '400', textDecoration: it.d ? 'lineThrough' : 'none' }}>{it.t}</Text>
          </Row>
        </Button>
      ))}
      {list.length > shown.length ? <Text color={mute} style={{ fontSize: 12 }}>{'+' + (list.length - shown.length) + ' more in Buddy'}</Text> : null}
    </Column>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Today', TodayWidget, { days: {}, ticks: [], u: 0 }); } catch { return null; }
}
export default register();
