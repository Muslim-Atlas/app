import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import QuranScreen from '../../src/screens/QuranScreen';
import { ThemeProvider } from '../../src/context/ThemeContext';
import {
  fetchChapters,
  fetchSurahVerses,
  QURAN_ATTRIBUTION,
} from '../../src/services/quranService';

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
    LinearGradient: ({ children, style, testID }) =>
      React.createElement(View, { style, testID }, children),
  };
});

jest.mock('../../src/services/quranService', () => ({
  fetchChapters: jest.fn(),
  fetchSurahVerses: jest.fn(),
  QURAN_ATTRIBUTION: 'Quran data provided by Quran Foundation',
}));

const MOCK_CHAPTERS = {
  chapters: [
    {
      id: 1,
      name_simple: 'Al-Fatihah',
      name_arabic: 'الفاتحة',
      verses_count: 7,
      translated_name: { name: 'The Opener' },
    },
    {
      id: 2,
      name_simple: 'Al-Baqarah',
      name_arabic: 'البقرة',
      verses_count: 286,
      translated_name: { name: 'The Cow' },
    },
  ],
};

const MOCK_VERSES = [
  {
    chapter_id: 1,
    verse_number: 1,
    verse_key: '1:1',
    text_uthmani: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    translations: [{ text: 'In the name of Allah, the Entirely Merciful.' }],
  },
  {
    chapter_id: 1,
    verse_number: 2,
    verse_key: '1:2',
    text_uthmani: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
  },
];

const renderQuran = (mode = 'light') => {
  AsyncStorage.getItem.mockImplementation(async (key) => {
    if (key === '@mosquemap_theme_preference') return mode;
    return null;
  });
  return render(
    <ThemeProvider>
      <QuranScreen />
    </ThemeProvider>
  );
};

describe('QuranScreen (MA-39)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchChapters.mockResolvedValue(MOCK_CHAPTERS);
    fetchSurahVerses.mockResolvedValue(MOCK_VERSES);
  });

  it('renders header, 114 Surahs pill, continue card, and surah list', async () => {
    const { getByText, getByTestId } = renderQuran('light');

    await waitFor(() => {
      expect(getByText('Quran')).toBeTruthy();
      expect(getByTestId('quran-surah-count-pill')).toBeTruthy();
      expect(getByText('114 Surahs')).toBeTruthy();
      expect(getByTestId('quran-continue-card')).toBeTruthy();
      expect(getByTestId('surah-row-1')).toBeTruthy();
      expect(getByTestId('surah-row-2')).toBeTruthy();
      expect(getByText(QURAN_ATTRIBUTION)).toBeTruthy();
    });
  });

  it('filters surah list by search query', async () => {
    const { getByTestId, queryByTestId } = renderQuran('light');

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
      expect(getByTestId('surah-row-2')).toBeTruthy();
    });

    fireEvent.changeText(getByTestId('quran-search-input'), 'baqarah');

    await waitFor(() => {
      expect(queryByTestId('surah-row-1')).toBeNull();
      expect(getByTestId('surah-row-2')).toBeTruthy();
    });
  });

  it('opens surah reader view, renders RTL Arabic and translation, and navigates back', async () => {
    const { getByTestId, getByText } = renderQuran('light');

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
    });

    fireEvent.press(getByTestId('surah-row-1'));

    await waitFor(() => {
      expect(fetchSurahVerses).toHaveBeenCalledWith(1);
      expect(getByTestId('verse-card-1:1')).toBeTruthy();
      expect(getByTestId('verse-card-1:2')).toBeTruthy();
      expect(getByText('In the name of Allah, the Entirely Merciful.')).toBeTruthy();
    });

    fireEvent.press(getByTestId('quran-back-button'));

    await waitFor(() => {
      expect(getByTestId('quran-surah-count-pill')).toBeTruthy();
    });
  });

  it('shows error state and retries when fetchChapters fails', async () => {
    fetchChapters.mockRejectedValueOnce(new Error('Offline cache miss'));
    fetchChapters.mockResolvedValueOnce(MOCK_CHAPTERS);

    const { getByTestId, getByText } = renderQuran('dark');

    await waitFor(() => {
      expect(getByTestId('quran-error')).toBeTruthy();
      expect(getByText('Offline cache miss')).toBeTruthy();
    });

    fireEvent.press(getByTestId('quran-retry-button'));

    await waitFor(() => {
      expect(fetchChapters).toHaveBeenCalledTimes(2);
      expect(getByTestId('surah-row-1')).toBeTruthy();
    });
  });

  it('shows reader error state and retries when fetchSurahVerses fails', async () => {
    fetchSurahVerses.mockRejectedValueOnce(new Error('Surah unavailable offline'));
    fetchSurahVerses.mockResolvedValueOnce(MOCK_VERSES);

    const { getByTestId, getByText } = renderQuran('light');

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
    });

    fireEvent.press(getByTestId('surah-row-1'));

    await waitFor(() => {
      expect(getByTestId('quran-verses-error')).toBeTruthy();
      expect(getByText('Surah unavailable offline')).toBeTruthy();
    });

    fireEvent.press(getByTestId('quran-verses-retry'));

    await waitFor(() => {
      expect(fetchSurahVerses).toHaveBeenCalledTimes(2);
      expect(getByTestId('verse-card-1:1')).toBeTruthy();
    });
  });
});
