import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Pressable,
  Modal,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import LiquidGlassSurface from '../components/LiquidGlassSurface';
import {
  fetchChapters,
  fetchSurahVerses,
  QURAN_ATTRIBUTION,
} from '../services/quranService';
import {
  JUZ_CATALOG,
  getJuzForPosition,
  toArabicIndicDigits,
} from '../utils/quranJuzData';

const LAST_READ_STORAGE_KEY = '@quran:last_read';
const SETTINGS_STORAGE_KEY = '@quran:reading_settings';
const BOOKMARKS_STORAGE_KEY = '@quran:bookmarks';

const VERSE_FIELDS = 'text_uthmani,text_indopak,text_indopak_nastaleeq';
const VERSE_TRANSLATIONS = '20,57'; // 20: Saheeh International (EN), 57: Transliteration
const ENGLISH_TRANSLATION_ID = 20;
const TRANSLITERATION_ID = 57;

const MIN_ARABIC_FONT_SIZE = 20;
const MAX_ARABIC_FONT_SIZE = 40;
const DEFAULT_ARABIC_FONT_SIZE = 28;
const FONT_SIZE_STEP = 2;

const DEFAULT_SETTINGS = {
  scriptMode: 'uthmani',
  arabicFontSize: DEFAULT_ARABIC_FONT_SIZE,
  showTransliteration: true,
  showTranslation: true,
};

const clampFontSize = (size) => {
  const numeric = Number(size);
  if (!Number.isFinite(numeric)) return DEFAULT_ARABIC_FONT_SIZE;
  return Math.max(MIN_ARABIC_FONT_SIZE, Math.min(MAX_ARABIC_FONT_SIZE, Math.round(numeric)));
};

const stripHtml = (value) => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<sup\b[^>]*>.*?<\/sup>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

const stripPrivateUseGlyphs = (value) => {
  if (typeof value !== 'string') return '';
  return value.replace(/[\uE000-\uF8FF]/g, '').trim();
};

const getChapterEnglishName = (chapter) =>
  chapter?.name_simple || chapter?.name_complex || `Surah ${chapter?.id ?? ''}`;

const getChapterTranslation = (chapter) =>
  chapter?.translated_name?.name || '';

const formatRevelationPlace = (place) => {
  if (typeof place !== 'string') return '';
  const normalized = place.toLowerCase();
  if (normalized === 'makkah' || normalized === 'meccan' || normalized === 'makki') return 'Makki';
  if (normalized === 'madinah' || normalized === 'medinan' || normalized === 'madani') return 'Madani';
  return '';
};

const getVerseTranslation = (verse) => {
  const list = Array.isArray(verse?.translations) ? verse.translations : [];
  const english =
    list.find((entry) => entry?.resource_id === ENGLISH_TRANSLATION_ID) ||
    list.find((entry) => entry?.resource_id !== TRANSLITERATION_ID);
  if (english && typeof english.text === 'string') return stripHtml(english.text);
  if (typeof verse?.translation === 'string') return stripHtml(verse.translation);
  return '';
};

const getVerseTransliteration = (verse) => {
  const list = Array.isArray(verse?.translations) ? verse.translations : [];
  const translit = list.find((entry) => entry?.resource_id === TRANSLITERATION_ID);
  if (translit && typeof translit.text === 'string') return stripHtml(translit.text);
  if (typeof verse?.transliteration === 'string') return stripHtml(verse.transliteration);
  return '';
};

const getVerseArabicText = (verse, scriptMode) => {
  if (scriptMode === 'indopak') {
    const indoPak =
      (typeof verse?.text_indopak === 'string' && verse.text_indopak.trim()) ||
      stripPrivateUseGlyphs(verse?.text_indopak_nastaleeq);
    if (indoPak) return indoPak;
  }
  return verse?.text_uthmani || '';
};

const getQuranPalette = (isDark) =>
  isDark
    ? {
        surface: '#111315',
        surfaceCard: '#191C1F',
        surfaceSubtle: '#15181B',
        sageSurface: '#23272B',
        sageBorder: '#2A2F35',
        sageWash: 'rgba(85, 191, 131, 0.12)',
        sageWashBorder: 'rgba(85, 191, 131, 0.24)',
        sageGradient: ['#1E3828', '#162B1F', '#102017'],
        heroBorder: 'rgba(85, 191, 131, 0.25)',
        heroLabel: '#55BF83',
        heroTitle: '#FAF9F6',
        heroSubtitle: '#A4ABA5',
        ringTrack: 'rgba(255, 255, 255, 0.14)',
        ringProgress: '#55BF83',
        ringText: '#FAF9F6',
        primary: '#55BF83',
        onPrimary: '#002110',
        onSurface: '#FAF9F6',
        onSurfaceVariant: '#A4ABA5',
        onSageSurface: '#FAF9F6',
        outlineVariant: '#2A2F35',
        ornamentBg: 'rgba(85, 191, 131, 0.14)',
        ornamentBorder: '#55BF83',
        ornamentText: '#55BF83',
        sheetBg: '#191C1F',
        sheetBackdrop: 'rgba(0, 0, 0, 0.65)',
        sheetRowBg: '#15181B',
        selectedScriptBg: 'rgba(85, 191, 131, 0.15)',
        switchTrackOff: '#2A2F35',
        switchThumbOn: '#002110',
        switchThumbOff: '#A4ABA5',
        toolbarBg: 'rgba(25, 28, 31, 0.88)',
      }
    : {
        surface: '#FAF9F6',
        surfaceCard: '#FFFFFF',
        surfaceSubtle: '#FAF9F6',
        sageSurface: '#D8EDD9',
        sageBorder: '#C2E1C5',
        sageWash: '#E7F4E8',
        sageWashBorder: 'transparent',
        sageGradient: ['#58805B', '#507854', '#486F4C'],
        heroBorder: 'transparent',
        heroLabel: 'rgba(255, 255, 255, 0.92)',
        heroTitle: '#FFFFFF',
        heroSubtitle: 'rgba(255, 255, 255, 0.88)',
        ringTrack: 'rgba(255, 255, 255, 0.22)',
        ringProgress: '#FFFFFF',
        ringText: '#FFFFFF',
        primary: '#0E6B4E',
        onPrimary: '#FFFFFF',
        onSurface: '#0B2E20',
        onSurfaceVariant: '#3E4A41',
        onSageSurface: '#0B2E20',
        outlineVariant: '#E2E6E2',
        ornamentBg: '#D8EDD9',
        ornamentBorder: '#0E6B4E',
        ornamentText: '#0B2E20',
        sheetBg: '#FFFFFF',
        sheetBackdrop: 'rgba(17, 19, 21, 0.42)',
        sheetRowBg: '#FAF9F6',
        selectedScriptBg: '#D8EDD9',
        switchTrackOff: '#D4DCD5',
        switchThumbOn: '#FFFFFF',
        switchThumbOff: '#FFFFFF',
        toolbarBg: 'rgba(246, 252, 246, 0.92)',
      };

