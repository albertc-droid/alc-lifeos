import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useScrollToTop } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Animated,
  KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { progressText } from '@/lib/checklist';
import { dueLabel } from '@/lib/dates';
import { tapEarly, tick } from '@/lib/haptics';
import { repeatText } from '@/lib/repeat';
import { settle } from '@/lib/settle';
import { isStill } from '@/lib/still';
import { withClock } from '@/lib/timeWords';
import type { Area, Goal, Task } from '@/lib/types';
import { font, PAGE, radius, type, useTheme, useWide, type Theme } from '@/theme';
import { Glass } from './Glass';
import { Press, Rise, useOnOff } from './Press';

export type IconName = keyof typeof Ionicons.glyphMap;
type Ink = 'ink' | 'ink2' | 'mute' | 'faint' | 'ember' | 'onInk' | 'ground';
type Variant = keyof typeof type;

/** Text in the type scale. `c` picks a token colour. */
export function T({ v = 'body', c = 'ink', style, children, ...rest }: {
  v?: Variant; c?: Ink; style?: StyleProp<TextStyle>; children: ReactNode; numberOfLines?: number; selectable?: boolean; adjustsFontSizeToFit?: boolean;
  accessibilityLabel?: string; accessibilityRole?: 'header' | 'text';
}) {
  const t = useTheme();
  return <Text {...rest} style={[type[v], { color: t[c] }, style]}>{children}</Text>;
}

/** While something on the page is being dragged (a time block), the page itself stops scrolling. */
export const useScrollLock = create<{ locked: boolean }>(() => ({ locked: false }));

/**
 * A page: eyebrow, serif title, sub line, then sections on a white ground.
 * On wide screens `aside` becomes a side column; on phones it follows the main column.
 */
/** Search, like Spotlight (v1.32.0): ⌘K on the website, the search button or a pull down on phones. */
export const openSearch = () => router.push('/search');

/**
 * iPhone: pulling a tab page down past the top opens search, like the home screen's Spotlight (v1.33.1: lighter).
 * Passing PULL_FOR_SEARCH gives a tick, and search opens when the finger lets go (v1.35.3; it used to open while the
 * finger was still down, and then the keyboard popped up in one frame instead of sliding, and the page went on moving
 * under it). A shorter pull that was still moving down when let go opens it too. Only a pull that starts at the very
 * top counts, so scrolling back up never opens it.
 */
const PULL_FOR_SEARCH = 44;
const PULL_ON_RELEASE = 26;

/** The pull-to-search gesture for an iPhone ScrollView, and the little magnifier that grows in as you pull. */
function usePullToSearch(on: boolean) {
  const y = useRef(new Animated.Value(0)).current;
  const g = useRef({ fromTop: false, dragging: false, fired: false, armed: false });
  const fire = () => { if (g.current.fired) return; g.current.fired = true; openSearch(); };
  if (!on) return { y, props: {} };
  return {
    y,
    props: {
      scrollEventThrottle: 16,
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: true,
        listener: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
          const now = e.nativeEvent.contentOffset.y;
          const p = g.current;
          if (p.dragging && p.fromTop && !p.armed && now < -PULL_FOR_SEARCH) { p.armed = true; tick(); }
        },
      }),
      onScrollBeginDrag: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        g.current = { fromTop: e.nativeEvent.contentOffset.y <= 2, dragging: true, fired: false, armed: false };
      },
      onScrollEndDrag: (e: { nativeEvent: { contentOffset: { y: number }; velocity?: { y: number } } }) => {
        const { fromTop, armed } = g.current;
        g.current.dragging = false;
        // iOS reports a pull still moving down as a negative velocity.
        const pulling = (e.nativeEvent.velocity?.y ?? 0) < 0;
        // Pushed back up near the top before letting go: changed their mind, so nothing opens.
        if (fromTop && e.nativeEvent.contentOffset.y < -PULL_ON_RELEASE && (armed || pulling)) {
          if (!armed) tick();
          fire();
        }
      },
    },
  };
}

