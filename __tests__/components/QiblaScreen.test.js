import React from 'react';
import { Animated, Dimensions, StyleSheet, Vibration } from 'react-native';
import { render, waitFor, act, fireEvent, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import QiblaScreen from '../../src/screens/QiblaScreen';
import { MosqueContext } from '../../src/context/MosqueContext';
import { ThemeProvider } from '../../src/context/ThemeContext';

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    SafeAreaConsumer: ({ children }) => children(inset),
    SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children),
    useSafeAreaInsets: () => inset,
  };
});

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, colors, start, end, testID, style }) =>
      React.createElement(
        View,
        {
          testID,
          style,
          accessibilityValue: { text: JSON.stringify({ colors, start, end }) },
        },
        children
      ),
  };
});

jest.mock('@rnmapbox/maps', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockComp = ({ children, ...props }) => React.createElement(View, props, children);
  return {
    __esModule: true,
    default: {
      MapView: MockComp,
      Camera: MockComp,
      ShapeSource: MockComp,
      LineLayer: MockComp,
      FillLayer: MockComp,
      MarkerView: MockComp,
      StyleURL: { Street: 'mapbox://streets', Light: 'mapbox://light', Dark: 'mapbox://dark' },
    },
  };
});

let headingCallback = null;
const mockRemove = jest.fn();

jest.mock('expo-location', () => ({
  watchHeadingAsync: jest.fn(async (cb) => {
    headingCallback = cb;
    return { remove: mockRemove };
  }),
}));

const renderQibla = (mode = 'light', overrides = {}) => {
  AsyncStorage.getItem.mockResolvedValue(mode);
  const navigation = { canGoBack: jest.fn(() => true), goBack: jest.fn() };
  const mosqueContextValue = {
    userLocation: { coords: { latitude: 51.5074, longitude: -0.1278 } },
    userLocationName: 'Southend-on-Sea',
    ...overrides,
  };

  return render(
    <ThemeProvider>
      <MosqueContext.Provider value={mosqueContextValue}>
        <QiblaScreen navigation={navigation} />
      </MosqueContext.Provider>
    </ThemeProvider>
  );
};

