// Daily highlight (v1.22.0), iPhone: today's resurfaced book highlight or idea (Second brain), else the day's
// Stoic quote. Tapping opens Notes (or Journal for a quote).
import { Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { HighlightProps } from '@/lib/widgetData';

const HighlightWidget = (props: HighlightProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#F6F5F2';
  const at = env.date ? new Date(env.date) : new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate());
  const day = (props && props.days && props.days[key]) || null;
  const fam = env.widgetFamily || 'systemMedium';
  const size = fam === 'systemSmall' ? 15 : fam === 'systemMedium' ? 17 : 22;
  const lines = fam === 'systemSmall' ? 6 : fam === 'systemMedium' ? 4 : 12;
  const label = !day ? 'BUDDY' : day.kind === 'highlight' ? 'WORTH REMEMBERING' : day.kind === 'note' ? 'AN IDEA OF YOURS' : 'TODAY’S QUOTE';
  const url = day && day.kind === 'quote' ? 'lifeos://journal' : 'lifeos://notes';
  return (
    <VStack alignment="leading" spacing={6} modifiers={[containerBackground(ground, 'widget'), widgetURL(url), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(ember), lineLimit(1)]}>{label}</Text>
      <Text modifiers={[font({ size, design: 'serif' }), foregroundStyle(ink), lineLimit(lines), minimumScaleFactor(0.75)]}>
        {day ? (day.kind === 'note' ? day.text : '“' + day.text + '”') : 'Open Buddy to load today’s highlight.'}
      </Text>
      <Spacer />
      {day ? <Text modifiers={[font({ size: 12 }), foregroundStyle(mute), lineLimit(1)]}>{'— ' + day.by}</Text> : null}
    </VStack>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Highlight', HighlightWidget, { days: {}, u: 0 }); } catch { return null; }
}
export default register();
