// Voice input (v1.34.0): the mic button, and the bar that replaces the text box while recording.
// One hook (useVoice) records with expo-audio (already in the app since the voice notes of v1.21.0, so no reinstall),
// sends the recording to the "transcribe" function and hands back the text.
import Ionicons from '@expo/vector-icons/Ionicons';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState, type RecordingOptions } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, View } from 'react-native';
import { fmtSecs } from '@/lib/brain';
import { tap, tick } from '@/lib/haptics';
import { forgetRecording, transcribe, VoiceError } from '@/lib/voice';
import { MAX_VOICE_SECS, soundedSilent } from '@/lib/voiceText';
import { useTheme } from '@/theme';
import { T } from './ui';

const native = Platform.OS !== 'web';

/** Speech only needs a small file: mono, 32 kbps. Browsers record MP4/AAC where they can, else WebM (both are read by Whisper). */
function speechOptions(): { opts: RecordingOptions; ext: string } {
  // Levels on, so a silent recording is caught on the device (soundedSilent) and never sent.
  const base: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true };
  if (native) return { opts: base, ext: 'm4a' };
  const MR = (globalThis as { MediaRecorder?: { isTypeSupported?: (t: string) => boolean } }).MediaRecorder;
  const mp4 = !!MR?.isTypeSupported?.('audio/mp4');
  return { opts: { ...base, web: { mimeType: mp4 ? 'audio/mp4' : 'audio/webm', bitsPerSecond: 32000 } }, ext: mp4 ? 'm4a' : 'webm' };
}

export type VoicePhase = 'idle' | 'starting' | 'recording' | 'working' | 'failed';

export interface Voice {
  phase: VoicePhase;
  secs: number;
  problem: string | null;
  /** A failed recording that can be sent again (it's kept until then). */
  canRetry: boolean;
  start(): void;
  /** Stop and turn it into words. */
  finish(): void;
  retry(): void;
  cancel(): void;
}

/** Records, then calls `onText` with what was said (never empty). */
export function useVoice(onText: (text: string) => void): Voice {
  const [{ opts, ext }] = useState(speechOptions);
  const rec = useAudioRecorder(opts);
  const st = useAudioRecorderState(rec, 250);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const recording = useRef(false);
  const file = useRef<string | null>(null);
  const loudest = useRef<number | undefined>(undefined);
  const alive = useRef(true);
  const textCb = useRef(onText);
  textCb.current = onText;

  const release = () => { void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}); };
  const drop = () => { forgetRecording(file.current); file.current = null; setCanRetry(false); };

  useEffect(() => () => {
    alive.current = false;
    if (recording.current) { recording.current = false; void rec.stop().catch(() => {}); release(); }
    forgetRecording(file.current);
  }, []);

  const fail = (msg: string, keep: boolean) => {
    if (!alive.current) return;
    if (!keep) drop();
    setCanRetry(keep && !!file.current);
    setProblem(msg);
    setPhase('failed');
  };

  const send = async () => {
    if (!file.current) return;
    setPhase('working');
    setProblem(null);
    try {
      const text = await transcribe(file.current, ext);
      if (!alive.current) return;
      if (!text) { fail('I didn’t catch anything. Try again, a little closer to the mic?', false); return; }
      drop();
      setPhase('idle');
      tap();
      textCb.current(text);
    } catch (e) {
      const code = e instanceof VoiceError ? e.code : undefined;
      // Worth sending the same recording again when the network or the free services were the problem.
      fail(e instanceof Error ? e.message : 'That didn’t work. Try again?', !code || ['offline', 'unavailable', 'used_up', 'other', 'server'].includes(code));
    }
  };

  const start = async () => {
    if (phase === 'starting' || phase === 'recording' || phase === 'working') return;
    drop();
    setProblem(null);
    setPhase('starting');
    try {
      const p = await requestRecordingPermissionsAsync();
      if (!p.granted) {
        fail(native ? 'Buddy can’t use the microphone. Allow it in your phone’s Settings → Buddy → Microphone.' : 'Your browser didn’t allow the microphone.', false);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await rec.prepareToRecordAsync();
      if (!alive.current) return;
      rec.record();
      loudest.current = undefined;
      recording.current = true;
      setPhase('recording');
      tick();
    } catch (e) {
      release();
      fail(`Couldn’t start recording${e instanceof Error && e.message ? `: ${e.message}` : '.'}`, false);
    }
  };

  const finish = async () => {
    if (!recording.current) return;
    recording.current = false;
    const heard = st.durationMillis / 1000;
    try {
      await rec.stop();
      release();
      const uri = rec.uri ?? st.url;
      if (!uri) throw new Error('no file');
      file.current = uri;
    } catch {
      fail('That recording didn’t save. Try again?', false);
      return;
    }
    // Nothing said (too short, or never louder than a still room): don't send it, or the service may make something up.
    if (soundedSilent(heard, loudest.current)) { fail('I didn’t hear anything. Try again, a little closer to the mic?', false); return; }
    await send();
  };

  const cancel = () => {
    if (recording.current) { recording.current = false; void rec.stop().catch(() => {}); release(); }
    drop();
    setProblem(null);
    setPhase('idle');
  };

  const secs = phase === 'recording' ? st.durationMillis / 1000 : 0;
  const level = phase === 'recording' && typeof st.metering === 'number' && Number.isFinite(st.metering) ? st.metering : undefined;
  useEffect(() => { if (level !== undefined && (loudest.current === undefined || level > loudest.current)) loudest.current = level; }, [level]);
  useEffect(() => { if (phase === 'recording' && secs >= MAX_VOICE_SECS) void finish(); }, [phase === 'recording' && secs >= MAX_VOICE_SECS]);

  return { phase, secs, problem, canRetry, start: () => void start(), finish: () => void finish(), retry: () => void send(), cancel };
}