export function Screen({ eyebrow, title, sub, right, back, aside, float, topOn, scroller: given, children }: {
  eyebrow?: string; title: string; sub?: string; right?: ReactNode; back?: boolean; aside?: ReactNode; children: ReactNode;
  /** A button that stays at the bottom of the page, under the thumb (Money's Log a spend). */
  float?: ReactNode;
  /** When this changes (the next card of a guide), the page goes back to its top. */
  topOn?: string | number;
  /** The page's scroll view, for a page that scrolls by itself (the Hub, while a tile is dragged near an edge). */
  scroller?: RefObject<ScrollViewInstance | null>;
}) {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const max = aside && wide ? PAGE + 48 + 300 : PAGE;
  const locked = useScrollLock((x) => x.locked);
  const pullOn = Platform.OS === 'ios' && !back;
  const pull = usePullToSearch(pullOn);
  // Tapping the tab you're already on glides the page back to the top (v1.48.1), on Apple's bar and Buddy's own.
  const own = useRef<ScrollViewInstance>(null);
  const scroller = given ?? own;
  useScrollToTop(scroller);
  const shownFor = useRef(topOn);
  useEffect(() => {
    if (shownFor.current === topOn) return;
    shownFor.current = topOn;
    scroller.current?.scrollTo({ y: 0, animated: true });
  }, [topOn]);
  return (
    // Keyboard: iOS insets the scroll view itself; Android (edge-to-edge, window doesn't resize) shrinks it
    // with padding so the focused field scrolls into view above the keyboard.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.ground }} behavior={Platform.OS === 'android' ? 'padding' : undefined}>
    <Animated.ScrollView
      ref={scroller}
      style={{ backgroundColor: t.ground }}
      automaticallyAdjustKeyboardInsets
      scrollEnabled={!locked}
      contentContainerStyle={{
        paddingTop: insets.top + (wide ? 48 : 22),
        // Room for the floating bar, + and Buddy buttons on phones.
        paddingBottom: (wide ? 64 : insets.bottom + 190) + (float ? 40 : 0),
        paddingHorizontal: wide ? 32 : 22,
      }}
      keyboardShouldPersistTaps="handled"
      // iPhone: pull a tab page down from the top to open search, like Spotlight on the home screen.
      {...pull.props}
    >
      <View style={{ maxWidth: max, width: '100%', alignSelf: 'center', gap: 28 }}>
        {back ? (
          <View style={{ alignItems: 'flex-start', marginBottom: -12 }}>
            <GlassIconButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          </View>
        ) : null}
        <View style={[s.head]}>
          <View style={{ flex: 1, gap: 6 }}>
            {eyebrow ? <T v="eyebrow" c="mute">{eyebrow}</T> : null}
            <T v={wide ? 'displayWide' : 'display'} accessibilityRole="header">{title}</T>
            {sub ? <T v="small" c="mute">{sub}</T> : null}
          </View>
          {right}
        </View>
        {aside && wide ? (
          <View style={{ flexDirection: 'row', gap: 48, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, minWidth: 0, maxWidth: PAGE, gap: 28 }}>{children}</View>
            <View style={{ width: 300, gap: 28 }}>{aside}</View>
          </View>
        ) : (
          <>
            {children}
            {aside}
          </>
        )}
      </View>
    </Animated.ScrollView>
    {float ? (
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 12) + 12, alignItems: 'center' }}>
        {float}
      </View>
    ) : null}
    {pullOn ? (
      // The magnifier that fades and grows in above the title as the page is pulled down.
      <Animated.View pointerEvents="none" style={{
        position: 'absolute', top: insets.top + 4, alignSelf: 'center',
        opacity: pull.y.interpolate({ inputRange: [-PULL_FOR_SEARCH, -8], outputRange: [1, 0], extrapolate: 'clamp' }),
        transform: [{ scale: pull.y.interpolate({ inputRange: [-PULL_FOR_SEARCH, -8], outputRange: [1, 0.5], extrapolate: 'clamp' }) }],
      }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: t.field }}>
          <Ionicons name="search" size={17} color={t.ink2} />
        </View>
      </Animated.View>
    ) : null}
    {/* Status-bar strip: the app draws edge to edge on phones, so without it the page scrolls under the clock. */}
    {insets.top > 0 ? (
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.ground }} />
    ) : null}
    </KeyboardAvoidingView>
  );
}

