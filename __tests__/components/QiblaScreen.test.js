import React from 'react';
import { Vibration } from 'react-native';
import { render, waitFor, act, fireEvent } from '@testing-library/react-native';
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
    userLocationName: 'London',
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

  it('renders bearing pill, location subtitle, distance, live accuracy card, animated diagram, and NO stubbed AR tab or Needle drifting copy', async () => {
    const { getByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-bearing-pill')).toBeTruthy();
    });

    expect(getByTestId('qibla-bearing-pill').props.children).toBe('119° SE');
    expect(getByTestId('qibla-location-name').props.children).toBe('London · Your Location');
    expect(getByTestId('qibla-distance-text')).toBeTruthy();
    expect(getByTestId('qibla-mode-compass')).toBeTruthy();
    expect(getByTestId('qibla-mode-map')).toBeTruthy();
    expect(getByTestId('hold-flat-illustration')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Compass Accuracy: Checking…');
    expect(queryByText('AR')).toBeNull();
    expect(queryByText(/Needle drifting/i)).toBeNull();
    expect(queryByText(/GPS/i)).toBeNull();
  });

  it('shows aligned cue and triggers haptic lock once when entering alignment', async () => {
    const { getByTestId, getByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 90, magHeading: 90, accuracy: 3 });
    });
    expect(vibrateSpy).not.toHaveBeenCalled();

    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });

    expect(getByTestId('qibla-cue-pill')).toBeTruthy();
    expect(getByText('Aligned with Qibla ✓')).toBeTruthy();
    expect(getByTestId('qibla-bearing-pill').props.children).toBe('You are facing Makkah! ✓');
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // Staying aligned should not spam haptics
    await act(async () => {
      headingCallback({ trueHeading: 120, magHeading: 120, accuracy: 3 });
    });
    expect(vibrateSpy).toHaveBeenCalledTimes(1);
  });

  it('shows turn right / turn left cues and opens Calibration Modal with live accuracy status', async () => {
    const { getByTestId, getByText } = renderQibla('dark');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 90, magHeading: 90, accuracy: 1 });
    });

    expect(getByText('Slowly turn right →')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Compass Accuracy: Low');

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByTestId('qibla-calibration-modal')).toBeTruthy();
    expect(getByTestId('figure-eight-illustration')).toBeTruthy();
    expect(getByTestId('hold-flat-illustration-modal')).toBeTruthy();
    expect(getByText('Fix Compass Accuracy')).toBeTruthy();
    expect(getByText('Low Accuracy')).toBeTruthy();

    await act(async () => {
      headingCallback({ trueHeading: 150, magHeading: 150, accuracy: 3 });
    });

    expect(getByText('High Accuracy')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card-title').props.children).toBe('Compass Accuracy: High');

    fireEvent.press(getByTestId('qibla-calibration-done-btn'));
    expect(getByText('Slowly turn left ←')).toBeTruthy();
  });

  it('switches to Map mode (MA-36) with unified cue pill, accuracy card, blue facing line, and switches back', async () => {
    const { getByTestId, getByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 90, magHeading: 90, accuracy: 3 });
    });

    fireEvent.press(getByTestId('qibla-mode-map'));

    expect(getByTestId('qibla-map-container')).toBeTruthy();
    expect(getByText('Qibla Map')).toBeTruthy();
    expect(getByTestId('qibla-map-card')).toBeTruthy();
    expect(getByTestId('qibla-cue-pill')).toBeTruthy();
    expect(getByText('Slowly turn right →')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-card')).toBeTruthy();
    expect(getByTestId('qibla-facing-line')).toBeTruthy();

    const mapView = getByTestId('qibla-mapbox-view');
    expect(mapView.props.logoEnabled).toBe(true);
    expect(mapView.props.attributionEnabled).toBe(true);

    fireEvent.press(getByTestId('qibla-map-to-compass-btn'));
    expect(getByTestId('qibla-compass-needle')).toBeTruthy();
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

  it('shows Waiting for Compass and Sensor Unavailable accurately in calibration modal', async () => {
    const { getByTestId, getByText, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-calibrate-btn')).toBeTruthy();
    });

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByText('Waiting for Compass…')).toBeTruthy();
    expect(queryByText('High Accuracy')).toBeNull();
  });

  it('shows graceful fallback banner and Sensor Unavailable in modal when compass sensor is unavailable', async () => {
    Location.watchHeadingAsync.mockRejectedValueOnce(new Error('Sensor unavailable'));

    const { getByTestId, getByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-sensor-fallback')).toBeTruthy();
    });

    expect(getByText('Face 119° SE manually')).toBeTruthy();

    fireEvent.press(getByTestId('qibla-calibrate-btn'));
    expect(getByText('Sensor Unavailable')).toBeTruthy();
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

  it('cleans up heading subscription on unmount', async () => {
    const { unmount } = renderQibla('light');

    await waitFor(() => {
      expect(Location.watchHeadingAsync).toHaveBeenCalledTimes(1);
    });

    unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});
