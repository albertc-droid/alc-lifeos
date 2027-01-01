import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View, type ScrollViewInstance, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appleSheets, AppleSheetFrame } from '@/components/AppleSheet';
import { ActionCard, BuddyFace, FlowText, GrowInput, Lookups, RouteLine, Thinking } from '@/components/Buddy';
import { CoinFlip, CoinRain, EggNote, PokeFace } from '@/components/Eggs';
import { Glass } from '@/components/Glass';
import { Press, Rise } from '@/components/Press';
import { MicButton, useVoice, VoiceBar, voiceBusy } from '@/components/Voice';
import { closeSheet } from '@/components/Sheet';
import { Btn, Chip, RemoveX, Row, T } from '@/components/ui';
import { starters, type ChatMsg } from '@/lib/buddy';
import { flowMs } from '@/lib/flow';
import { decide, retryBuddy, sendToBuddy, undoAction, useBuddy } from '@/lib/buddyChat';
import { syncConfigured } from '@/lib/supabase';
import { useJournalDay } from '@/lib/useJournalDay';
import { useLock } from '@/lib/lock';
import { useSyncStatus } from '@/lib/sync';
import { MOOD_LINES } from '@/lib/mood';
import { useMood } from '@/lib/useMood';
import { isTalkLink, TALK_LINK_WAIT_MS, voiceAllowed } from '@/lib/voiceText';
import { radius, type, useTheme, useWide } from '@/theme';

/**
 * Buddy, the assistant: a chat that knows your LifeOS. Phones: a tall bottom sheet; wide screens: a panel on the right.
 * Opened from the Buddy button (phones) or the sidebar (desktop).
 */
// When listening last started from a voice link: two Buddy screens (an open one and one a link pushes on top) never
// both start the mic for the same tap.
let lastLinkStart = 0;

