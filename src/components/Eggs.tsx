// Buddy's easter eggs on screen (v1.57.0): the face you can poke, the flipping coin, the coin rain and the
// "new in the wardrobe" note.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, Text, useWindowDimensions, View, type GestureResponderEvent, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useClock } from '@/lib/clock';
import { clearNews, findEgg, rain, rollMoustache, useEggs } from '@/lib/eggStore';
import { earned, isPayday, wearOf } from '@/lib/eggs';
import { tap, tick } from '@/lib/haptics';
import { today, useStore } from '@/lib/store';
import { useMood } from '@/lib/useMood';
import { eggData, useOutfit } from '@/lib/useOutfit';
import { type, useTheme } from '@/theme';
import { BuddyArt, type Look } from './BuddyArt';
import { Glass } from './Glass';
import { useScrollLock } from './ui';

const native = Platform.OS !== 'web';
const still = () => AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
/** Taps count together when each comes within this of the last. */
const FAST_MS = 900;

/** Buddy's face where it can be played with: tap it five times fast, or drag and he watches. */
export function PokeFace({ size }: { size: number }) {
  const t = useTheme();
  const mood = useMood();
  const { outfit, golden } = useOutfit();
  const [look, setLook] = useState<Look | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const wobble = useRef(new Animated.Value(0)).current;
  const box = useRef<ViewInstance>(null);
  const centre = useRef({ x: 0, y: 0 });
  const start = useRef({ x: 0, y: 0 });
  const far = useRef(0);
  const taps = useRef({ n: 0, at: 0 });
  const hush = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(hush.current); clearTimeout(rest.current); }, []);

  const bubble = (line: string) => { setSay(line); clearTimeout(hush.current); hush.current = setTimeout(() => setSay(null), 2600); };
  const giggle = () => {
    void still().then((off) => {
      if (off) return;
      wobble.setValue(1);
      Animated.spring(wobble, { toValue: 0, speed: 8, bounciness: 22, useNativeDriver: native }).start();
    });
  };
  const poke = () => {
    const now = Date.now();
    const n = now - taps.current.at < FAST_MS ? taps.current.n + 1 : 1;
    taps.current = { n, at: now };
    tick();
    if (n === 5) { findEgg('tickle'); giggle(); tap(); bubble('Hehe! Stop it.'); }
    else if (n > 5 && n < 10) { giggle(); }
    else if (n === 10) { giggle(); bubble('Sir, I have work to do.'); taps.current = { n: 0, at: 0 }; }
  };
  const aim = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    far.current = Math.max(far.current, Math.hypot(pageX - start.current.x, pageY - start.current.y));
    if (far.current < 8) return;
    const dx = pageX - centre.current.x, dy = pageY - centre.current.y;
    const reach = Math.max(1, Math.hypot(dx, dy), size * 0.6);
    setLook({ x: dx / reach, y: dy / reach });
  };

  const turn = wobble.interpolate({ inputRange: [-1, 1], outputRange: ['-16deg', '16deg'] });
  return (
    <View style={{ width: size, height: size, zIndex: 5 }}>
      <View ref={box} accessible accessibilityRole="button" accessibilityLabel="Buddy’s face" accessibilityHint="Tap or drag on it"
        onAccessibilityTap={poke}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          useScrollLock.setState({ locked: true });
          start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          far.current = 0;
          clearTimeout(rest.current);
          box.current?.measureInWindow((x, y, w, h) => { centre.current = { x: x + w / 2, y: y + h / 2 }; });
        }}
        onResponderMove={aim}
        onResponderRelease={() => {
          useScrollLock.setState({ locked: false });
          if (far.current < 8) { poke(); return; }
          if (far.current > 30) findEgg('eyes');
          rest.current = setTimeout(() => setLook(null), 900);
        }}
        onResponderTerminate={() => { useScrollLock.setState({ locked: false }); setLook(null); }}
        style={Platform.OS === 'web' ? ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as object) : undefined}>
        <Animated.View pointerEvents="none" style={{ transform: [{ rotate: turn }] }}>
          <BuddyArt mood={say ? 'cheery' : mood} size={size} outfit={outfit} golden={golden} look={look} />
        </Animated.View>
      </View>
      {say ? (
        // Under a big face it sits in the middle; beside the little one in the chat's header it starts at his left edge.
        <View pointerEvents="none" style={{ position: 'absolute', top: size + 2, left: size > 60 ? (size - 190) / 2 : 0, width: 190 }}>
          <View style={{ alignSelf: size > 60 ? 'center' : 'flex-start', backgroundColor: t.ink, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Text accessibilityLiveRegion="polite" style={[type.small, { color: t.onInk }]}>{say}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A coin that spins up and lands on its side (only when it has just been flipped). */
export function CoinFlip({ side, at }: { side: 'heads' | 'tails'; at: number }) {
  const fresh = useRef(Date.now() - at < 1500).current;
  const v = useRef(new Animated.Value(fresh ? 0 : 1)).current;
  useEffect(() => {
    if (!fresh) return;
    void still().then((off) => {
      if (off) { v.setValue(1); return; }
      Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: native }).start(() => tap());
    });
  }, [fresh, v]);
  const turns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <Animated.View accessible accessibilityLabel={`The coin landed on ${side}`}
      style={{ width: 56, height: 56, transform: [
        { translateY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -34, 0] }) },
        { scaleX: v.interpolate({ inputRange: turns.map((i) => i / 10), outputRange: turns.map((i) => (i % 2 ? 0.08 : 1)) }) },
      ] }}>
      <Coin size={56} letter={side === 'heads' ? 'H' : 'T'} />
    </Animated.View>
  );
}

