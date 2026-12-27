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
      revelation_place: 'makkah',
      name_simple: 'Al-Fatihah',
      name_arabic: 'الفاتحة',
      verses_count: 7,
      translated_name: { name: 'The Opener' },
    },
    {
      id: 2,
      revelation_place: 'madinah',
      name_simple: 'Al-Baqarah',
      name_arabic: 'البقرة',
      verses_count: 286,
      translated_name: { name: 'The Cow' },
    },
    {
      id: 9,
      revelation_place: 'madinah',
      name_simple: 'At-Tawbah',
      name_arabic: 'التوبة',
      verses_count: 129,
      translated_name: { name: 'The Repentance' },
    },
  ],
};

const MOCK_VERSES_FATIHAH = [
  {
    chapter_id: 1,
    verse_number: 1,
    verse_key: '1:1',
    juz_number: 1,
    text_uthmani: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    text_indopak: 'بِسۡمِ اللهِ الرَّحۡمٰنِ الرَّحِيۡمِ',
    translations: [
      {
        resource_id: 20,
        text: 'In the name of Allah,<sup foot_note=1>1</sup> the Entirely Merciful.',
      },
      {
        resource_id: 57,
        text: 'Bismillahi arrahmani arraheem',
      },
    ],
  },
  {
    chapter_id: 1,
    verse_number: 2,
    verse_key: '1:2',
    juz_number: 1,
    text_uthmani: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
    text_indopak: 'اَلۡحَمۡدُ لِلّٰهِ رَبِّ الۡعٰلَمِيۡنَ',
    translations: [
      {
        resource_id: 20,
        text: 'All praise is due to Allah, Lord of the worlds.',
      },
      {
        resource_id: 57,
        text: 'Alhamdu lillahi rabbil alameen',
      },
    ],
  },
];

const MOCK_VERSES_TAWBAH = [
  {
    chapter_id: 9,
    verse_number: 1,
    verse_key: '9:1',
    juz_number: 10,
    text_uthmani: 'بَرَآءَةٌ مِّنَ ٱللَّهِ وَرَسُولِهِۦٓ',
    text_indopak: 'بَرَآءَةٌ مِّنَ اللّٰهِ وَرَسُوۡلِهٖ',
    translations: [
      { resource_id: 20, text: 'Disavowal from Allah and His Messenger.' },
      { resource_id: 57, text: 'Baraatun mina Allahi warasoolihi' },
    ],
  },
];

const renderQuran = (mode = 'light', navigation = undefined) => {
  AsyncStorage.getItem.mockImplementation(async (key) => {
    if (key === '@mosquemap_theme_preference') return mode;
    return null;
  });
  return render(
    <ThemeProvider>
      <QuranScreen navigation={navigation} />
    </ThemeProvider>
  );
};

