// Now & next (v1.22.0), Android: the current and next time block or calendar event, and a running focus session.
// Android has no live countdown in widgets, so a focus session shows "until 10:25". Redraws on every app change
// and every 30 minutes, working out "now" from the phone's clock and the whole day the app handed it.
import { Button, Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { NowNextProps } from '@/lib/widgetData';

const NowNextWidget = (props: NowNextProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const at = new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate());
  const minute = at.getHours() * 60 + at.getMinutes();
  const hm = (m: number) => two(Math.floor((m % 1440) / 60)) + ':' + two(m % 60);
  const items = ((props && props.days) || {})[key] || null;
  const list = items || [];
  const nowItem = list.filter((x) => x.s <= minute && minute < x.s + x.m).sort((a, b) => (a.e ? 1 : 0) - (b.e ? 1 : 0))[0] || null;
  const upcoming = list.filter((x) => x.s > minute);
  const next = upcoming[0] || null;
  const focus = props && props.focus && props.focus.e > at.getTime() ? props.focus : null;
  const endAt = focus ? new Date(focus.e) : null;
  const tgt = (t: string) => ({ target: t }) as {};

  const label = focus ? 'FOCUS · UNTIL ' + two(endAt!.getHours()) + ':' + two(endAt!.getMinutes())
    : nowItem ? 'NOW · UNTIL ' + hm(nowItem.s + nowItem.m) : next ? 'NEXT · ' + hm(next.s) : 'NOW & NEXT';
  const title = focus ? focus.t : nowItem ? nowItem.t : next ? next.t
    : !items ? 'Open Buddy to load your day.' : list.length ? 'Done for today.' : 'Nothing planned.';
  const after = focus ? (next ? 'Next ' + hm(next.s) + ' · ' + next.t : '')
    : nowItem && next ? 'Next ' + hm(next.s) + ' · ' + next.t
    : upcoming.length > 1 ? 'Then ' + hm(upcoming[1].s) + ' · ' + upcoming[1].t
    : items && !list.length ? 'Plan your day in Buddy.' : '';

  return (
    <Button {...tgt(focus ? 'open:lifeos://focus' : 'open:lifeos://time')} colors={{ containerColor: ground }} modifiers={[fillMaxSize(), background(ground), cornerRadius(22)]}>
      <Column modifiers={[fillMaxSize(), paddingAll(14)]}>
        <Text color={ember} style={{ fontSize: 12, fontWeight: '600' }}>{label}</Text>
        <Spacer modifiers={[height(4)]} />
        <Text color={ink} maxLines={2} style={{ fontSize: 19, fontFamily: 'serif' }}>{title}</Text>
        <Spacer modifiers={[height(6)]} />
        {after ? <Text color={mute} maxLines={1} modifiers={[fillMaxWidth()]} style={{ fontSize: 13 }}>{after}</Text> : null}
      </Column>
    </Button>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('NowNext', NowNextWidget, { days: {}, u: 0 }); } catch { return null; }
}
export default register();
