import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PlacesListBottomSheet from '../../src/components/PlacesListBottomSheet';

let mockBottomSheetProps = null;

jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View, FlatList } = require('react-native');
  const BottomSheet = React.forwardRef((props, ref) => {
    mockBottomSheetProps = props;
    React.useImperativeHandle(ref, () => ({
      snapToIndex: jest.fn(),
      close: jest.fn(),
      expand: jest.fn(),
      collapse: jest.fn(),
    }));
    return React.createElement(View, { testID: 'mock-bottom-sheet' }, props.children);
  });
  BottomSheet.displayName = 'MockBottomSheet';
  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetFlatList: (props) =>
      React.createElement(FlatList, { testID: 'mock-bottom-sheet-flatlist', ...props }),
  };
});

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name }) => React.createElement(Text, { testID: `ionicon-${name}` }, name),
    MaterialCommunityIcons: ({ name }) => React.createElement(Text, { testID: `mci-${name}` }, name),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const lightTheme = {
  mode: 'light',
  background: '#F8FAFC',
  card: '#FFFFFF',
  text: '#0F172A',
  subText: '#64748B',
  border: '#E2E8F0',
  primary: '#059669',
  chipBg: '#F1F5F9',
};

const darkTheme = {
  mode: 'dark',
  background: '#0F172A',
  card: '#1E293B',
  text: '#F8FAFC',
  subText: '#94A3B8',
  border: '#334155',
  primary: '#10B981',
  chipBg: '#334155',
};

let mockCurrentTheme = lightTheme;

jest.mock('../../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: mockCurrentTheme }),
}));

jest.mock('../../src/context/PreferencesContext', () => ({
  usePreferences: () => ({
    formatDistance: (m) => (m != null ? `${Math.round(m)} m` : '—'),
  }),
}));

const SAMPLE_MOSQUES = [
  {
    id: 'm1',
    displayName: { text: 'East London Mosque' },
    formattedAddress: '82-92 Whitechapel Rd, London',
    rating: 4.8,
    distMeters: 800,
    regularOpeningHours: { openNow: true },
  },
  {
    id: 'm2',
    displayName: { text: 'Brick Lane Jamme Masjid' },
    formattedAddress: '59 Brick Ln, London',
    rating: 4.5,
    distMeters: 7200,
    regularOpeningHours: { openNow: false },
  },
];

const SAMPLE_FOOD = [
  {
    id: 'f1',
    displayName: { text: 'Tayyabs' },
    formattedAddress: '83-89 Fieldgate St, London',
    rating: 4.6,
    distMeters: 400,
  },
];

const FORBIDDEN_COPY = [
  /Nearby Mosques/i,
  /Nearby Halal Food/i,
  /Start:/i,
  /\bBrowse\b/i,
  /Full list/i,
  /\bCollapse\b/i,
  /\bGPS\b/i,
];

describe('PlacesListBottomSheet (MA-17)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBottomSheetProps = null;
    mockCurrentTheme = lightTheme;
  });

  it('uses 3 snap points (collapsed peek, half-screen, expanded) and renders minimal mosque count without forbidden header copy', () => {
    const { getByText, queryByText } = render(
      <PlacesListBottomSheet
        places={SAMPLE_MOSQUES}
        activeCategory="mosque"
        onSelectPlace={jest.fn()}
      />
    );

    expect(mockBottomSheetProps.snapPoints).toHaveLength(3);
    expect(getByText('2 mosques')).toBeTruthy();

    FORBIDDEN_COPY.forEach((pattern) => {
      expect(queryByText(pattern)).toBeNull();
    });
  });

  it('renders minimal singular and plural counts for halal eateries without forbidden copy', () => {
    const { getByText, queryByText, rerender } = render(
      <PlacesListBottomSheet
        places={SAMPLE_FOOD}
        activeCategory="food"
        onSelectPlace={jest.fn()}
      />
    );

    expect(getByText('1 halal eatery')).toBeTruthy();
    FORBIDDEN_COPY.forEach((pattern) => {
      expect(queryByText(pattern)).toBeNull();
    });

    rerender(
      <PlacesListBottomSheet
        places={[...SAMPLE_FOOD, { id: 'f2', name: 'Lahore Kebab House', distMeters: 960 }]}
        activeCategory="food"
        onSelectPlace={jest.fn()}
      />
    );

    expect(getByText('2 halal eateries')).toBeTruthy();
  });

  it('calls onSelectPlace with the tapped item and formats walking durations via formatDuration', () => {
    const onSelectPlace = jest.fn();
    const { getByText } = render(
      <PlacesListBottomSheet
        places={SAMPLE_MOSQUES}
        activeCategory="mosque"
        onSelectPlace={onSelectPlace}
      />
    );

    expect(getByText('10m')).toBeTruthy();
    expect(getByText('1h 30m')).toBeTruthy();
    expect(getByText('Closed')).toBeTruthy();

    fireEvent.press(getByText('East London Mosque'));
    expect(onSelectPlace).toHaveBeenCalledTimes(1);
    expect(onSelectPlace).toHaveBeenCalledWith(SAMPLE_MOSQUES[0]);
  });

  it('renders loading and empty states cleanly, and triggers onSearchWiderArea', () => {
    const onSearchWiderArea = jest.fn();
    const { getByText, rerender } = render(
      <PlacesListBottomSheet
        places={[]}
        activeCategory="mosque"
        isLoading={true}
        onSelectPlace={jest.fn()}
        onSearchWiderArea={onSearchWiderArea}
      />
    );

    expect(getByText(/Searching for nearby mosques/i)).toBeTruthy();

    rerender(
      <PlacesListBottomSheet
        places={[]}
        activeCategory="food"
        isLoading={false}
        onSelectPlace={jest.fn()}
        onSearchWiderArea={onSearchWiderArea}
      />
    );

    expect(getByText(/No halal food found nearby/i)).toBeTruthy();
    fireEvent.press(getByText('Search Wider Area (50 km)'));
    expect(onSearchWiderArea).toHaveBeenCalledTimes(1);
  });

  it('renders cleanly in dark theme mode', () => {
    mockCurrentTheme = darkTheme;
    const { getByText } = render(
      <PlacesListBottomSheet
        places={SAMPLE_MOSQUES}
        activeCategory="mosque"
        onSelectPlace={jest.fn()}
      />
    );

    expect(getByText('2 mosques')).toBeTruthy();
    expect(getByText('East London Mosque')).toBeTruthy();
  });

  it('renders CuisineBadge for halal food cards and omits it for mosques (MA-28)', () => {
    const foodWithCuisine = [
      {
        id: 'f1',
        displayName: { text: 'Tayyabs' },
        formattedAddress: '83-89 Fieldgate St, London',
        rating: 4.6,
        distMeters: 400,
        primaryTypeDisplayName: { text: 'Pakistani Restaurant' },
      },
    ];

    const { getByTestId, getByText, queryByTestId, rerender } = render(
      <PlacesListBottomSheet
        places={foodWithCuisine}
        activeCategory="food"
        onSelectPlace={jest.fn()}
      />
    );

    expect(getByTestId('cuisine-badge')).toBeTruthy();
    expect(getByText('Pakistani')).toBeTruthy();

    rerender(
      <PlacesListBottomSheet
        places={SAMPLE_MOSQUES}
        activeCategory="mosque"
        onSelectPlace={jest.fn()}
      />
    );

    expect(queryByTestId('cuisine-badge')).toBeNull();
  });
});

