import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Alert, Linking } from 'react-native';
import { calculatePrayerTimes } from './prayerEngine';

// ---------------------------------------------------------------------------
// Notification handler config (how notifications behave when app is foregrounded)
// ---------------------------------------------------------------------------
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// ---------------------------------------------------------------------------
// Prayer metadata
// ---------------------------------------------------------------------------
const PRAYER_META = {
  Fajr:    { emoji: '🌅' },
  Dhuhr:   { emoji: '☀️' },
  Asr:     { emoji: '🌤️' },
  Maghrib: { emoji: '🌇' },
  Isha:    { emoji: '🌙' },
};

const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export const SCHEDULED_REMINDERS_KEY = '@muslimatlas_scheduled_reminders';
const REMINDER_KEY_PATTERN = /^[A-Za-z]+-(\d{4}-\d{2}-\d{2})-\d+$/;
const REMINDER_RETENTION_DAYS = 2;

let activeSchedulePromise = null;
let activeScheduleSignature = null;
let pendingSchedule = null;

// ---------------------------------------------------------------------------
// Android notification channels
// ---------------------------------------------------------------------------
export async function ensureNotificationChannels() {
  if (Platform.OS !== 'android') return;

  try {
    // MAX importance = heads-up notification, bypasses Doze batching UI delivery
    await Notifications.setNotificationChannelAsync('prayer-times', {
      name: 'Prayer Times',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1a7f4b',
      description: 'Notifications for daily prayer times',
      bypassDnd: false,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });

    await Notifications.setNotificationChannelAsync('prayer-reminders', {
      name: 'Prayer Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 200, 200],
      description: 'Pre-prayer reminder notifications',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch (e) {
    console.warn('[NotificationService] Failed to create notification channels:', e);
  }
}

// Ensure channels are created as soon as the module loads
ensureNotificationChannels().catch(console.warn);

// ---------------------------------------------------------------------------
// Permission helpers
// ---------------------------------------------------------------------------

/**
 * Request notification permissions + exact alarm capability (Android 12+).
 * Returns true if notifications are granted.
 * Will prompt the user if exact alarms aren't available.
 */
export async function requestNotificationPermissions() {
  await ensureNotificationChannels();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') return false;

  // Android 12+ (API 31+): must also have SCHEDULE_EXACT_ALARM grant
  // Without it, the OS can defer notifications by minutes or hours
  if (Platform.OS === 'android') {
    await checkAndPromptExactAlarms();
  }

  return true;
}

/**
 * Check if exact alarms are schedulable on Android 12+.
 * If not, show a user-facing alert explaining why and directing them to settings.
 */
export async function checkAndPromptExactAlarms() {
  if (Platform.OS !== 'android') return true;

  try {
    // eslint-disable-next-line import/namespace
    const canSchedule = await Notifications.canScheduleExactNotificationsAsync();
    if (!canSchedule) {
      Alert.alert(
        'Enable Exact Notifications',
        'To receive prayer notifications at the exact time, Muslim Atlas needs permission to schedule exact alarms.\n\nTap "Open Settings", then enable "Alarms & Reminders" for Muslim Atlas.',
        [
          { text: 'Not Now', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              // Opens the system-level exact alarm permission page
              Linking.openURL('android.settings.REQUEST_SCHEDULE_EXACT_ALARM').catch(() => {
                // Fallback to app settings if the intent isn't handled
                Linking.openSettings();
              });
            },
          },
        ],
      );
      return false;
    }
    return true;
  } catch (_e) {
    // canScheduleExactNotificationsAsync not available on older Android — that's fine
    return true;
  }
}

/**
 * Returns true if notification permissions are currently granted.
 */
export async function hasNotificationPermissions() {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

// ---------------------------------------------------------------------------
// Core scheduling
// ---------------------------------------------------------------------------

/**
 * Cancel ALL scheduled prayer notifications managed by this service.
 */
export async function cancelAllPrayerNotifications() {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const ids = scheduled
      .filter(n => n.identifier?.startsWith('prayer-'))
      .map(n => n.identifier);
    await Promise.all(ids.map(id => Notifications.cancelScheduledNotificationAsync(id)));
  } catch (e) {
    console.warn('[NotificationService] Failed to cancel notifications:', e);
  }
}

/**
 * Parse "HH:mm" → { hours, minutes }. Returns null on failure.
 */
function parseTime(timeStr) {
  if (!timeStr) return null;
  const clean = timeStr.split(' ')[0];
  const parts = clean.split(':').map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;
  return { hours: parts[0], minutes: parts[1] };
}

/**
 * Build a Date for a given base Date and HH:mm time.
 */
function buildDate(baseDate, hours, minutes) {
  const d = new Date(baseDate);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

/**
 * Format a Date as local "YYYY-MM-DD".
 */
function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Load persisted pre-reminder keys from AsyncStorage and prune entries older than 2 days.
 */
async function loadAndPruneReminderRecords(now) {
  const cutoffDate = new Date(now);
  cutoffDate.setHours(0, 0, 0, 0);
  cutoffDate.setDate(cutoffDate.getDate() - REMINDER_RETENTION_DAYS);
  const cutoffKey = formatDateKey(cutoffDate);

  let parsed = {};
  try {
    const raw = await AsyncStorage.getItem(SCHEDULED_REMINDERS_KEY);
    if (raw) {
      const candidate = JSON.parse(raw);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate;
      }
    }
  } catch (e) {
    console.warn('[NotificationService] Failed to read scheduled reminder keys:', e);
    return { records: {}, dirty: false };
  }

  const records = {};
  let dirty = false;
  for (const [key, value] of Object.entries(parsed)) {
    const match = REMINDER_KEY_PATTERN.exec(key);
    if (match && match[1] >= cutoffKey) {
      records[key] = value;
    } else {
      dirty = true;
    }
  }

  return { records, dirty };
}

async function saveReminderRecords(records) {
  try {
    await AsyncStorage.setItem(SCHEDULED_REMINDERS_KEY, JSON.stringify(records));
  } catch (e) {
    console.warn('[NotificationService] Failed to save scheduled reminder keys:', e);
  }
}

function stableSerialize(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter(k => value[k] !== undefined)
    .sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableSerialize(value[k])}`).join(',')}}`;
}

function getScheduleSignature(coords, prayerSettings, notificationSettings, days) {
  return stableSerialize({
    coords: coords ? { latitude: coords.latitude, longitude: coords.longitude } : null,
    prayerSettings: prayerSettings || null,
    notificationSettings: notificationSettings || null,
    days,
  });
}

/**
 * Schedule all prayer notifications for the next `days` days.
 *
 * Uses exact alarm triggers (AlarmManager.setExactAndAllowWhileIdle on Android)
 * so notifications fire at the precise second even in Doze/standby mode.
 * Overlapping calls are serialized and coalesced so cancellations and schedules
 * never race each other.
 *
 * @param {object} coords               - { latitude, longitude }
 * @param {object} prayerSettings       - { asrMethod, prayerOffsets, calculationMethod, highLatitudeRule }
 * @param {object} notificationSettings - { enabled, prayers, preReminderEnabled, preReminderMinutes }
 * @param {number} days                 - Days ahead to pre-schedule (default: 7)
 */
export function scheduleAllPrayerNotifications(coords, prayerSettings, notificationSettings, days = 7) {
  const signature = getScheduleSignature(coords, prayerSettings, notificationSettings, days);

  if (activeSchedulePromise) {
    if (!pendingSchedule && signature === activeScheduleSignature) {
      return activeSchedulePromise;
    }

    if (pendingSchedule) {
      pendingSchedule.args = [coords, prayerSettings, notificationSettings, days];
      pendingSchedule.signature = signature;
      return pendingSchedule.promise;
    }

    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    pendingSchedule = {
      args: [coords, prayerSettings, notificationSettings, days],
      signature,
      promise,
      resolve,
      reject,
    };
    return promise;
  }

  const run = async (nextArgs, nextSignature) => {
    activeScheduleSignature = nextSignature;
    try {
      return await executeScheduleAllPrayerNotifications(...nextArgs);
    } finally {
      if (pendingSchedule) {
        const queued = pendingSchedule;
        pendingSchedule = null;
        const followUp = run(queued.args, queued.signature);
        activeSchedulePromise = followUp;
        followUp.then(queued.resolve, queued.reject);
      } else {
        activeSchedulePromise = null;
        activeScheduleSignature = null;
      }
    }
  };

  activeSchedulePromise = run([coords, prayerSettings, notificationSettings, days], signature);
  return activeSchedulePromise;
}

async function executeScheduleAllPrayerNotifications(coords, prayerSettings, notificationSettings, days = 7) {
  if (!notificationSettings?.enabled || !coords?.latitude || !coords?.longitude) {
    await cancelAllPrayerNotifications();
    return;
  }

  const hasPermission = await hasNotificationPermissions();
  if (!hasPermission) {
    await cancelAllPrayerNotifications();
    return;
  }

  // On Android 12+, verify exact alarm capability (silently — alert already shown at setup)
  if (Platform.OS === 'android') {
    try {
      // eslint-disable-next-line import/namespace
      const canSchedule = await Notifications.canScheduleExactNotificationsAsync();
      if (!canSchedule) {
        console.warn('[NotificationService] Exact alarm permission not granted — notifications may be delayed.');
        // Still attempt scheduling; OS will use inexact if exact not available
      }
    } catch (_e) { /* older Android — skip check */ }
  }

  const now = new Date();
  const { records: reminderRecords, dirty: prunedRecords } = await loadAndPruneReminderRecords(now);
  let recordsDirty = prunedRecords;

  let existingIds = new Set();
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    existingIds = new Set(
      scheduled
        .filter(n => n.identifier?.startsWith('prayer-'))
        .map(n => n.identifier),
    );
  } catch (e) {
    console.warn('[NotificationService] Failed to read scheduled notifications:', e);
  }

  const { prayers = {}, preReminders = {}, preReminderEnabled = false, preReminderMinutes = 15 } = notificationSettings;
  const keptIds = new Set();
  const atTimeRequests = [];
  const reminderRequests = [];

  for (let dayOffset = 0; dayOffset < days; dayOffset++) {
    const targetDate = new Date(now);
    targetDate.setDate(targetDate.getDate() + dayOffset);
    targetDate.setHours(0, 0, 0, 0);

    const times = calculatePrayerTimes(
      coords.latitude,
      coords.longitude,
      targetDate,
      prayerSettings,
    );

    const dateKey = formatDateKey(targetDate);

    for (const prayer of PRAYERS) {
      if (!prayers[prayer]) continue;

      const parsed = parseTime(times[prayer]);
      if (!parsed) continue;

      const prayerDate = buildDate(targetDate, parsed.hours, parsed.minutes);

      // Skip past times on today
      if (dayOffset === 0 && prayerDate <= now) continue;

      const meta = PRAYER_META[prayer] || { emoji: '🕌' };

      // ── At-time notification ─────────────────────────────────────────────
      const atTimeId = `prayer-${prayer}-${dateKey}`;
      atTimeRequests.push({
        prayer,
        dateKey,
        request: {
          identifier: atTimeId,
          content: {
            title: `${meta.emoji} It's time for ${prayer}`,
            body: `It's ${prayer} time now (${times[prayer]})`,
            sound: 'default',
            data: { prayer, type: 'at-time', time: times[prayer] },
            ...(Platform.OS === 'android' && { channelId: 'prayer-times', color: '#1a7f4b' }),
          },
          trigger: {
            type: 'date',
            date: prayerDate,
            ...(Platform.OS === 'android' && { channelId: 'prayer-times' }),
          },
        },
      });

      // ── Pre-reminder notification (per-prayer configuration) ──────────────
      const prayerPreReminder = preReminders[prayer] || {
        enabled: preReminderEnabled,
        minutes: preReminderMinutes,
      };

      if (prayerPreReminder.enabled && prayerPreReminder.minutes > 0) {
        const reminderMinutes = prayerPreReminder.minutes;
        const reminderDate = new Date(prayerDate.getTime() - reminderMinutes * 60_000);
        if (reminderDate > now) {
          const reminderId = `prayer-reminder-${prayer}-${dateKey}`;
          const reminderKey = `${prayer}-${dateKey}-${reminderMinutes}`;
          const reminderTimestamp = reminderDate.getTime();

          if (existingIds.has(reminderId) && reminderRecords[reminderKey] === reminderTimestamp) {
            keptIds.add(reminderId);
          } else {
            reminderRequests.push({
              prayer,
              dateKey,
              reminderKey,
              reminderTimestamp,
              request: {
                identifier: reminderId,
                content: {
                  title: `⏰ ${reminderMinutes} min until ${prayer}`,
                  body: `There's ${reminderMinutes} ${reminderMinutes === 1 ? 'minute' : 'minutes'} until ${prayer} (${times[prayer]})`,
                  sound: 'default',
                  data: { prayer, type: 'reminder', time: times[prayer] },
                  ...(Platform.OS === 'android' && { channelId: 'prayer-reminders' }),
                },
                trigger: {
                  type: 'date',
                  date: reminderDate,
                  ...(Platform.OS === 'android' && { channelId: 'prayer-reminders' }),
                },
              },
            });
          }
        }
      }
    }
  }

  // Cancel stale or superseded prayer notifications while preserving matching pre-reminders
  const idsToCancel = Array.from(existingIds).filter(id => !keptIds.has(id));
  if (idsToCancel.length > 0) {
    try {
      await Promise.all(idsToCancel.map(id => Notifications.cancelScheduledNotificationAsync(id)));
    } catch (e) {
      console.warn('[NotificationService] Failed to cancel stale notifications:', e);
    }
  }

  let scheduledCount = 0;

  for (const { prayer, dateKey, request } of atTimeRequests) {
    try {
      await Notifications.scheduleNotificationAsync(request);
      scheduledCount++;
    } catch (e) {
      console.warn(`[NotificationService] Failed to schedule ${prayer} at-time for ${dateKey}:`, e);
    }
  }

  for (const { prayer, dateKey, reminderKey, reminderTimestamp, request } of reminderRequests) {
    try {
      await Notifications.scheduleNotificationAsync(request);
      const keyPrefix = `${prayer}-${dateKey}-`;
      for (const existingKey of Object.keys(reminderRecords)) {
        if (existingKey.startsWith(keyPrefix) && existingKey !== reminderKey) {
          delete reminderRecords[existingKey];
        }
      }
      reminderRecords[reminderKey] = reminderTimestamp;
      recordsDirty = true;
      scheduledCount++;
    } catch (e) {
      console.warn(`[NotificationService] Failed to schedule ${prayer} reminder for ${dateKey}:`, e);
    }
  }

  if (recordsDirty) {
    await saveReminderRecords(reminderRecords);
  }

  console.log(`[NotificationService] ✓ Scheduled ${scheduledCount} notifications over ${days} days.`);
  return scheduledCount;
}