/** A section of a page: small uppercase label, optional meta on the right, then content. No card. */
export function Section({ label, meta, right, hint, children, style, gap = 2 }: {
  label?: string; meta?: string; right?: ReactNode; hint?: string; children?: ReactNode; style?: StyleProp<ViewStyle>; gap?: number;
}) {
  return (
    <View style={[{ gap }, style]}>
      {label || meta || right ? (
        <View style={s.sectionHead}>
          {label ? <T v="label" c="mute" accessibilityRole="header" style={{ flexShrink: 0 }}>{label}</T> : <View />}
          {right ?? (meta ? <T v="meta" c="mute" style={{ flexShrink: 1, textAlign: 'right' }}>{meta}</T> : null)}
        </View>
      ) : null}
      {hint ? <T v="small" c="mute" style={{ marginBottom: 6 }}>{hint}</T> : null}
      {children}
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: t.line }} />;
}

/** Notion callout: soft block with an icon. */
export function Callout({ icon = 'sparkles-outline', iconColor, children, right, style }: {
  icon?: IconName; iconColor?: string; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View style={[s.callout, { backgroundColor: t.block }, style]}>
      <Ionicons name={icon} size={18} color={iconColor ?? t.ember} style={{ marginTop: 3 }} />
      <View style={{ flex: 1, gap: 4 }}>{children}</View>
      {right}
    </View>
  );
}

/** Notion toggle: ▸ label, content when open. */
export function Toggle({ label, meta, open, onToggle, children }: {
  label: string; meta?: string; open: boolean; onToggle: () => void; children?: ReactNode;
}) {
  const t = useTheme();
  const turn = useOnOff(open);
  const rotate = useMemo(() => turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }), [turn]);
  const [first] = useState(open); // open from the start: nothing to unfold
  return (
    <View style={{ gap: 6 }}>
      <Press to={0.985} onPress={() => { settle(); onToggle(); }} accessibilityRole="button" accessibilityLabel={label} aria-expanded={open}
        style={({ pressed }) => [s.toggle, pressed && { backgroundColor: t.selected }]}>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Ionicons name="chevron-forward" size={14} color={t.mute} />
        </Animated.View>
        <T v="label" c="mute">{label}</T>
        {meta ? <T v="meta" c="faint" style={{ marginLeft: 'auto' }}>{meta}</T> : null}
      </Press>
      {open ? <Rise off={first} from={-6} style={{ gap: 6 }}>{children}</Rise> : null}
    </View>
  );
}

export function Btn({ label, onPress, kind = 'primary', icon, small, disabled, a11y }: {
  label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'quiet' | 'danger'; icon?: IconName; small?: boolean; disabled?: boolean;
  /** Accessible name when the visible label is empty or ambiguous. */
  a11y?: string;
}) {
  const t = useTheme();
  const fill = kind === 'primary';
  const fg = fill ? t.onInk : kind === 'danger' ? t.ember : kind === 'quiet' ? t.mute : t.ink;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={a11y ?? (label || undefined)}
      aria-disabled={!!disabled}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn, small && s.btnSmall, kind === 'quiet' && { paddingHorizontal: 6 },
        {
          backgroundColor: fill ? t.ink : pressed ? t.selected : 'transparent',
          borderColor: kind === 'ghost' ? t.field : 'transparent',
          opacity: disabled ? 0.4 : pressed && fill ? 0.8 : 1,
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      {label ? <Text style={[small ? type.smallMedium : type.bodyMedium, { color: fg }]}>{label}</Text> : null}
    </Press>
  );
}

/** Round glass button that floats over the page (settings, back). */
/**
 * A round glass button. Give it `on` to make it a toggle (the note pin): when on it turns into an ember-tinted disc
 * with an ember ring and icon, so you can tell at a glance (v1.28.2, user: the pin "is not visible enough").
 */
