import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import ProfileStackNavigator from '../../src/navigation/ProfileStackNavigator';
import ProfileScreen from '../../src/screens/ProfileScreen';
import SettingsScreen from '../../src/components/SettingsScreen';
import { ThemeProvider } from '../../src/context/ThemeContext';

jest.mock('@react-navigation/native-stack', () => {
  const React = require('react');
  const { Text } = require('react-native');
  global.__profileStackRoutes = [];

  return {
    createNativeStackNavigator: () => ({
      Navigator: ({ children }) => React.createElement(React.Fragment, null, children),
      Screen: ({ name, component, options, children }) => {
        global.__profileStackRoutes.push({ name, component, options, children });
        return React.createElement(Text, { testID: `screen-${name}` }, name);
      },
    }),
  };
});

describe('ProfileStackNavigator', () => {
  it('configures ProfileHome and Settings with the standard Settings header', async () => {
    const { getByTestId } = render(
      <ThemeProvider>
        <ProfileStackNavigator />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(getByTestId('screen-ProfileHome')).toBeTruthy();
    });

    expect(global.__profileStackRoutes.map(({ name }) => name)).toEqual([
      'ProfileHome',
      'Settings',
    ]);
    expect(global.__profileStackRoutes[0]).toMatchObject({
      component: ProfileScreen,
      options: { headerShown: false },
    });
    expect(global.__profileStackRoutes[1]).toMatchObject({
      options: { title: 'Settings', headerShown: true },
    });

    const settingsElement = global.__profileStackRoutes[1].children({
      navigation: { navigate: jest.fn() },
    });
    expect(settingsElement.type).toBe(SettingsScreen);
    expect(settingsElement.props.showHeader).toBe(false);
  });
});
