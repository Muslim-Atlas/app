import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { MainNavigator } from '../App';
import { ThemeProvider } from '../src/context/ThemeContext';

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    NavigationContainer: ({ children }) => React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@react-navigation/bottom-tabs', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');

  function Screen() {
    return null;
  }

  function Navigator({ children, screenOptions }) {
    const [activeRoute, setActiveRoute] = React.useState('Home');
    const screens = React.Children.toArray(children).filter(({ props }) =>
      props.options?.tabBarButton !== null && props.options?.tabBarItemStyle?.display !== 'none'
    );
    const activeScreen = screens.find(({ props }) => props.name === activeRoute);

    return React.createElement(
      View,
      null,
      screens.map(({ props }) => {
        const options = screenOptions({ route: { name: props.name } });
        return React.createElement(
          Pressable,
          {
            key: props.name,
            accessibilityRole: 'tab',
            onPress: () => setActiveRoute(props.name),
          },
          options.tabBarIcon({
            focused: props.name === activeRoute,
            color: '#000',
            size: 20,
          }),
          React.createElement(Text, null, props.name)
        );
      }),
      activeScreen ? React.createElement(activeScreen.props.component) : null
    );
  }

  Screen.displayName = 'MockTabScreen';
  Navigator.displayName = 'MockTabNavigator';

  return {
    createBottomTabNavigator: () => ({ Navigator, Screen }),
  };
});

jest.mock('@rnmapbox/maps', () => ({
  __esModule: true,
  default: {
    setAccessToken: jest.fn(),
    setTelemetryEnabled: jest.fn(),
  },
}));

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name }) => React.createElement(Text, { testID: `tab-icon-${name}` }, name),
  };
});

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../src/screens/HomeScreen', () => () => null);
jest.mock('../src/screens/MapScreen', () => () => null);
jest.mock('../src/components/SettingsScreen', () => () => null);
jest.mock('../src/screens/ProfileScreen', () => () => null);
jest.mock('../src/navigation/ProfileStackNavigator', () => {
  const React = require('react');
  const { Text } = require('react-native');
  function ProfileStackMock() {
    return React.createElement(Text, null, 'Profile stack');
  }
  return ProfileStackMock;
});
jest.mock('../src/screens/QiblaScreen', () => () => null);
jest.mock('../src/screens/QuranScreen', () => () => null);
jest.mock('../src/screens/PrayerTrackerScreen', () => () => null);
jest.mock('../src/screens/TasbihScreen', () => () => null);
jest.mock('../src/components/ChangelogModal', () => () => null);
jest.mock('../src/components/UpdateAvailableModal', () => () => null);
jest.mock('../src/utils/updateChecker', () => ({
  checkAndNotifyUpdate: jest.fn(() => Promise.resolve({ updateAvailable: false })),
  CURRENT_APP_VERSION: '1.1.0',
  STORAGE_KEYS: { LAST_SEEN_CHANGELOG_VERSION: 'last-seen' },
}));
jest.mock('../src/utils/notificationService', () => ({
  ensureNotificationChannels: jest.fn(() => Promise.resolve()),
}));

describe('MainNavigator', () => {
  it('shows Home, Map, and Profile tabs with person icons', async () => {
    const { getByText, getByTestId, queryByText } = render(
      <ThemeProvider>
        <MainNavigator />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByText('Home')).toBeTruthy();
      expect(getByText('Map')).toBeTruthy();
      expect(getByText('Profile')).toBeTruthy();
    });
    expect(queryByText('Settings')).toBeNull();
    expect(getByTestId('tab-icon-person-outline')).toBeTruthy();

    fireEvent.press(getByText('Profile'));

    await waitFor(() => {
      expect(getByText('Profile stack')).toBeTruthy();
      expect(getByTestId('tab-icon-person')).toBeTruthy();
    });
  });
});
