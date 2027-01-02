// Email and password (Settings → Sync across devices, and the "Allow Claude?" page).
import { useState } from 'react';
import { Text } from 'react-native';
import { createAccount, signIn } from '@/lib/sync';
import { useTheme } from '@/theme';
import { Btn, Field, Row } from './ui';

export function SignInForm({ canCreate }: { canCreate?: boolean }) {
  const t = useTheme();
  const [addr, setAddr] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = addr.includes('@') && pass.length >= 8;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <Field label="Email" value={addr} onChangeText={setAddr} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
        autoComplete="email" textContentType="username" placeholder="you@example.com" />
      <Field label="Password" value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false}
        autoComplete="password" textContentType="password" placeholder="At least 8 characters"
        onSubmitEditing={() => { if (ready) void run(() => signIn(addr.trim(), pass)); }} />
      <Row wrap>
        <Btn label="Sign in" icon="log-in-outline" disabled={busy || !ready} onPress={() => run(() => signIn(addr.trim(), pass))} />
        {canCreate ? <Btn kind="ghost" label="Create account" disabled={busy || !ready} onPress={() => run(() => createAccount(addr.trim(), pass))} /> : null}
      </Row>
      {err ? <Text style={{ color: t.ember }}>{err}</Text> : null}
    </>
  );
}
