import { useShallow } from 'zustand/react/shallow';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { BODY, BuddyArt, VIEW } from '@/components/BuddyArt';
import { Coin, CoinRain, PokeFace } from '@/components/Eggs';
import { Btn, Muted, Row, Screen, Section, T } from '@/components/ui';
import { rain, wear } from '@/lib/eggStore';
import { allFound, EGGS, PRIZES, type Egg, type WearId } from '@/lib/eggs';
import { tap, tick } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { foundSet, prizeSet, useOutfit } from '@/lib/useOutfit';
import { radius, useTheme } from '@/theme';

/** Buddy's wardrobe (v1.57.0): the hidden shelf of everything found. */
export default function Wardrobe() {
  const found = useStore(useShallow((s) => [...foundSet(s.prefs)]));
  const prizes = new Set(useStore(useShallow((s) => [...prizeSet(s.prefs)])));
  const golden = useStore((s) => !!s.settings.golden);
  const { outfit } = useOutfit();
  const got = new Set(found);
  const all = allFound(got);
  return (
    <>
      <Screen eyebrow="Secret" title="Buddy’s wardrobe" back sub={`${got.size} of ${EGGS.length} found`}>
        <View style={{ alignItems: 'center', gap: 8, zIndex: 2 }}>
          <PokeFace size={140} />
          {outfit ? <Btn small kind="quiet" label="Take it all off" onPress={() => { tick(); wear('none'); }} /> : null}
        </View>
        <Row wrap style={{ gap: 10, alignItems: 'stretch' }}>
          {EGGS.map((e) => <Tile key={e.id} egg={e} found={got.has(e.id)} on={outfit === e.id} />)}
        </Row>
        <GoldenTile unlocked={all} on={golden} />
        <Section label="Earned" gap={10} hint="From field missions, and from beating Buddy at his own bet.">
          <Row wrap style={{ gap: 10, alignItems: 'stretch' }}>
            {PRIZES.map((e) => <Tile key={e.id} egg={e} found={prizes.has(e.id)} on={outfit === e.id} />)}
          </Row>
        </Section>
      </Screen>
      <CoinRain />
    </>
  );
}

type Thing = Omit<Egg, 'id'> & { id: WearId };
function Tile({ egg, found, on }: { egg: Thing; found: boolean; on: boolean }) {
  const t = useTheme();
  return (
    <View accessibilityLabel={found ? `${egg.name}: ${egg.how}` : `Not found yet. ${egg.hint}`}
      style={{ flexBasis: '46%', flexGrow: 1, maxWidth: '49%', borderRadius: radius.l, borderWidth: 1, borderColor: on ? t.ember : t.line, padding: 12, gap: 6, alignItems: 'center' }}>
      {found ? <Preview egg={egg} /> : <Shadow />}
      <T v="bodyMedium" style={{ textAlign: 'center' }}>{found ? egg.name : '???'}</T>
      <T v="small" c="mute" style={{ textAlign: 'center' }}>{found ? egg.how : egg.hint}</T>
      {found && egg.wear ? (
        <Btn small kind={on ? 'quiet' : 'ghost'} label={on ? 'Take off' : 'Wear today'} a11y={on ? `Take off ${egg.name}` : `Wear ${egg.name} today`}
          onPress={() => { tap(); wear(on ? 'none' : egg.id); }} />
      ) : null}
      {found && egg.id === 'payday' ? <Btn small kind="ghost" label="Make it rain" onPress={() => { tap(); rain(); }} /> : null}
    </View>
  );
}

function Preview({ egg }: { egg: Thing }) {
  if (egg.id === 'coin') return <View style={{ height: 72, justifyContent: 'center' }}><Coin size={52} letter="H" /></View>;
  if (egg.id === 'payday') return <View style={{ height: 72, justifyContent: 'center' }}><Row style={{ gap: 2 }}><Coin size={24} /><Coin size={36} /><Coin size={24} /></Row></View>;
  return <BuddyArt size={72} mood={egg.id === 'tickle' ? 'cheery' : 'calm'} outfit={egg.wear ? egg.id : null} look={egg.id === 'eyes' ? { x: -0.9, y: 0.5 } : null} />;
}

/** His outline, for what hasn't been found. */
function Shadow() {
  const t = useTheme();
  return (
    <Svg width={72} height={72} viewBox={VIEW}>
      <G rotation={12} origin="1024, 1024"><Path d={BODY} fill={t.line} /></G>
    </Svg>
  );
}

function GoldenTile({ unlocked, on }: { unlocked: boolean; on: boolean }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: radius.l, borderWidth: 1, borderColor: unlocked && on ? t.ember : t.line, padding: 14, gap: 6, alignItems: 'center' }}>
      {unlocked ? <BuddyArt size={96} mood="calm" golden /> : <Shadow />}
      <T v="bodyMedium">{unlocked ? 'Golden Buddy' : '?????? ?????'}</T>
      <Muted style={{ textAlign: 'center' }}>{unlocked ? 'You found every last one.' : `Find all ${EGGS.length} to unlock.`}</Muted>
      {unlocked ? (
        <Btn small kind={on ? 'quiet' : 'primary'} label={on ? 'Back to ember' : 'Go gold'} onPress={() => { tap(); useStore.getState().setSettings({ golden: !on }); }} />
      ) : null}
    </View>
  );
}
