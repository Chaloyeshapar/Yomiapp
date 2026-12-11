import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { showAlert } from './dialog';
import { complete, upcomingTimes } from './reminder-times';
import { prefsStore, remindersStore, setPrefs } from './store';
import type { Reminder, Repeat } from './types';

const CHANNEL = 'reminders';
/** Android keeps at most 500 scheduled alarms per app; stay well below that. */
const MAX_SCHEDULED = 200;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export type ReminderDraft = { title: string; note?: string; at: number; repeat: Repeat };

export function addReminder(draft: ReminderDraft) {
  remindersStore.set((all) => [...all, { id: newId(), ...draft }]);
  void syncReminders();
}

export function updateReminder(id: string, draft: ReminderDraft) {
  // Changing the time starts the reminder over, so a finished one comes back.
  remindersStore.set((all) => all.map((r) => (r.id === id ? { id, ...draft } : r)));
  void syncReminders();
}

export function removeReminder(id: string) {
  remindersStore.set((all) => all.filter((r) => r.id !== id));
  void syncReminders();
}

/** Checks a reminder off; a repeating one moves on to its next time. */
export function checkOff(id: string) {
  remindersStore.set((all) => all.map((r) => (r.id === id ? complete(r) : r)));
  void syncReminders();
}

export function bringBack(id: string) {
  remindersStore.set((all) => all.map((r) => (r.id === id ? { ...r, done: false } : r)));
  void syncReminders();
}

export function clearDone() {
  remindersStore.set((all) => all.filter((r) => !r.done));
  void syncReminders();
}

let queue: Promise<void> = Promise.resolve();

/**
 * Makes the phone's scheduled notifications match the list: ours are cancelled and the
 * soonest ones are scheduled again. Runs one at a time so two changes never interleave.
 */
export function syncReminders(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  queue = queue.then(run, run);
  return queue;
}

async function run() {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === 'reminder')
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Reminders',
        // eslint-disable-next-line import/namespace -- the enum is exported, the lint rule cannot follow it
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const now = Date.now();
    const times = remindersStore
      .get()
      .flatMap((r) => upcomingTimes(r, now, MAX_SCHEDULED).map((time) => ({ r, time })))
      .sort((a, b) => a.time - b.time)
      .slice(0, MAX_SCHEDULED);

    for (const { r, time } of times) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.note || 'Reminder', data: { kind: 'reminder', id: r.id } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(time), channelId: CHANNEL },
      });
    }
  } catch (error) {
    // Reminders must never break the app; they will be scheduled again next time.
    console.warn('Could not schedule reminders', error);
  }
}

/** Asks for notifications, then (once) explains and asks for exact alarms. Returns whether notifications are allowed. */
export async function askForReminderPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    let status = await Notifications.getPermissionsAsync();
    if (!status.granted) status = await Notifications.requestPermissionsAsync();
    if (!status.granted) {
      showAlert('Notifications are off', 'Reminders can only ring when Yomi may send notifications. Turn them on in your phone settings.');
      return false;
    }
    if (Platform.OS === 'android' && !prefsStore.get().exactAlarmAsked) {
      const exact = await Notifications.getExactAlarmPermissionsAsync();
      if (!exact.granted && exact.canAskAgain !== false) {
        setPrefs({ exactAlarmAsked: true });
        showAlert('Ring on time', 'To ring at the exact minute, Android needs you to allow alarms & reminders for Yomi. Without it a reminder can arrive a few minutes late.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Allow', onPress: () => void Notifications.requestExactAlarmPermissionsAsync().then(syncReminders, () => {}) },
        ]);
      }
    }
    void syncReminders();
    return true;
  } catch (error) {
    console.warn('Could not ask for notification permission', error);
    return false;
  }
}

export type { Reminder };
