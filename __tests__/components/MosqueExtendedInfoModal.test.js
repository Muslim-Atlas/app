import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import MosqueExtendedInfoModal from '../../src/components/MosqueExtendedInfoModal';
import { MosqueContext } from '../../src/context/MosqueContext';
import { AuthProvider } from '../../src/context/AuthContext';
import { ThemeProvider } from '../../src/context/ThemeContext';

const SAMPLE_OPENING_HOURS = {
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
};

const BASE_MOSQUE = {
  id: 'mosque-123',
  displayName: { text: 'East London Mosque' },
};

const mockMosqueContext = {
  fetchPlaceFromFirebase: jest.fn(),
};

const renderModal = (props = {}) => {
  return render(
    <AuthProvider>
      <ThemeProvider>
        <MosqueContext.Provider value={mockMosqueContext}>
          <MosqueExtendedInfoModal
            visible={true}
            onClose={jest.fn()}
            mosque={BASE_MOSQUE}
            crowdsourcedData={null}
            {...props}
          />
        </MosqueContext.Provider>
      </ThemeProvider>
    </AuthProvider>
  );
};

describe('MosqueExtendedInfoModal Opening Hours', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders today hours and Open Now pill when openingHours is provided', async () => {
    const { getByText, queryByText } = renderModal({
      openingHours: SAMPLE_OPENING_HOURS,
      deepLoading: false,
    });

    await waitFor(
      () => {
        expect(getByText('Opening Hours')).toBeTruthy();
      },
      { timeout: 5000 }
    );
    expect(getByText('Open Now')).toBeTruthy();
    expect(getByText(/Today:/)).toBeTruthy();
    expect(getByText('View full weekly schedule')).toBeTruthy();
    // Weekly list collapsed by default
    expect(queryByText('Hide weekly schedule')).toBeNull();
  });

  it('renders Closed pill when openNow is false', async () => {
    const { getByText } = renderModal({
      openingHours: {
        ...SAMPLE_OPENING_HOURS,
        openNow: false,
      },
      deepLoading: false,
    });

    await waitFor(() => {
      expect(getByText('Closed')).toBeTruthy();
    });
  });

  it('expands and collapses the full 7-day weekly schedule highlighting today', async () => {
    const { getByText, getAllByText, queryByText } = renderModal({
      openingHours: SAMPLE_OPENING_HOURS,
      deepLoading: false,
    });

    await waitFor(
      () => {
        expect(getByText('View full weekly schedule')).toBeTruthy();
      },
      { timeout: 5000 }
    );

    fireEvent.press(getByText('View full weekly schedule'));

    expect(getByText('Hide weekly schedule')).toBeTruthy();
    expect(getByText(/\(Today\)/)).toBeTruthy();
    expect(getAllByText('5:00 AM – 10:30 PM').length).toBeGreaterThanOrEqual(1);
    expect(getAllByText('6:30 AM – 9:00 PM').length).toBeGreaterThanOrEqual(1);

    fireEvent.press(getByText('Hide weekly schedule'));

    expect(getByText('View full weekly schedule')).toBeTruthy();
    expect(queryByText(/\(Today\)/)).toBeNull();
  });

  it('renders loading indicator when deepLoading is true and no hours yet', async () => {
    const { getByTestId, queryByText } = renderModal({
      openingHours: undefined,
      deepLoading: true,
    });

    await waitFor(() => {
      expect(getByTestId('opening-hours-loading')).toBeTruthy();
    });
    expect(queryByText('Opening hours not available')).toBeNull();
  });

  it('renders empty state when openingHours is missing and not loading', async () => {
    const { getByText, queryByText } = renderModal({
      openingHours: undefined,
      deepLoading: false,
    });

    await waitFor(
      () => {
        expect(getByText('Opening Hours')).toBeTruthy();
      },
      { timeout: 5000 }
    );
    expect(getByText('Opening hours not available')).toBeTruthy();
    expect(queryByText('View full weekly schedule')).toBeNull();
  });

  it('renders CuisineBadge in food mode and omits it in mosque mode (MA-28)', async () => {
    const foodPlace = {
      id: 'food-123',
      displayName: { text: 'Efes Restaurant' },
      types: ['turkish_restaurant', 'restaurant'],
    };

    const { getByTestId, getByText, queryByTestId, rerender } = renderModal({
      mosque: foodPlace,
      activeCategory: 'food',
    });

    await waitFor(() => {
      expect(getByTestId('cuisine-badge')).toBeTruthy();
      expect(getByText('Turkish')).toBeTruthy();
    });

    rerender(
      <AuthProvider>
        <ThemeProvider>
          <MosqueContext.Provider value={mockMosqueContext}>
            <MosqueExtendedInfoModal
              visible={true}
              onClose={jest.fn()}
              mosque={BASE_MOSQUE}
              activeCategory="mosque"
              crowdsourcedData={null}
            />
          </MosqueContext.Provider>
        </ThemeProvider>
      </AuthProvider>
    );

    expect(queryByTestId('cuisine-badge')).toBeNull();
  });
});

describe('MosqueExtendedInfoModal category branching (MA-26)', () => {
  const CROWDSOURCED = {
    hasWomens: { value: true, confirmations: 3, voted_by: [] },
    wheelchair: { value: true, confirmations: 2, voted_by: [] },
    wudu: { value: true, confirmations: 4, voted_by: [] },
    jummahTimes: ['1:00 PM', '2:00 PM'],
  };

  it('hides mosque amenities, Jummah times, voting, and contribution CTAs when activeCategory is food', async () => {
    const { getByText, queryByText } = renderModal({
      activeCategory: 'food',
      mosque: { id: 'food-123', displayName: { text: 'Tayyabs' } },
      crowdsourcedData: CROWDSOURCED,
      openingHours: SAMPLE_OPENING_HOURS,
      deepLoading: false,
    });

    await waitFor(() => {
      expect(getByText('Opening Hours')).toBeTruthy();
    });

    expect(queryByText("Women's Section")).toBeNull();
    expect(queryByText('Wheelchair Accessible')).toBeNull();
    expect(queryByText('Wudu Facilities')).toBeNull();
    expect(queryByText('Jummah Times')).toBeNull();
    expect(queryByText(/Confirm/)).toBeNull();
    expect(queryByText('Answer quick questions')).toBeNull();
    expect(queryByText(/Suggest an edit/)).toBeNull();
  });

  it('renders mosque amenities, Jummah times, voting, and contribution CTAs when activeCategory is mosque', async () => {
    const { getByText, getAllByText } = renderModal({
      activeCategory: 'mosque',
      crowdsourcedData: CROWDSOURCED,
      openingHours: SAMPLE_OPENING_HOURS,
      deepLoading: false,
    });

    await waitFor(() => {
      expect(getByText('Opening Hours')).toBeTruthy();
    });

    expect(getByText("Women's Section")).toBeTruthy();
    expect(getByText('Wheelchair Accessible')).toBeTruthy();
    expect(getByText('Wudu Facilities')).toBeTruthy();
    expect(getByText('Jummah Times')).toBeTruthy();
    expect(getByText('1:00 PM')).toBeTruthy();
    expect(getAllByText(/Confirm/).length).toBeGreaterThanOrEqual(1);
    expect(getByText('Answer quick questions')).toBeTruthy();
    expect(getByText(/Suggest an edit/)).toBeTruthy();
  });
});
