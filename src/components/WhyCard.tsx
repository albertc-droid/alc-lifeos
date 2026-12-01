import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, LayoutAnimation, Platform, Pressable, Share, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { daysBetween } from '@/lib/dates';
import { fixTelosEscapes, selectSparks, selectTelos, today, useStore } from '@/lib/store';
import { filledCount, isStale, TELOS_SECTIONS, telosMarkdown, telosText } from '@/lib/telos';
import type { TelosKey } from '@/lib/types';
import { font, radius, type, useTheme } from '@/theme';
import { Btn, Field, Row, T } from './ui';

const native = Platform.OS !== 'web';
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

/**
 * The Why (v1.12.0) at the top of Goals: the mission as a serif line you write straight into, then the other
 * sections as rows that open to a text box (saved as you type, dated per section; "worth a fresh look" after
 * 90 days), Sparks folded in underneath, and "Share my Why" (TELOS.md). `children` = the Sparks toggle.
 */
export function WhyCard({ children, footer }: { children?: ReactNode; footer?: ReactNode }) {
  const t = useTheme();
  const telos = useStore(selectTelos);
  const sparks = useStore(useShallow(selectSparks));
  const setTelos = useStore((s) => s.setTelos);
  const n = filledCount(telos);
  // Clean up literal "\n" an early interview draft (v1.13.0) may have saved; synced, so it happens once.
  useEffect(() => { fixTelosEscapes(); }, [telos]);
  const share = () => Share.share({ message: telosMarkdown(telos, sparks.map((s) => s.text)) }).catch(() => {});

  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 10, borderWidth: t.dark ? 1 : 0, borderColor: t.line }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label" c="mute" accessibilityRole="header">Why</T>
        <T v="meta" c="faint">{n ? `${n} of ${TELOS_SECTIONS.length} written` : 'what your life is about'}</T>
      </Row>
      <Field look="bare" multiline value={telos?.mission ?? ''}
        onChangeText={(v) => setTelos('mission', v)} placeholder="What is your life about? One or two sentences."
        accessibilityLabel="Mission"
        style={{ fontFamily: font.serif, fontSize: 21, lineHeight: 28, minHeight: 56, textAlignVertical: 'top' }} />
      <View style={{ borderTopWidth: 1, borderColor: t.line }}>
        {TELOS_SECTIONS.filter((s) => s.key !== 'mission').map((s) => <WhySection key={s.key} k={s.key} label={s.label} prompt={s.prompt} />)}
      </View>
      {children}
      <Row wrap style={{ gap: 4, marginLeft: n ? -6 : 0 }}>
        {footer}
        {/* Empty Why: the interview is the main way in; once written, it stays as a quiet "redo". */}
        <Btn small kind={n ? 'quiet' : 'primary'} icon="chatbubbles-outline" label={n ? 'Redo with Buddy' : 'Let Buddy interview you'}
          a11y={n ? 'Redo the Buddy interview' : 'Let Buddy interview you'} onPress={() => router.push('/interview')} />
        {n ? <Btn small kind="quiet" icon="share-outline" label="Share my Why" a11y="Share my Why as TELOS.md" onPress={share} /> : null}
      </Row>
    </View>
  );
}

function WhySection({ k, label, prompt }: { k: TelosKey; label: string; prompt: string }) {
  const t = useTheme();
  const telos = useStore(selectTelos);
  const setTelos = useStore((s) => s.setTelos);
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 200, useNativeDriver: native }).start();
  }, [open, turn]);
  const text = telosText(telos, k);
  const stale = isStale(telos, k, today());
  const at = telos?.sectionUpdated?.[k];
  const months = at ? Math.floor(daysBetween(at, today()) / 30) : 0;
  const toggle = () => { smooth(); setOpen((v) => !v); };

  return (
    <View style={{ borderBottomWidth: 1, borderColor: t.lineSoft }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={`${label}${text ? '' : ', empty'}`} aria-expanded={open}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ gap: 8 }}>
            <Text style={[type.smallMedium, { color: t.ink }]}>{label}</Text>
            {stale ? <Text style={[type.meta, { color: t.ember }]}>worth a fresh look</Text> : null}
          </Row>
          {!open ? (
            <Text style={[type.small, { color: text ? t.ink2 : t.faint }]} numberOfLines={1}>{text ? text.split(/\s*\n\s*/).filter(Boolean).join(' · ') : 'Add'}</Text>
          ) : null}
        </View>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }] }}>
          <Ionicons name="chevron-forward" size={14} color={t.faint} />
        </Animated.View>
      </Pressable>
      {open ? (
        <View style={{ paddingBottom: 12, gap: 6 }}>
          <Field multiline autoFocus={!text} value={telos?.[k] ?? ''} onChangeText={(v) => setTelos(k, v)} placeholder={prompt} accessibilityLabel={label} />
          {at ? <T v="meta" c="faint">{months >= 1 ? `Last updated ${months} month${months > 1 ? 's' : ''} ago` : 'Updated recently'}</T> : null}
        </View>
      ) : null}
    </View>
  );
}
