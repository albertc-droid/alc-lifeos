import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { askAI, localReachable } from '@/lib/ai';
import { BRIEFING_SYSTEM, briefingDue, parseBriefing } from '@/lib/briefing';
import { lifeSnapshot } from '@/lib/buddyChat';
import { useBuddy } from '@/lib/buddyStore';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { radius, useTheme } from '@/theme';
import { BuddyFace, Thinking } from './Buddy';
import { Btn, Row, T, type IconName } from './ui';

const native = Platform.OS !== 'web';
const ICONS: IconName[] = ['flag-outline', 'analytics-outline', 'heart-outline'];
const inflight = new Set<string>();

/** Whether this device can reach Buddy's AI without bothering the user (signed in for Claude, or a local model here). */
async function aiReady(): Promise<boolean> {
  const b = useBuddy.getState();
  const signedIn = async () => (supabase ? !!(await supabase.auth.getSession()).data.session : false);
  // A local model now works on phones too (over Tailscale, v1.20.0); if it doesn't answer, Claude can (when allowed).
  if (b.provider === 'local') return (!!b.localModel.trim() && (await localReachable(b.localUrl))) || ((b.localFallback !== false || (b.free !== false && (!Array.isArray(b.backups) || b.backups.length > 0))) && (await signedIn()));
  if (b.provider === 'auto') return (!!b.localModel.trim() && (await localReachable(b.localUrl))) || signedIn();
  return signedIn();
}

/** Ask Buddy for today's three lines and save them on the day's check-in (synced, so other devices reuse them). */
export async function writeBriefing(d: string): Promise<void> {
  if (inflight.has(d)) return;
  inflight.add(d);
  try {
    // Journal entry text stays out of the briefing; patterns (mood, feelings, sleep) are in the snapshot anyway.
    const r = await askAI({
      system: `${BRIEFING_SYSTEM}\n\n---\nSNAPSHOT OF THEIR LIFEOS RIGHT NOW:\n\n${lifeSnapshot(d, false)}`,
      // A free backup, if it comes to that, gets the short snapshot (v1.25.0).
      lean: () => `${BRIEFING_SYSTEM}\n\n---\nSNAPSHOT OF THEIR LIFEOS RIGHT NOW (short version):\n\n${lifeSnapshot(d, false, true)}`,
      messages: [{ role: 'user', content: 'Write my briefing for today.' }],
      effort: 'low',
      brain: 'everyday',
    });
    const lines = parseBriefing(r.text);
    if (!lines) throw new Error('Buddy’s briefing came back empty. Try again.');
    useStore.getState().patchJournal(d, { briefing: { lines, at: Date.now() } });
  } finally {
    inflight.delete(d);
  }
}

/**
 * Buddy's morning briefing at the top of Today (v1.14.0): written once a day the first time Today opens (after a short
 * wait, so a briefing already written on another device can sync in first), then shown on every device. Quiet when
 * this device can't reach the AI. "New take" rewrites it; "Talk it through" opens the chat.
 */
export function BriefingCard({ d }: { d: string }) {
  const t = useTheme();
  const on = useStore((s) => s.settings.briefingOn);
  const briefing = useStore((s) => s.journal[d]?.briefing);
  const [state, setState] = useState<'idle' | 'writing' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const fade = useRef(new Animated.Value(briefing ? 1 : 0)).current;

  const write = async () => {
    setState('writing'); setErr(null);
    try { await writeBriefing(d); setState('idle'); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setState('error'); }
  };

  useEffect(() => {
    if (!briefingDue(useStore.getState().journal[d], false, on)) return;
    let alive = true;
    const id = setTimeout(async () => {
      if (!alive || !briefingDue(useStore.getState().journal[d], false, useStore.getState().settings.briefingOn)) return;
      if (!(await aiReady())) return;
      if (alive) void write();
    }, 2500);
    return () => { alive = false; clearTimeout(id); };
  }, [d, on]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new briefing fades in.
  useEffect(() => {
    if (!briefing) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 420, useNativeDriver: native }).start();
  }, [briefing?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (on === false) return null;
  if (!briefing && state === 'idle') return null;

  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 16, gap: 12, borderWidth: t.dark ? 1 : 0, borderColor: t.line }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 8 }}>
          <BuddyFace size={22} />
          <T v="label" c="mute" accessibilityRole="header">Buddy’s briefing</T>
        </Row>
        {briefing && state !== 'writing'
          ? <Btn small kind="quiet" icon="refresh" label="New take" a11y="Write a new briefing" onPress={() => void write()} />
          : null}
      </Row>
      {state === 'writing' && !briefing ? <Thinking /> : null}
      {state === 'error' && !briefing ? (
        <View style={{ gap: 8 }}>
          <T v="small" c="mute">Buddy couldn’t write today’s briefing. {err}</T>
          <View style={{ alignItems: 'flex-start' }}><Btn small kind="ghost" icon="refresh" label="Try again" onPress={() => void write()} /></View>
        </View>
      ) : null}
      {briefing ? (
        <Animated.View style={{ gap: 10, opacity: state === 'writing' ? 0.45 : fade }}>
          {briefing.lines.map((l, i) => (
            <Row key={i} style={{ gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name={ICONS[i] ?? 'ellipse-outline'} size={16} color={i === 2 ? t.ember : t.mute} style={{ marginTop: 3 }} />
              <T v="body" style={{ flex: 1, fontSize: 15, lineHeight: 22 }}>{l}</T>
            </Row>
          ))}
        </Animated.View>
      ) : null}
      {state === 'error' && briefing ? <T v="small" c="mute">Couldn’t write a new take. {err}</T> : null}
      {briefing ? (
        <View style={{ alignItems: 'flex-start', marginLeft: -6 }}>
          <Btn small kind="quiet" icon="chatbubble-ellipses-outline" label="Talk it through" onPress={() => router.push('/buddy')} />
        </View>
      ) : null}
    </View>
  );
}
