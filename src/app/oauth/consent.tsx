import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { CLAUDE_CAN, CLAUDE_CANT } from '@/components/ClaudeLink';
import { SignInForm } from '@/components/SignInForm';
import { Btn, Muted, Row, Screen, Section, T } from '@/components/ui';
import { CLAUDE_CLIENT_ID } from '@/lib/connector';
import { settle } from '@/lib/settle';
import { keepTimeZone } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { useSyncStatus } from '@/lib/sync';
import { useTheme } from '@/theme';

type Step = { at: 'asking' } | { at: 'choose'; back: string } | { at: 'leaving' } | { at: 'stuck'; why: string };
const EXPIRED = 'This request has run out or was already used. Go back to Claude and click Connect again.';
const host = (url: string) => { try { return new URL(url).host; } catch { return ''; } };

/**
 * "Allow Claude?" (v1.84.0). Claude's Connect button leads here through Supabase's sign-in server, which adds
 * `authorization_id`. Only Claude can ask: no other app is registered, and one that somehow was gets turned away here.
 */
export default function Consent() {
  const t = useTheme();
  const { authorization_id: id } = useLocalSearchParams<{ authorization_id?: string }>();
  const signedOut = useSyncStatus((s) => s.status === 'signed-out');
  const email = useSyncStatus((s) => s.email);
  const [step, setStep] = useState<Step>({ at: 'asking' });
  const show = (x: Step) => { settle(); setStep(x); };
  const usable = Platform.OS === 'web' && !!supabase && !!id;

  useEffect(() => {
    // `email` is filled in once the saved login has been read, or after signing in here.
    if (!usable || !email) return;
    let on = true;
    void supabase!.auth.oauth.getAuthorizationDetails(id!).then(({ data, error }) => {
      if (!on) return;
      if (error || !data) { show({ at: 'stuck', why: EXPIRED }); return; }
      if (!('authorization_id' in data)) { setStep({ at: 'leaving' }); window.location.assign(data.redirect_url); return; } // allowed before
      if (data.client.id !== CLAUDE_CLIENT_ID) { show({ at: 'stuck', why: 'This request didn’t come from Claude, so Buddy won’t allow it.' }); return; }
      show({ at: 'choose', back: host(data.redirect_uri) });
    }, () => { if (on) show({ at: 'stuck', why: 'Buddy couldn’t reach the server. Check your connection and reload this page.' }); });
    return () => { on = false; };
  }, [usable, id, email]);

  const answer = async (yes: boolean) => {
    setStep({ at: 'leaving' });
    if (yes) keepTimeZone();
    const o = supabase!.auth.oauth;
    // Goes back to Claude by itself when it worked.
    const { error } = await (yes ? o.approveAuthorization(id!) : o.denyAuthorization(id!)).catch((e: Error) => ({ error: e }));
    if (error) show({ at: 'stuck', why: EXPIRED });
  };
  const list = (icon: 'checkmark' | 'close', lines: string[]) => lines.map((x) => (
    <Row key={x} style={{ alignItems: 'flex-start', gap: 10 }}>
      <Ionicons name={icon} size={18} color={icon === 'checkmark' ? t.ink : t.mute} style={{ marginTop: 2 }} />
      <T style={{ flex: 1 }}>{x}</T>
    </Row>
  ));

  const home = <Row><Btn kind="ghost" label="Open Buddy" onPress={() => router.replace('/')} /></Row>;
  if (!usable) {
    return (
      <Screen eyebrow="Buddy in Claude" title="Nothing to allow">
        <Muted>{Platform.OS === 'web' ? 'This page opens from Claude. The steps are in Buddy’s Settings, under Buddy in Claude.' : 'Connect Claude on a computer: this step happens on Buddy’s website.'}</Muted>
        {home}
      </Screen>
    );
  }
  if (signedOut) {
    return (
      <Screen eyebrow="Buddy in Claude" title="Sign in first" sub="Then you can decide whether Claude may use your Buddy.">
        <Section gap={10}><SignInForm /></Section>
      </Screen>
    );
  }
  if (step.at === 'stuck') {
    return <Screen eyebrow="Buddy in Claude" title="That didn’t work"><Muted>{step.why}</Muted>{home}</Screen>;
  }
  if (step.at !== 'choose') {
    return (
      <Screen eyebrow="Buddy in Claude" title={step.at === 'leaving' ? 'Back to Claude…' : 'One moment…'}>
        <View style={{ alignItems: 'flex-start' }}><ActivityIndicator color={t.mute} /></View>
      </Screen>
    );
  }
  return (
    <Screen eyebrow="Buddy in Claude" title="Allow Claude?" sub={`Signed in as ${email}. You’ll go back to ${step.back}.`}>
      <Section label="Claude can" gap={8}>{list('checkmark', CLAUDE_CAN)}</Section>
      <Section label="Claude can’t" gap={8}>{list('close', CLAUDE_CANT)}</Section>
      <Muted>What Claude looks up is sent to Claude. Cut it off any time in Buddy’s Settings, under Buddy in Claude.</Muted>
      <Row wrap>
        <Btn label="Allow" icon="checkmark-outline" onPress={() => void answer(true)} />
        <Btn kind="ghost" label="Don’t allow" onPress={() => void answer(false)} />
      </Row>
    </Screen>
  );
}
