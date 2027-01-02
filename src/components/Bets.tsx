// Bet against Buddy (v1.81.0): Today's card, the week's wagers, and taking one on.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Row, Section, T } from '@/components/ui';
import { banter, BET, betNow, claim, predict, soFar, winner, type BetData, type Standing, type Week } from '@/lib/bets';
import { findEgg, wear } from '@/lib/eggStore';
import { success, tick } from '@/lib/haptics';
import { settle } from '@/lib/settle';
import { useStore } from '@/lib/store';
import type { Wager } from '@/lib/types';
import { radius, useTheme } from '@/theme';

export function useBetData(): BetData {
  const { categories } = useMoney();
  const s = useStore(useShallow((x) => ({ spends: x.spends, habits: x.habits, tasks: x.tasks, journal: x.journal, focus: x.focus, health: x.health })));
  return useMemo(() => ({
    categories, spends: Object.values(s.spends ?? {}), habits: Object.values(s.habits), tasks: Object.values(s.tasks), journal: Object.values(s.journal),
    focus: Object.values(s.focus ?? {}), health: Object.values(s.health ?? {}),
  }), [categories, s]);
}

const put = (week: string, wagers: Wager[], no?: boolean) => useStore.getState().upsert('prefs', { id: `${BET}${week}`, updatedAt: 0, bet: { week, wagers, at: Date.now(), ...(no ? { no } : {}) } });
export const takeBet = (week: string, wagers: Wager[]) => { settle(); success(); put(week, wagers); };
export const skipBet = (week: string) => { settle(); tick(); put(week, [], true); };
/** Look at a week's result: if you won, Buddy pays up by wearing the cone for the day. */
export function settleBet(w: Week) {
  const p = useStore.getState().prefs?.[w.id];
  if (!p?.bet || p.bet.seen) return;
  settle(); success();
  useStore.getState().upsert('prefs', { ...p, bet: { ...p.bet, seen: true } });
  if (winner(w) === 'you') { findEgg('cone'); wear('cone'); }
}

const MARK: Record<Standing, { icon: 'checkmark-circle' | 'close-circle' | 'ellipse-outline' | 'remove-circle-outline'; say: string }> = {
  won: { icon: 'checkmark-circle', say: 'You' }, lost: { icon: 'close-circle', say: 'Buddy' }, open: { icon: 'ellipse-outline', say: 'Open' }, void: { icon: 'remove-circle-outline', say: 'Doesn’t count' },
};
/** His claims, and with `week` how each one stands. */
export function Wagers({ wagers, week }: { wagers: Wager[]; week?: Week }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  return (
    <View style={{ gap: 10 }}>
      {wagers.map((w, i) => {
        const r = week?.rows[i];
        const m = r ? MARK[r.is] : null;
        return (
          <Row key={`${w.kind}${w.id ?? ''}`} style={{ alignItems: 'flex-start', gap: 10 }}>
            {m ? <Ionicons name={m.icon} size={20} color={r!.is === 'won' ? t.ink : r!.is === 'lost' ? t.ember : t.faint} style={{ marginTop: 1 }} accessibilityLabel={m.say} /> : <T v="body" c="mute">“</T>}
            <View style={{ flex: 1, gap: 1 }}>
              <T v="body">{claim(w, f)}</T>
              {r ? <T v="small" c="mute">{r.is === 'won' ? 'Proved him wrong.' : r.is === 'lost' ? `He called it${w.kind === 'spend' && r.at !== null ? `: ${f(r.at)}` : ''}.` : r.is === 'void' ? 'Nothing to judge by, so it doesn’t count.' : soFar(w, r.at, f)}</T> : null}
            </View>
          </Row>
        );
      })}
    </View>
  );
}

/** Today: Monday to Wednesday his predictions, and last week's result until you've looked. */
export function BetCard({ d }: { d: string }) {
  const t = useTheme();
  const data = useBetData();
  const prefs = useStore(useShallow((s) => s.prefs));
  const now = betNow(prefs, data, d);
  if (!now) return null;
  const box = { backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 14 };
  if (now.show === 'result') {
    const w = now.week;
    const won = winner(w);
    return (
      <Section label="The bet" gap={10}>
        <View style={box}>
          <Row style={{ gap: 12 }}>
            <BuddyFace size={40} />
            <View style={{ flex: 1 }}>
              <T v="title" accessibilityRole="header">{won === 'you' ? 'You beat Buddy.' : won === 'him' ? 'Buddy wins.' : 'A draw.'}</T>
              <T v="small" c="ink2">{`${w.you} to ${w.him}. ${banter(w)}`}</T>
            </View>
          </Row>
          <Wagers wagers={w.bet.wagers} week={w} />
          <Row wrap>
            <Btn small label={won === 'you' ? 'Make him wear the cone' : 'Rematch'} icon={won === 'you' ? 'trophy-outline' : 'refresh'} onPress={() => settleBet(w)} />
            <Btn small kind="quiet" label="The score" onPress={() => router.push('/bets')} />
          </Row>
        </View>
      </Section>
    );
  }
  const wagers = predict(data, now.week);
  return (
    <Section label="Bet against Buddy" gap={10}>
      <View style={box}>
        <Row style={{ gap: 12 }}>
          <BuddyFace size={40} />
          <View style={{ flex: 1 }}>
            <T v="title" accessibilityRole="header">I know your week already.</T>
            <T v="small" c="ink2">Prove me wrong and I’ll wear the cone.</T>
          </View>
        </Row>
        <Wagers wagers={wagers} />
        <Row wrap>
          <Btn small label="You’re on" icon="hand-right-outline" a11y="Take the bet" onPress={() => takeBet(now.week, wagers)} />
          <Btn small kind="quiet" label="Not this week" onPress={() => skipBet(now.week)} />
        </Row>
      </View>
    </Section>
  );
}
