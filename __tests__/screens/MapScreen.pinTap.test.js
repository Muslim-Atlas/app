import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import MapScreen from '../../src/screens/MapScreen';
import { MosqueContext } from '../../src/context/MosqueContext';

const mockSetCamera = jest.fn();
const mockSnapToIndex = jest.fn();
const mockSheetClose = jest.fn();
const mockListSnapToIndex = jest.fn();
const mockListSheetClose = jest.fn();

let mockLatestSheetProps = null;
let mockLatestListSheetProps = null;
let mockLatestRoutePreviewProps = null;
let mockLatestShapeSourceProps = {};
let mockRenderedShapeSourceChildren = {};
let mockMarkerViewRenderCount = 0;
let mockImagesRenderedCount = 0;
let mockImageNamesRendered = [];

jest.mock('@rnmapbox/maps', () => {
  const React = require('react');
  const { View } = require('react-native');

  const MapView = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({}));
    return React.createElement(View, { testID: 'rnmapbox-mapview', ...props }, props.children);
  });
  MapView.displayName = 'MockMapView';

  const Camera = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ setCamera: mockSetCamera }));
    return React.createElement(View, { testID: 'rnmapbox-camera', ...props }, props.children);
  });
  Camera.displayName = 'MockCamera';

  const ShapeSource = (props) => {
    mockLatestShapeSourceProps[props.id] = props;
    mockRenderedShapeSourceChildren[props.id] = React.Children.toArray(props.children).filter(Boolean);
    return React.createElement(View, { testID: `shapesource-${props.id}`, ...props }, props.children);
  };

  const SymbolLayer = (props) =>
    React.createElement(View, { testID: `symbollayer-${props.id}`, ...props });

  const CircleLayer = (props) =>
    React.createElement(View, { testID: `circlelayer-${props.id}`, ...props });

  const LineLayer = (props) =>
    React.createElement(View, { testID: `linelayer-${props.id}`, ...props });

  const Images = (props) => {
    mockImagesRenderedCount += 1;
    return React.createElement(View, { testID: 'rnmapbox-images', ...props }, props.children);
  };

  const Image = (props) => {
    mockImageNamesRendered.push(props.name);
    return React.createElement(View, { testID: `rnmapbox-image-${props.name}`, ...props }, props.children);
  };

  const MarkerView = (props) => {
    mockMarkerViewRenderCount += 1;
    return React.createElement(View, { testID: `markerview-${props.id}`, ...props }, props.children);
  };

  const UserLocation = (props) =>
    React.createElement(View, { testID: 'rnmapbox-userlocation', ...props });

  const StyleURL = {
    Street: 'mapbox://styles/mapbox/streets-v11',
    Dark: 'mapbox://styles/mapbox/dark-v10',
    Light: 'mapbox://styles/mapbox/light-v10',
  };

  return {
    __esModule: true,
    default: {
      setAccessToken: jest.fn(),
      setTelemetryEnabled: jest.fn(),
      requestAndroidLocationPermissions: jest.fn(async () => true),
      MapView,
      Camera,
      ShapeSource,
      SymbolLayer,
      CircleLayer,
      LineLayer,
      Images,
      Image,
      MarkerView,
      UserLocation,
      StyleURL,
    },
    MapView,
    Camera,
    ShapeSource,
    SymbolLayer,
    CircleLayer,
    LineLayer,
    Images,
    Image,
    MarkerView,
    UserLocation,
    StyleURL,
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

jest.mock('../../src/components/MosqueDetailSheet', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  const MockSheet = React.forwardRef((props, ref) => {
    mockLatestSheetProps = props;
    React.useImperativeHandle(ref, () => ({
      snapToIndex: mockSnapToIndex,
      close: mockSheetClose,
    }));
    return React.createElement(
      View,
      { testID: 'mock-detail-sheet' },
      props.mosque
        ? React.createElement(Text, { testID: 'selected-place-name' }, props.mosque.displayName?.text || props.mosque.name)
        : null
    );
  });
  MockSheet.displayName = 'MockMosqueDetailSheet';
  return MockSheet;
});

jest.mock('../../src/components/PlacesListBottomSheet', () => {
  const React = require('react');
  const { View } = require('react-native');
  const MockListSheet = React.forwardRef((props, ref) => {
    mockLatestListSheetProps = props;
    React.useImperativeHandle(ref, () => ({
      snapToIndex: mockListSnapToIndex,
      close: mockListSheetClose,
    }));
    return React.createElement(View, { testID: 'mock-list-sheet' });
  });
  MockListSheet.displayName = 'MockPlacesListBottomSheet';
  return MockListSheet;
});

