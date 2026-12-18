import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { addAsset, RenewalRow } from '@/components/Renewals';
import { Btn, Chip, Empty, Field, Muted, Row, Screen, Section } from '@/components/ui';
import { byDue, comingUp, flatten, fmtDate, IDEAS, kindOf, parseRenewalLine, repeatLabel } from '@/lib/renewals';
import { selectAssets, today, useStore } from '@/lib/store';

/**
 * Renewals (v1.38.0): the things you own or hold (a car, a passport, a laptop, the house) and the dates that come round for
 * them. Where Drift counts the days since, this counts the days until; Today only shows a date once it's close.
 */
export default function RenewalsPage() {
  const assets = useStore(useShallow(selectAssets));
  const d = today();
  const [line, setLine] = useState('');
  const parsed = parseRenewalLine(line, d);
  const close = comingUp(assets, d, 50);
  const later = byDue(flatten(assets)).filter((x) => !close.some((c) => c.date.id === x.date.id));
  const bare = assets.filter((a) => !(a.dates ?? []).length);
  const dates = flatten(assets).length;

  const add = (text = line) => {
    const p = parseRenewalLine(text, d);
    if (!p.thing) return;
    const id = addAsset(p.thing, p.kind, p.due ? { due: p.due, label: p.label, everyMonths: p.everyMonths } : null);
    setLine('');
    // No date typed (an idea chip, or just a name): open it so the date can be set there.
    if (!p.due) router.push({ pathname: '/asset', params: { id, everyMonths: p.everyMonths ? String(p.everyMonths) : '' } });
  };

  const preview = (() => {
    if (!line.trim() || !parsed.thing) return null;
    const what = parsed.label ? `${parsed.thing} · ${parsed.label}` : parsed.thing;
    if (!parsed.due) return `Add “${what}” (${kindOf(parsed.kind).label.toLowerCase()}). You can set its date next.`;
    return `Add “${what}” · ${(parsed.label ?? kindOf(parsed.kind).date).toLowerCase()} ${fmtDate(parsed.due, d)} · ${repeatLabel(parsed.everyMonths).toLowerCase()}.`;
  })();

  return (
    <Screen eyebrow="Coming round" title="Renewals" back
      sub={dates ? `${assets.length} ${assets.length === 1 ? 'thing' : 'things'} · ${dates} ${dates === 1 ? 'date' : 'dates'}${close.length ? ` · ${close.length} coming up` : ''}`
        : 'Insurance, road tax, a passport, a warranty: the dates that come round for the things you own.'}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={line} onChangeText={setLine} onSubmitEditing={() => add()} returnKeyType="done"
            placeholder="Car insurance 3 March every year…" accessibilityLabel="Add a renewal" />
        </View>
        <Btn label="Add" icon="add" onPress={() => add()} disabled={!parsed.thing} />
      </Row>
      {preview ? <Muted>{preview}</Muted> : null}

      {close.length ? (
        <Section label="Coming up" gap={0}>
          {close.map((x, i) => <RenewalRow key={x.date.id} asset={x.asset} date={x.date} d={d} last={i === close.length - 1} />)}
        </Section>
      ) : null}

      <Section label={close.length ? 'Later' : 'Dates'} gap={0}
        hint={assets.length ? undefined : 'Buddy shows a date on Today only once it gets close (a month before, three for documents), so nothing nags in between.'}>
        {later.length ? later.map((x, i) => <RenewalRow key={x.date.id} asset={x.asset} date={x.date} d={d} last={i === later.length - 1} />)
          : dates ? <Empty text="Nothing later: everything is in Coming up above." />
            : <Empty text="Nothing yet. Tap an idea, or type your own above." />}
      </Section>

      {bare.length ? (
        <Section label="No date yet" gap={8}>
          <Row wrap style={{ gap: 8 }}>
            {bare.map((a) => <Chip key={a.id} label={a.name} onPress={() => router.push({ pathname: '/asset', params: { id: a.id } })} />)}
          </Row>
        </Section>
      ) : null}

      {assets.length < 4 ? (
        <Section label="Ideas" gap={8}>
          <Row wrap style={{ gap: 8 }}>
            {IDEAS.filter((x) => !assets.some((a) => x.toLowerCase().startsWith(a.name.toLowerCase()))).map((x) => (
              <Chip key={x} label={x} onPress={() => add(x)} />
            ))}
          </Row>
          <Muted>You can also tell Buddy: “my passport expires May 2029” or “renewed the car insurance today”. Monthly bills live in Money → Bills.</Muted>
        </Section>
      ) : null}
    </Screen>
  );
}
