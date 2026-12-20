import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { calculatePrayerTimes } from '../../src/utils/prayerEngine';
import { scheduleAllPrayerNotifications } from '../../src/utils/notificationService';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => {}),
  scheduleNotificationAsync: jest.fn(async () => 'mock-id'),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  canScheduleExactNotificationsAsync: jest.fn(async () => true),
  AndroidImportance: { MAX: 5, HIGH: 4 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  AndroidNotificationPriority: { HIGH: 'high', DEFAULT: 'default', LOW: 'low' },
}));

const SCHEDULED_REMINDERS_KEY = '@muslimatlas_scheduled_reminders';
const LONDON_COORDS = { latitude: 51.5074, longitude: -0.1278 };
const PRAYER_SETTINGS = {
  asrMethod: 'standard',
  prayerOffsets: {},
  calculationMethod: 'MuslimWorldLeague',
  highLatitudeRule: 'Auto',
};

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDhuhrDate(baseDate) {
  const dayStart = new Date(baseDate);
  dayStart.setHours(0, 0, 0, 0);
  const times = calculatePrayerTimes(
    LONDON_COORDS.latitude,
    LONDON_COORDS.longitude,
    dayStart,
    PRAYER_SETTINGS,
  );
  const [hours, minutes] = times.Dhuhr.split(' ')[0].split(':').map(Number);
  const dhuhrDate = new Date(dayStart);
  dhuhrDate.setHours(hours, minutes, 0, 0);
  return dhuhrDate;
}

function makeNotificationSettings(minutes = 15) {
  return {
    enabled: true,
    prayers: {
      Fajr: false,
      Dhuhr: true,
      Asr: false,
      Maghrib: false,
      Isha: false,
    },
    preReminders: {
      Fajr: { enabled: false, minutes: 15 },
      Dhuhr: { enabled: true, minutes },
      Asr: { enabled: false, minutes: 15 },
      Maghrib: { enabled: false, minutes: 15 },
      Isha: { enabled: false, minutes: 15 },
    },
    preReminderEnabled: false,
    preReminderMinutes: 15,
  };
}

