// Today at a glance (v1.22.0), iPhone: big three + habits, tick right on the widget (iOS 17+).
// Also the Lock Screen ring (accessoryCircular) and line (accessoryInline).
// Everything inside the 'widget' function runs in the widget's own little engine: no imports, no outside values.
import { AccessoryWidgetBackground, Button, Gauge, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { buttonStyle, containerBackground, font, foregroundStyle, frame, gaugeStyle, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { TodayProps } from '@/lib/widgetData';

const TodayWidget = (props: TodayProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const now = env.date ? new Date(env.date) : new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  const days = (props && props.days) || {};
  const items = days[key] || null;
  const fam = env.widgetFamily || 'systemMedium';
  const big = (items || []).filter((x) => x.b);
  const habits = (items || []).filter((x) => !x.b);
  const done = (items || []).filter((x) => x.d).length;
  const total = (items || []).length;

  if (fam === 'accessoryCircular') {
    return (
      <ZStack modifiers={[widgetURL('lifeos://'), containerBackground(ground, 'widget')]}>
        <AccessoryWidgetBackground />
        <Gauge value={total ? done / total : 0} modifiers={[gaugeStyle('circularCapacity')]}
          currentValueLabel={<Text modifiers={[font({ size: 14, weight: 'semibold', design: 'rounded' })]}>{items ? done + '/' + total : '–'}</Text>} />
      </ZStack>
    );
  }
  if (fam === 'accessoryInline') {
    const bd = big.filter((x) => x.d).length;
    const hd = habits.filter((x) => x.d).length;
    const line = !items ? 'Open Buddy for today'
      : big.length ? 'Big three ' + bd + '/' + big.length + (habits.length ? ' · habits ' + hd + '/' + habits.length : '')
      : habits.length ? 'Habits ' + hd + '/' + habits.length : 'Nothing picked for today';
    return <Text modifiers={[widgetURL('lifeos://'), containerBackground(ground, 'widget')]}>{line}</Text>;
  }

  const rows = fam === 'systemSmall' ? 3 : fam === 'systemMedium' ? 4 : 8;
  const shown = (items || []).slice(0, rows);
  const row = (it: TodayProps['days'][string][number], i: number) => (
    <Button key={it.k + it.id} target={'tick-' + i} modifiers={[buttonStyle('plain')]}
      onPress={() => {
        const list = (props.days[key] || []).map((x, j) => (j === i ? { ...x, d: !x.d } : x));
        const nextDays = { ...props.days };
        nextDays[key] = list;
        return { days: nextDays, ticks: (props.ticks || []).concat([{ k: it.k, id: it.id, date: key, done: !it.d, at: Date.now() }]) };
      }}>
      <HStack spacing={8}>
        <Image systemName={it.d ? 'checkmark.circle.fill' : 'circle'} size={fam === 'systemSmall' ? 15 : 17} color={it.d ? ember : mute} />
        <Text modifiers={[font({ size: fam === 'systemSmall' ? 13 : 14, weight: it.b ? 'semibold' : 'regular' }), foregroundStyle(it.d ? mute : ink), lineLimit(1)]}>{it.t}</Text>
        <Spacer />
      </HStack>
    </Button>
  );

  const header = (
    <HStack>
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(ember)]}>{fam === 'systemSmall' ? 'TODAY' : 'TODAY · BUDDY'}</Text>
      <Spacer />
      <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(mute)]}>{items && total ? done + ' of ' + total : ''}</Text>
    </HStack>
  );

  if (!items || !total) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={[containerBackground(ground, 'widget'), widgetURL('lifeos://'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
        {header}
        <Text modifiers={[font({ size: 17, design: 'serif' }), foregroundStyle(ink)]}>{items ? 'A clear day.' : 'Open Buddy to load today.'}</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(mute)]}>{items ? 'Pick your big three in Buddy.' : 'Your big three and habits show here.'}</Text>
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={fam === 'systemLarge' ? 7 : 5} modifiers={[containerBackground(ground, 'widget'), widgetURL('lifeos://'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
      {header}
      {fam === 'systemLarge' && big.length ? <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(mute), padding({ top: 4 })]}>Big three</Text> : null}
      {shown.map((it, i) => (fam === 'systemLarge' && !it.b && i > 0 && shown[i - 1].b
        ? [<Text key={'hl'} modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(mute), padding({ top: 6 })]}>Habits</Text>, row(it, i)]
        : row(it, i)))}
      {(items || []).length > rows ? <Text modifiers={[font({ size: 11 }), foregroundStyle(mute)]}>{'+' + ((items || []).length - rows) + ' more'}</Text> : null}
      <Spacer />
    </VStack>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Today', TodayWidget, { days: {}, ticks: [], u: 0 }); } catch { return null; }
}
export default register();