export function GlassIconButton({ icon, label, onPress, on }: { icon: IconName; label: string; onPress: () => void; on?: boolean }) {
  const t = useTheme();
  const toggle = on === undefined ? {} : { 'aria-pressed': on };
  return (
    <Press to={0.9} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} {...toggle}>
      {on ? (
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
          backgroundColor: t.ember + (t.dark ? '33' : '1F'), borderWidth: 1.5, borderColor: t.ember }}>
          <Ionicons name={icon} size={20} color={t.ember} />
        </View>
      ) : (
        <Glass radius={22} interactive style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={20} color={t.ink} />
        </Glass>
      )}
    </Press>
  );
}

/** A button that asks for a second tap — Alert dialogs don't work on web. */
export function ConfirmBtn({ label, confirmLabel = 'Tap again to delete', onConfirm, a11y }: { label: string; confirmLabel?: string; onConfirm: () => void; a11y?: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <Btn
      small kind="danger" icon="trash-outline"
      label={armed ? confirmLabel : label}
      a11y={armed ? confirmLabel : a11y}
      onPress={() => {
        if (armed) onConfirm();
        else { setArmed(true); setTimeout(() => setArmed(false), 3000); }
      }}
    />
  );
}

/**
 * Text input. `box` (default): hairline box. `bare`: no chrome, for Notion-style inline editing.
 * `line`: underline only, serif italic, for evening prompts.
 */
/** Text box. `big` (v1.38.1, the user found the boxes too small): a roomier box with larger text, for the main
 * line of a sheet (quick capture, a task's name, what to focus on). */
export function Field(props: TextInputProps & { label?: string; look?: 'box' | 'bare' | 'line'; big?: boolean }) {
  const t = useTheme();
  const { label, style, look = 'box', big, ...rest } = props;
  const looks: Record<string, TextStyle> = {
    box: { ...type.body, minHeight: 44, borderWidth: 1, borderColor: t.field, borderRadius: radius.m, paddingHorizontal: 12, backgroundColor: t.ground },
    bare: { ...type.body, minHeight: 40, paddingHorizontal: 0, paddingVertical: 8 },
    line: { fontFamily: font.serifItalic, fontSize: 18, lineHeight: 24, minHeight: 44, borderBottomWidth: 1, borderColor: t.field, paddingVertical: 8 },
  };
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="smallMedium" c="mute">{label}</T> : null}
      <TextInput
        placeholderTextColor={t.faint}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        {...rest}
        style={[
          looks[look], { color: t.ink },
          big && look === 'box' && bigBox,
          rest.multiline && look === 'box' && { minHeight: big ? 132 : 88, textAlignVertical: 'top', paddingTop: big ? 15 : 11, paddingBottom: big ? 15 : 11 },
          webNoOutline, style as StyleProp<TextStyle>,
        ]}
      />
    </View>
  );
}
const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;
const bigBox: TextStyle = { fontSize: 18, lineHeight: 25, minHeight: 56, paddingHorizontal: 16, borderRadius: radius.l + 2 };