describe('notificationService regression tests (MA-9)', () => {
  const baseDay = new Date(2026, 11, 19, 12, 0, 0, 0);
  const dateKey = formatDateKey(baseDay);
  const dhuhrTime = getDhuhrDate(baseDay);
  let scheduledStore;

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(dhuhrTime.getTime() - 30 * 60_000));
    await AsyncStorage.clear();
    jest.clearAllMocks();

    scheduledStore = new Map();
    Notifications.getAllScheduledNotificationsAsync.mockImplementation(async () =>
      Array.from(scheduledStore.values()),
    );
    Notifications.scheduleNotificationAsync.mockImplementation(async (request) => {
      scheduledStore.set(request.identifier, request);
      return request.identifier;
    });
    Notifications.cancelScheduledNotificationAsync.mockImplementation(async (id) => {
      scheduledStore.delete(id);
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('schedules exactly 1 pre-reminder at T-15m and 1 at-time notification at T when called at T-30m', async () => {
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);

    const calls = Notifications.scheduleNotificationAsync.mock.calls.map(([req]) => req);
    const atTime = calls.find((req) => req.content.data.type === 'at-time');
    const reminder = calls.find((req) => req.content.data.type === 'reminder');

    expect(atTime).toBeDefined();
    expect(atTime.identifier).toBe(`prayer-Dhuhr-${dateKey}`);
    expect(atTime.trigger.date.getTime()).toBe(dhuhrTime.getTime());

    expect(reminder).toBeDefined();
    expect(reminder.identifier).toBe(`prayer-reminder-Dhuhr-${dateKey}`);
    expect(reminder.trigger.date.getTime()).toBe(dhuhrTime.getTime() - 15 * 60_000);

    const storedRaw = await AsyncStorage.getItem(SCHEDULED_REMINDERS_KEY);
    expect(storedRaw).not.toBeNull();
    const stored = JSON.parse(storedRaw);
    expect(stored[`Dhuhr-${dateKey}-15`]).toBe(dhuhrTime.getTime() - 15 * 60_000);
  });

  it('schedules 0 catch-up reminders when called repeatedly at T-9m and T-7m', async () => {
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    Notifications.scheduleNotificationAsync.mockClear();
    Notifications.cancelScheduledNotificationAsync.mockClear();

    jest.setSystemTime(new Date(dhuhrTime.getTime() - 9 * 60_000));
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    jest.setSystemTime(new Date(dhuhrTime.getTime() - 7 * 60_000));
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    const scheduledRequests = Notifications.scheduleNotificationAsync.mock.calls.map(([req]) => req);
    const reminderCalls = scheduledRequests.filter(
      (req) => req.content.data.type === 'reminder' || req.identifier.endsWith('-now'),
    );
    expect(reminderCalls).toHaveLength(0);
    expect(scheduledStore.has(`prayer-reminder-Dhuhr-${dateKey}-now`)).toBe(false);
    expect(scheduledStore.has(`prayer-reminder-Dhuhr-${dateKey}`)).toBe(false);
  });

  it('keeps an already-scheduled matching pre-reminder on subsequent runs before T-15m', async () => {
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    Notifications.scheduleNotificationAsync.mockClear();
    Notifications.cancelScheduledNotificationAsync.mockClear();

    jest.setSystemTime(new Date(dhuhrTime.getTime() - 20 * 60_000));
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    const reminderId = `prayer-reminder-Dhuhr-${dateKey}`;
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith(reminderId);
    const reminderCalls = Notifications.scheduleNotificationAsync.mock.calls
      .map(([req]) => req)
      .filter((req) => req.identifier === reminderId);
    expect(reminderCalls).toHaveLength(0);
  });

  it('allows changing reminder minutes cleanly because minutes is part of the persisted key', async () => {
    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    Notifications.scheduleNotificationAsync.mockClear();
    jest.setSystemTime(new Date(dhuhrTime.getTime() - 12 * 60_000));

    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(10),
      1,
    );

    const reminderCalls = Notifications.scheduleNotificationAsync.mock.calls
      .map(([req]) => req)
      .filter((req) => req.content.data.type === 'reminder');
    expect(reminderCalls).toHaveLength(1);
    expect(reminderCalls[0].trigger.date.getTime()).toBe(dhuhrTime.getTime() - 10 * 60_000);

    const stored = JSON.parse(await AsyncStorage.getItem(SCHEDULED_REMINDERS_KEY));
    expect(stored[`Dhuhr-${dateKey}-10`]).toBe(dhuhrTime.getTime() - 10 * 60_000);
    expect(stored[`Dhuhr-${dateKey}-15`]).toBeUndefined();
  });

  it('coalesces overlapping concurrent identical calls without duplicate scheduleNotificationAsync calls', async () => {
    let releaseGetAll;
    const gate = new Promise((resolve) => {
      releaseGetAll = resolve;
    });
    let callsToGetAll = 0;

    Notifications.getAllScheduledNotificationsAsync.mockImplementation(async () => {
      callsToGetAll += 1;
      await gate;
      return Array.from(scheduledStore.values());
    });

    const p1 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );
    const p2 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );
    const p3 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    releaseGetAll();
    await Promise.all([p1, p2, p3]);

    expect(callsToGetAll).toBe(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  });

  it('serializes overlapping calls with updated settings so the latest minutes wins without racing', async () => {
    let releaseFirst;
    const firstGate = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    let inFlight = 0;
    let maxInFlight = 0;
    let getAllCount = 0;

    Notifications.getAllScheduledNotificationsAsync.mockImplementation(async () => {
      getAllCount += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (getAllCount === 1) {
        await firstGate;
      }
      const snapshot = Array.from(scheduledStore.values());
      inFlight -= 1;
      return snapshot;
    });

    const p1 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );
    const p2 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(20),
      1,
    );
    const p3 = scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(10),
      1,
    );

    releaseFirst();
    await Promise.all([p1, p2, p3]);

    expect(maxInFlight).toBe(1);
    expect(getAllCount).toBe(2);
    const finalReminder = scheduledStore.get(`prayer-reminder-Dhuhr-${dateKey}`);
    expect(finalReminder).toBeDefined();
    expect(finalReminder.trigger.date.getTime()).toBe(dhuhrTime.getTime() - 10 * 60_000);
  });

  it('prunes persisted reminder keys older than 2 days while retaining recent and future keys', async () => {
    const threeDaysAgo = new Date(baseDay);
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    const twoDaysAgo = new Date(baseDay);
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
    const oneDayAgo = new Date(baseDay);
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);
    const tomorrow = new Date(baseDay);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const oldKey = `Dhuhr-${formatDateKey(threeDaysAgo)}-15`;
    const boundaryKey = `Dhuhr-${formatDateKey(twoDaysAgo)}-15`;
    const yesterdayKey = `Dhuhr-${formatDateKey(oneDayAgo)}-15`;
    const tomorrowKey = `Dhuhr-${formatDateKey(tomorrow)}-15`;

    await AsyncStorage.setItem(
      SCHEDULED_REMINDERS_KEY,
      JSON.stringify({
        [oldKey]: threeDaysAgo.getTime(),
        [boundaryKey]: twoDaysAgo.getTime(),
        [yesterdayKey]: oneDayAgo.getTime(),
        [tomorrowKey]: tomorrow.getTime(),
      }),
    );

    await scheduleAllPrayerNotifications(
      LONDON_COORDS,
      PRAYER_SETTINGS,
      makeNotificationSettings(15),
      1,
    );

    const stored = JSON.parse(await AsyncStorage.getItem(SCHEDULED_REMINDERS_KEY));
    expect(stored[oldKey]).toBeUndefined();
    expect(stored[boundaryKey]).toBe(twoDaysAgo.getTime());
    expect(stored[yesterdayKey]).toBe(oneDayAgo.getTime());
    expect(stored[tomorrowKey]).toBe(tomorrow.getTime());
    expect(stored[`Dhuhr-${dateKey}-15`]).toBe(dhuhrTime.getTime() - 15 * 60_000);
  });
});
