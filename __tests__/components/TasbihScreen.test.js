import React from 'react';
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

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name, ...props }) => <Text {...props}>{name}</Text>,
    MaterialCommunityIcons: ({ name, ...props }) => <Text {...props}>{name}</Text>,
  };
});

jest.mock('../../src/context/ThemeContext', () => {
  const actual = jest.requireActual('../../src/context/ThemeContext');
  return {
    ...actual,
    useTheme: () => ({ theme: actual.lightTheme, activeMode: 'light' }),
  };
});

const renderScreen = (navigation) =>
  render(
    <TasbihProvider>
      <TasbihScreen navigation={navigation} />
    </TasbihProvider>
  );

/**
 * Simulate a PanResponder gesture on the tasbih bead arc.
 * Center bead in horizontal mode defaults around (195, 108).
 */
function simulateGesture(arc, { startX = 375, startY = 134, dx = 0, dy = 0, durationMs = 120 } = {}) {
  const t0 = 1000;
  const t1 = t0 + durationMs;
  const endX = startX + dx;
  const endY = startY + dy;

  const touchStart = {
    touchActive: true,
    startPageX: startX,
    startPageY: startY,
    startTimeStamp: t0,
    currentPageX: startX,
    currentPageY: startY,
    currentTimeStamp: t0,
    previousPageX: startX,
    previousPageY: startY,
    previousTimeStamp: t0,
  };

  const touchMove = {
    touchActive: true,
    startPageX: startX,
    startPageY: startY,
    startTimeStamp: t0,
    currentPageX: endX,
    currentPageY: endY,
    currentTimeStamp: t1,
    previousPageX: startX,
    previousPageY: startY,
    previousTimeStamp: t0,
  };

  const touchEnd = {
    ...touchMove,
    touchActive: false,
  };

  act(() => {
    arc.props.onResponderGrant({
      nativeEvent: {
        locationX: startX,
        locationY: startY,
        pageX: startX,
        pageY: startY,
        timestamp: t0,
        touches: [{ pageX: startX, pageY: startY, identifier: 1 }],
      },
      touchHistory: {
        touchBank: [null, touchStart],
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 1,
        mostRecentTimeStamp: t0,
      },
    });
    arc.props.onResponderMove({
      nativeEvent: {
        locationX: endX,
        locationY: endY,
        pageX: endX,
        pageY: endY,
        timestamp: t1,
        touches: [{ pageX: endX, pageY: endY, identifier: 1 }],
      },
      touchHistory: {
        touchBank: [null, touchMove],
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 1,
        mostRecentTimeStamp: t1,
      },
    });
    arc.props.onResponderRelease({
      nativeEvent: {
        locationX: endX,
        locationY: endY,
        pageX: endX,
        pageY: endY,
        timestamp: t1,
        touches: [],
      },
      touchHistory: {
        touchBank: [null, touchEnd],
        numberActiveTouches: 0,
        indexOfSingleActiveTouch: 1,
        mostRecentTimeStamp: t1,
      },
    });
  });
}

