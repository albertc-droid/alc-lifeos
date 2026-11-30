import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const ID = 'daily-checkin';

export const remindersSupported = Platform.OS !== 'web';

export function configureNotifications() {
  if (!remindersSupported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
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