function ProgressRing({ percentage, trackColor, progressColor, textColor }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const degrees = clamped * 3.6;
  const rightRotation = -135 + Math.min(degrees, 180);
  const leftRotation = -135 + Math.max(degrees - 180, 0);

  return (
    <View style={styles.progressRingWrap} testID="quran-progress-ring">
      <View style={[styles.progressRingTrack, { borderColor: trackColor }]} />

      <View style={styles.progressHalfRight} pointerEvents="none">
        <View
          style={[
            styles.progressHalfCircleRight,
            {
              borderTopColor: progressColor,
              borderRightColor: progressColor,
              transform: [{ rotate: `${rightRotation}deg` }],
            },
          ]}
        />
      </View>

      {degrees > 180 ? (
        <View style={styles.progressHalfLeft} pointerEvents="none">
          <View
            style={[
              styles.progressHalfCircleLeft,
              {
                borderBottomColor: progressColor,
                borderLeftColor: progressColor,
                transform: [{ rotate: `${leftRotation}deg` }],
              },
            ]}
          />
        </View>
      ) : null}

      <Text style={[styles.progressRingLabel, { color: textColor }]}>
        {clamped}%
      </Text>
    </View>
  );
}

function EmeraldSwitch({ value, onToggle, palette, testID, accessibilityLabel }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      onPress={onToggle}
      style={[
        styles.switchTrack,
        {
          backgroundColor: value ? palette.primary : palette.switchTrackOff,
          justifyContent: value ? 'flex-end' : 'flex-start',
        },
      ]}
    >
      <View
        style={[
          styles.switchThumb,
          { backgroundColor: value ? palette.switchThumbOn : palette.switchThumbOff },
        ]}
      />
    </Pressable>
  );
}