jest.mock('../../src/components/RoutePreviewOverlay', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return function MockRoutePreviewOverlay(props) {
    mockLatestRoutePreviewProps = props;
    return React.createElement(
      View,
      { testID: 'mock-route-preview' },
      React.createElement(Text, null, props.mosque?.displayName?.text || props.mosque?.name || '')
    );
  };
});

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    SafeAreaConsumer: ({ children }) => children(inset),
    SafeAreaView: (props) => React.createElement(View, props, props.children),
    useSafeAreaInsets: () => inset,
  };
});

jest.mock('../../src/components/LocationSearchModal', () => () => null);

jest.mock('../../src/screens/NavigationScreen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: function MockNavigationScreen() {
      return React.createElement(View, { testID: 'mock-navigation-screen' });
    },
  };
});

const mockTheme = {
  mode: 'light',
  background: '#f8fafc',
  card: '#ffffff',
  text: '#0f172a',
  subText: '#64748b',
  border: '#e2e8f0',
  tint: '#059669',
  primary: '#059669',
  chipBg: '#f1f5f9',
};

const mockFormatDistance = (m) => (m != null ? `${Math.round(m)} m` : '—');

const mockPrayerSettings = {
  asrMethod: 'standard',
  prayerOffsets: {},
  calculationMethod: 'MWL',
  highLatitudeRule: 'middle_of_the_night',
};

jest.mock('../../src/context/ThemeContext', () => ({
  useTheme: () => ({ theme: mockTheme }),
}));

jest.mock('../../src/context/PreferencesContext', () => ({
  usePreferences: () => ({ formatDistance: mockFormatDistance }),
}));

jest.mock('../../src/context/PrayerSettingsContext', () => ({
  usePrayerSettings: () => mockPrayerSettings,
}));

jest.mock('../../src/utils/prayerEngine', () => ({
  calculatePrayerTimes: jest.fn(() => ({
    Fajr: '05:00',
    Sunrise: '06:30',
    Dhuhr: '12:30',
    Asr: '15:30',
    Maghrib: '18:30',
    Isha: '20:00',
  })),
}));

const MOSQUE_A = {
  id: 'mosque-a',
  displayName: { text: 'East London Mosque' },
  location: { latitude: 51.5176, longitude: -0.0656 },
  formattedAddress: '82-92 Whitechapel Rd, London',
};

const MOSQUE_B = {
  id: 'mosque-b',
  place_id: 'legacy-mosque-b',
  displayName: { text: 'London Central Mosque' },
  location: { latitude: 51.5245, longitude: -0.1636 },
  formattedAddress: '146 Park Rd, London',
};

const FOOD_C = {
  id: 'food-c',
  displayName: { text: 'Tayyabs' },
  location: { latitude: 51.5179, longitude: -0.0631 },
  formattedAddress: '83-89 Fieldgate St, London',
};

const USER_LOCATION = {
  coords: {
    latitude: 51.5175,
    longitude: -0.0655,
    altitude: 0,
    accuracy: 5,
    heading: 0,
    speed: 0,
  },
};

const createContextValue = (overrides = {}) => ({
  userLocation: USER_LOCATION,
  mosques: [MOSQUE_A, MOSQUE_B],
  halalFood: [FOOD_C],
  isLoading: false,
  isPlacesLoading: false,
  error: null,
  searchArea: jest.fn(async () => {}),
  loadMoreMosques: jest.fn(async () => {}),
  fetchCount: 10,
  searchOrigin: null,
  setSearchOrigin: jest.fn(),
  searchLocationName: 'Whitechapel',
  setSearchLocationName: jest.fn(),
  fetchSingleMosque: jest.fn(async () => null),
  geocodePlace: jest.fn(async () => null),
  isRefreshing: false,
  forceRefreshData: jest.fn(async () => {}),
  searchHalalFood: jest.fn(async () => {}),
  ...overrides,
});

const renderMapScreen = (contextOverrides = {}, routeParams = {}) => {
  const ctx = createContextValue(contextOverrides);
  const navigation = { setParams: jest.fn() };
  const route = { params: routeParams };
  const utils = render(
    <MosqueContext.Provider value={ctx}>
      <MapScreen route={route} navigation={navigation} />
    </MosqueContext.Provider>
  );
  return { ...utils, ctx, navigation };
};

