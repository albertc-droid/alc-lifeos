// Settings → Buddy in Claude (v1.84.0): the two things to paste into Claude, whether it's connected, and a way to cut it off.
import { useEffect, useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { CLAUDE_CLIENT_ID, connectorUrl } from '@/lib/connector';
import { fmtDay, ymd } from '@/lib/dates';
import { settle } from '@/lib/settle';
import { supabase, syncConfigured } from '@/lib/supabase';
import { useSyncStatus } from '@/lib/sync';
import { useTheme } from '@/theme';
import { Btn, ConfirmBtn, Muted, Row, Section, T } from './ui';

/** What Claude may and may not do, in the same words here and on the "Allow Claude?" page. */
export const CLAUDE_CAN = [
  'See your tasks, habits, goals, big three, your Why and the names of your life areas',
  'Add, move, edit and finish tasks, tick habits, and save notes',
];
export const CLAUDE_CANT = ['Delete anything', 'See your journal, mood, money, people, health, files or saved notes'];

const STEPS = [
  'On a computer, open claude.ai/customize/connectors.',
  'Click + Add, then Add custom connector. Paste the address and click Continue.',
  'Choose OAuth, then Your own OAuth client. Paste the client ID and leave the secret empty.',
  'Click Add, then Connect. Buddy’s website opens: sign in if it asks, and click Allow.',
  'In a new chat, ask “What should I focus on today?”. It works in Claude on your phone too.',
];

export function ClaudeLink() {
  const t = useTheme();
  const status = useSyncStatus((s) => s.status);
  const signedIn = status === 'idle' || status === 'syncing' || status === 'error';
  /** undefined = not known (offline, or still asking) */
  const [since, setSince] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !signedIn || !CLAUDE_CLIENT_ID) return;
    let on = true;
    void supabase.auth.oauth.listGrants().then(({ data, error }) => {
      if (!on || error) return;
      settle();
      setSince(data.find((g) => g.client.id === CLAUDE_CLIENT_ID)?.granted_at ?? null);
    }, () => {});
    return () => { on = false; };
  }, [signedIn]);

  if (!syncConfigured || !CLAUDE_CLIENT_ID) return null;
  const mono = { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 12, color: t.ink, backgroundColor: t.block, padding: 10, borderRadius: 8 };
  const address = connectorUrl(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');

  const cut = async () => {
    setMsg(null);
    const { error } = await supabase!.auth.oauth.revokeGrant({ clientId: CLAUDE_CLIENT_ID });
    settle();
    if (error) { setMsg('That didn’t work. Are you online?'); return; }
    setSince(null);
    setMsg('Disconnected. Claude can’t sign in again, and what it still has runs out within the hour.');
  };
  const copy = (label: string, what: string, value: string) => (
    <View style={{ gap: 6 }}>
      <Muted>{label}</Muted>
      <Text selectable style={mono}>{value}</Text>
      <Row><CopyBtn what={what} value={value} /></Row>
    </View>
  );

  return (
    <Section label="Buddy in Claude" gap={10} hint="Ask Claude “what should I focus on today?” or “move everything overdue to Saturday”, and it works on your real Buddy.">
      {!signedIn ? <Muted>Sign in above first; Claude connects to your account.</Muted> : (
        <>
          {since ? <Muted>{`Connected since ${fmtDay(ymd(new Date(since)))}.`}</Muted> : null}
          <Row wrap>
            <Btn kind="ghost" icon="link-outline" label={open ? 'Hide the steps' : since ? 'Show the steps' : 'Connect Claude'}
              a11y={open ? 'Hide the steps for Claude' : since ? 'Show the steps for Claude' : undefined} onPress={() => { settle(); setOpen(!open); }} />
            {since ? <ConfirmBtn label="Disconnect" confirmLabel="Tap again to disconnect" onConfirm={() => void cut()} /> : null}
          </Row>
          {open ? (
            <View style={{ gap: 12 }}>
              <View style={{ gap: 8 }}>{STEPS.map((x, i) => <T key={x} v="small" c="ink2">{`${i + 1}. ${x}`}</T>)}</View>
              {copy('Address', 'address', address)}
              {copy('Client ID', 'client ID', CLAUDE_CLIENT_ID)}
              <Muted>{`Claude can: ${CLAUDE_CAN.map(lower).join('; ')}. It can’t: ${CLAUDE_CANT.map(lower).join('; ')}. What it looks up is sent to Claude.`}</Muted>
            </View>
          ) : null}
          {msg ? <Muted>{msg}</Muted> : null}
        </>
      )}
    </Section>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Copies on the website; on phones it opens the share sheet, which has Copy. */
function CopyBtn({ what, value }: { what: string; value: string }) {
  const [done, setDone] = useState(false);
  const go = async () => {
    if (Platform.OS !== 'web') { await Share.share({ message: value }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* it can still be selected by hand */ }
  };
  return <Btn small kind="ghost" icon={done ? 'checkmark-outline' : 'copy-outline'} label={done ? 'Copied' : `Copy the ${what}`} onPress={() => void go()} />;
}
