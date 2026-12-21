import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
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

describe('QiblaScreen (MA-3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    headingCallback = null;
  });

  it('renders bearing pill, location name, and never uses the word GPS', async () => {
    const { getByTestId, queryByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-bearing-pill')).toBeTruthy();
    });

    expect(getByTestId('qibla-bearing-pill').props.children).toBe('119° SE');
    expect(getByTestId('qibla-location-name').props.children).toBe('London');
    expect(queryByText(/GPS/i)).toBeNull();
  });

  it('shows aligned cue when heading matches Qibla bearing within tolerance', async () => {
    const { getByTestId, getByText } = renderQibla('light');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 119, magHeading: 119, accuracy: 3 });
    });

    expect(getByTestId('qibla-cue-pill')).toBeTruthy();
    expect(getByText('Aligned with Qibla')).toBeTruthy();
    expect(getByTestId('qibla-accuracy-badge')).toBeTruthy();
    expect(getByText('High Accuracy')).toBeTruthy();
  });

  it('shows turn right / turn left cues and non-blocking calibration tip when accuracy <= 1', async () => {
    const { getByTestId, getByText } = renderQibla('dark');

    await waitFor(() => {
      expect(headingCallback).not.toBeNull();
    });

    await act(async () => {
      headingCallback({ trueHeading: 90, magHeading: 90, accuracy: 1 });
    });

    expect(getByText('Turn right 29°')).toBeTruthy();
    expect(getByTestId('qibla-calibration-tip')).toBeTruthy();

    await act(async () => {
      headingCallback({ trueHeading: 150, magHeading: 150, accuracy: 2 });
    });

    expect(getByText('Turn left 31°')).toBeTruthy();
  });

  it('shows graceful fallback banner when compass sensor is unavailable', async () => {
    Location.watchHeadingAsync.mockRejectedValueOnce(new Error('Sensor unavailable'));

    const { getByTestId, getByText } = renderQibla('light');

    await waitFor(() => {
      expect(getByTestId('qibla-sensor-fallback')).toBeTruthy();
    });

    expect(getByText('Face 119° SE manually')).toBeTruthy();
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
