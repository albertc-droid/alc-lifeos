// Talk & capture (v1.22.0, reworked in v1.35.0), iPhone: one tap and Buddy is already listening, so a spend
// ("spent 85k on lunch") or a task can be said on the go. Needs no data from the app, so it works even when the
// app group is missing (Sideloadly with a free Apple ID): the layout is built into the widget extension.
// Small: the whole widget is the talk button. Medium: a big Talk tile plus Task, Note, Money, Journal.
// Lock Screen: a round mic (accessoryCircular) and a "Talk to Buddy" line (accessoryRectangular).
import { AccessoryWidgetBackground, HStack, Image, Link, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { background, clipShape, containerBackground, font, foregroundStyle, frame, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

const CaptureWidget = (props: { u: number }, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const chip = dark ? '#1E1E21' : '#F6F5F2';
  const white = '#FFFFFF';
  const soft = '#FFE9E0';
  const talk = 'lifeos://buddy?voice=1';
  const fam = env.widgetFamily || 'systemMedium';

  if (fam === 'accessoryCircular') {
    return (
      <ZStack modifiers={[widgetURL(talk), containerBackground(ground, 'widget')]}>
        <AccessoryWidgetBackground />
        <Image systemName="mic.fill" size={24} />
      </ZStack>
    );
  }
  if (fam === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={2} modifiers={[containerBackground(ground, 'widget'), widgetURL(talk), frame({ maxWidth: 10000, alignment: 'leading' })]}>
        <HStack spacing={5}>
          <Image systemName="mic.fill" size={14} />
          <Text modifiers={[font({ size: 15, weight: 'semibold' }), lineLimit(1)]}>Talk to Buddy</Text>
        </HStack>
        <Text modifiers={[font({ size: 13 }), lineLimit(1)]}>Say a spend or a task</Text>
      </VStack>
    );
  }

  if (fam === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[containerBackground(ember, 'widget'), widgetURL(talk), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
        <Image systemName="mic.circle.fill" size={44} color={white} />
        <Spacer />
        <Text modifiers={[font({ size: 20, design: 'serif' }), foregroundStyle(white), lineLimit(1)]}>Talk to Buddy</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(soft), lineLimit(2)]}>Say a spend, a task, anything</Text>
      </VStack>
    );
  }

  const tile = (icon: string, name: string, url: string) => (
    <Link destination={url}>
      <VStack spacing={4} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000 }), background(chip), clipShape('roundedRectangle', 14)]}>
        <Image systemName={icon as never} size={18} color={ember} />
        <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(ink), lineLimit(1)]}>{name}</Text>
      </VStack>
    </Link>
  );
  return (
    <HStack spacing={8} modifiers={[containerBackground(ground, 'widget')]}>
      <Link destination={talk}>
        <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 12 }), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), background(ember), clipShape('roundedRectangle', 16)]}>
          <Image systemName="mic.circle.fill" size={34} color={white} />
          <Spacer />
          <Text modifiers={[font({ size: 18, design: 'serif' }), foregroundStyle(white), lineLimit(1)]}>Talk</Text>
          <Text modifiers={[font({ size: 11 }), foregroundStyle(soft), lineLimit(2)]}>Say a spend or a task</Text>
        </VStack>
      </Link>
      <VStack spacing={8}>
        <HStack spacing={8}>
          {tile('checkmark.circle', 'Task', 'lifeos://capture?kind=task')}
          {tile('lightbulb', 'Note', 'lifeos://capture?kind=note')}
        </HStack>
        <HStack spacing={8}>
          {tile('creditcard', 'Money', 'lifeos://money')}
          {tile('book', 'Journal', 'lifeos://entry?kind=free')}
        </HStack>
      </VStack>
    </HStack>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Capture', CaptureWidget, { u: 0 }); } catch { return null; }
}
export default register();