describe('QiblaScreen (MA-3 & MA-36)', () => {
  let vibrateSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    headingCallback = null;
    vibrateSpy = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  });

  afterEach(() => {
    vibrateSpy.mockRestore();
  });

  it('renders clean header without · Your Location or header bearing pill, unified bottom card with direction cue, and minimal accuracy copy', async () => {
    const { getByTestId, queryByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-bottom-card')).toBeTruthy();
    });

    expect(getByTestId('qibla-header-title').props.children).toBe('Qibla');
    expect(getByTestId('qibla-location-name').props.children).toBe('Southend-on-Sea');
    expect(queryByText(/· Your Location/i)).toBeNull();
    expect(queryByTestId('qibla-bearing-pill')).toBeNull();

    // Direction cue lives cleanly inside the Unified Bottom Card (zero top floating pill clutter)
    const bottomCard = getByTestId('qibla-bottom-card');
    expect(within(bottomCard).getByTestId('qibla-cue-pill')).toBeTruthy();
    expect(within(bottomCard).getByTestId('qibla-cue-pill-text').props.children).toBe('Hold phone flat');

    // Bearing shown ONCE in the unified bottom card
    expect(getByTestId('qibla-bearing-value').props.children).toBe('119° SE');
    expect(getByTestId('qibla-distance-text')).toBeTruthy();
    expect(getByTestId('hold-flat-illustration')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Checking…');
    expect(getByTestId('qibla-calibrate-btn')).toBeTruthy();
    expect(getByTestId('qibla-mode-compass')).toBeTruthy();
    expect(getByTestId('qibla-mode-map')).toBeTruthy();

    // Neutral default botanical sage gradient while heading is null
    const neutralGradient = JSON.parse(getByTestId('qibla-compass-gradient').props.accessibilityValue.text);
    expect(neutralGradient.colors).toEqual(['#D9F1DF', '#CBEAD4', '#B9E1C4']);

    // No vibe-coded fluff or stubbed tabs
    expect(queryByText('AR')).toBeNull();
    expect(queryByText(/Compass Accuracy:/i)).toBeNull();
    expect(queryByText(/Steady & calibrated/i)).toBeNull();
    expect(queryByText(/Aligned with Qibla/i)).toBeNull();
  });

  it('falls back to Your Location only when userLocationName is empty or null', async () => {
    const { getByTestId } = renderQibla('light', { userLocationName: '' });

    await waitFor(() => {
      expect(getByTestId('qibla-location-name')).toBeTruthy();
    });

    expect(getByTestId('qibla-location-name').props.children).toBe('Your Location');
  });

  it('transitions 3-state alignment feedback cleanly from Red (off) -> Amber (close, <=20°) -> Emerald Green (aligned) across both Compass and Map', async () => {
    const { getByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    // 1. OFF (>20° away from ~119°): Red wash, red needle, red cue badge
    await act(async () => {
      headingCallback({ trueHeading: 60, magHeading: 60, accuracy: 3 });
    });

    const offGradient = JSON.parse(getByTestId('qibla-compass-gradient').props.accessibilityValue.text);
    expect(offGradient.colors).toEqual(['#FCE8E8', '#F8D5D5', '#F2C1C1']);
    expect(StyleSheet.flatten(getByTestId('qibla-needle-tip').props.style).borderBottomColor).toBe('#DC2626');
    expect(StyleSheet.flatten(getByTestId('qibla-cue-pill').props.style).backgroundColor).toBe('#DC2626');
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Slowly turn right →');
    expect(vibrateSpy).not.toHaveBeenCalled();

    // Verify Map mode also shows Crimson Red facing line + red ambient border glow
    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#DC2626');
    expect(StyleSheet.flatten(getByTestId('qibla-map-ambient-overlay').props.style).borderColor).toBe('rgba(220,38,38,0.62)');

    // 2. CLOSE (<=20° away, e.g. heading 108° -> delta ~11°): Amber wash, amber line, amber cue badge
    fireEvent.press(getByTestId('qibla-mode-compass'));
    await act(async () => {
      headingCallback({ trueHeading: 108, magHeading: 108, accuracy: 3 });
    });

    const closeGradient = JSON.parse(getByTestId('qibla-compass-gradient').props.accessibilityValue.text);
    expect(closeGradient.colors).toEqual(['#FEF7E0', '#FDECC0', '#FBE09F']);
    expect(StyleSheet.flatten(getByTestId('qibla-needle-tip').props.style).borderBottomColor).toBe('#D97706');
    expect(StyleSheet.flatten(getByTestId('qibla-cue-pill').props.style).backgroundColor).toBe('#D97706');
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Almost there — turn right →');

    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#D97706');
    expect(StyleSheet.flatten(getByTestId('qibla-map-ambient-overlay').props.style).borderColor).toBe('rgba(217,119,6,0.62)');

    // 3. ALIGNED (<=3° away, single callback to 119°): Emerald wash, emerald line, emerald cue badge, single haptic pulse
    fireEvent.press(getByTestId('qibla-mode-compass'));
    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });

    const alignedGradient = JSON.parse(getByTestId('qibla-compass-gradient').props.accessibilityValue.text);
    expect(alignedGradient.colors).toEqual(['#D4F3DD', '#BEEAC9', '#A3DFB3']);
    expect(StyleSheet.flatten(getByTestId('qibla-needle-tip').props.style).borderBottomColor).toBe('#0E8953');
    expect(StyleSheet.flatten(getByTestId('qibla-cue-pill').props.style).backgroundColor).toBe('#0E8953');
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
    expect(queryByText(/Aligned with Qibla/i)).toBeNull();
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // Staying aligned should not spam haptics
    await act(async () => {
      headingCallback({ trueHeading: 120, magHeading: 120, accuracy: 3 });
    });
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // Map mode snaps facing line & ambient overlay to Emerald and hides unaligned heading marker
    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#16A34A');
    expect(StyleSheet.flatten(getByTestId('qibla-map-ambient-overlay').props.style).borderColor).toBe('rgba(22,163,74,0.75)');
    expect(queryByText('Your heading')).toBeNull();
  });

  it('shows turn right / turn left cues, minimal accuracy statuses, and Calibration Modal with larger diagrams', async () => {
    const { getByTestId, getByText } = renderQibla('dark');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 80, magHeading: 80, accuracy: 1 });
    });

    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Slowly turn right →');
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Low Accuracy');

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByTestId('qibla-calibration-modal')).toBeTruthy();
    expect(getByTestId('figure-eight-illustration')).toBeTruthy();
    expect(getByTestId('hold-flat-illustration-modal')).toBeTruthy();
    expect(getByText('Fix Compass Accuracy')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-badge-text').props.children).toBe('Low Accuracy');

    await act(async () => {
      headingCallback({ trueHeading: 160, magHeading: 160, accuracy: 3 });
    });

    expect(getByTestId('qibla-accuracy-badge-text').props.children).toBe('High Accuracy');
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('High Accuracy');

    fireEvent.press(getByTestId('qibla-calibration-done-btn'));
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Slowly turn left ←');
  });

  it('renders Map as a 100% peer standalone screen with Street style, red unaligned facing line, zero legend key, and identical unified bottom card', async () => {
    const { getByTestId, queryByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 70, magHeading: 70, accuracy: 3 });
    });

    fireEvent.press(getByTestId('qibla-mode-map'));

    // Identical header title ("Qibla", never "Qibla Map")
    expect(getByTestId('qibla-header-title').props.children).toBe('Qibla');
    expect(queryByText('Qibla Map')).toBeNull();
    expect(getByTestId('qibla-location-name').props.children).toBe('Southend-on-Sea');

    // Full-bleed Street Mapbox view with logo/attribution enabled
    expect(getByTestId('qibla-map-container')).toBeTruthy();
    const mapView = getByTestId('qibla-mapbox-view');
    expect(mapView.props.styleURL).toBe('mapbox://streets');
    expect(mapView.props.logoEnabled).toBe(true);
    expect(mapView.props.attributionEnabled).toBe(true);

    // Red facing line when unaligned + self-explanatory heading marker, zero clunky legend key
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#DC2626');
    expect(getByTestId('qibla-facing-marker')).toBeTruthy();
    expect(queryByTestId('qibla-map-card')).toBeNull();
    expect(queryByText('Facing')).toBeNull();

    // Identical unified bottom card on Map (cue badge + bearing + distance + hold-flat-illustration + accuracy + Calibrate)
    const bottomCard = getByTestId('qibla-bottom-card');
    expect(within(bottomCard).getByTestId('qibla-cue-pill-text').props.children).toBe('Slowly turn right →');
    expect(getByTestId('qibla-bearing-value').props.children).toBe('119° SE');
    expect(getByTestId('qibla-distance-text')).toBeTruthy();
    expect(getByTestId('hold-flat-illustration')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('High Accuracy');
    expect(getByTestId('qibla-calibrate-btn')).toBeTruthy();

    // Switch back to Compass via shared switcher
    fireEvent.press(getByTestId('qibla-mode-compass'));
    expect(getByTestId('qibla-compass-needle')).toBeTruthy();
  });

  it('uses dark 3-state facing line colors (#F87171 -> #F59E0B -> #55BF83) in dark mode on Map', async () => {
    const { getByTestId } = renderQibla('dark');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 70, magHeading: 70, accuracy: 3 });
    });

    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-mapbox-view').props.styleURL).toBe('mapbox://dark');
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#F87171');

    // Close (within 20°, heading 130° -> delta ~-11°)
    await act(async () => {
      headingCallback({ trueHeading: 130, magHeading: 130, accuracy: 3 });
    });
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#F59E0B');
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Almost there — turn left ←');

    // Aligned (single callback to 119°)
    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#55BF83');
  });

  it('does not trigger alignment haptics when screen is blurred', async () => {
    const listeners = {};
    const navigation = {
      canGoBack: jest.fn(() => true),
      goBack: jest.fn(),
      isFocused: jest.fn(() => true),
      addListener: jest.fn((event, cb) => {
        listeners[event] = cb;
        return jest.fn();
      }),
    };

    AsyncStorage.getItem.mockResolvedValue('light');
    render(
      <ThemeProvider>
        <MosqueContext.Provider
          value={{
            userLocation: { coords: { latitude: 51.5074, longitude: -0.1278 } },
            userLocationName: 'London',
          }}
        >
          <QiblaScreen navigation={navigation} />
        </MosqueContext.Provider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      listeners.blur?.();
    });

    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });

    expect(vibrateSpy).not.toHaveBeenCalled();
  });

  it('shows Checking… in modal when accuracy is not yet available', async () => {
    const { getByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-calibrate-btn')).toBeTruthy();
    });

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByTestId('qibla-accuracy-badge-text').props.children).toBe('Checking…');
    expect(queryByText('High Accuracy')).toBeNull();
  });

  it('shows graceful fallback banner and Compass Unavailable when compass sensor is unavailable', async () => {
    Location.watchHeadingAsync.mockRejectedValueOnce(new Error('Sensor unavailable'));

    const { getByTestId } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-sensor-fallback')).toBeTruthy();
    });

    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Face 119° SE manually');
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Compass Unavailable');

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByTestId('qibla-accuracy-badge-text').props.children).toBe('Compass Unavailable');
  });

  it('shows Got It, Back to Map, closes modal, and stays in Map mode when closing calibration opened from Map tab', async () => {
    const { getByTestId, getByText, queryByTestId } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-mode-map')).toBeTruthy();
    });

    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-map-container')).toBeTruthy();

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByTestId('qibla-calibration-modal')).toBeTruthy();
    expect(getByText('Got It, Back to Map')).toBeTruthy();

    fireEvent.press(getByTestId('qibla-calibration-done-btn'));
    expect(queryByTestId('qibla-calibration-modal')).toBeNull();
    expect(getByTestId('qibla-map-container')).toBeTruthy();
  });

  it('scales the compass dial and uses a scrollable layout on short screens while keeping Map mode non-scrollable', async () => {
    const dimSpy = jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 1 });

    try {
      const { getByTestId, queryByTestId } = renderQibla('light');

      await waitFor(() => {
        expect(getByTestId('qibla-compass-scroll')).toBeTruthy();
      });

      const stageStyle = StyleSheet.flatten(getByTestId('qibla-compass-stage').props.style);
      expect(stageStyle.height).toBeLessThan(256);
      expect(stageStyle.height).toBeGreaterThanOrEqual(180);

      fireEvent.press(getByTestId('qibla-mode-map'));
      expect(queryByTestId('qibla-compass-scroll')).toBeNull();
      expect(getByTestId('qibla-map-container')).toBeTruthy();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('reflects an intermediate 20° heading change immediately without requiring repeated callbacks', async () => {
    const { getByTestId } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    // Initial reading 20° away from ~119° Qibla
    await act(async () => {
      headingCallback({ trueHeading: 99, magHeading: 99, accuracy: 3 });
    });
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Almost there — turn right →');

    // Single 20° turn to 119° and then phone stops moving (no further callbacks)
    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
  });

  it('debounces alignment haptics when separate heading callbacks repeatedly oscillate across the 3° boundary', async () => {
    let nowMs = 10000;
    const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => nowMs);

    try {
      const { getByTestId } = renderQibla('light');

      await waitFor(() => {
        expect(headingCallback).not.toBeNull();
      });

      // Alternate across the 3° alignment boundary around ~119° with single callbacks within cooldown window
      const alternatingReadings = [119, 114, 119, 114, 119, 114, 119];
      for (const deg of alternatingReadings) {
        nowMs += 100;
        await act(async () => {
          headingCallback({ trueHeading: deg, magHeading: deg, accuracy: 3 });
        });
        if (deg === 119) {
          expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
        } else {
          expect(getByTestId('qibla-cue-pill-text').props.children).not.toBe('You are facing Makkah ✓');
        }
      }

      // Despite 4 genuine unaligned -> aligned entries within 700ms, cooldown limits to 1 pulse
      expect(vibrateSpy).toHaveBeenCalledTimes(1);

      // Once cooldown elapses, leaving and re-entering alignment fires a fresh pulse
      await act(async () => {
        headingCallback({ trueHeading: 90, magHeading: 90, accuracy: 3 });
      });
      expect(getByTestId('qibla-cue-pill-text').props.children).not.toBe('You are facing Makkah ✓');

      nowMs += 1600;
      await act(async () => {
        headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
      });
      expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');

      expect(vibrateSpy).toHaveBeenCalledTimes(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('clears stale facing line, marker, and aligned styling when heading sensor drops mid-session', async () => {
    const { getByTestId, queryByTestId } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    // Establish a valid heading on Map first
    fireEvent.press(getByTestId('qibla-mode-map'));
    await act(async () => {
      headingCallback({ trueHeading: 70, magHeading: 70, accuracy: 3 });
    });
    expect(getByTestId('qibla-facing-line')).toBeTruthy();
    expect(getByTestId('qibla-facing-marker')).toBeTruthy();

    // Sensor suddenly drops (both trueHeading and magHeading = -1)
    await act(async () => {
      headingCallback({ trueHeading: -1, magHeading: -1, accuracy: 0 });
    });

    expect(getByTestId('qibla-sensor-fallback')).toBeTruthy();
    expect(queryByTestId('qibla-facing-line')).toBeNull();
    expect(queryByTestId('qibla-facing-marker')).toBeNull();
    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Face 119° SE manually');
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Compass Unavailable');
    // Manual bearing and Mapbox route stay available
    expect(getByTestId('qibla-bearing-value').props.children).toBe('119° SE');
    expect(getByTestId('qibla-mapbox-view')).toBeTruthy();
  });

  it('does not confirm alignment or vibrate when heading is within 3° but accuracy is low, then confirms once calibrated', async () => {
    const { getByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    // Heading 119° with Low Accuracy (accuracy: 1) must NOT confirm alignment
    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 1 });
    });

    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Calibrate compass to confirm');
    expect(queryByText('You are facing Makkah ✓')).toBeNull();
    expect(StyleSheet.flatten(getByTestId('qibla-cue-pill').props.style).backgroundColor).toBe('#D97706');
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Low Accuracy');
    expect(vibrateSpy).not.toHaveBeenCalled();

    // Map mode also stays Amber and retains Your heading marker while low-accuracy
    fireEvent.press(getByTestId('qibla-mode-map'));
    expect(getByTestId('qibla-facing-line').props.style.lineColor).toBe('#D97706');
    expect(getByTestId('qibla-facing-marker')).toBeTruthy();

    // Once compass calibrates to High Accuracy at 119°, alignment confirms and vibrates once
    fireEvent.press(getByTestId('qibla-mode-compass'));
    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });

    expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
    expect(StyleSheet.flatten(getByTestId('qibla-cue-pill').props.style).backgroundColor).toBe('#0E8953');
    expect(vibrateSpy).toHaveBeenCalledTimes(1);
  });

  it('hides the Compass needle when heading is unavailable, resets rose North-up on sensor loss, and restores on recovery', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing').mockImplementation((value, config) => ({
      start: (cb) => {
        value.setValue(config.toValue);
        cb?.({ finished: true });
      },
      stop: jest.fn(),
      reset: jest.fn(),
    }));

    const getRoseRotate = (getByTestId) => {
      const flat = StyleSheet.flatten(getByTestId('qibla-compass-rose').props.style);
      const rotateEntry = flat?.transform?.find((entry) => entry.rotate !== undefined);
      return rotateEntry?.rotate;
    };

    try {
      const { getByTestId, queryByTestId } = renderQibla('light');

      await waitFor(() => {
        expect(headingCallback).not.toBeNull();
      });

      // Before any heading arrives, needle is hidden and rose is North-up (0deg)
      expect(queryByTestId('qibla-compass-needle')).toBeNull();
      expect(getRoseRotate(getByTestId)).toBe('0deg');

      // Valid heading arrives -> needle appears and rose rotates by -85deg
      await act(async () => {
        headingCallback({ trueHeading: 85, magHeading: 85, accuracy: 3 });
      });
      expect(getByTestId('qibla-compass-needle')).toBeTruthy();
      expect(getRoseRotate(getByTestId)).toBe('-85deg');

      // Sensor drops mid-session -> needle hides, rose resets North-up (0deg), banner shows manual fallback
      await act(async () => {
        headingCallback({ trueHeading: -1, magHeading: -1, accuracy: 0 });
      });
      expect(queryByTestId('qibla-compass-needle')).toBeNull();
      expect(getRoseRotate(getByTestId)).toBe('0deg');
      expect(getByTestId('qibla-sensor-fallback')).toBeTruthy();
      expect(getByTestId('qibla-cue-pill-text').props.children).toBe('Face 119° SE manually');

      // Sensor recovers -> needle reappears, rose rotates to -119deg, banner clears
      await act(async () => {
        headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
      });
      expect(queryByTestId('qibla-sensor-fallback')).toBeNull();
      expect(getByTestId('qibla-compass-needle')).toBeTruthy();
      expect(getRoseRotate(getByTestId)).toBe('-119deg');
      expect(getByTestId('qibla-cue-pill-text').props.children).toBe('You are facing Makkah ✓');
    } finally {
      timingSpy.mockRestore();
    }
  });

  it('cleans up heading subscription on unmount', async () => {
    const { unmount } = renderQibla('light');

    await waitFor(() => {
      expect(Location.watchHeadingAsync).toHaveBeenCalledTimes(1);
    });

    unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});
