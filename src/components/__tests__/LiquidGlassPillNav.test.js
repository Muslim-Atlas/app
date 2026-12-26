/* global jest, describe, it, expect, beforeEach */
import React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import LiquidGlassPillNav from '../LiquidGlassPillNav';
import LiquidGlassSurface from '../LiquidGlassSurface';
import { darkTheme, lightTheme } from '../../context/ThemeContext';

const mockUseTheme = jest.fn(() => ({ theme: lightTheme }));

jest.mock('../../context/ThemeContext', () => ({
  lightTheme: {
    mode: 'light',
    background: '#f8fafc',
    card: '#ffffff',
    text: '#0f172a',
    subText: '#64748b',
    border: '#e2e8f0',
    primary: '#059669',
  },
  darkTheme: {
    mode: 'dark',
    background: '#0f172a',
    card: '#12261C',
    text: '#f8fafc',
    subText: '#94a3b8',
    border: '#334155',
    primary: '#10b981',
  },
  useTheme: () => mockUseTheme(),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 20, left: 0 }),
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

function buildNavProps(activeIndex = 0) {
  const routes = [
    { key: 'home-key', name: 'Home' },
    { key: 'map-key', name: 'Map' },
    { key: 'settings-key', name: 'Settings' },
    { key: 'qibla-key', name: 'Qibla' },
    { key: 'quran-key', name: 'Quran' },
    { key: 'tracker-key', name: 'Tracker' },
    { key: 'tasbih-key', name: 'Tasbih' },
  ];

  const descriptors = routes.reduce((acc, route) => {
    const isHidden = ['Qibla', 'Quran', 'Tracker', 'Tasbih'].includes(route.name);
    acc[route.key] = {
      options: isHidden ? { tabBarItemStyle: { display: 'none' } } : {},
    };
    return acc;
  }, {});

  const navigation = {
    emit: jest.fn(() => ({ defaultPrevented: false })),
    navigate: jest.fn(),
  };

  return {
    state: { routes, index: activeIndex },
    descriptors,
    navigation,
  };
}

describe('LiquidGlassPillNav', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTheme.mockReturnValue({ theme: lightTheme });
    jest
      .spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled')
      .mockResolvedValue(false);
    jest
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() });
  });

  it('renders only the 3 primary tabs and filters hidden routes', () => {
    const props = buildNavProps(0);
    const { getByTestId, queryByTestId } = render(<LiquidGlassPillNav {...props} />);

    expect(getByTestId('tab-home')).toBeTruthy();
    expect(getByTestId('tab-map')).toBeTruthy();
    expect(getByTestId('tab-settings')).toBeTruthy();
    expect(queryByTestId('tab-qibla')).toBeNull();
    expect(queryByTestId('tab-quran')).toBeNull();
    expect(queryByTestId('tab-tracker')).toBeNull();
    expect(queryByTestId('tab-tasbih')).toBeNull();
  });

  it('marks the active tab as selected and navigates when pressing another tab', () => {
    const props = buildNavProps(0);
    const { getByTestId } = render(<LiquidGlassPillNav {...props} />);

    expect(getByTestId('tab-home').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(getByTestId('tab-map').props.accessibilityState).toEqual({
      selected: false,
    });

    fireEvent.press(getByTestId('tab-map'));

    expect(props.navigation.emit).toHaveBeenCalledWith({
      type: 'tabPress',
      target: 'map-key',
      canPreventDefault: true,
    });
    expect(props.navigation.navigate).toHaveBeenCalledWith('Map');
  });

  it('does not navigate when pressing the already active tab', () => {
    const props = buildNavProps(1);
    const { getByTestId } = render(<LiquidGlassPillNav {...props} />);

    fireEvent.press(getByTestId('tab-map'));

    expect(props.navigation.emit).toHaveBeenCalledTimes(1);
    expect(props.navigation.navigate).not.toHaveBeenCalled();
  });

  it('renders dark mode tokens without crashing', () => {
    mockUseTheme.mockReturnValue({ theme: darkTheme });
    const props = buildNavProps(2);
    const { getByTestId } = render(<LiquidGlassPillNav {...props} />);

    expect(getByTestId('tab-settings').props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it('falls back to solid surface when Reduce Transparency is enabled', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled')
      .mockResolvedValue(true);

    const { getByTestId } = render(
      <LiquidGlassSurface testID="glass-test" />
    );

    await waitFor(() => {
      expect(getByTestId('glass-test-solid')).toBeTruthy();
    });
  });

  it('uses fallback surface on Android when native glass is unavailable', () => {
    const originalOS = Platform.OS;
    Platform.OS = 'android';
    try {
      const { getByTestId } = render(
        <LiquidGlassSurface testID="android-glass" />
      );
      expect(getByTestId('android-glass-blur-wrapper')).toBeTruthy();
    } finally {
      Platform.OS = originalOS;
    }
  });
});
