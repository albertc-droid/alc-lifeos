// Daily highlight (v1.22.0), Android: today's resurfaced highlight or idea, else the day's Stoic quote.
import { Button, Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, height, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { HighlightProps } from '@/lib/widgetData';

const HighlightWidget = (props: HighlightProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#F6F5F2';
  const at = new Date();
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const key = at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate());
  const day = (props && props.days && props.days[key]) || null;
  const label = !day ? 'BUDDY' : day.kind === 'highlight' ? 'WORTH REMEMBERING' : day.kind === 'note' ? 'AN IDEA OF YOURS' : 'TODAY’S QUOTE';
  const tgt = (t: string) => ({ target: t }) as {};
  return (
    <Button {...tgt(day && day.kind === 'quote' ? 'open:lifeos://journal' : 'open:lifeos://notes')} colors={{ containerColor: ground }}
      modifiers={[fillMaxSize(), background(ground), cornerRadius(22)]}>
      <Column modifiers={[fillMaxSize(), paddingAll(16)]}>
        <Text color={ember} style={{ fontSize: 12, fontWeight: '600' }}>{label}</Text>
        <Spacer modifiers={[height(6)]} />
        <Text color={ink} maxLines={6} style={{ fontSize: 17, fontFamily: 'serif' }}>
          {day ? (day.kind === 'note' ? day.text : '“' + day.text + '”') : 'Open Buddy to load today’s highlight.'}
        </Text>
        <Spacer modifiers={[height(6)]} />
        {day ? <Text color={mute} maxLines={1} style={{ fontSize: 13 }}>{'— ' + day.by}</Text> : null}
      </Column>
    </Button>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Highlight', HighlightWidget, { days: {}, u: 0 }); } catch { return null; }
}
export default register();