export function Coin({ size, letter }: { size: number; letter?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#F6C445', borderWidth: Math.max(2, size / 14), borderColor: '#C9932A', alignItems: 'center', justifyContent: 'center' }}>
      {letter ? <Text style={{ fontSize: size * 0.42, fontWeight: '700', color: '#7A5610' }}>{letter}</Text> : null}
    </View>
  );
}

const DROPS = Array.from({ length: 22 }, (_, i) => ({ x: ((i * 37) % 100) / 100, delay: (i * 83) % 700, size: 18 + ((i * 13) % 16), dur: 1300 + ((i * 97) % 500) }));

/** Coins from the top of the screen (payday). Never in the way of a tap. */
export function CoinRain() {
  const at = useEggs((s) => s.rainAt);
  const { width, height } = useWindowDimensions();
  const [on, setOn] = useState(false);
  const fall = useMemo(() => DROPS.map(() => new Animated.Value(0)), []);
  useEffect(() => {
    if (!at || Date.now() - at > 1500) return;
    let done: ReturnType<typeof setTimeout> | undefined;
    void still().then((off) => {
      if (off) return;
      setOn(true);
      fall.forEach((v, i) => {
        v.setValue(0);
        Animated.timing(v, { toValue: 1, duration: DROPS[i].dur, delay: DROPS[i].delay, easing: Easing.in(Easing.quad), useNativeDriver: native }).start();
      });
      done = setTimeout(() => setOn(false), 2600);
    });
    return () => clearTimeout(done);
  }, [at, fall]);
  if (!on) return null;
  return (
    <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {DROPS.map((d, i) => (
        <Animated.View key={i} style={{ position: 'absolute', top: -40, left: d.x * (width - d.size),
          transform: [{ translateY: fall[i].interpolate({ inputRange: [0, 1], outputRange: [0, height + 60] }) }] }}>
          <Coin size={d.size} />
        </Animated.View>
      ))}
    </View>
  );
}

/** "New in Buddy's wardrobe", near the top (under the "Buddy was updated" note), clear of every button. Tap to see it. */
export function EggNote({ inSheet }: { inSheet?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const news = useEggs((s) => s.news);
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!news.length) return;
    y.setValue(0);
    Animated.spring(y, { toValue: 1, speed: 12, bounciness: 8, useNativeDriver: native }).start();
    const id = setTimeout(clearNews, 5000);
    return () => clearTimeout(id);
  }, [news, y]);
  if (!news.length) return null;
  const what = news.length > 1 ? `${news.length} new finds` : wearOf(news[0])?.name ?? '';
  const open = () => { clearNews(); if (inSheet) router.replace('/wardrobe'); else router.push('/wardrobe'); };
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 84, alignItems: 'center',
      opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`New in Buddy’s wardrobe: ${what}. Open it.`} accessibilityLiveRegion="polite">
        <Glass radius={18} strong style={{ paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="gift-outline" size={18} color={t.ember} />
          <View style={{ flexShrink: 1 }}>
            <Text style={[type.smallSemi, { color: t.ink }]}>New in Buddy’s wardrobe</Text>
            <Text style={[type.small, { color: t.ink2 }]} numberOfLines={1}>{what}</Text>
          </View>
        </Glass>
      </Pressable>
    </Animated.View>
  );
}

/** Watches their records: puts what they've earned in the wardrobe, and makes it rain when a salary lands. */
export function EggWatcher() {
  const hour = useClock((s) => s.hour);
  const moustache = useEggs((s) => s.moustache);
  const drift = useStore((s) => s.drift);
  const habits = useStore((s) => s.habits);
  const spends = useStore((s) => s.spends);
  const incomes = useStore((s) => s.incomes);
  const journal = useStore((s) => s.journal);

  useEffect(() => {
    rollMoustache();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') rollMoustache(); });
    return () => sub.remove();
  }, []);

  useEffect(() => { for (const id of earned(eggData(useStore.getState(), hour))) findEgg(id); }, [hour, drift, habits, spends, incomes, journal]);
  useEffect(() => { if (moustache) findEgg('mustache'); }, [moustache]);

  // Only a salary that has just been logged, not one that was already there when the app opened.
  useEffect(() => useStore.subscribe((s, before) => {
    if (s.incomes === before.incomes) return;
    const now = Date.now();
    const d = today();
    const landed = Object.values(s.incomes ?? {}).some((i) => !i.deleted && !before.incomes?.[i.id] && i.date === d && now - i.createdAt < 60_000 && isPayday(i));
    if (landed) rain();
  }), []);

  return null;
}
