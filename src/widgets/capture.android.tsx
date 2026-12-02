// Quick capture (v1.22.0), Android: four buttons that open Buddy straight into + Task, Note, Journal or Ask Buddy.
import { Button, Column, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

const CaptureWidget = (props: { u: number }, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const ember = dark ? '#E26A45' : '#C2492A';
  const ground = dark ? '#0C0C0D' : '#FFFFFF';
  const chip = dark ? '#1E1E21' : '#F6F5F2';
  const tgt = (t: string) => ({ target: t }) as {};
  const tile = (icon: string, name: string, url: string) => (
    <Button key={name} {...tgt('open:' + url)} colors={{ containerColor: chip, contentColor: ink }} modifiers={[width(72), height(64), cornerRadius(16)]}>
      <Column modifiers={[fillMaxSize(), background(chip)]}>
        <Text color={ember} style={{ fontSize: 20, textAlign: 'center' }} modifiers={[fillMaxWidth()]}>{icon}</Text>
        <Text color={ink} style={{ fontSize: 12, fontWeight: '500', textAlign: 'center' }} modifiers={[fillMaxWidth()]}>{name}</Text>
      </Column>
    </Button>
  );
  return (
    <Row modifiers={[fillMaxSize(), background(ground), cornerRadius(22), paddingAll(10)]}>
      {tile('+', 'Task', 'lifeos://capture?kind=task')}
      <Spacer modifiers={[width(8)]} />
      {tile('✎', 'Note', 'lifeos://capture?kind=note')}
      <Spacer modifiers={[width(8)]} />
      {tile('❝', 'Journal', 'lifeos://entry?kind=free')}
      <Spacer modifiers={[width(8)]} />
      {tile('✦', 'Buddy', 'lifeos://buddy')}
    </Row>
  );
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createWidget('Capture', CaptureWidget, { u: 0 }); } catch { return null; }
}
export default register();
