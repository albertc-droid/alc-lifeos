import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const ID = 'daily-checkin';

export const remindersSupported = Platform.OS !== 'web';

export function configureNotifications() {
  if (!remindersSupported) return;
  Notifications.setNotificationHandler({
    // A reminder makes its sound with Buddy open too (v1.44.0); the check-in and the focus timer stay quiet then.
    handleNotification: async (n) => ({
      shouldShowBanner: true, shouldShowList: true, shouldSetBadge: false,
      shouldPlaySound: n.request.content.data?.kind === 'task' || n.request.content.data?.kind === 'test',
    }),
  });
}

/** Schedules (or replaces) the evening check-in. Returns false if the user declined permission. */
export async function scheduleDailyCheckin(hour: number, minute: number): Promise<boolean> {
  if (!remindersSupported) return false;
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: { title: 'Two-minute check-in', body: 'Tick your habits, log your mood, set tomorrow’s big three.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'reminders' },
  });
  return true;
}

export async function cancelDailyCheckin() {
  if (!remindersSupported) return;
  await Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}

const FOCUS_ID = 'focus-end';

/** Focus timer (v1.19.0): a notification when the session ends, in case the phone is locked. Asks permission once. */
export async function scheduleFocusEnd(endAt: number, title: string): Promise<void> {
  if (!remindersSupported) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    const granted = perm.granted || (perm.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('focus', { name: 'Focus timer', importance: Notifications.AndroidImportance.HIGH });
    }
    await Notifications.cancelScheduledNotificationAsync(FOCUS_ID).catch(() => {});
    if (endAt <= Date.now() + 5000) return;
    await Notifications.scheduleNotificationAsync({
      identifier: FOCUS_ID,
      content: { title: 'Focus done', body: `${title}: time for a short break.`, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endAt, channelId: 'focus' },
    });
  } catch { /* the timer still works on screen */ }
}

export async function cancelFocusEnd() {
  if (!remindersSupported) return;
  await Notifications.cancelScheduledNotificationAsync(FOCUS_ID).catch(() => {});
}