/** Pill used for filters, choices and habits. Active = ink fill. */
export function Chip({ label, active, onPress, color, count, accessibilityRole = 'button' }: {
  label: string; active?: boolean; onPress: () => void; color?: string; count?: number; accessibilityRole?: 'button' | 'checkbox';
}) {
  const t = useTheme();
  const fill = useOnOff(!!active);
  return (
    <Press
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={count !== undefined ? `${label}, ${count}` : label}
      aria-checked={accessibilityRole === 'checkbox' ? !!active : undefined}
      aria-selected={accessibilityRole === 'checkbox' ? undefined : !!active}
      style={({ pressed }) => [s.chip, { maxWidth: '100%' }, {
        borderColor: active ? t.ink : t.field,
        backgroundColor: pressed && !active ? t.selected : t.ground,
      }]}
    >
      {/* The ink fades in and out behind the words, rather than switching. */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: radius.pill, backgroundColor: t.ink, opacity: fill }} />
      {color ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
      <Text style={[type.smallMedium, { color: active ? t.onInk : t.ink, flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {count !== undefined ? <Text style={[type.small, { color: active ? t.onInk : t.mute, opacity: active ? 0.75 : 1 }]}>{count}</Text> : null}
    </Press>
  );
}

/** Segmented choice (Appearance, capture kind). */
export function Segmented<V extends string>({ value, options, onChange, label }: {
  value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; label: string;
}) {
  const t = useTheme();
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  // The raised part is one piece that slides to the choice. Until the width is known it isn't drawn.
  const [w, setW] = useState(0);
  const step = w ? (w - 6 - 2 * (options.length - 1)) / options.length + 2 : 0;
  const [x] = useState(() => new Animated.Value(at));
  const shown = useRef(at);
  const slide = useMemo(() => Animated.multiply(x, step), [x, step]); // built once: rebuilt nodes can lose a running spring
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    if (isStill()) x.setValue(at);
    else Animated.spring(x, { toValue: at, speed: 18, bounciness: 4, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [at, x]);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[s.segment, { backgroundColor: t.block }]}>
      {step ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 3, bottom: 3, left: 3, width: step - 2, borderRadius: 8, backgroundColor: t.ground,
          shadowColor: '#000', shadowOpacity: t.dark ? 0 : 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, borderWidth: t.dark ? 1 : 0, borderColor: t.field,
          transform: [{ translateX: slide }] }} />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => { if (!on) tick(); onChange(o.value); }} accessibilityRole="radio" aria-checked={on}
            style={s.segmentItem}>
            <Text style={[on ? type.smallSemi : type.smallMedium, { color: on ? t.ink : t.mute }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, style, wrap }: { children: ReactNode; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

/** Square Notion checkbox with a 44 pt hit area. */
export function Check({ done, onPress, label }: { done: boolean; onPress: () => void; label: string; color?: string }) {
  const t = useTheme();
  const on = useOnOff(done, true);
  const pop = useMemo(() => ({
    opacity: on.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
    transform: [{ scale: on.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
  }), [on]);
  return (
    <Press to={0.86} onPress={onPress} hitSlop={6} accessibilityRole="checkbox" aria-checked={done} accessibilityLabel={label} style={s.checkHit}>
      <View style={[s.check, { borderColor: t.box }]}>
        {/* The ticked box pops up over the empty one. */}
        <Animated.View style={[s.check, { position: 'absolute', top: -1.5, left: -1.5, backgroundColor: t.ink, borderColor: t.ink }, pop]}>
          <Ionicons name="checkmark" size={13} color={t.onInk} />
        </Animated.View>
      </View>
    </Press>
  );
}

export function Progress({ value }: { value: number; color?: string }) {
  const t = useTheme();
  const part = Math.max(0, Math.min(1, value));
  const pct = Math.round(part * 100);
  // A full-length bar slid along inside the track, so its round end stays round while it grows.
  const [w, setW] = useState(0);
  const [v] = useState(() => new Animated.Value(part));
  const slide = useMemo(() => v.interpolate({ inputRange: [0, 1], outputRange: [-w, 0] }), [v, w]);
  useEffect(() => {
    if (isStill()) v.setValue(part);
    else Animated.timing(v, { toValue: part, duration: 420, easing: (x) => 1 - (1 - x) ** 3, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [part, v]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[s.track, { backgroundColor: t.line }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <Animated.View style={[s.fill, w ? { width: w, transform: [{ translateX: slide }] } : { width: `${pct}%` }, { backgroundColor: t.ink }]} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <T v="small" c="mute" style={{ paddingVertical: 8 }}>{text}</T>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <T v="small" c="mute" style={style}>{children}</T>;
}

/** Property chip (Notion): date, area, status. Tinted when given a colour. */
export function Tag({ label, color }: { label: string; color?: string }) {
  const t = useTheme();
  return (
    <View style={[s.tag, { backgroundColor: color ? tint(color, t) : t.lineSoft }]}>
      {color ? <View style={[s.dot, { width: 6, height: 6, backgroundColor: color }]} /> : null}
      <Text style={[type.meta, { color: t.ink2 }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}
const tint = (hex: string, t: Theme) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${t.dark ? '33' : '1F'}` : t.lineSoft);

export function AreaTag({ area }: { area?: Area }) {
  if (!area) return null;
  return <Tag label={area.name} color={area.color} />;
}

/** 1–5 scale used for mood and energy. */
export function Scale({ value, onChange, labels, name }: { value?: number; onChange: (v: number) => void; labels: string[]; name?: string }) {
  const t = useTheme();
  return (
    <Row style={{ gap: 6 }}>
      {labels.map((l, i) => {
        const v = i + 1;
        const on = value === v;
        return (
          <Press
            key={l} onPress={() => { if (!on) tick(); onChange(v); }} accessibilityRole="button" aria-selected={on}
            accessibilityLabel={name ? `${name}: ${l}` : l}
            style={({ pressed }) => [s.scale, { borderColor: on ? t.ink : t.field, backgroundColor: on ? t.ink : pressed ? t.selected : 'transparent' }]}
          >
            <Text style={[on ? type.smallSemi : type.small, { color: on ? t.onInk : t.ink2, fontSize: 13 }]} numberOfLines={1}>{l}</Text>
          </Press>
        );
      })}
    </Row>
  );
}

/** How long a fresh tick is shown before its row moves on. */
const TICK_SHOWN_MS = 260;

/** Task line: square checkbox, title, one meta line ("Yesterday · Money · High"). Overdue meta is ember. */
export function TaskRow({ task, area, goal, today, onToggle, last }: { task: Task; area?: Area; goal?: Goal; today: string; onToggle: () => void; last?: boolean }) {
  const t = useTheme();
  const due = task.due ? dueLabel(task.due, today) : null;
  // Ticking: the box pops and the line is struck first, then it's saved and the row leaves, so the tick is seen.
  const [ticking, setTicking] = useState(false);
  const done = task.done || ticking;
  const toggle = () => {
    if (ticking) return;
    if (task.done || isStill()) { settle(); onToggle(); return; }
    tapEarly();
    setTicking(true);
    setTimeout(() => { settle(); onToggle(); setTicking(false); }, TICK_SHOWN_MS);
  };
  const late = !!due?.late && !done;
  const meta = [task.waitingOn && !task.done ? `⧗ Waiting on ${task.waitingOn}` : null, task.promisedTo && !task.done ? `✋ Promised ${task.promisedTo}` : null, due ? withClock(due.text, task.time, due.late) : null, task.items?.length && !task.done ? `☑ ${progressText(task.items)}` : null, task.repeat && !task.done ? `↻ ${repeatText(task.repeat)}` : null, area?.name, task.priority === 1 ? 'High' : null, goal ? `↳ ${goal.title}` : null].filter(Boolean).join(' · ');
  return (
    <View style={[s.taskRow, { borderBottomColor: t.lineSoft, borderBottomWidth: last ? 0 : 1 }]}>
      <Check done={done} onPress={toggle} label={`Mark ${task.title} ${task.done ? 'not done' : 'done'}`} />
      <Pressable style={{ flex: 1, paddingVertical: 8, gap: 2 }} accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`}
        onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}>
        <Text style={[type.body, { color: done ? t.faint : t.ink, textDecorationLine: done ? 'line-through' : 'none' }]}>
          {task.title}
        </Text>
        {meta ? <Text style={[late ? type.metaMedium : type.meta, { color: late ? t.ember : t.mute }]} numberOfLines={1}>{meta}</Text> : null}
      </Pressable>
    </View>
  );
}

/** Small × to remove a row. */
export function RemoveX({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press to={0.86} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="close" size={18} color={t.faint} />
    </Press>
  );
}

export const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: 6, gap: 8 },
  callout: { borderRadius: radius.l, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderRadius: radius.s, marginHorizontal: -6, paddingHorizontal: 6 },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: radius.m, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnSmall: { minHeight: 38, paddingHorizontal: 12 },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  segment: { flexDirection: 'row', borderRadius: radius.m, padding: 3, gap: 2 },
  segmentItem: { flex: 1, minHeight: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start', maxWidth: 220 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  checkHit: { width: 32, minHeight: 44, alignItems: 'flex-start', justifyContent: 'center' },
  check: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  scale: { flex: 1, minHeight: 44, borderRadius: radius.l, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  taskRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 4 },
});
