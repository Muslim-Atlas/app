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

  it('renders header, daily total, orientation toggle, target pill, dhikr presets, bead track, counter ring, materials, and controls', async () => {
    const { getByText, getByTestId } = renderScreen();

    await waitFor(() => {
      expect(getByText('Tasbih')).toBeTruthy();
    });

    expect(getByTestId('tasbih-daily-total')).toBeTruthy();
    expect(getByTestId('tasbih-orientation-toggle')).toBeTruthy();
    expect(getByTestId('tasbih-target-pill')).toBeTruthy();
    expect(getByText('Target: 33')).toBeTruthy();
    expect(getByTestId('tasbih-dhikr-row')).toBeTruthy();
    expect(getByTestId('tasbih-dhikr-subhanallah')).toBeTruthy();
    expect(getByTestId('tasbih-bead-arc')).toBeTruthy();
    expect(getByTestId('tasbih-count').props.children).toBe(0);
    expect(getByTestId('tasbih-material-emerald-jade')).toBeTruthy();
    expect(getByTestId('tasbih-material-olive-wood')).toBeTruthy();
    expect(getByTestId('tasbih-material-mother-of-pearl')).toBeTruthy();
    expect(getByTestId('tasbih-material-matte-obsidian')).toBeTruthy();
    expect(getByTestId('tasbih-pocket-toggle')).toBeTruthy();
    expect(getByTestId('tasbih-reset-button')).toBeTruthy();
  });

  it('increments count and daily total when tapping counter ring or bead track', async () => {
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-tap-area'));
    fireEvent.press(getByTestId('tasbih-bead-swipe-area'));

    await waitFor(() => {
      expect(getByTestId('tasbih-count').props.children).toBe(2);
      expect(getByTestId('tasbih-daily-total').props.children.join('')).toBe('Today: 2');
    });
  });

  it('toggles between Horizontal and Vertical tasbih orientations', async () => {
    const { getByTestId, queryByTestId, getByText } = renderScreen();

    expect(getByText('↔ Horizontal')).toBeTruthy();
    expect(queryByTestId('tasbih-vertical-stage')).toBeNull();

    fireEvent.press(getByTestId('tasbih-orientation-toggle'));

    await waitFor(() => {
      expect(getByText('↕ Vertical')).toBeTruthy();
      expect(getByTestId('tasbih-vertical-stage')).toBeTruthy();
    });
  });

  it('cycles target through 33, 99, and infinite (∞)', async () => {
    const { getByTestId, getByText } = renderScreen();

    fireEvent.press(getByTestId('tasbih-target-pill'));
    await waitFor(() => expect(getByText('Target: 99')).toBeTruthy());

    fireEvent.press(getByTestId('tasbih-target-pill'));
    await waitFor(() => expect(getByText('Target: ∞')).toBeTruthy());

    fireEvent.press(getByTestId('tasbih-target-pill'));
    await waitFor(() => expect(getByText('Target: 33')).toBeTruthy());
  });

  it('switches dhikr presets and material themes', async () => {
    const { getByTestId, getByText } = renderScreen();

    fireEvent.press(getByTestId('tasbih-dhikr-la-ilaha-illallah'));
    await waitFor(() => {
      expect(getByText('Target: 99')).toBeTruthy();
      expect(getByTestId('tasbih-dhikr-la-ilaha-illallah').props.accessibilityState.selected).toBe(true);
    });

    const olivePill = getByTestId('tasbih-material-olive-wood');
    fireEvent.press(olivePill);

    await waitFor(() => {
      expect(getByTestId('tasbih-material-olive-wood').props.accessibilityState.selected).toBe(true);
    });
  });

  it('toggles OLED Pocket Mode on and off', async () => {
    const { getByTestId, queryByTestId, getByText } = renderScreen();

    fireEvent.press(getByTestId('tasbih-pocket-toggle'));

    await waitFor(() => {
      expect(getByText('Exit Pocket Mode')).toBeTruthy();
      expect(queryByTestId('tasbih-bead-arc')).toBeNull();
    });

    fireEvent.press(getByTestId('tasbih-pocket-toggle'));

    await waitFor(() => {
      expect(getByText('OLED Pocket Mode')).toBeTruthy();
      expect(getByTestId('tasbih-bead-arc')).toBeTruthy();
    });
  });

  it('prompts confirmation before resetting non-zero count', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { getByTestId } = renderScreen();

    fireEvent.press(getByTestId('tasbih-tap-area'));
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
    });

    alertSpy.mockRestore();
  });

  it('uses expected light theme token values without error', () => {
    expect(lightTheme.brandEmerald).toBe('#0E8953');
  });
});
