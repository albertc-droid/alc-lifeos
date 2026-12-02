// Quick capture (v1.22.0), iPhone: open Buddy straight into + Task, Note, Journal or Ask Buddy.
// Small: one tap opens the capture sheet (a small widget can only have one tap target). Medium: four buttons.
import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, clipShape, containerBackground, font, foregroundStyle, frame, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

const CaptureWidget = (props: { u: number }, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const chip = dark ? '#1E1E21' : '#F6F5F2';
  const fam = env.widgetFamily || 'systemMedium';

  if (fam === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={6} modifiers={[containerBackground(ground, 'widget'), widgetURL('lifeos://capture?kind=task'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
        <Image systemName="plus.circle.fill" size={34} color={ember} />
        <Spacer />
        <Text modifiers={[font({ size: 18, design: 'serif' }), foregroundStyle(ink)]}>Capture</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(mute)]}>Task, note, spark…</Text>
      </VStack>
    );
  }

  const tile = (icon: string, name: string, url: string) => (
    <Link destination={url}>
      <VStack spacing={6} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000 }), background(chip), clipShape('roundedRectangle', 16)]}>
        <Image systemName={icon as never} size={22} color={ember} />
        <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle(ink)]}>{name}</Text>
      </VStack>
    </Link>
  );
  return (
    <HStack spacing={8} modifiers={[containerBackground(ground, 'widget')]}>
      {tile('checkmark.circle', 'Task', 'lifeos://capture?kind=task')}
      {tile('lightbulb', 'Note', 'lifeos://capture?kind=note')}
      {tile('book', 'Journal', 'lifeos://entry?kind=free')}
      {tile('bubble.left.and.text.bubble.right', 'Buddy', 'lifeos://buddy')}
    </HStack>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Capture', CaptureWidget, { u: 0 }); } catch { return null; }
}
export default register();
