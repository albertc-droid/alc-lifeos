// Haptic feel (v1.18.2): one place for the three kinds of buzz, so the whole app feels the same.
// - tick: a choice changed (a score, a mood, a segmented option, unticking something)
// - tap: you did something (ticked a task or habit, captured, said "Do it")
// - success: a small win (all three big three done, a goal achieved, a check-in finished)
// Phones only in practice: iPhones and the Android app buzz; browsers mostly ignore it. Never throws.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const on = Platform.OS !== 'web';
const safe = (p: () => Promise<void>) => { if (!on) return; try { p().catch(() => {}); } catch { /* no haptics here */ } };

export const tick = () => safe(() => Haptics.selectionAsync());
export const tap = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
export const success = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