describe('TasbihScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the clean Tasbih layout with real bead sprites, no bead number, and swipe-only caption', async () => {
    const { getByText, getByTestId, queryByTestId, queryByText } = renderScreen();

    await waitFor(() => {
      expect(getByText('Tasbih')).toBeTruthy();
    });

    expect(queryByText('3D Tasbih')).toBeNull();
    expect(queryByText('Tactile Dhikr')).toBeNull();
    expect(getByTestId('tasbih-back-button')).toBeTruthy();
    expect(getByTestId('tasbih-haptics-toggle')).toBeTruthy();
    expect(getByTestId('tasbih-orientation-toggle')).toBeTruthy();
    expect(queryByTestId('tasbih-voice-toggle')).toBeNull();
    expect(getByText('سُبْحَانَ اللَّهِ')).toBeTruthy();
    expect(getByText('SubhanAllah · Tap to change')).toBeTruthy();
    expect(getByTestId('tasbih-count').props.children).toBe(0);
    expect(getByTestId('tasbih-target-readout').props.children.join('')).toBe('/ 33');

    // Hero edge-to-edge strand with NO count number stamped on the center bead
    expect(getByTestId('tasbih-bead-arc')).toBeTruthy();
    expect(queryByTestId('tasbih-center-bead-count')).toBeNull();
    expect(getByText('Swipe bead to count')).toBeTruthy();
    expect(getByTestId('tasbih-swipe-arrow')).toBeTruthy();
    expect(queryByText(/or tap bead/i)).toBeNull();

    // 5-column Bead Style Picker with real transparent bead sprites & Reset
    expect(getByText('Bead Style')).toBeTruthy();
    expect(queryByText('Real-World Material')).toBeNull();
    expect(getByTestId('tasbih-reset-button')).toBeTruthy();
    ['olive', 'amber', 'obsidian', 'pearl', 'lapis'].forEach((mat) => {
      expect(getByTestId(`tasbih-material-sprite-${mat}`)).toBeTruthy();
    });
    expect(getByTestId('tasbih-material-olive').props.accessibilityState.selected).toBe(true);

    // Removed legacy controls
    expect(queryByTestId('tasbih-tap-area')).toBeNull();
    expect(queryByTestId('tasbih-pocket-toggle')).toBeNull();
  });

  it('does NOT increment count on tap, and DOES increment on swipe (stopping at target limit)', async () => {
    const { getByTestId, getByText } = renderScreen();
    const arc = getByTestId('tasbih-bead-arc');

    // Set a small custom target of 1 to verify target limit behavior
    fireEvent.press(getByTestId('tasbih-target-trigger'));
    await waitFor(() => expect(getByTestId('tasbih-custom-target-input')).toBeTruthy());
    fireEvent.changeText(getByTestId('tasbih-custom-target-input'), '1');
    fireEvent.press(getByTestId('tasbih-custom-target-apply'));

    // Tap (dist <= TAP_SLOP) must NOT increment
    simulateGesture(arc, { dx: 2, dy: 1, durationMs: 80 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(0);

    // Swipe right past threshold MUST increment
    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);
    expect(getByText('Target reached · Tap Reset to start again')).toBeTruthy();

    // Swiping again at target limit must NOT exceed target
    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);
  });

  it('toggles between Horizontal and Vertical tasbih orientations, toggles haptics, and navigates back to Home', async () => {
    const mockNavigation = { canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() };
    const { getByTestId, queryByTestId, getByText } = renderScreen(mockNavigation);

    expect(queryByTestId('tasbih-vertical-stage')).toBeNull();
    expect(getByTestId('tasbih-haptics-toggle').props.accessibilityState.selected).toBe(true);

    fireEvent.press(getByTestId('tasbih-haptics-toggle'));
    await waitFor(() => {
      expect(getByTestId('tasbih-haptics-toggle').props.accessibilityState.selected).toBe(false);
    });

    fireEvent.press(getByTestId('tasbih-orientation-toggle'));

    await waitFor(() => {
      expect(getByTestId('tasbih-vertical-stage')).toBeTruthy();
      expect(getByText('Swipe bead to count')).toBeTruthy();
    });

    fireEvent.press(getByTestId('tasbih-back-button'));
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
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
      expect(getByText('Allahu Akbar · Tap to change')).toBeTruthy();
    });

    // Re-open via status pill and dismiss with close button
    fireEvent.press(getByTestId('tasbih-status-pill'));
    await waitFor(() => expect(getByTestId('tasbih-dhikr-modal')).toBeTruthy());

    fireEvent.press(getByTestId('tasbih-dhikr-close'));
    await waitFor(() => expect(queryByTestId('tasbih-dhikr-modal')).toBeNull());
  });

  it('supports setting a custom target count via the target readout and modal input', async () => {
    const { getByTestId, getByText } = renderScreen();

    fireEvent.press(getByTestId('tasbih-target-trigger'));
    await waitFor(() => expect(getByTestId('tasbih-custom-target-input')).toBeTruthy());
    expect(getByText('Custom Target')).toBeTruthy();

    fireEvent.changeText(getByTestId('tasbih-custom-target-input'), '12');
    fireEvent.press(getByTestId('tasbih-custom-target-apply'));

    await waitFor(() => {
      expect(getByTestId('tasbih-target-readout').props.children.join('')).toBe('/ 12');
    });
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

  it('opens custom reset modal before resetting non-zero count and supports cancel & confirm', async () => {
    const { getByTestId, getByText, queryByTestId } = renderScreen();

    simulateGesture(getByTestId('tasbih-bead-arc'), { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);

    fireEvent.press(getByTestId('tasbih-reset-button'));

    await waitFor(() => {
      expect(getByTestId('tasbih-reset-modal')).toBeTruthy();
      expect(getByText('Reset Tasbih?')).toBeTruthy();
      expect(getByText('Reset "SubhanAllah" count (1) back to 0?')).toBeTruthy();
    });

    // Cancel keeps count intact and closes modal
    fireEvent.press(getByTestId('tasbih-reset-cancel'));
    await waitFor(() => {
      expect(queryByTestId('tasbih-reset-modal')).toBeNull();
      expect(getByTestId('tasbih-count').props.children).toBe(1);
    });

    // Re-open and confirm resets count to 0
    fireEvent.press(getByTestId('tasbih-reset-button'));
    await waitFor(() => expect(getByTestId('tasbih-reset-modal')).toBeTruthy());
    fireEvent.press(getByTestId('tasbih-reset-confirm'));

    await waitFor(() => {
      expect(queryByTestId('tasbih-reset-modal')).toBeNull();
      expect(getByTestId('tasbih-count').props.children).toBe(0);
      expect(queryByTestId('tasbih-center-bead-count')).toBeNull();
    });
  });

  it('locks increment direction from the first swipe (left→right) and decrements opposite', async () => {
    const { getByTestId } = renderScreen();
    const arc = getByTestId('tasbih-bead-arc');

    // First swipe left→right locks +1 direction and increments to 1
    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);

    // Second swipe left→right increments to 2
    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(2);

    // Opposite swipe right→left decrements to 1
    simulateGesture(arc, { dx: -48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);
  });

  it('locks increment direction from the first swipe (right→left) and decrements opposite', async () => {
    const { getByTestId } = renderScreen();
    const arc = getByTestId('tasbih-bead-arc');

    // First swipe right→left locks -1 as the increment direction and increments to 1
    simulateGesture(arc, { dx: -48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);

    // Same direction (right→left) increments to 2
    simulateGesture(arc, { dx: -48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(2);

    // Opposite direction (left→right) decrements to 1
    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(getByTestId('tasbih-count').props.children).toBe(1);
  });

  it('shows the target-reached overlay with reset and close actions', async () => {
    const { getByTestId, getByText, queryByTestId } = renderScreen();
    const arc = getByTestId('tasbih-bead-arc');

    fireEvent.press(getByTestId('tasbih-target-trigger'));
    await waitFor(() => expect(getByTestId('tasbih-custom-target-input')).toBeTruthy());
    fireEvent.changeText(getByTestId('tasbih-custom-target-input'), '1');
    fireEvent.press(getByTestId('tasbih-custom-target-apply'));

    simulateGesture(arc, { dx: 48, dy: 0, durationMs: 120 });
    act(() => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByTestId('tasbih-complete-overlay')).toBeTruthy();
      expect(getByText('Target Reached!')).toBeTruthy();
      expect(getByText('1 / 1 SubhanAllah')).toBeTruthy();
    });

    // Close dismisses the overlay without resetting
    fireEvent.press(getByTestId('tasbih-complete-close'));
    await waitFor(() => {
      expect(queryByTestId('tasbih-complete-overlay')).toBeNull();
      expect(getByTestId('tasbih-count').props.children).toBe(1);
    });
  });

  it('uses expected light theme token values without error', () => {
    expect(lightTheme.brandEmerald).toBe('#0E8953');
  });
});