export default function BuddyChat() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { day, hour } = useJournalDay();
  const chat = useBuddy((s) => s.chat);
  const busy = useBuddy((s) => s.busy);
  const looking = useBuddy((s) => s.looking);
  const provider = useBuddy((s) => s.provider);
  const localModel = useBuddy((s) => s.localModel);
  const readJournal = useBuddy((s) => s.readJournal);
  const signedOut = useSyncStatus((s) => s.status === 'signed-out');
  // `q`: from search's "Ask Buddy" row (v1.32.0): typed in, not sent, so it can be changed first.
  // `voice=1`: opened from the + menu's "Talk to Buddy" or a long press on the Buddy button (v1.34.0): starts listening at once.
  const { q, voice: listenNow } = useLocalSearchParams<{ q?: string; voice?: string }>();
  const [text, setText] = useState(typeof q === 'string' ? q : '');
  const scroll = useRef<ScrollViewInstance>(null);
  const close = () => closeSheet();
  // Opens already at the newest message; only what arrives later glides in (it used to race down the whole chat).
  const [openedAt] = useState(() => Date.now());
  const room = useRef(0);
  const toEnd = () => scroll.current?.scrollToEnd({ animated: Date.now() - openedAt > 600 });

  // Escape closes on the web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSheet(); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const send = (msg = text) => {
    if (!msg.trim() || busy) return;
    setText('');
    void sendToBuddy(msg, day);
  };

  // Voice (v1.34.0): what was said goes straight to Buddy, like pressing Send (anything he does has an Undo).
  const voiceOn = useBuddy((x) => voiceAllowed(x));
  const voice = useVoice((said) => { if (!useBuddy.getState().busy) void sendToBuddy(said, day, { voice: true }); });
  const listening = voiceBusy(voice);

  // Claude and the free backups both live behind the sign-in; only a local model works without it.
  const needsSignIn = (provider === 'claude' || (provider === 'auto' && !localModel.trim())) && (!syncConfigured || signedOut);
  const everyday = useBuddy((x) => x.everyday ?? 'haiku');
  const sub = provider === 'local' ? `Local model${localModel ? ` · ${localModel}` : ''}`
    : provider === 'auto' ? `${localModel.trim() ? 'Local model, free services, then Claude' : 'Free services first, Claude last'} · knows your LifeOS`
    : `Claude ${everyday === 'haiku' ? 'Haiku' : 'Sonnet'} · knows your LifeOS`;

  // Who really answered the last reply (v1.25.1). Replies from before this version carry none: the plan above shows instead.
  const lastReply = [...chat].reverse().find((m) => m.role === 'buddy');
  const route = lastReply && !lastReply.error ? lastReply.route : undefined;
  const lastFailed = !!lastReply?.error;
  // Speech-to-text runs on the server, so the mic needs the sign-in even when a local model answers.
  const canTalk = voiceOn && syncConfigured && !signedOut;

  // Start listening for `voice=1` (v1.34.0), also when the app was closed (v1.35.0: the iPhone widget or a Shortcut opens
  // lifeos://buddy?voice=1). On a cold start the sign-in and settings load a moment after this screen does, so the wish
  // waits for them (up to TALK_LINK_WAIT_MS) instead of being checked once. A talk link that arrives while Buddy is
  // already open starts it again. Only the screen in front starts the mic.
  const nav = useNavigation();
  // Never start the mic behind the lock screen (v1.62.0); unlocking within the wait starts it.
  const locked = useLock((x) => x.locked);
  const wantVoice = useRef(listenNow === '1' ? Date.now() : 0);
  const [voiceAsk, setVoiceAsk] = useState(0);
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (isTalkLink(url)) { wantVoice.current = Date.now(); setVoiceAsk((n) => n + 1); }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!canTalk || locked || !wantVoice.current) return;
    const id = setTimeout(() => {
      const at = wantVoice.current;
      if (!at || Date.now() - at > TALK_LINK_WAIT_MS) { wantVoice.current = 0; return; }
      wantVoice.current = 0;
      // Behind another Buddy screen (that one starts), already busy with the mic, or already started for this tap.
      if (!nav.isFocused() || listening || lastLinkStart >= at) return;
      lastLinkStart = Date.now();
      voice.start();
    }, 300);
    return () => clearTimeout(id);
  }, [canTalk, voiceAsk, locked]);

  const inside = (
    <>
      {/* Header */}
      <Row style={{ paddingLeft: 18, paddingRight: 8, paddingTop: appleSheets ? 18 : 12, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: t.line, zIndex: 2 }}>
        <PokeFace size={36} />
        <View style={{ flex: 1 }}>
          <T v="title" style={{ fontSize: 22, lineHeight: 26 }} accessibilityRole="header">Buddy</T>
          {route || lastFailed ? <RouteLine route={route} failed={lastFailed} /> : <T v="meta" c="mute">{sub}</T>}
        </View>
        <Pressable onPress={() => router.replace('/memory')} accessibilityRole="button" accessibilityLabel="What Buddy knows about me" hitSlop={6}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="bookmark-outline" size={19} color={t.ink2} />
        </Pressable>
        {chat.length ? (
          <Pressable onPress={() => useBuddy.getState().newChat()} accessibilityRole="button" accessibilityLabel="New chat" hitSlop={6}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="create-outline" size={19} color={t.ink2} />
          </Pressable>
        ) : null}
        <RemoveX label="Close Buddy" onPress={close} />
      </Row>

      {/* Messages */}
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 18, gap: 18, flexGrow: 1 }}
        onContentSizeChange={toEnd}
        // The iPhone's sheet settles a little shorter than it starts, and the keyboard takes room: the newest message stays in view.
        onLayout={(e) => { const h = e.nativeEvent.layout.height; if (appleSheets && h < room.current) toEnd(); room.current = h; }}>
        {chat.length === 0 ? (
          <Welcome hour={hour} needsSignIn={needsSignIn} onPick={send} />
        ) : (
          chat.map((m) => <Message key={m.id} m={m} day={day} fresh={m.at > openedAt} />)
        )}
        {busy ? <Thinking looking={looking} /> : null}
      </ScrollView>

      {/* Composer */}
      <View style={{ borderTopWidth: 1, borderTopColor: t.line, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12, gap: 6 }}>
        <Row style={{ justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T v="small" c="ink2">Let Buddy read my journal</T>
            <T v="meta" c="mute">
              {readJournal
                ? provider === 'local' ? 'Your last 14 days of entries go to your local model.'
                  : provider === 'auto' ? 'Your last 14 days of entries go to your local model, or to Claude if that’s off. Never to the free services.'
                  : 'Your last 14 days of entries go to Claude with each message.'
                : 'Off: Buddy sees moods and patterns, not your words.'}
            </T>
          </View>
          <Switch value={readJournal} onValueChange={(v) => useBuddy.getState().set({ readJournal: v })}
            accessibilityLabel="Let Buddy read my journal" trackColor={{ true: t.ink, false: t.field }} thumbColor={t.ground}
            {...(Platform.OS === 'web' ? { activeThumbColor: t.ground } : {})} />
        </Row>
        {listening ? (
          <Row style={{ alignItems: 'flex-end', gap: 8 }}><VoiceBar v={voice} /></Row>
        ) : (
        <Row style={{ alignItems: 'flex-end', gap: 8 }}>
          <GrowInput
            min={44}
            max={130}
            border={1}
            value={text}
            onChangeText={setText}
            placeholder={needsSignIn ? 'Sign in first (Settings)' : canTalk ? 'Ask Buddy, or tap the mic…' : 'Ask Buddy anything…'}
            placeholderTextColor={t.faint}
            accessibilityLabel="Message Buddy"
            autoFocus={!!q}
            editable={!needsSignIn}
            onKeyPress={(e) => {
              // Web: Enter sends, Shift+Enter makes a new line.
              const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
              if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey && !ne.isComposing) {
                (e as unknown as { preventDefault: () => void }).preventDefault();
                send();
              }
            }}
            style={[type.body, {
              flex: 1, color: t.ink, borderWidth: 1, borderColor: t.field, borderRadius: 22,
              paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, backgroundColor: t.ground,
            }, webNoOutline]}
          />
          {/* An empty box shows the mic in the send button's place, like a messaging app. */}
          {canTalk && !text.trim() && !needsSignIn ? (
            <MicButton onPress={voice.start} disabled={busy} label="Talk to Buddy" />
          ) : (
          <Press to={0.88} onPress={() => send()} disabled={!text.trim() || busy || needsSignIn} accessibilityRole="button" accessibilityLabel="Send"
            aria-disabled={!text.trim() || busy || needsSignIn}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
              backgroundColor: t.ink, opacity: !text.trim() || busy || needsSignIn ? 0.3 : pressed ? 0.8 : 1 })}>
            <Ionicons name="arrow-up" size={20} color={t.onInk} />
          </Press>
          )}
        </Row>
        )}
      </View>
    </>
  );

  // iPhone (v1.65.0): Apple's own sheet, so it slides up, follows the finger and closes with a flick.
  if (appleSheets) {
    return (
      <AppleSheetFrame>
        {inside}
        <CoinRain /><EggNote inSheet />
      </AppleSheetFrame>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <View style={{
        flex: 1, alignItems: wide ? 'flex-end' : 'stretch', justifyContent: 'flex-end',
        padding: wide ? 20 : 8, paddingTop: wide ? 20 : insets.top + 12, paddingBottom: wide ? 20 : Math.max(insets.bottom, 8),
      }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close Buddy" onPress={close}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.backdrop }} />
        <Glass strong radius={28} style={{ flex: 1, width: wide ? 440 : '100%', maxWidth: wide ? 440 : 640, alignSelf: wide ? 'flex-end' : 'center', overflow: 'hidden' }}>
          <View accessibilityViewIsModal role="dialog" aria-modal aria-label="Buddy chat" style={{ flex: 1 }}>
            {inside}
          </View>
        </Glass>
      </View>
      {/* On an iPad this sheet is its own window, so what's drawn over the app has to be drawn here too. */}
      {Platform.OS === 'ios' ? <><CoinRain /><EggNote inSheet /></> : null}
    </KeyboardAvoidingView>
  );
}

function Welcome({ hour, needsSignIn, onPick }: { hour: number; needsSignIn: boolean; onPick: (s: string) => void }) {
  const t = useTheme();
  const mood = useMood();
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
      <PokeFace size={72} />
      <T v="title" style={{ textAlign: 'center' }}>Hey, I’m Buddy.</T>
      {MOOD_LINES[mood] ? <T v="small" c="ink2" style={{ textAlign: 'center' }}>{MOOD_LINES[mood]}</T> : null}
      <T v="small" c="mute" style={{ textAlign: 'center', maxWidth: 320 }}>
        I know your tasks, goals, habits and how your days have felt. Ask me anything, or just tell me: “spent 85k on lunch”, “remind me to call Mom Friday”. I do what you ask straight away (with an Undo), and ask first about my own ideas.
      </T>
      {needsSignIn ? (
        <View style={{ alignItems: 'center', gap: 10, marginTop: 6, padding: 14, borderRadius: radius.l, backgroundColor: t.block }}>
          <T v="small" style={{ textAlign: 'center' }}>Buddy talks to Claude through your server, so sign in first.</T>
          <Row wrap style={{ justifyContent: 'center' }}>
            <Btn small label="Open Settings" icon="settings-outline" onPress={() => router.push('/settings')} />
          </Row>
        </View>
      ) : (
        <Row wrap style={{ justifyContent: 'center', gap: 8, marginTop: 4 }}>
          {starters(hour).map((s) => <Chip key={s} label={s} onPress={() => onPick(s)} />)}
        </Row>
      )}
    </View>
  );
}

