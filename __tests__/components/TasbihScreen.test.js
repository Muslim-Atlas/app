import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import TasbihScreen from '../../src/screens/TasbihScreen';
import { TasbihProvider } from '../../src/context/TasbihContext';
import { lightTheme } from '../../src/context/ThemeContext';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, style, ...props }) => (
      <View style={style} {...props}>
        {children}
      </View>
    ),
  };
});

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style, ...props }) => (
      <View style={style} {...props}>
        {children}
      </View>
    ),
  };
});

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name, ...props }) => <Text {...props}>{name}</Text>,
  };
});

jest.mock('../../src/context/ThemeContext', () => {
  const actual = jest.requireActual('../../src/context/ThemeContext');
  return {
    ...actual,
    useTheme: () => ({ theme: actual.lightTheme, activeMode: 'light' }),
  };
});

const renderScreen = () =>
  render(
    <TasbihProvider>
      <TasbihScreen />
    </TasbihProvider>
  );

describe('TasbihScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the 1:1 Stitch 3D Tasbih layout without giant circle or pocket mode controls', async () => {
    const { getByText, getByTestId, queryByTestId } = renderScreen();

    await waitFor(() => {
      expect(getByText('3D Tasbih')).toBeTruthy();
    });

    expect(getByText('Tactile Dhikr')).toBeTruthy();
    expect(getByTestId('tasbih-orientation-toggle')).toBeTruthy();
    expect(getByText('Horizontal')).toBeTruthy();
    expect(getByTestId('tasbih-voice-toggle')).toBeTruthy();
    expect(getByText('Voice')).toBeTruthy();
    expect(getByText('سُبْحَانَ اللَّهِ')).toBeTruthy();
    expect(getByText('Listening for "SubhanAllah"')).toBeTruthy();
    expect(getByTestId('tasbih-count').props.children).toBe(0);
    expect(getByTestId('tasbih-target-readout').props.children.join('')).toBe('/ 33');

    // Hero 3D curved strand with center bead count and caption
    expect(getByTestId('tasbih-bead-arc')).toBeTruthy();
    expect(getByTestId('tasbih-center-bead-count').props.children).toBe(0);
    expect(getByText('Swipe across or tap bead • Momentum enabled')).toBeTruthy();

    // 5-column Real-World Material Picker & Reset
    expect(getByText('Real-World Material')).toBeTruthy();
    expect(getByTestId('tasbih-reset-button')).toBeTruthy();
    expect(getByTestId('tasbih-material-olive').props.accessibilityState.selected).toBe(true);
    expect(getByTestId('tasbih-material-amber')).toBeTruthy();
    expect(getByTestId('tasbih-material-obsidian')).toBeTruthy();
    expect(getByTestId('tasbih-material-pearl')).toBeTruthy();
    expect(getByTestId('tasbih-material-lapis')).toBeTruthy();

    // Removed legacy controls
    expect(queryByTestId('tasbih-tap-area')).toBeNull();
    expect(queryByTestId('tasbih-pocket-toggle')).toBeNull();
  });

  it('increments both header count and center bead count when tapping the 3D bead strand', async () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-bead-swipe-area'));
    fireEvent.press(getByTestId('tasbih-bead-swipe-area'));

    await waitFor(() => {
      expect(getByTestId('tasbih-count').props.children).toBe(2);
      expect(getByTestId('tasbih-center-bead-count').props.children).toBe(2);
    });
  });

  it('toggles between Horizontal and Vertical tasbih orientations', async () => {
    const { getByTestId, queryByTestId, getByText } = renderScreen();

    expect(getByText('Horizontal')).toBeTruthy();
    expect(queryByTestId('tasbih-vertical-stage')).toBeNull();

    fireEvent.press(getByTestId('tasbih-orientation-toggle'));

    await waitFor(() => {
      expect(getByText('Vertical')).toBeTruthy();
      expect(getByTestId('tasbih-vertical-stage')).toBeTruthy();
      expect(getByText('Swipe up or tap bead • Momentum enabled')).toBeTruthy();
    });
  });

  it('toggles Voice Mode pill and updates the status pill copy', async () => {
    const { getByTestId, getByText } = renderScreen();

    expect(getByText('Listening for "SubhanAllah"')).toBeTruthy();

    fireEvent.press(getByTestId('tasbih-voice-toggle'));

    await waitFor(() => {
      expect(getByText('SubhanAllah · Tap to change')).toBeTruthy();
      expect(getByTestId('tasbih-voice-toggle').props.accessibilityState.selected).toBe(false);
    });

    fireEvent.press(getByTestId('tasbih-voice-toggle'));

    await waitFor(() => {
      expect(getByText('Listening for "SubhanAllah"')).toBeTruthy();
      expect(getByTestId('tasbih-voice-toggle').props.accessibilityState.selected).toBe(true);
    });
  });

  it('opens the Select Dhikr bottom sheet modal and updates active dhikr & target count', async () => {
    const { getByTestId, getByText, queryByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-dhikr-trigger'));

    await waitFor(() => {
      expect(getByTestId('tasbih-dhikr-modal')).toBeTruthy();
      expect(getByText('Select Dhikr')).toBeTruthy();
      expect(getByText('Choose phrase & target count')).toBeTruthy();
      expect(getByText('Target · 34 beads')).toBeTruthy();
      expect(getByText('Target · 100 beads')).toBeTruthy();
      expect(getByText('Target · 99 beads')).toBeTruthy();
    });

    fireEvent.press(getByTestId('tasbih-dhikr-option-allahu-akbar'));

    await waitFor(() => {
      expect(queryByTestId('tasbih-dhikr-modal')).toBeNull();
      expect(getByTestId('tasbih-arabic-phrase').props.children).toBe('اللَّهُ أَكْبَرُ');
      expect(getByTestId('tasbih-target-readout').props.children.join('')).toBe('/ 34');
      expect(getByText('Listening for "Allahu Akbar"')).toBeTruthy();
    });

    // Re-open via status pill and dismiss with close button
    fireEvent.press(getByTestId('tasbih-status-pill'));
    await waitFor(() => expect(getByTestId('tasbih-dhikr-modal')).toBeTruthy());

    fireEvent.press(getByTestId('tasbih-dhikr-close'));
    await waitFor(() => expect(queryByTestId('tasbih-dhikr-modal')).toBeNull());
  });

  it('switches among all 5 real-world materials', async () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-material-amber'));
    await waitFor(() => {
      expect(getByTestId('tasbih-material-amber').props.accessibilityState.selected).toBe(true);
      expect(getByTestId('tasbih-material-olive').props.accessibilityState.selected).toBe(false);
    });

    fireEvent.press(getByTestId('tasbih-material-lapis'));
    await waitFor(() => {
      expect(getByTestId('tasbih-material-lapis').props.accessibilityState.selected).toBe(true);
    });
  });

  it('prompts confirmation before resetting non-zero count', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-bead-swipe-area'));
    await waitFor(() => {
      expect(getByTestId('tasbih-count').props.children).toBe(1);
    });

    fireEvent.press(getByTestId('tasbih-reset-button'));

    expect(alertSpy).toHaveBeenCalledWith(
      'Reset Tasbih?',
      'This will reset your current count (1) back to 0.',
      expect.any(Array)
    );

    const buttons = alertSpy.mock.calls[0][2];
    const resetAction = buttons.find((b) => b.text === 'Reset');
    act(() => {
      resetAction.onPress();
    });

    await waitFor(() => {
      expect(getByTestId('tasbih-count').props.children).toBe(0);
      expect(getByTestId('tasbih-center-bead-count').props.children).toBe(0);
    });

    alertSpy.mockRestore();
  });

  it('uses expected light theme token values without error', () => {
    expect(lightTheme.brandEmerald).toBe('#0E8953');
  });
});
