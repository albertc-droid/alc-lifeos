// Haptic feel (v1.18.2): one place for the three kinds of buzz, so the whole app feels the same.
// - tick: a choice changed (a score, a mood, a segmented option, unticking something)
// - tap: you did something (ticked a task or habit, captured, said "Do it")
// - thud: a firmer one, for Buddy's own tab bar (v1.83.1)
// - success: a small win (all three big three done, a goal achieved, a check-in finished)
// Phones only in practice: iPhones and the Android app buzz; browsers mostly ignore it. Never throws.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const on = Platform.OS !== 'web';
const safe = (p: () => Promise<void>) => { if (!on) return; try { p().catch(() => {}); } catch { /* no haptics here */ } };

let spent = 0; // a buzz already given for what's about to happen
const free = () => { const yes = Date.now() - spent > 500; spent = 0; return yes; };
export const tick = () => { if (free()) safe(() => Haptics.selectionAsync()); };
export const tap = () => { if (free()) safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)); };
export const thud = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
/** The tap for a tick that shows first and is saved a moment later (v1.68.0), so saving it doesn't buzz again. */
export const tapEarly = () => { spent = 0; tap(); spent = Date.now(); };
export const success = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