/** `fresh`: arrived while the chat is open, so it comes in with movement; older ones are just there. */
function Message({ m, day, fresh }: { m: ChatMsg; day: string; fresh: boolean }) {
  const t = useTheme();
  if (m.role === 'user') {
    return (
      <Rise off={!fresh} from={16} style={{ alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: t.block, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 9 }}>
        {m.voice ? (
          <Row style={{ gap: 6, alignItems: 'flex-start' }}>
            <Ionicons name="mic" size={13} color={t.mute} style={{ marginTop: 5 }} accessibilityLabel="Said aloud" />
            <T selectable style={{ flexShrink: 1 }}>{m.text}</T>
          </Row>
        ) : <T selectable>{m.text}</T>}
      </Rise>
    );
  }
  if (m.error) {
    return (
      <Rise off={!fresh} style={{ gap: 8, padding: 14, borderRadius: radius.l, backgroundColor: t.block }}>
        <Row style={{ gap: 8, alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle-outline" size={18} color={t.ember} style={{ marginTop: 1 }} />
          <T v="small" style={{ flex: 1 }}>{m.error}</T>
        </Row>
        <Row wrap>
          <Btn small kind="ghost" label="Try again" icon="refresh" onPress={() => void retryBuddy(day)} />
          {/sign in|Settings/i.test(m.error) ? <Btn small kind="quiet" label="Open Settings" onPress={() => router.push('/settings')} /> : null}
        </Row>
      </Rise>
    );
  }
  // What comes with a new reply (cards, links) rises in just after its words.
  const after = fresh && m.text ? Math.min(flowMs(m.text), 700) : 0;
  return (
    <View style={{ gap: 10 }}>
      {m.text ? (
        <Row style={{ alignItems: 'flex-start', gap: 10 }}>
          <BuddyFace size={26} />
          <FlowText text={m.text} flow={fresh} />
        </Row>
      ) : null}
      {m.coin ? <View style={{ marginLeft: 36, alignItems: 'flex-start' }}><CoinFlip side={m.coin} at={m.at} /></View> : null}
      {m.lookups?.length ? <Rise off={!fresh} delay={after} style={{ marginLeft: 36 }}><Lookups items={m.lookups} /></Rise> : null}
      {m.actions?.map((a, i) => (
        <Rise key={a.id} off={!fresh} delay={after + i * 90} style={{ marginLeft: 36 }}>
          <ActionCard item={a} onDecide={(yes, edited) => decide(m.id, a.id, yes, day, edited)} onUndo={() => undoAction(m.id, a.id)} />
        </Rise>
      ))}
      {m.open ? (
        <View style={{ marginLeft: 36, alignItems: 'flex-start' }}>
          <Btn small kind="ghost" icon="arrow-forward" label={m.open.label} onPress={() => router.replace({ pathname: m.open!.path, params: m.open!.params })} />
        </View>
      ) : null}
      {m.note ? <T v="meta" c="faint" style={{ marginLeft: 36 }}>{m.note}</T> : null}
    </View>
  );
}

const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;
