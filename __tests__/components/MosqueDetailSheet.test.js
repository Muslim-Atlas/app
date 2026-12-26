import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import MosqueDetailSheet from '../../src/components/MosqueDetailSheet';
import { MosqueContext } from '../../src/context/MosqueContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import { PreferencesProvider } from '../../src/context/PreferencesContext';
import { AuthProvider } from '../../src/context/AuthContext';

jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View, ScrollView } = require('react-native');
  const BottomSheet = React.forwardRef(({ children }, _ref) =>
    React.createElement(View, { testID: 'mock-bottom-sheet' }, children)
  );
  BottomSheet.displayName = 'BottomSheet';
  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetScrollView: ({ children, ...props }) =>
      React.createElement(ScrollView, props, children),
  };
});

jest.mock('react-native-gesture-handler', () => {
  const { ScrollView } = require('react-native');
  return { ScrollView };
});

const SAMPLE_MOSQUE = {
  id: 'mosque-123',
  displayName: { text: 'East London Mosque' },
  formattedAddress: '82-92 Whitechapel Rd, London',
  rating: 4.8,
  userRatingCount: 1200,
  location: { latitude: 51.5177, longitude: -0.0655 },
  regularOpeningHours: {
    openNow: true,
    weekdayDescriptions: [
      'Monday: 5:00 AM – 10:00 PM',
      'Tuesday: 5:00 AM – 10:00 PM',
      'Wednesday: 5:00 AM – 10:00 PM',
      'Thursday: 5:00 AM – 10:00 PM',
      'Friday: 5:00 AM – 10:30 PM',
      'Saturday: 6:00 AM – 9:30 PM',
      'Sunday: 6:30 AM – 9:00 PM',
    ],
  },
};

describe('MosqueDetailSheet Opening Hours removal', () => {
  it('omits the standalone Opening Hours card while retaining the header Open Now badge', async () => {
    const fetchPlaceDeepData = jest.fn(async () => ({
      details: {
        regularOpeningHours: SAMPLE_MOSQUE.regularOpeningHours,
      },
      transit: [],
      food: [],
    }));

    const contextValue = {
      fetchPlaceDeepData,
      fetchPlaceFromFirebase: jest.fn(),
      getCrowdsourcedData: jest.fn(() => null),
      setSearchOrigin: jest.fn(),
      setSearchLocationName: jest.fn(),
      searchArea: jest.fn(),
      searchHalalFood: jest.fn(),
    };

    const { getByText, queryByText } = render(
      <AuthProvider>
        <ThemeProvider>
          <PreferencesProvider>
            <MosqueContext.Provider value={contextValue}>
              <MosqueDetailSheet
                mosque={SAMPLE_MOSQUE}
                userLocation={{ coords: { latitude: 51.517, longitude: -0.065 } }}
                mosques={[SAMPLE_MOSQUE]}
                activeCategory="mosque"
                onClose={jest.fn()}
              />
            </MosqueContext.Provider>
          </PreferencesProvider>
        </ThemeProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('East London Mosque')).toBeTruthy();
      expect(getByText('Open Now')).toBeTruthy();
    });

    expect(queryByText('Opening Hours')).toBeNull();
    expect(queryByText('View full weekly schedule')).toBeNull();
    expect(queryByText('Hide weekly schedule')).toBeNull();
    expect(queryByText('Pakistani')).toBeNull();
  });

  it('renders CuisineBadge prominently for food spots and not for mosques (MA-28)', async () => {
    const sampleFood = {
      ...SAMPLE_MOSQUE,
      id: 'food-123',
      displayName: { text: 'Tayyabs' },
      primaryTypeDisplayName: { text: 'Pakistani Restaurant' },
    };

    const contextValue = {
      fetchPlaceDeepData: jest.fn(async () => ({
        details: { regularOpeningHours: sampleFood.regularOpeningHours },
        transit: [],
        nearbyMosques: [],
      })),
      fetchPlaceFromFirebase: jest.fn(),
      getCrowdsourcedData: jest.fn(() => null),
      setSearchOrigin: jest.fn(),
      setSearchLocationName: jest.fn(),
      searchArea: jest.fn(),
      searchHalalFood: jest.fn(),
    };

    const { getByTestId, getByText } = render(
      <AuthProvider>
        <ThemeProvider>
          <PreferencesProvider>
            <MosqueContext.Provider value={contextValue}>
              <MosqueDetailSheet
                mosque={sampleFood}
                userLocation={{ coords: { latitude: 51.517, longitude: -0.065 } }}
                mosques={[sampleFood]}
                activeCategory="food"
                onClose={jest.fn()}
              />
            </MosqueContext.Provider>
          </PreferencesProvider>
        </ThemeProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByTestId('cuisine-badge')).toBeTruthy();
      expect(getByText('Pakistani')).toBeTruthy();
    });
  });
});

describe('MosqueDetailSheet food category behavior (MA-26)', () => {
  it('skips fetchPlaceFromFirebase and shows restaurant copy when no website is available', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const fetchPlaceFromFirebase = jest.fn();
    const fetchPlaceDeepData = jest.fn(async () => ({
      details: {
        regularOpeningHours: SAMPLE_MOSQUE.regularOpeningHours,
      },
      transit: [],
      nearbyMosques: [],
    }));

    const contextValue = {
      fetchPlaceDeepData,
      fetchPlaceFromFirebase,
      getCrowdsourcedData: jest.fn(() => null),
      setSearchOrigin: jest.fn(),
      setSearchLocationName: jest.fn(),
      searchArea: jest.fn(),
      searchHalalFood: jest.fn(),
    };

    const foodSpot = {
      ...SAMPLE_MOSQUE,
      id: 'food-456',
      displayName: { text: 'Tayyabs' },
    };

    const { getByText } = render(
      <AuthProvider>
        <ThemeProvider>
          <PreferencesProvider>
            <MosqueContext.Provider value={contextValue}>
              <MosqueDetailSheet
                mosque={foodSpot}
                userLocation={{ coords: { latitude: 51.517, longitude: -0.065 } }}
                mosques={[foodSpot]}
                activeCategory="food"
                onClose={jest.fn()}
              />
            </MosqueContext.Provider>
          </PreferencesProvider>
        </ThemeProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(getByText('Tayyabs')).toBeTruthy();
    });

    expect(fetchPlaceFromFirebase).not.toHaveBeenCalled();

    fireEvent.press(getByText('Website'));
    expect(alertSpy).toHaveBeenCalledWith(
      'No Website',
      'No website available for this restaurant.'
    );

    alertSpy.mockRestore();
  });
});
