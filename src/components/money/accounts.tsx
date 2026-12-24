// Adding an account of a given kind, and typing what it holds now.
import { useState } from 'react';
import { View } from 'react-native';
import { AccountRow } from '@/components/money/parts';
import { useMoney } from '@/components/Money';
import { Btn, Field, Row } from '@/components/ui';
import { accountKind, monthOf, worthStart } from '@/lib/money';
import { getMoney, setMoney, smooth } from '@/lib/moneyActions';
import { selectWorth, uid, useStore } from '@/lib/store';
import type { AccountKind, MoneyAccount } from '@/lib/types';
import { useShallow } from 'zustand/react/shallow';

export function addAccount(kind: AccountKind, name: string, more: Partial<MoneyAccount> = {}): string {
  const id = uid();
  smooth();
  setMoney({ accounts: [...getMoney().accounts, { id, name, kind, debt: kind === 'card' || kind === 'loan', ...more }] });
  return id;
}

export const patchAccount = (id: string, changes: Partial<MoneyAccount>) =>
  setMoney({ accounts: getMoney().accounts.map((a) => (a.id === id ? { ...a, ...changes } : a)) });

export function AddAccount({ kind, placeholder, onAdded }: { kind: AccountKind; placeholder: string; onAdded?: (id: string) => void }) {
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    const id = addAccount(kind, name.trim());
    setName('');
    onAdded?.(id);
  };
  return (
    <Row>
      <View style={{ flex: 1 }}><Field value={name} onChangeText={setName} onSubmitEditing={add} placeholder={placeholder} accessibilityLabel="Account name" /></View>
      <Btn label="Add" icon="add" onPress={add} disabled={!name.trim()} />
    </Row>
  );
}

/** The accounts of one kind, each with a box for this month's balance. */
export function Balances({ kind, d, placeholder }: { kind: AccountKind; d: string; placeholder: string }) {
  const m = useMoney();
  const worth = useStore(useShallow(selectWorth));
  const values = worthStart(worth, monthOf(d));
  return (
    <View style={{ gap: 8 }}>
      {m.accounts.filter((a) => accountKind(a) === kind).map((a) => <AccountRow key={a.id} id={a.id} name={a.name} debt={!!a.debt} month={monthOf(d)} value={values[a.id]} />)}
      <AddAccount kind={kind} placeholder={placeholder} />
    </View>
  );
}
