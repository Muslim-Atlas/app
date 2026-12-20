import 'dotenv/config';

export default {
  expo: {
    name: 'Muslim Atlas',
    slug: 'muslim-atlas',
    scheme: 'muslim-atlas',
    platforms: ['ios', 'android'],
    version: '1.1.0',
    runtimeVersion: {
      policy: 'fingerprint',
    },
    updates: {
      url: 'https://u.expo.dev/20433b8b-bf61-4ff8-8c7d-e63727a570b5',
    },
    extra: {
      eas: {
        projectId: '20433b8b-bf61-4ff8-8c7d-e63727a570b5',
      },
    },
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    newArchEnabled: true,
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },
    ios: {
      supportsTablet: true,
    },
    android: {
      versionCode: 2,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#a5d6a7',
      },
      edgeToEdgeEnabled: true,
      package: 'com.anonymous.MosqueMap',
      config: {
        googleMaps: {
          apiKey: process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY,
        },
      },
      // Required for zero-delay, exact prayer time notifications
      permissions: [
        'SCHEDULE_EXACT_ALARM',   // Android 12+ (API 31+) — exact AlarmManager
        'USE_EXACT_ALARM',        // Android 13+ (API 33+) — alternative exact alarm grant
        'RECEIVE_BOOT_COMPLETED', // Allows future rescheduling after device reboot
        'POST_NOTIFICATIONS',     // Android 13+ — show notifications at all
      ],
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      './plugins/withWorkRuntimeFix',
      [
        'expo-font',
        {
          fonts: [
            './assets/fonts/Unbounded-Bold.ttf',
            './assets/fonts/Syne-Bold.ttf',
            './assets/fonts/Syne-Regular.ttf',
          ],
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/notification-icon.png',
          color: '#1a7f4b',
          defaultChannel: 'prayer-times',
          // Ensures Android uses setExactAndAllowWhileIdle for precise delivery
          enableBackgroundRemoteNotifications: false,
        },
      ],
      [
        '@rnmapbox/maps',
        {
          RNMapboxMapsVersion: '11.11.0',
        },
      ],
      [
        '@youssefhenna/expo-mapbox-navigation',
        {
          accessToken:
            process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN,
          mapboxMapsVersion: '11.11.0',
        },
      ],
      [
        'expo-build-properties',
        {
          ios: {
            useFrameworks: 'static',
          },
        },
      ],
      [
        'react-native-android-widget',
        {
          widgets: [
            {
              name: 'PrayerWidget',
              label: 'Muslim Atlas Prayer Times',
              minWidth: '250dp',
              minHeight: '110dp',
              targetCellWidth: 4,
              targetCellHeight: 2,
              updatePeriodMillis: 1800000,
              description: "Today's prayer times for Muslim Atlas",
            },
          ],
        },
      ],
    ],
  },
};
