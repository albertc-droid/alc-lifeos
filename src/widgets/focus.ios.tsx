// Focus on the Lock Screen (v1.22.0), iPhone: a Live Activity for a running focus session, counting down on the
// Lock Screen and in the Dynamic Island. Started, updated (+5) and ended by the app (src/lib/widgets.native.ts).
import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, font, foregroundStyle, frame, lineLimit, monospacedDigit, padding, tint } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';
import type { FocusActivityProps } from '@/lib/widgetData';

const FocusActivity = (props: FocusActivityProps, env: LiveActivityEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ember = env.isLuminanceReduced ? '#FFFFFF' : dark ? '#E26A45' : '#C2492A';
  const ink = dark ? '#EDECE9' : '#1F1E1C';
  const mute = dark ? '#A09E98' : '#6F6D68';
  const range = { lower: new Date(props.s), upper: new Date(props.e) };
  const two = (n: number) => (n < 10 ? '0' : '') + n;
  const end = new Date(props.e);
  const until = two(end.getHours()) + ':' + two(end.getMinutes());
  const timer = (size: number) => (
    <Text timerInterval={range} countsDown modifiers={[font({ size, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ember)]} />
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 16 }), activityBackgroundTint(dark ? '#0C0C0D' : '#FFFFFF')]}>
        <HStack>
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(ember)]}>FOCUS · BUDDY</Text>
          <Spacer />
          <Text modifiers={[font({ size: 12 }), foregroundStyle(mute)]}>{'until ' + until}</Text>
        </HStack>
        <HStack>
          <Text modifiers={[font({ size: 20, design: 'serif' }), foregroundStyle(ink), lineLimit(1)]}>{props.t}</Text>
          <Spacer />
          {timer(28)}
        </HStack>
        <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(ember)]} />
      </VStack>
    ),
    compactLeading: <Image systemName="timer" color={ember} />,
    compactTrailing: <Text timerInterval={range} countsDown modifiers={[monospacedDigit(), foregroundStyle(ember), frame({ maxWidth: 52 })]} />,
    minimal: <Image systemName="timer" color={ember} />,
    expandedLeading: (
      <VStack alignment="leading" modifiers={[padding({ leading: 8 })]}>
        <Image systemName="timer" color={ember} />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(mute)]}>Focus</Text>
      </VStack>
    ),
    expandedTrailing: <VStack modifiers={[padding({ trailing: 8 })]}>{timer(24)}</VStack>,
    expandedBottom: (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ horizontal: 8 })]}>
        <Text modifiers={[font({ size: 16, design: 'serif' }), lineLimit(1)]}>{props.t}</Text>
        <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(ember)]} />
      </VStack>
    ),
  };
};

// Registered inside a try: an error here must never stop Buddy itself from opening (v1.23.1). No null values
// in the props: the iPhone stores them in UserDefaults, which can't hold null (that crashed v1.22.0 at launch).
function register() {
  try { return createLiveActivity('Focus', FocusActivity); } catch { return null; }
}
export default register();