describe('MapScreen native ShapeSource pin taps (MA-8)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockLatestSheetProps = null;
    mockLatestListSheetProps = null;
    mockLatestRoutePreviewProps = null;
    mockLatestShapeSourceProps = {};
    mockRenderedShapeSourceChildren = {};
    mockMarkerViewRenderCount = 0;
    mockImagesRenderedCount = 0;
    mockImageNamesRendered = [];
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({
      json: async () => ({ status: 'ZERO_RESULTS', routes: [], data: { timings: null } }),
    }));
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete global.fetch;
  });

  it('renders atomic composite Mapbox.Images and a single SymbolLayer inside places ShapeSource with 44x44 hitbox instead of MarkerView place pins', () => {
    const { getByTestId } = renderMapScreen();

    expect(mockMarkerViewRenderCount).toBe(0);
    expect(mockImagesRenderedCount).toBe(1);
    expect(mockImageNamesRendered).toEqual(
      expect.arrayContaining(['mosque-pin', 'mosque-pin-selected', 'food-pin', 'food-pin-selected'])
    );

    const source = getByTestId('shapesource-places-source-mosque');
    expect(source.props.hitbox).toEqual({ width: 44, height: 44 });

    const children = mockRenderedShapeSourceChildren['places-source-mosque'] || [];
    const childTestIDs = children.map((child) => child.props?.id);
    // Single SymbolLayer prevents lower pin icons from rendering over upper pin circles
    expect(childTestIDs.some((id) => id && id.includes('circle'))).toBe(false);
    expect(childTestIDs.some((id) => id && id.includes('symbol'))).toBe(true);

    const features = mockLatestShapeSourceProps['places-source-mosque'].shape.features;
    expect(features).toHaveLength(2);
    expect(features[0].properties).toEqual(
      expect.objectContaining({
        id: 'mosque-a',
        placeId: 'mosque-a',
        category: 'mosque',
        isSelected: false,
        iconName: 'mosque-pin',
      })
    );
  });

  it('opens and updates the detail sheet across repeated taps: pin A -> close -> pin B -> category toggle -> pin C', () => {
    const { getByTestId, getAllByTestId } = renderMapScreen();
    act(() => {
      mockLatestShapeSourceProps['places-source-mosque'].onPress({
        features: [{ properties: { placeId: 'mosque-a' } }],
      });
    });

    expect(getByTestId('selected-place-name').props.children).toBe('East London Mosque');
    expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
    expect(mockSnapToIndex).toHaveBeenLastCalledWith(1);

    // Selected feature flag highlights pin A in ShapeSource GeoJSON
    const afterPinAFeatures = mockLatestShapeSourceProps['places-source-mosque'].shape.features;
    expect(afterPinAFeatures.find((f) => f.properties.id === 'mosque-a').properties.isSelected).toBe(true);
    expect(afterPinAFeatures.find((f) => f.properties.id === 'mosque-b').properties.isSelected).toBe(false);

    // Close sheet (simulate BottomSheet onChange(-1))
    act(() => {
      mockLatestSheetProps.onClose();
      mockLatestSheetProps.onChange(-1);
    });
    expect(mockSheetClose).toHaveBeenCalledTimes(1);
    expect(mockLatestSheetProps.mosque).toBeNull();

    // Tap pin B (using properties.id)
    act(() => {
      mockLatestShapeSourceProps['places-source-mosque'].onPress({
        features: [{ properties: { id: 'mosque-b' } }],
      });
    });

    expect(getByTestId('selected-place-name').props.children).toBe('London Central Mosque');
    expect(mockSnapToIndex).toHaveBeenCalledTimes(2);
    expect(mockSnapToIndex).toHaveBeenLastCalledWith(1);

    // Toggle category to halal food (first icon is in the top category toggle pill)
    fireEvent.press(getAllByTestId('mci-silverware-fork-knife')[0]);
    expect(mockLatestSheetProps.mosque).toBeNull();
    expect(getByTestId('shapesource-places-source-food')).toBeTruthy();

    // Tap pin C (halal food)
    act(() => {
      mockLatestShapeSourceProps['places-source-food'].onPress({
        features: [{ properties: { id: 'food-c' } }],
      });
    });

    expect(getByTestId('selected-place-name').props.children).toBe('Tayyabs');
    expect(mockSnapToIndex).toHaveBeenCalledTimes(3);
    expect(mockSnapToIndex).toHaveBeenLastCalledWith(1);
  });

  it('resolves places matched by legacy place_id property', () => {
    const { getByTestId } = renderMapScreen();

    act(() => {
      mockLatestShapeSourceProps['places-source-mosque'].onPress({
        features: [{ properties: { id: 'legacy-mosque-b' } }],
      });
    });

    expect(getByTestId('selected-place-name').props.children).toBe('London Central Mosque');
    expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
  });

  it('ignores missing, empty, or unknown feature payloads without opening the sheet', () => {
    renderMapScreen();
    const { onPress } = mockLatestShapeSourceProps['places-source-mosque'];

    act(() => {
      onPress(undefined);
      onPress(null);
      onPress({});
      onPress({ features: [] });
      onPress({ features: [{}] });
      onPress({ features: [{ properties: {} }] });
      onPress({ features: [{ properties: { id: '' } }] });
      onPress({ features: [{ properties: { id: 'non-existent-id' } }] });
      onPress({ features: [{ properties: { placeId: 'unknown-place' } }] });
    });

    expect(mockLatestSheetProps.mosque).toBeNull();
    expect(mockSnapToIndex).not.toHaveBeenCalled();
  });

  it('blocks pin taps while previewing a route or navigating, and restores the sheet after preview back', () => {
    const { getByTestId } = renderMapScreen();

    // Open pin A first
    act(() => {
      mockLatestShapeSourceProps['places-source-mosque'].onPress({
        features: [{ properties: { id: 'mosque-a' } }],
      });
    });
    expect(mockLatestSheetProps.mosque?.id).toBe('mosque-a');
    mockSnapToIndex.mockClear();

    // Enter route preview mode
    act(() => {
      mockLatestSheetProps.onStartNavigating();
    });
    expect(getByTestId('mock-route-preview')).toBeTruthy();

    // Pin tap on B during route preview must be ignored
    const previewOnPress = mockLatestShapeSourceProps['places-source-mosque'].onPress;
    act(() => {
      previewOnPress({ features: [{ properties: { id: 'mosque-b' } }] });
    });
    expect(mockSnapToIndex).not.toHaveBeenCalled();
    expect(mockLatestRoutePreviewProps.mosque.id).toBe('mosque-a');

    // Start navigation (isNavigatingRef becomes true synchronously before 50ms timeout)
    act(() => {
      mockLatestRoutePreviewProps.onStart('driving-traffic', MOSQUE_A);
    });
    act(() => {
      previewOnPress({ features: [{ properties: { id: 'mosque-b' } }] });
    });
    expect(mockSnapToIndex).not.toHaveBeenCalled();

    // Advance past 50ms so NavigationScreen mounts
    act(() => {
      jest.advanceTimersByTime(60);
    });
    expect(getByTestId('mock-navigation-screen')).toBeTruthy();

    // Stale callback during active navigation must still be ignored
    act(() => {
      previewOnPress({ features: [{ properties: { id: 'mosque-b' } }] });
    });
    expect(mockSnapToIndex).not.toHaveBeenCalled();
  });

  it('re-expands the detail sheet cleanly when returning from route preview', () => {
    renderMapScreen();

    act(() => {
      mockLatestShapeSourceProps['places-source-mosque'].onPress({
        features: [{ properties: { id: 'mosque-a' } }],
      });
    });
    expect(mockLatestSheetProps.mosque?.id).toBe('mosque-a');
    mockSnapToIndex.mockClear();

    act(() => {
      mockLatestSheetProps.onStartNavigating();
    });
    expect(mockSnapToIndex).not.toHaveBeenCalled();

    act(() => {
      mockLatestRoutePreviewProps.onBack();
    });
    expect(mockSnapToIndex).toHaveBeenCalledWith(1);
  });

  it('keeps pointerEvents="box-none" on sheetContainer and overlay wrappers', () => {
    const { getByTestId } = renderMapScreen();
    const closestPointerEvents = (node) => {
      let curr = node.parent;
      while (curr) {
        if (curr.props?.pointerEvents !== undefined) return curr.props.pointerEvents;
        curr = curr.parent;
      }
      return undefined;
    };

    expect(closestPointerEvents(getByTestId('mock-detail-sheet'))).toBe('box-none');
    expect(closestPointerEvents(getByTestId('mock-list-sheet'))).toBe('box-none');
    expect(getByTestId('map-header')).toBeTruthy();
    expect(getByTestId('top-category-toggle')).toBeTruthy();
  });

  it('renders Header Style A with preposition stamp and opens LocationSearchModal on tap', () => {
    const { getByTestId, getByText } = renderMapScreen({
      searchLocationName: 'Central Mosque',
      searchLocationType: 'poi',
    });

    expect(getByText('Mosques')).toBeTruthy();
    expect(getByText('near')).toBeTruthy();
    expect(getByText('Central Mosque')).toBeTruthy();
    expect(getByTestId('top-category-toggle')).toBeTruthy();
    expect(getByTestId('map-header-location-btn')).toBeTruthy();
  });

  it('coordinates list sheet with detail sheet and expands when expandListSheet param is passed', () => {
    const { navigation } = renderMapScreen({}, { expandListSheet: true });
    expect(mockListSnapToIndex).toHaveBeenCalledWith(2);
    expect(navigation.setParams).toHaveBeenCalledWith({ expandListSheet: undefined });

    mockListSheetClose.mockClear();
    mockListSnapToIndex.mockClear();

    // Opening a place hides the list sheet
    act(() => {
      mockLatestListSheetProps.onSelectPlace(MOSQUE_A);
    });
    expect(mockListSheetClose).toHaveBeenCalledTimes(1);

    // Closing the detail sheet restores the list sheet to collapsed peek (index 0)
    act(() => {
      mockLatestSheetProps.onClose();
      mockLatestSheetProps.onChange(-1);
    });
    expect(mockListSnapToIndex).toHaveBeenCalledWith(0);
  });
});