/** The round mic button (same size as Buddy's send button). */
export function MicButton({ onPress, size = 44, disabled, label = 'Talk to Buddy', quiet }: { onPress: () => void; size?: number; disabled?: boolean; label?: string; quiet?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} aria-disabled={disabled} hitSlop={4}
      style={({ pressed }) => ({
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: quiet ? (pressed ? t.selected : t.block) : t.ink, opacity: disabled ? 0.3 : pressed ? 0.8 : 1,
        transform: [{ scale: pressed && !disabled ? 0.94 : 1 }],
      })}>
      <Ionicons name="mic" size={Math.round(size * 0.45)} color={quiet ? t.ink : t.onInk} />
    </Pressable>
  );
}

/**
 * Shown in place of the text box while voice is in use: recording (breathing dot, time, Cancel, Send), turning it into
 * words, or what went wrong (Try again / Close). `doneLabel`: what the finish button says to screen readers.
 */
export function VoiceBar({ v, doneLabel = 'Send', doneIcon = 'arrow-up' }: { v: Voice; doneLabel?: string; doneIcon?: 'arrow-up' | 'checkmark' }) {
  const t = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(show, { toValue: 1, useNativeDriver: native, speed: 22, bounciness: 4 }).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);

  const box = {
    flex: 1, minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingLeft: 6, paddingRight: 6,
    borderRadius: 22, backgroundColor: t.block,
    opacity: show, transform: [{ scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
  };
  const roundBtn = (icon: 'close' | 'arrow-up' | 'checkmark' | 'refresh', label: string, onPress: () => void, ink?: boolean, disabled?: boolean) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} aria-disabled={disabled} hitSlop={4}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
        backgroundColor: ink ? t.ink : pressed ? t.selected : 'transparent', opacity: disabled ? 0.3 : pressed ? 0.8 : 1 })}>
      <Ionicons name={icon} size={ink ? 18 : 19} color={ink ? t.onInk : t.ink2} />
    </Pressable>
  );

  if (v.phase === 'failed') {
    return (
      <Animated.View style={box} accessibilityLiveRegion="polite">
        <Ionicons name="mic-off-outline" size={18} color={t.ember} style={{ marginLeft: 8 }} />
        <T v="small" c="ink2" style={{ flex: 1, paddingVertical: 8 }}>{v.problem}</T>
        {v.canRetry ? roundBtn('refresh', 'Try again', v.retry) : null}
        {roundBtn('close', 'Close', v.cancel)}
      </Animated.View>
    );
  }
  if (v.phase === 'working') {
    return (
      <Animated.View style={box} accessibilityLiveRegion="polite" accessibilityLabel="Turning it into words">
        <ActivityIndicator size="small" color={t.mute} style={{ marginLeft: 10 }} />
        <T v="small" c="mute" style={{ flex: 1 }}>Turning it into words…</T>
        {roundBtn('close', 'Cancel', v.cancel)}
      </Animated.View>
    );
  }
  const left = MAX_VOICE_SECS - v.secs;
  return (
    <Animated.View style={box} accessibilityLabel={v.phase === 'recording' ? `Recording, ${fmtSecs(v.secs)}` : 'Starting the microphone'}>
      {roundBtn('close', 'Cancel recording', v.cancel)}
      <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.ember,
        opacity: v.phase === 'recording' ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) : 0.35,
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }] }} />
      <T v="bodyMedium" style={{ fontVariant: ['tabular-nums'] }}>{fmtSecs(v.secs)}</T>
      <T v="meta" c="mute" numberOfLines={1} style={{ flex: 1 }}>{v.phase !== 'recording' ? 'Starting…' : left <= 20 ? `Stops in ${Math.ceil(left)}s` : 'Listening…'}</T>
      {roundBtn(doneIcon, doneLabel, v.finish, true, v.phase !== 'recording')}
    </Animated.View>
  );
}

/** True while the bar should replace the text box. */
export const voiceBusy = (v: Voice) => v.phase !== 'idle';