export default function QuranScreen({ navigation }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const isDark = theme.mode === 'dark';
  const palette = useMemo(() => getQuranPalette(isDark), [isDark]);

  const [activeTab, setActiveTab] = useState('surah'); // 'surah' | 'juz' | 'bookmarks'
  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [chaptersError, setChaptersError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [lastRead, setLastRead] = useState(null);
  const [bookmarks, setBookmarks] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  const [selectedChapter, setSelectedChapter] = useState(null);
  const [selectedAyahNumber, setSelectedAyahNumber] = useState(1);
  const [verses, setVerses] = useState([]);
  const [versesLoading, setVersesLoading] = useState(false);
  const [versesError, setVersesError] = useState(null);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [audioNotice, setAudioNotice] = useState(null);

  const versesListRef = useRef(null);
  const pendingScrollAyahRef = useRef(null);
  const audioNoticeTimerRef = useRef(null);

  // Hide the bottom floating tab bar while inside the Reader view so the
  // floating Liquid Glass reader bar sits cleanly at the bottom (1:1 Stitch).
  useEffect(() => {
    navigation?.setOptions?.({
      tabBarStyle: selectedChapter ? { display: 'none' } : undefined,
    });
    return () => {
      navigation?.setOptions?.({ tabBarStyle: undefined });
    };
  }, [navigation, selectedChapter]);

  useEffect(() => () => {
    if (audioNoticeTimerRef.current) clearTimeout(audioNoticeTimerRef.current);
  }, []);

  const showAudioBanner = useCallback((message) => {
    setAudioNotice(message);
    if (audioNoticeTimerRef.current) clearTimeout(audioNoticeTimerRef.current);
    audioNoticeTimerRef.current = setTimeout(() => setAudioNotice(null), 3200);
  }, []);

  const loadChapters = useCallback(async () => {
    setChaptersLoading(true);
    setChaptersError(null);
    try {
      const payload = await fetchChapters({ language: 'en' });
      setChapters(Array.isArray(payload?.chapters) ? payload.chapters : []);
    } catch (error) {
      setChaptersError(
        error?.message || 'Unable to load Surahs right now. Please check your connection and try again.'
      );
    } finally {
      setChaptersLoading(false);
    }
  }, []);

  const loadLocalState = useCallback(async () => {
    try {
      const [rawLastRead, rawSettings, rawBookmarks] = await Promise.all([
        AsyncStorage.getItem(LAST_READ_STORAGE_KEY),
        AsyncStorage.getItem(SETTINGS_STORAGE_KEY),
        AsyncStorage.getItem(BOOKMARKS_STORAGE_KEY),
      ]);

      if (rawLastRead) {
        const parsed = JSON.parse(rawLastRead);
        if (parsed && Number.isInteger(parsed.id) && parsed.id >= 1 && parsed.id <= 114) {
          setLastRead(parsed);
        }
      }

      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        if (parsed && typeof parsed === 'object') {
          setSettings({
            scriptMode: parsed.scriptMode === 'indopak' ? 'indopak' : 'uthmani',
            arabicFontSize: clampFontSize(parsed.arabicFontSize),
            showTransliteration:
              typeof parsed.showTransliteration === 'boolean' ? parsed.showTransliteration : true,
            showTranslation:
              typeof parsed.showTranslation === 'boolean' ? parsed.showTranslation : true,
          });
        }
      }

      if (rawBookmarks) {
        const parsed = JSON.parse(rawBookmarks);
        if (Array.isArray(parsed)) {
          setBookmarks(parsed.filter((item) => item && typeof item.verseKey === 'string'));
        }
      }
    } catch {
      // Ignore corrupted local storage
    }
  }, []);

  const updateSettings = useCallback((updater) => {
    setSettings((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      const normalized = {
        scriptMode: next.scriptMode === 'indopak' ? 'indopak' : 'uthmani',
        arabicFontSize: clampFontSize(next.arabicFontSize),
        showTransliteration: Boolean(next.showTransliteration),
        showTranslation: Boolean(next.showTranslation),
      };
      AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized)).catch(() => {});
      return normalized;
    });
  }, []);

  const persistLastRead = useCallback((chapter, ayahNumber = 1, juzNumberOverride) => {
    const safeAyah = Math.max(1, Math.min(Number(ayahNumber) || 1, chapter?.verses_count || 1));
    const entry = {
      id: chapter.id,
      name_simple: getChapterEnglishName(chapter),
      name_arabic: chapter.name_arabic || '',
      verses_count: chapter.verses_count || 0,
      translated_name: chapter.translated_name || null,
      revelation_place: chapter.revelation_place || '',
      ayahNumber: safeAyah,
      juzNumber: juzNumberOverride || getJuzForPosition(chapter.id, safeAyah),
    };
    setLastRead(entry);
    AsyncStorage.setItem(LAST_READ_STORAGE_KEY, JSON.stringify(entry)).catch(() => {});
  }, []);

  useEffect(() => {
    loadChapters();
    loadLocalState();
  }, [loadChapters, loadLocalState]);

  const loadSurah = useCallback(
    async (chapter, targetAyah = 1) => {
      const safeAyah = Math.max(1, Math.min(Number(targetAyah) || 1, chapter?.verses_count || 1));
      setSelectedChapter(chapter);
      setSelectedAyahNumber(safeAyah);
      pendingScrollAyahRef.current = safeAyah > 1 ? safeAyah : null;
      setVerses([]);
      setVersesLoading(true);
      setVersesError(null);
      setAudioNotice(null);
      persistLastRead(chapter, safeAyah);

      try {
        const result = await fetchSurahVerses(chapter.id, {
          fields: VERSE_FIELDS,
          translations: VERSE_TRANSLATIONS,
        });
        const list = Array.isArray(result) ? result : [];
        setVerses(list);
        if (list.length > 0) {
          const matched = list.find((v) => v.verse_number === safeAyah) || list[0];
          if (matched?.juz_number) {
            persistLastRead(chapter, matched.verse_number, matched.juz_number);
          }
        }
      } catch (error) {
        setVersesError(
          error?.message || 'Unable to load this Surah right now. Please check your connection and try again.'
        );
      } finally {
        setVersesLoading(false);
      }
    },
    [persistLastRead]
  );

  // Scroll to target ayah when opening from a Juz or Bookmark
  useEffect(() => {
    const targetAyah = pendingScrollAyahRef.current;
    if (!targetAyah || versesLoading || verses.length === 0) return;
    const index = verses.findIndex((v) => v.verse_number === targetAyah);
    pendingScrollAyahRef.current = null;
    if (index > 0 && versesListRef.current?.scrollToIndex) {
      const timer = setTimeout(() => {
        try {
          versesListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.15 });
        } catch {
          // FlatList fallback handles unmeasured indices
        }
      }, 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [verses, versesLoading]);

  const handleBackToIndex = useCallback(() => {
    setSelectedChapter(null);
    setVerses([]);
    setVersesError(null);
    setSettingsVisible(false);
    setAudioNotice(null);
  }, []);

  const handleSelectVerse = useCallback(
    (verse) => {
      if (!selectedChapter || !verse) return;
      const ayahNum = verse.verse_number || 1;
      setSelectedAyahNumber(ayahNum);
      persistLastRead(selectedChapter, ayahNum, verse.juz_number);
    },
    [persistLastRead, selectedChapter]
  );

  const currentVerseKey = selectedChapter ? `${selectedChapter.id}:${selectedAyahNumber}` : null;

  const isCurrentBookmarked = useMemo(
    () => Boolean(currentVerseKey && bookmarks.some((b) => b.verseKey === currentVerseKey)),
    [bookmarks, currentVerseKey]
  );

  const handleToggleBookmark = useCallback(() => {
    if (!selectedChapter || !currentVerseKey) return;
    setBookmarks((prev) => {
      const exists = prev.some((item) => item.verseKey === currentVerseKey);
      const next = exists
        ? prev.filter((item) => item.verseKey !== currentVerseKey)
        : [
            {
              verseKey: currentVerseKey,
              chapterId: selectedChapter.id,
              ayahNumber: selectedAyahNumber,
              chapterName: getChapterEnglishName(selectedChapter),
              chapterArabic: selectedChapter.name_arabic || '',
              revelationPlace: formatRevelationPlace(selectedChapter.revelation_place),
              versesCount: selectedChapter.verses_count || 0,
              savedAt: Date.now(),
            },
            ...prev,
          ];
      AsyncStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [currentVerseKey, selectedAyahNumber, selectedChapter]);

  const handleOpenJuz = useCallback(
    (juz) => {
      const chapter = chapters.find((c) => c.id === juz.startChapterId) || {
        id: juz.startChapterId,
        name_simple: juz.range.split(' ')[0],
        verses_count: 286,
      };
      loadSurah(chapter, juz.startAyah);
    },
    [chapters, loadSurah]
  );

  const handleOpenBookmark = useCallback(
    (bookmark) => {
      const chapter = chapters.find((c) => c.id === bookmark.chapterId) || {
        id: bookmark.chapterId,
        name_simple: bookmark.chapterName,
        name_arabic: bookmark.chapterArabic,
        verses_count: bookmark.versesCount || 7,
      };
      loadSurah(chapter, bookmark.ayahNumber || 1);
    },
    [chapters, loadSurah]
  );

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter((chapter) => {
      const idStr = String(chapter.id);
      const eng = getChapterEnglishName(chapter).toLowerCase();
      const tr = getChapterTranslation(chapter).toLowerCase();
      const ar = (chapter.name_arabic || '').toLowerCase();
      const rev = formatRevelationPlace(chapter.revelation_place).toLowerCase();
      return (
        idStr.includes(q) ||
        eng.includes(q) ||
        tr.includes(q) ||
        ar.includes(q) ||
        rev.includes(q)
      );
    });
  }, [chapters, searchQuery]);

  const filteredJuz = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return JUZ_CATALOG;
    return JUZ_CATALOG.filter((juz) => {
      const idStr = String(juz.id);
      return (
        idStr.includes(q) ||
        `juz ${idStr}`.includes(q) ||
        juz.name.toLowerCase().includes(q) ||
        juz.range.toLowerCase().includes(q) ||
        juz.arabicName.includes(q)
      );
    });
  }, [searchQuery]);

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (bm) =>
        bm.chapterName.toLowerCase().includes(q) ||
        bm.verseKey.toLowerCase().includes(q) ||
        (bm.chapterArabic || '').includes(q)
    );
  }, [bookmarks, searchQuery]);

  const continueChapter = useMemo(() => {
    if (lastRead) {
      const match = chapters.find((c) => c.id === lastRead.id);
      return match ? { ...match, ayahNumber: lastRead.ayahNumber || 1, juzNumber: lastRead.juzNumber } : lastRead;
    }
    return chapters[0] ? { ...chapters[0], ayahNumber: 1, juzNumber: 1 } : null;
  }, [chapters, lastRead]);

  const continueAyah = continueChapter?.ayahNumber || 1;
  const continueTotalAyahs = continueChapter?.verses_count || 7;
  const continueJuz =
    continueChapter?.juzNumber ||
    getJuzForPosition(continueChapter?.id || 1, continueAyah);
  const continueProgressPct = Math.max(
    1,
    Math.min(100, Math.round((continueAyah / Math.max(continueTotalAyahs, 1)) * 100))
  );
  const scriptDisplayName = settings.scriptMode === 'indopak' ? 'IndoPak' : 'Uthmani';

  const activeReaderJuz = useMemo(() => {
    const activeVerse = verses.find((v) => v.verse_number === selectedAyahNumber) || verses[0];
    if (activeVerse?.juz_number) return activeVerse.juz_number;
    if (selectedChapter) return getJuzForPosition(selectedChapter.id, selectedAyahNumber);
    return 1;
  }, [verses, selectedAyahNumber, selectedChapter]);

  const renderSurahItem = useCallback(
    ({ item }) => {
      const englishName = getChapterEnglishName(item);
      const revLabel = formatRevelationPlace(item.revelation_place);

      return (
        <TouchableOpacity
          testID={`surah-row-${item.id}`}
          style={[
            styles.indexCard,
            {
              backgroundColor: palette.surfaceCard,
              borderColor: palette.outlineVariant,
            },
          ]}
          onPress={() => loadSurah(item, 1)}
          activeOpacity={0.78}
        >
          <View style={styles.indexCardLeft}>
            <View
              style={[
                styles.numberCircle,
                {
                  backgroundColor: palette.sageSurface,
                  borderColor: palette.sageBorder,
                },
              ]}
            >
              <Text style={[styles.numberCircleText, { color: palette.primary }]}>
                {item.id}
              </Text>
            </View>

            <View style={styles.indexCardBody}>
              <Text
                style={[styles.indexCardTitle, { color: palette.onSurface }]}
                numberOfLines={1}
              >
                {englishName}
              </Text>
              <View style={styles.surahMetaRow}>
                {revLabel ? (
                  <View
                    style={[
                      styles.revelationPill,
                      { backgroundColor: palette.sageSurface },
                    ]}
                  >
                    <Text
                      style={[
                        styles.revelationPillText,
                        { color: isDark ? palette.onSurfaceVariant : palette.onSageSurface },
                      ]}
                    >
                      {revLabel}
                    </Text>
                  </View>
                ) : null}
                <Text
                  style={[styles.indexCardMeta, { color: palette.onSurfaceVariant }]}
                  numberOfLines={1}
                >
                  {item.verses_count} Ayahs
                </Text>
              </View>
            </View>
          </View>

          <Text style={[styles.indexCardArabic, { color: palette.primary }]}>
            {item.name_arabic || ''}
          </Text>
        </TouchableOpacity>
      );
    },
    [isDark, loadSurah, palette]
  );

  const renderJuzItem = useCallback(
    ({ item }) => (
      <TouchableOpacity
        testID={`juz-row-${item.id}`}
        style={[
          styles.indexCard,
          {
            backgroundColor: palette.surfaceCard,
            borderColor: palette.outlineVariant,
          },
        ]}
        onPress={() => handleOpenJuz(item)}
        activeOpacity={0.78}
      >
        <View style={styles.indexCardLeft}>
          <View
            style={[
              styles.numberCircle,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
          >
            <Text style={[styles.numberCircleText, { color: palette.primary }]}>
              {item.id}
            </Text>
          </View>
          <View style={styles.indexCardBody}>
            <Text
              style={[styles.indexCardTitle, { color: palette.onSurface }]}
              numberOfLines={1}
            >
              Juz {item.id} · {item.name}
            </Text>
            <Text
              style={[styles.indexCardMeta, { color: palette.onSurfaceVariant }]}
              numberOfLines={1}
            >
              {item.range}
            </Text>
          </View>
        </View>
        <Text style={[styles.indexCardArabic, { color: palette.primary }]}>
          {item.arabicName}
        </Text>
      </TouchableOpacity>
    ),
    [handleOpenJuz, palette]
  );

  const renderBookmarkItem = useCallback(
    ({ item }) => (
      <TouchableOpacity
        testID={`bookmark-row-${item.verseKey}`}
        style={[
          styles.indexCard,
          {
            backgroundColor: palette.surfaceCard,
            borderColor: palette.outlineVariant,
          },
        ]}
        onPress={() => handleOpenBookmark(item)}
        activeOpacity={0.78}
      >
        <View style={styles.indexCardLeft}>
          <View
            style={[
              styles.numberCircle,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
          >
            <Text style={[styles.numberCircleText, { color: palette.primary }]}>
              {item.chapterId}
            </Text>
          </View>
          <View style={styles.indexCardBody}>
            <Text
              style={[styles.indexCardTitle, { color: palette.onSurface }]}
              numberOfLines={1}
            >
              {item.chapterName} · {item.verseKey}
            </Text>
            <Text
              style={[styles.indexCardMeta, { color: palette.onSurfaceVariant }]}
              numberOfLines={1}
            >
              Ayah {item.ayahNumber}
              {item.revelationPlace ? ` · ${item.revelationPlace}` : ''}
            </Text>
          </View>
        </View>
        <Ionicons name="bookmark" size={20} color={palette.primary} />
      </TouchableOpacity>
    ),
    [handleOpenBookmark, palette]
  );

  const renderVerseItem = useCallback(
    ({ item, index }) => {
      const isActive = item.verse_number === selectedAyahNumber;
      const arabicText = getVerseArabicText(item, settings.scriptMode);
      const transliteration = getVerseTransliteration(item);
      const translation = getVerseTranslation(item);
      const isLast = index === verses.length - 1;

      return (
        <Pressable
          testID={`verse-card-${item.verse_key}`}
          onPress={() => handleSelectVerse(item)}
          accessibilityRole="button"
          accessibilityState={{ selected: isActive }}
          style={[
            styles.ayahFlowRow,
            !isActive && !isLast && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: palette.outlineVariant,
            },
            isActive && [
              styles.ayahFlowRowActive,
              {
                backgroundColor: palette.sageWash,
                borderColor: palette.sageWashBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ],
          ]}
        >
          <View style={styles.ayahArabicRow}>
            <View
              style={[
                styles.ayahOrnament,
                {
                  backgroundColor: palette.ornamentBg,
                  borderColor: palette.ornamentBorder,
                },
              ]}
            >
              <Text style={[styles.ayahOrnamentText, { color: palette.ornamentText }]}>
                {toArabicIndicDigits(item.verse_number)}
              </Text>
            </View>
            <Text
              testID={`verse-arabic-${item.verse_key}`}
              style={[
                styles.arabicText,
                {
                  color: palette.onSurface,
                  fontSize: settings.arabicFontSize,
                  lineHeight: Math.round(settings.arabicFontSize * 1.68),
                },
              ]}
            >
              {arabicText}
            </Text>
          </View>

          {settings.showTransliteration && transliteration ? (
            <Text
              testID={`verse-translit-${item.verse_key}`}
              style={[styles.transliterationText, { color: palette.primary }]}
            >
              {transliteration}
            </Text>
          ) : null}

          {settings.showTranslation && translation ? (
            <Text
              testID={`verse-translation-${item.verse_key}`}
              style={[
                styles.translationText,
                { color: isActive ? palette.onSurface : palette.onSurfaceVariant },
              ]}
            >
              {translation}
            </Text>
          ) : null}
        </Pressable>
      );
    },
    [
      handleSelectVerse,
      isDark,
      palette,
      selectedAyahNumber,
      settings.arabicFontSize,
      settings.scriptMode,
      settings.showTranslation,
      settings.showTransliteration,
      verses.length,
    ]
  );

  // =========================================================================
  // READER VIEW (QuranReader.html + QuranReaderSettings.html 1:1)
  // =========================================================================
  if (selectedChapter) {
    const englishName = getChapterEnglishName(selectedChapter);
    const translationName = getChapterTranslation(selectedChapter);
    const revLabel = formatRevelationPlace(selectedChapter.revelation_place);
    const readerMetaParts = [
      revLabel,
      `${selectedChapter.verses_count} Ayahs`,
      `Juz ${activeReaderJuz}`,
    ].filter(Boolean);
    const showBismillahBanner = selectedChapter.id !== 9;

    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: palette.surface }]}
        edges={['top']}
      >
        {/* Contextual Reader Header */}
        <View style={styles.readerHeader}>
          <TouchableOpacity
            testID="quran-back-button"
            style={[
              styles.circleIconButton,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
            onPress={handleBackToIndex}
            accessibilityLabel="Back to Surah Index"
          >
            <Ionicons name="arrow-back" size={20} color={palette.onSageSurface} />
          </TouchableOpacity>

          <View style={styles.readerHeaderCenter}>
            <Text
              style={[styles.readerHeaderTitle, { color: palette.onSurface }]}
              numberOfLines={1}
            >
              {englishName}
            </Text>
            <Text
              style={[styles.readerHeaderSubtitle, { color: palette.onSurfaceVariant }]}
              numberOfLines={1}
            >
              {readerMetaParts.join(' · ')}
            </Text>
          </View>

          <TouchableOpacity
            testID="quran-bookmark-button"
            style={[
              styles.circleIconButton,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
            onPress={handleToggleBookmark}
            accessibilityLabel={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark Ayah'}
            accessibilityState={{ selected: isCurrentBookmarked }}
          >
            <Ionicons
              name={isCurrentBookmarked ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={palette.primary}
            />
          </TouchableOpacity>
        </View>

        {audioNotice ? (
          <View
            testID="quran-audio-notice"
            style={[
              styles.audioNoticeBanner,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
          >
            <MaterialIcons name="graphic-eq" size={16} color={palette.primary} />
            <Text style={[styles.audioNoticeText, { color: palette.onSageSurface }]}>
              {audioNotice}
            </Text>
          </View>
        ) : null}

        {versesLoading ? (
          <View style={styles.centerState} testID="quran-verses-loading">
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
              Loading verses...
            </Text>
          </View>
        ) : versesError ? (
          <View style={styles.centerState} testID="quran-verses-error">
            <Ionicons name="cloud-offline-outline" size={44} color={palette.onSurfaceVariant} />
            <Text style={[styles.errorTitle, { color: palette.onSurface }]}>
              Unable to Load Surah
            </Text>
            <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
              {versesError}
            </Text>
            <TouchableOpacity
              testID="quran-verses-retry"
              style={[styles.retryButton, { backgroundColor: palette.primary }]}
              onPress={() => loadSurah(selectedChapter, selectedAyahNumber)}
            >
              <Text style={[styles.retryButtonText, { color: palette.onPrimary }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            ref={versesListRef}
            data={verses}
            keyExtractor={(item) => item.verse_key}
            renderItem={renderVerseItem}
            contentContainerStyle={[
              styles.versesListContent,
              { paddingBottom: Math.max(insets.bottom + 112, 120) },
            ]}
            showsVerticalScrollIndicator={false}
            onScrollToIndexFailed={({ index }) => {
              versesListRef.current?.scrollToOffset?.({
                offset: Math.max(0, index * 140),
                animated: true,
              });
            }}
            ListHeaderComponent={
              showBismillahBanner ? (
                <View
                  testID="quran-bismillah-banner"
                  style={[
                    styles.bismillahCardWrap,
                    isDark && { borderColor: palette.heroBorder, borderWidth: 1 },
                  ]}
                >
                  <LinearGradient
                    colors={palette.sageGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.bismillahCard}
                  >
                    <Text style={[styles.bismillahArabic, { color: palette.heroTitle }]}>
                      بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                    </Text>
                    <Text
                      style={[
                        styles.bismillahSubtitle,
                        { color: isDark ? palette.primary : palette.heroLabel },
                      ]}
                    >
                      Surah {selectedChapter.id}
                      {translationName ? ` · ${translationName}` : ''}
                    </Text>
                  </LinearGradient>
                </View>
              ) : null
            }
            ListFooterComponent={
              <Text style={[styles.attribution, { color: palette.onSurfaceVariant }]}>
                {QURAN_ATTRIBUTION}
              </Text>
            }
          />
        )}

        {/* Floating Liquid Glass Bottom Reader Bar */}
        <View
          pointerEvents="box-none"
          style={[
            styles.readerToolbarOuter,
            { bottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <LiquidGlassSurface
            testID="quran-reader-toolbar"
            borderRadius={999}
            interactive
            style={[styles.readerToolbarGlass, { backgroundColor: palette.toolbarBg }]}
          >
            <View style={styles.readerToolbarRow}>
              <TouchableOpacity
                testID="quran-settings-button"
                accessibilityLabel="Reading Settings"
                onPress={() => setSettingsVisible(true)}
                style={styles.toolbarAaButton}
                activeOpacity={0.75}
              >
                <Text style={[styles.toolbarAaText, { color: palette.onSageSurface }]}>Aa</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="quran-script-toggle"
                accessibilityLabel="Switch Arabic Script"
                onPress={() =>
                  updateSettings((prev) => ({
                    ...prev,
                    scriptMode: prev.scriptMode === 'uthmani' ? 'indopak' : 'uthmani',
                  }))
                }
                style={[
                  styles.toolbarScriptPill,
                  {
                    backgroundColor: palette.sageSurface,
                    borderColor: palette.sageBorder,
                  },
                ]}
                activeOpacity={0.78}
              >
                <Text style={[styles.toolbarScriptText, { color: palette.onSageSurface }]}>
                  {scriptDisplayName}
                </Text>
                <Ionicons
                  name="swap-horizontal"
                  size={15}
                  color={isDark ? palette.primary : palette.onSageSurface}
                />
              </TouchableOpacity>

              <TouchableOpacity
                testID="quran-listen-button"
                accessibilityLabel="Listen to Surah Recitation"
                onPress={() =>
                  showAudioBanner(
                    `Recitation playback for ${englishName} is coming in Phase 2`
                  )
                }
                style={[
                  styles.toolbarListenPill,
                  { backgroundColor: palette.primary },
                ]}
                activeOpacity={0.82}
              >
                <Ionicons name="play" size={14} color={palette.onPrimary} />
                <Text style={[styles.toolbarListenText, { color: palette.onPrimary }]}>
                  Listen
                </Text>
              </TouchableOpacity>
            </View>
          </LiquidGlassSurface>
        </View>

        {/* Reading Settings Bottom Sheet (QuranReaderSettings.html 1:1) */}
        <Modal
          visible={settingsVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setSettingsVisible(false)}
        >
          <View style={[styles.sheetBackdrop, { backgroundColor: palette.sheetBackdrop }]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setSettingsVisible(false)}
              accessibilityLabel="Dismiss Reading Settings"
            />
            <View
              testID="quran-settings-sheet"
              style={[
                styles.sheetContainer,
                {
                  backgroundColor: palette.sheetBg,
                  borderColor: palette.outlineVariant,
                  paddingBottom: Math.max(insets.bottom + 20, 28),
                },
              ]}
            >
              <View style={[styles.sheetHandle, { backgroundColor: palette.outlineVariant }]} />

              <View style={styles.sheetHeader}>
                <View>
                  <Text style={[styles.sheetTitle, { color: palette.onSurface }]}>
                    Reading Settings
                  </Text>
                  <Text style={[styles.sheetSubtitle, { color: palette.onSurfaceVariant }]}>
                    Script, text size &amp; translation
                  </Text>
                </View>
                <TouchableOpacity
                  testID="quran-settings-close"
                  accessibilityLabel="Close reading settings"
                  onPress={() => setSettingsVisible(false)}
                  style={[
                    styles.sheetCloseButton,
                    {
                      backgroundColor: palette.sheetRowBg,
                      borderColor: palette.outlineVariant,
                    },
                  ]}
                >
                  <Ionicons name="close" size={18} color={palette.onSurfaceVariant} />
                </TouchableOpacity>
              </View>

              {/* Arabic Script 2-column Picker */}
              <View style={styles.sheetSection}>
                <Text style={[styles.sheetSectionLabel, { color: palette.onSurfaceVariant }]}>
                  ARABIC SCRIPT
                </Text>
                <View style={styles.scriptCardsRow}>
                  {[
                    { id: 'uthmani', label: 'Uthmani', preview: 'بِسْمِ ٱللَّهِ' },
                    { id: 'indopak', label: 'IndoPak', preview: 'بِسۡمِ اللهِ' },
                  ].map((option) => {
                    const selected = settings.scriptMode === option.id;
                    return (
                      <TouchableOpacity
                        key={option.id}
                        testID={`quran-script-option-${option.id}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => updateSettings({ scriptMode: option.id })}
                        activeOpacity={0.8}
                        style={[
                          styles.scriptCard,
                          {
                            backgroundColor: selected
                              ? palette.selectedScriptBg
                              : palette.sheetRowBg,
                            borderColor: selected ? palette.primary : palette.outlineVariant,
                            borderWidth: selected ? 1.5 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.scriptCardTitle,
                            { color: palette.onSurface },
                          ]}
                        >
                          {option.label}
                        </Text>
                        <Text
                          style={[
                            styles.scriptCardPreview,
                            {
                              color: selected ? palette.primary : palette.onSurfaceVariant,
                            },
                          ]}
                        >
                          {option.preview}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Arabic Size & Translation Toggles */}
              <View style={styles.sheetRowsGroup}>
                <View
                  style={[
                    styles.sheetRow,
                    {
                      backgroundColor: palette.sheetRowBg,
                      borderColor: palette.outlineVariant,
                    },
                  ]}
                >
                  <Text style={[styles.sheetRowLabel, { color: palette.onSurface }]}>
                    Arabic Text Size
                  </Text>
                  <View style={styles.fontSizeControls}>
                    <TouchableOpacity
                      testID="quran-font-decrease"
                      accessibilityLabel="Decrease Arabic font size"
                      disabled={settings.arabicFontSize <= MIN_ARABIC_FONT_SIZE}
                      onPress={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          arabicFontSize: clampFontSize(prev.arabicFontSize - FONT_SIZE_STEP),
                        }))
                      }
                      style={[
                        styles.fontStepButton,
                        {
                          backgroundColor: palette.surfaceCard,
                          borderColor: palette.outlineVariant,
                          opacity: settings.arabicFontSize <= MIN_ARABIC_FONT_SIZE ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.fontStepText, { color: palette.onSurface }]}>A-</Text>
                    </TouchableOpacity>

                    <Text
                      testID="quran-font-size-value"
                      style={[styles.fontSizeValue, { color: palette.primary }]}
                    >
                      {settings.arabicFontSize}px
                    </Text>

                    <TouchableOpacity
                      testID="quran-font-increase"
                      accessibilityLabel="Increase Arabic font size"
                      disabled={settings.arabicFontSize >= MAX_ARABIC_FONT_SIZE}
                      onPress={() =>
                        updateSettings((prev) => ({
                          ...prev,
                          arabicFontSize: clampFontSize(prev.arabicFontSize + FONT_SIZE_STEP),
                        }))
                      }
                      style={[
                        styles.fontStepButton,
                        {
                          backgroundColor: palette.surfaceCard,
                          borderColor: palette.outlineVariant,
                          opacity: settings.arabicFontSize >= MAX_ARABIC_FONT_SIZE ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.fontStepText, { color: palette.onSurface }]}>A+</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View
                  style={[
                    styles.sheetRow,
                    {
                      backgroundColor: palette.sheetRowBg,
                      borderColor: palette.outlineVariant,
                    },
                  ]}
                >
                  <Text style={[styles.sheetRowLabel, { color: palette.onSurface }]}>
                    Transliteration
                  </Text>
                  <EmeraldSwitch
                    testID="quran-toggle-transliteration"
                    accessibilityLabel="Toggle Transliteration"
                    value={settings.showTransliteration}
                    onToggle={() =>
                      updateSettings((prev) => ({
                        ...prev,
                        showTransliteration: !prev.showTransliteration,
                      }))
                    }
                    palette={palette}
                  />
                </View>

                <View
                  style={[
                    styles.sheetRow,
                    {
                      backgroundColor: palette.sheetRowBg,
                      borderColor: palette.outlineVariant,
                    },
                  ]}
                >
                  <Text style={[styles.sheetRowLabel, { color: palette.onSurface }]}>
                    English Translation
                  </Text>
                  <EmeraldSwitch
                    testID="quran-toggle-translation"
                    accessibilityLabel="Toggle English Translation"
                    value={settings.showTranslation}
                    onToggle={() =>
                      updateSettings((prev) => ({
                        ...prev,
                        showTranslation: !prev.showTranslation,
                      }))
                    }
                    palette={palette}
                  />
                </View>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // QURAN INDEX VIEW (QuranIndex.html 1:1)
  // =========================================================================
  const indexData =
    activeTab === 'surah'
      ? chaptersLoading || chaptersError
        ? []
        : filteredChapters
      : activeTab === 'juz'
      ? filteredJuz
      : filteredBookmarks;

  const renderIndexItem =
    activeTab === 'surah'
      ? renderSurahItem
      : activeTab === 'juz'
      ? renderJuzItem
      : renderBookmarkItem;

  const keyExtractor =
    activeTab === 'surah'
      ? (item) => `surah-${item.id}`
      : activeTab === 'juz'
      ? (item) => `juz-${item.id}`
      : (item) => `bookmark-${item.verseKey}`;

  const renderEmptyComponent = () => {
    if (activeTab === 'surah') {
      if (chaptersLoading) {
        return (
          <View style={styles.centerState} testID="quran-loading">
            <ActivityIndicator size="large" color={palette.primary} />
            <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
              Loading Surahs...
            </Text>
          </View>
        );
      }
      if (chaptersError) {
        return (
          <View style={styles.centerState} testID="quran-error">
            <Ionicons name="cloud-offline-outline" size={44} color={palette.onSurfaceVariant} />
            <Text style={[styles.errorTitle, { color: palette.onSurface }]}>
              Unable to Load Quran
            </Text>
            <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
              {chaptersError}
            </Text>
            <TouchableOpacity
              testID="quran-retry-button"
              style={[styles.retryButton, { backgroundColor: palette.primary }]}
              onPress={loadChapters}
            >
              <Text style={[styles.retryButtonText, { color: palette.onPrimary }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        );
      }
    }

    if (activeTab === 'bookmarks' && !searchQuery.trim()) {
      return (
        <View style={styles.centerState} testID="quran-bookmarks-empty">
          <View
            style={[
              styles.emptyIconCircle,
              {
                backgroundColor: palette.sageSurface,
                borderColor: palette.sageBorder,
              },
            ]}
          >
            <Ionicons name="bookmark-outline" size={26} color={palette.primary} />
          </View>
          <Text style={[styles.errorTitle, { color: palette.onSurface }]}>
            No Bookmarks Yet
          </Text>
          <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
            Tap the bookmark icon while reading any Surah to save your place here.
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.centerState} testID="quran-empty-search">
        <Text style={[styles.stateText, { color: palette.onSurfaceVariant }]}>
          No results match &quot;{searchQuery}&quot;.
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: palette.surface }]}
      edges={['top']}
    >
      <FlatList
        data={indexData}
        keyExtractor={keyExtractor}
        renderItem={renderIndexItem}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.indexListContent,
          { paddingBottom: Math.max(insets.bottom + 116, 128) },
        ]}
        ListHeaderComponent={
          <View style={styles.indexHeaderStack}>
            {/* Editorial Header */}
            <View style={styles.topHeader}>
              <View>
                <Text style={[styles.headerTitle, { color: palette.onSurface }]}>
                  Al-Quran
                </Text>
                <Text style={[styles.headerSubtitle, { color: palette.onSurfaceVariant }]}>
                  Study Companion
                </Text>
              </View>

              <TouchableOpacity
                testID="quran-reciter-pill"
                accessibilityLabel="Open Recitation Player"
                onPress={() =>
                  showAudioBanner('Reciter audio (Mishary Rashid Alafasy) arrives in Phase 2')
                }
                activeOpacity={0.78}
                style={[
                  styles.reciterPill,
                  {
                    backgroundColor: palette.sageSurface,
                    borderColor: palette.sageBorder,
                  },
                ]}
              >
                <MaterialIcons name="graphic-eq" size={16} color={palette.primary} />
                <Text style={[styles.reciterPillText, { color: palette.onSageSurface }]}>
                  Reciter
                </Text>
              </TouchableOpacity>
            </View>

            {audioNotice ? (
              <View
                testID="quran-audio-notice"
                style={[
                  styles.audioNoticeBannerInline,
                  {
                    backgroundColor: palette.sageSurface,
                    borderColor: palette.sageBorder,
                  },
                ]}
              >
                <MaterialIcons name="graphic-eq" size={16} color={palette.primary} />
                <Text style={[styles.audioNoticeText, { color: palette.onSageSurface }]}>
                  {audioNotice}
                </Text>
              </View>
            ) : null}

            {/* Continue Reading Hero Card */}
            {continueChapter ? (
              <TouchableOpacity
                testID="quran-continue-card"
                activeOpacity={0.86}
                onPress={() => loadSurah(continueChapter, continueAyah)}
                style={[
                  styles.continueCardWrapper,
                  isDark && { borderColor: palette.heroBorder, borderWidth: 1 },
                ]}
              >
                <LinearGradient
                  colors={palette.sageGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.continueCard}
                >
                  <View style={styles.continueCardRow}>
                    <View style={styles.continueCardTextCol}>
                      <Text
                        style={[styles.continueEyebrow, { color: palette.heroLabel }]}
                        numberOfLines={1}
                      >
                        Continue Reading · Juz {continueJuz}
                      </Text>
                      <Text
                        style={[styles.continueTitle, { color: palette.heroTitle }]}
                        numberOfLines={1}
                      >
                        {getChapterEnglishName(continueChapter)}
                      </Text>
                      <Text
                        style={[styles.continueSubtitle, { color: palette.heroSubtitle }]}
                        numberOfLines={1}
                      >
                        Ayah {continueAyah} of {continueTotalAyahs} · {scriptDisplayName} Script
                      </Text>
                    </View>

                    <ProgressRing
                      percentage={continueProgressPct}
                      trackColor={palette.ringTrack}
                      progressColor={palette.ringProgress}
                      textColor={palette.ringText}
                    />
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            ) : null}

            {/* Rounded White Search Pill */}
            <View
              style={[
                styles.searchPill,
                {
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.outlineVariant,
                },
              ]}
            >
              <Ionicons name="search" size={18} color={palette.onSurfaceVariant} />
              <TextInput
                testID="quran-search-input"
                style={[styles.searchInput, { color: palette.onSurface }]}
                placeholder="Search Surah, Ayah, or Juz..."
                placeholderTextColor={palette.onSurfaceVariant}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                autoCorrect={false}
              />
              {searchQuery ? (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={18} color={palette.onSurfaceVariant} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Segmented Pill Tabs: Surah | Juz | Bookmarks */}
            <View
              accessibilityRole="tablist"
              style={[
                styles.segmentedBar,
                {
                  backgroundColor: palette.sageSurface,
                  borderColor: palette.sageBorder,
                },
              ]}
            >
              {[
                { key: 'surah', label: 'Surah' },
                { key: 'juz', label: 'Juz' },
                { key: 'bookmarks', label: 'Bookmarks' },
              ].map((tab) => {
                const isSelected = activeTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    testID={`quran-tab-${tab.key}`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setActiveTab(tab.key)}
                    activeOpacity={0.8}
                    style={[
                      styles.segmentedTab,
                      isSelected && { backgroundColor: palette.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedTabText,
                        {
                          color: isSelected
                            ? palette.onPrimary
                            : isDark
                            ? palette.onSurfaceVariant
                            : palette.onSageSurface,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={renderEmptyComponent}
        ListFooterComponent={
          !chaptersLoading && !chaptersError ? (
            <Text style={[styles.attribution, { color: palette.onSurfaceVariant }]}>
              {QURAN_ATTRIBUTION}
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const CARD_SHADOW = Platform.select({
  ios: {
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  android: {
    elevation: 1,
  },
  default: {},
});

const HERO_SHADOW = Platform.select({
  ios: {
    shadowColor: '#0B2E20',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
  },
  android: {
    elevation: 4,
  },
  default: {},
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  indexListContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  indexHeaderStack: {
    gap: 16,
    marginBottom: 14,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  headerTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  headerSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 2,
  },
  reciterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  reciterPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  audioNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  audioNoticeBannerInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  audioNoticeText: {
    flex: 1,
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  continueCardWrapper: {
    borderRadius: 24,
    overflow: 'hidden',
    ...HERO_SHADOW,
  },
  continueCard: {
    padding: 20,
    borderRadius: 24,
  },
  continueCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  continueCardTextCol: {
    flex: 1,
    gap: 4,
  },
  continueEyebrow: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    letterSpacing: 0.2,
  },
  continueTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 22,
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  continueSubtitle: {
    fontFamily: 'Syne-Regular',
    fontSize: 13,
    marginTop: 2,
  },
  progressRingWrap: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRingTrack: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 5,
  },
  progressHalfRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 32,
    height: 64,
    overflow: 'hidden',
  },
  progressHalfCircleRight: {
    position: 'absolute',
    top: 0,
    left: -32,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 5,
    borderColor: 'transparent',
  },
  progressHalfLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 32,
    height: 64,
    overflow: 'hidden',
  },
  progressHalfCircleLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 5,
    borderColor: 'transparent',
  },
  progressRingLabel: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    height: 48,
    gap: 10,
    ...CARD_SHADOW,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Syne-Regular',
    fontSize: 14,
    paddingVertical: 0,
  },
  segmentedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentedTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 8,
  },
  segmentedTabText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  indexCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 10,
    gap: 12,
    ...CARD_SHADOW,
  },
  indexCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  numberCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberCircleText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  indexCardBody: {
    flex: 1,
    gap: 4,
  },
  indexCardTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 15,
  },
  surahMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  revelationPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  revelationPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  indexCardMeta: {
    fontFamily: 'Syne-Regular',
    fontSize: 13,
  },
  indexCardArabic: {
    fontSize: 22,
    fontWeight: '700',
    writingDirection: 'rtl',
  },
  // Reader View Styles
  readerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 12,
  },
  circleIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerHeaderCenter: {
    flex: 1,
    alignItems: 'center',
  },
  readerHeaderTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 15,
  },
  readerHeaderSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 2,
  },
  bismillahCardWrap: {
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 8,
    ...HERO_SHADOW,
  },
  bismillahCard: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    alignItems: 'center',
  },
  bismillahArabic: {
    fontSize: 28,
    lineHeight: 46,
    fontWeight: '700',
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  bismillahSubtitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
    marginTop: 6,
  },
  versesListContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  ayahFlowRow: {
    paddingVertical: 20,
    gap: 8,
  },
  ayahFlowRowActive: {
    paddingHorizontal: 14,
    marginHorizontal: -14,
    borderRadius: 20,
  },
  ayahArabicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  ayahOrnament: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ayahOrnamentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  arabicText: {
    flexShrink: 1,
    textAlign: 'right',
    writingDirection: 'rtl',
    fontWeight: '600',
  },
  transliterationText: {
    fontFamily: 'Syne-Bold',
    fontStyle: 'italic',
    fontSize: 12.5,
    lineHeight: 18,
  },
  translationText: {
    fontFamily: 'Syne-Regular',
    fontSize: 14,
    lineHeight: 21,
  },
  // Floating Liquid Glass Reader Toolbar
  readerToolbarOuter: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  readerToolbarGlass: {
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  readerToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolbarAaButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  toolbarAaText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 14,
  },
  toolbarScriptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  toolbarScriptText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  toolbarListenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  toolbarListenText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  // Reading Settings Bottom Sheet
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 18,
  },
  sheetSubtitle: {
    fontFamily: 'Syne-Regular',
    fontSize: 12,
    marginTop: 2,
  },
  sheetCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSection: {
    gap: 8,
  },
  sheetSectionLabel: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  scriptCardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  scriptCard: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    gap: 6,
  },
  scriptCardTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  scriptCardPreview: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  sheetRowsGroup: {
    gap: 10,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  sheetRowLabel: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
  },
  fontSizeControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fontStepButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontStepText: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 11,
  },
  fontSizeValue: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    minWidth: 38,
    textAlign: 'center',
  },
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    flexDirection: 'row',
    alignItems: 'center',
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  // Empty / Error / Loading States
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 16,
    marginTop: 4,
  },
  stateText: {
    fontFamily: 'Syne-Regular',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 999,
  },
  retryButtonText: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
  },
  attribution: {
    fontFamily: 'Syne-Regular',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 14,
  },
});
