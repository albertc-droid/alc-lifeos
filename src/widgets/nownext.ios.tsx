// Now & next (v1.22.0), iPhone: the current and next time block or calendar event, and a running focus
// session counting down. The app hands it the whole day and a redraw moment at every start and end
// (updateTimeline), so it moves on by itself. Also the Lock Screen's rectangular widget.
import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, monospacedDigit, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { NowNextProps } from '@/lib/widgetData';
// Registers the focus Live Activity too, so the build embeds its layout in the widget extension (patched
// expo-widgets): the Lock Screen can then draw it even when the app group isn't shared (Sideloadly, v1.24.1).
import './focus.ios';

const NowNextWidget = (props: NowNextProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const at = env.date ? new Date(env.date) : new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate());
  const minute = at.getHours() * 60 + at.getMinutes();
  const hm = (m: number) => two(Math.floor((m % 1440) / 60)) + ':' + two(m % 60);
  const days = (props && props.days) || {};
  const items = days[key] || null;
  const list = items || [];
  const nowItem = list.filter((x) => x.s <= minute && minute < x.s + x.m).sort((a, b) => (a.e ? 1 : 0) - (b.e ? 1 : 0))[0] || null;
  const upcoming = list.filter((x) => x.s > minute);
  const next = upcoming[0] || null;
  const focus = props && props.focus && props.focus.e > at.getTime() ? props.focus : null;
  const fam = env.widgetFamily || 'systemMedium';
  const url = focus ? 'lifeos://focus' : 'lifeos://time';

  const timer = (size: number) => (
    <Text timerInterval={{ lower: new Date(focus ? focus.s : 0), upper: new Date(focus ? focus.e : 0) }} countsDown
      modifiers={[font({ size, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ember)]} />
  );

  if (fam === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={[containerBackground(ground, 'widget'), widgetURL(url), frame({ maxWidth: 10000, alignment: 'leading' })]}>
        {focus ? <Text modifiers={[font({ size: 13, weight: 'semibold' }), lineLimit(1)]}>{'Focus · ' + focus.t}</Text>
          : <Text modifiers={[font({ size: 13, weight: 'semibold' }), lineLimit(1)]}>{nowItem ? 'Now · ' + nowItem.t : next ? 'Next ' + hm(next.s) : items ? 'Nothing planned' : 'Open Buddy'}</Text>}
        {focus ? timer(15)
          : <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>{nowItem ? 'until ' + hm(nowItem.s + nowItem.m) : next ? next.t : 'Day plan in Buddy'}</Text>}
        {!focus && nowItem && next ? <Text modifiers={[font({ size: 12 }), lineLimit(1)]}>{'Next ' + hm(next.s) + ' ' + next.t}</Text> : null}
      </VStack>
    );
  }

  const label = (s: string, color: string) => <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(color)]}>{s}</Text>;
  const title = (s: string, size: number) => <Text modifiers={[font({ size, design: 'serif' }), foregroundStyle(ink), lineLimit(2)]}>{s}</Text>;
  const small = (s: string) => <Text modifiers={[font({ size: 12 }), foregroundStyle(mute), lineLimit(1)]}>{s}</Text>;
  const big = fam !== 'systemSmall';

  const frameMods = [containerBackground(ground, 'widget'), widgetURL(url), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })];

  if (focus) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={frameMods}>
        {label('FOCUS', ember)}
        {title(focus.t, big ? 20 : 17)}
        {timer(big ? 30 : 26)}
        <Spacer />
        {next ? small('Next ' + hm(next.s) + ' · ' + next.t) : small('until ' + hm(new Date(focus.e).getHours() * 60 + new Date(focus.e).getMinutes()))}
      </VStack>
    );
  }

  if (!items) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={frameMods}>
        {label('NOW & NEXT', ember)}
        {title('Open Buddy to load your day.', 16)}
      </VStack>
    );
  }

  if (!nowItem && !next) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={frameMods}>
        {label('NOW & NEXT', ember)}
        {title(list.length ? 'Done for today.' : 'Nothing planned.', big ? 20 : 17)}
        {small(list.length ? 'Rest well.' : 'Plan your day in Buddy.')}
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={big ? 5 : 3} modifiers={frameMods}>
      {nowItem ? label('NOW · UNTIL ' + hm(nowItem.s + nowItem.m), ember) : label('NEXT · ' + hm(next!.s), ember)}
      {title(nowItem ? nowItem.t : next!.t, big ? 20 : 16)}
      <Spacer />
      {nowItem && next ? (
        <VStack alignment="leading" spacing={1}>
          {label('NEXT · ' + hm(next.s), mute)}
          <Text modifiers={[font({ size: 14, weight: 'medium' }), foregroundStyle(ink), lineLimit(1)]}>{next.t}</Text>
        </VStack>
      ) : null}
      {big && upcoming.length > 1 ? (
        <HStack spacing={4}>
          {small('Then ' + upcoming.slice(1, 3).map((x) => hm(x.s) + ' ' + x.t).join(' · '))}
        </HStack>
      ) : null}
    </VStack>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('NowNext', NowNextWidget, { days: {}, u: 0 }); } catch { return null; }
}
export default register();