describe('QuranScreen (MA-39)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchChapters.mockResolvedValue(MOCK_CHAPTERS);
    fetchSurahVerses.mockImplementation(async (chapterId) =>
      chapterId === 9 ? MOCK_VERSES_TAWBAH : MOCK_VERSES_FATIHAH
    );
  });

  it('renders Stitch index header, Continue Reading hero with progress ring, segmented tabs, and Surah cards', async () => {
    const { getByText, getByTestId, queryByTestId, findByTestId } = renderQuran('light');

    expect(await findByTestId('surah-row-1', {}, { timeout: 5000 })).toBeTruthy();

    expect(getByText('Al-Quran')).toBeTruthy();
    expect(getByText('Study Companion')).toBeTruthy();
    expect(queryByTestId('quran-reciter-pill')).toBeNull();
    expect(getByTestId('quran-continue-card')).toBeTruthy();
    expect(getByTestId('quran-progress-ring')).toBeTruthy();
    expect(getByTestId('quran-tab-surah')).toBeTruthy();
    expect(getByTestId('quran-tab-juz')).toBeTruthy();
    expect(getByTestId('quran-tab-bookmarks')).toBeTruthy();
    expect(getByTestId('surah-row-2')).toBeTruthy();
    expect(getByText('Makki')).toBeTruthy();
    expect(getByText('7 Ayahs')).toBeTruthy();
    expect(getByText(QURAN_ATTRIBUTION)).toBeTruthy();
  });

  it('filters surahs by search query and switches to Juz and Bookmarks tabs', async () => {
    const { getByTestId, queryByTestId, getByText } = renderQuran('light');

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
      expect(getByTestId('surah-row-2')).toBeTruthy();
    });

    fireEvent.changeText(getByTestId('quran-search-input'), 'baqarah');

    await waitFor(() => {
      expect(queryByTestId('surah-row-1')).toBeNull();
      expect(getByTestId('surah-row-2')).toBeTruthy();
    });

    fireEvent.changeText(getByTestId('quran-search-input'), '');
    fireEvent.press(getByTestId('quran-tab-juz'));

    await waitFor(() => {
      expect(getByTestId('juz-row-1')).toBeTruthy();
      expect(getByText('Juz 1 · Alif Lam Mim')).toBeTruthy();
    });

    fireEvent.press(getByTestId('quran-tab-bookmarks'));

    await waitFor(() => {
      expect(getByTestId('quran-bookmarks-empty')).toBeTruthy();
      expect(getByText('No Bookmarks Yet')).toBeTruthy();
    });
  });

  it('opens surah reader with Bismillah banner, strips footnote HTML, selects ayahs, toggles bookmark, and hides/restores tab bar', async () => {
    const mockNavigation = { setOptions: jest.fn() };
    const { getByTestId, getByText, queryByTestId } = renderQuran('light', mockNavigation);

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
    });

    fireEvent.press(getByTestId('surah-row-1'));

    await waitFor(() => {
      expect(fetchSurahVerses).toHaveBeenCalledWith(1, {
        fields: 'text_uthmani,text_indopak,text_indopak_nastaleeq',
        translations: '20,57',
      });
      expect(getByTestId('quran-bismillah-banner')).toBeTruthy();
      expect(getByTestId('verse-card-1:1')).toBeTruthy();
      expect(getByTestId('verse-card-1:2')).toBeTruthy();
      expect(getByText('In the name of Allah, the Entirely Merciful.')).toBeTruthy();
      expect(getByText('Bismillahi arrahmani arraheem')).toBeTruthy();
      expect(getByTestId('quran-settings-button')).toBeTruthy();
      expect(getByTestId('quran-script-toggle')).toBeTruthy();
      expect(queryByTestId('quran-listen-button')).toBeNull();
      expect(mockNavigation.setOptions).toHaveBeenCalledWith({ tabBarStyle: { display: 'none' } });
    });

    // Tap ayah 2 to highlight it and bookmark it
    fireEvent.press(getByTestId('verse-card-1:2'));
    fireEvent.press(getByTestId('quran-bookmark-button'));

    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        '@quran:bookmarks',
        expect.stringContaining('"verseKey":"1:2"')
      );
    });

    // Return to Index and verify Bookmarks tab shows 1:2
    fireEvent.press(getByTestId('quran-back-button'));

    await waitFor(() => {
      expect(getByTestId('quran-tab-bookmarks')).toBeTruthy();
      expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({ tabBarStyle: undefined });
    });

    fireEvent.press(getByTestId('quran-tab-bookmarks'));

    await waitFor(() => {
      expect(getByTestId('bookmark-row-1:2')).toBeTruthy();
      expect(queryByTestId('quran-bookmarks-empty')).toBeNull();
    });
  });

  it('omits Bismillah banner for Surah 9 At-Tawbah', async () => {
    const { getByTestId, queryByTestId } = renderQuran('dark');

    await waitFor(() => {
      expect(getByTestId('surah-row-9')).toBeTruthy();
    });

    fireEvent.press(getByTestId('surah-row-9'));

    await waitFor(() => {
      expect(getByTestId('verse-card-9:1')).toBeTruthy();
      expect(queryByTestId('quran-bismillah-banner')).toBeNull();
    });
  });

  it('opens Reading Settings sheet and updates script, font size (clamped 20-40px), and translation/transliteration toggles', async () => {
    const { getByTestId, getByText, queryByTestId } = renderQuran('light');

    await waitFor(() => {
      expect(getByTestId('surah-row-1')).toBeTruthy();
    });

    fireEvent.press(getByTestId('surah-row-1'));

    await waitFor(() => {
      expect(getByTestId('verse-card-1:1')).toBeTruthy();
    });

    // Open Reading Settings bottom sheet via Aa button
    fireEvent.press(getByTestId('quran-settings-button'));

    await waitFor(() => {
      expect(getByTestId('quran-settings-sheet')).toBeTruthy();
      expect(getByText('Reading Settings')).toBeTruthy();
      expect(getByText('28px')).toBeTruthy();
    });

    // Switch to IndoPak script
    fireEvent.press(getByTestId('quran-script-option-indopak'));

    await waitFor(() => {
      expect(getByTestId('verse-arabic-1:1').props.children).toBe(
        'بِسۡمِ اللهِ الرَّحۡمٰنِ الرَّحِيۡمِ'
      );
    });

    // Adjust font size +2px -> 30px
    fireEvent.press(getByTestId('quran-font-increase'));

    await waitFor(() => {
      expect(getByText('30px')).toBeTruthy();
    });

    // Toggle transliteration & English translation off
    fireEvent.press(getByTestId('quran-toggle-transliteration'));
    fireEvent.press(getByTestId('quran-toggle-translation'));

    await waitFor(() => {
      expect(queryByTestId('verse-translit-1:1')).toBeNull();
      expect(queryByTestId('verse-translation-1:1')).toBeNull();
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        '@quran:reading_settings',
        expect.stringContaining('"scriptMode":"indopak"')
      );
    });

    // Close settings sheet and swap script quickly from floating toolbar
    fireEvent.press(getByTestId('quran-settings-close'));
    fireEvent.press(getByTestId('quran-script-toggle'));

    await waitFor(() => {
      expect(getByTestId('verse-arabic-1:1').props.children).toBe(
        'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ'
      );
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
    fetchSurahVerses.mockResolvedValueOnce(MOCK_VERSES_FATIHAH);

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
