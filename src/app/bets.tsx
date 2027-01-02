import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BetCard, takeBet, useBetData, Wagers } from '@/components/Bets';
import { BuddyFace } from '@/components/Buddy';
import { HideAmounts } from '@/components/Money';
import { Btn, Empty, Muted, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { BET, betNow, betWeeks, predict, score, weekName, winner } from '@/lib/bets';
import { addDays, daysBetween, weekStart } from '@/lib/dates';
import { today, useStore } from '@/lib/store';
import { useState } from 'react';
import { useTheme } from '@/theme';

/** Bet against Buddy (v1.81.0): this week's wagers, the score, and every week before. */
export default function Bets() {
  const t = useTheme();
  const d = today();
  const data = useBetData();
  const prefs = useStore(useShallow((s) => s.prefs));
  const weeks = betWeeks(prefs, data, d);
  const s = score(weeks);
  const week = weekStart(d);
  const now = weeks.find((w) => w.bet.week === week);
  const past = weeks.filter((w) => w.over && (w.bet.seen || w.bet.week !== addDays(week, -7)));
  const card = betNow(prefs, data, d);
  const [open, setOpen] = useState<string | null>(null);
  // Said "not this week" but changed their mind, while the week is still young.
  const second = !now && !card && prefs?.[`${BET}${week}`]?.bet?.no && daysBetween(week, d) <= 2;
  const side = (n: number, who: string) => <View style={{ alignItems: 'center', minWidth: 90 }}><T v="display" style={{ fontSize: 52, lineHeight: 60 }}>{n}</T><T v="small" c="mute">{who}</T></View>;
  return (
    <Screen eyebrow="You against the blob" title="Bet against Buddy" back right={<HideAmounts />} sub="Every Monday he predicts your week from the last four. Prove him wrong.">
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Row style={{ gap: 18 }}>{side(s.you, 'You')}<BuddyFace size={56} />{side(s.him, 'Buddy')}</Row>
        {s.draws ? <Muted>{`${s.draws} ${s.draws === 1 ? 'draw' : 'draws'}`}</Muted> : null}
      </View>
      <BetCard d={d} />
      {now ? (
        <Section label="This week" meta={weekName(week)} gap={12}>
          <Wagers wagers={now.bet.wagers} week={now} />
          <Muted>{`Settled after ${weekName(week).split(' to ')[1]}. Right now: you ${now.you}, Buddy ${now.him}.`}</Muted>
        </Section>
      ) : second ? <Row><Btn small kind="ghost" label="Fine, I’ll take the bet" onPress={() => takeBet(week, predict(data, week))} /></Row>
        : !card ? <Muted>{`His next predictions come on Monday ${weekName(addDays(week, 7)).split(' to ')[0]}.`}</Muted> : null}
      <Section label="Past weeks" gap={4}>
        {past.map((w) => (
          <View key={w.id} style={{ borderBottomWidth: 1, borderBottomColor: t.lineSoft }}>
            <Toggle label={weekName(w.bet.week)} meta={winner(w) === 'you' ? `You won ${w.you}–${w.him}` : winner(w) === 'him' ? `Buddy won ${w.him}–${w.you}` : 'Draw'} open={open === w.id} onToggle={() => setOpen(open === w.id ? null : w.id)}>
              <View style={{ paddingBottom: 12 }}><Wagers wagers={w.bet.wagers} week={w} /></View>
            </Toggle>
          </View>
        ))}
        {!past.length ? <Empty text="No weeks settled yet. He’s already practising his victory dance." /> : null}
      </Section>
    </Screen>
  );
}
