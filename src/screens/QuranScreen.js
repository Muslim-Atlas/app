import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import {
  fetchChapters,
  fetchSurahVerses,
  QURAN_ATTRIBUTION,
} from '../services/quranService';

const LAST_READ_STORAGE_KEY = '@quran:last_read';

const stripHtml = (value) => {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, '').trim();
};

const getChapterEnglishName = (chapter) =>
  chapter?.name_simple || chapter?.name_complex || `Surah ${chapter?.id ?? ''}`;

const getChapterTranslation = (chapter) =>
  chapter?.translated_name?.name || '';

const getVerseTranslation = (verse) => {
  const first = Array.isArray(verse?.translations) ? verse.translations[0] : null;
  if (first && typeof first.text === 'string') return stripHtml(first.text);
  if (typeof verse?.translation === 'string') return stripHtml(verse.translation);
  return '';
};

export default function QuranScreen() {
  const { theme } = useTheme();
  const isDark = theme.mode === 'dark';

  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [chaptersError, setChaptersError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [lastRead, setLastRead] = useState(null);

  const [selectedChapter, setSelectedChapter] = useState(null);
  const [verses, setVerses] = useState([]);
  const [versesLoading, setVersesLoading] = useState(false);
  const [versesError, setVersesError] = useState(null);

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

  const loadLastRead = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(LAST_READ_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Number.isInteger(parsed.id) && parsed.id >= 1 && parsed.id <= 114) {
        setLastRead(parsed);
      }
    } catch {
      // Ignore corrupted local state
    }
  }, []);

  const persistLastRead = useCallback(async (chapter) => {
    const entry = {
      id: chapter.id,
      name_simple: getChapterEnglishName(chapter),
      name_arabic: chapter.name_arabic || '',
      verses_count: chapter.verses_count || 0,
      translated_name: chapter.translated_name || null,
    };
    setLastRead(entry);
    try {
      await AsyncStorage.setItem(LAST_READ_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // Non-fatal persistence failure
    }
  }, []);

  useEffect(() => {
    loadChapters();
    loadLastRead();
  }, [loadChapters, loadLastRead]);

  const loadSurah = useCallback(async (chapter) => {
    setSelectedChapter(chapter);
    setVerses([]);
    setVersesLoading(true);
    setVersesError(null);
    persistLastRead(chapter);

    try {
      const result = await fetchSurahVerses(chapter.id);
      setVerses(Array.isArray(result) ? result : []);
    } catch (error) {
      setVersesError(
        error?.message || 'Unable to load this Surah right now. Please check your connection and try again.'
      );
    } finally {
      setVersesLoading(false);
    }
  }, [persistLastRead]);

  const handleBackToIndex = useCallback(() => {
    setSelectedChapter(null);
    setVerses([]);
    setVersesError(null);
  }, []);

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter((chapter) => {
      const idStr = String(chapter.id);
      const eng = getChapterEnglishName(chapter).toLowerCase();
      const tr = getChapterTranslation(chapter).toLowerCase();
      const ar = (chapter.name_arabic || '').toLowerCase();
      return idStr.includes(q) || eng.includes(q) || tr.includes(q) || ar.includes(q);
    });
  }, [chapters, searchQuery]);

  const continueChapter = useMemo(() => {
    if (lastRead) {
      const match = chapters.find((c) => c.id === lastRead.id);
      return match || lastRead;
    }
    return chapters[0] || null;
  }, [chapters, lastRead]);

  const renderSurahItem = ({ item }) => {
    const englishName = getChapterEnglishName(item);
    const translation = getChapterTranslation(item);
    const metaText = translation
      ? `${translation} • ${item.verses_count} Ayahs`
      : `${item.verses_count} Ayahs`;

    return (
      <TouchableOpacity
        testID={`surah-row-${item.id}`}
        style={[
          styles.surahRow,
          {
            backgroundColor: theme.utilityCardBg,
            borderColor: theme.utilityCardBorder,
          },
        ]}
        onPress={() => loadSurah(item)}
        activeOpacity={0.75}
      >
        <View
          style={[
            styles.numberBadge,
            {
              backgroundColor: isDark ? 'rgba(14, 137, 83, 0.25)' : 'rgba(14, 137, 83, 0.12)',
              borderColor: theme.brandEmerald,
            },
          ]}
        >
          <Text
            style={[
              styles.numberBadgeText,
              { color: isDark ? theme.brandLightGreen : theme.brandForestInk },
            ]}
          >
            {item.id}
          </Text>
        </View>

        <View style={styles.surahInfo}>
          <Text style={[styles.surahEnglish, { color: theme.text }]} numberOfLines={1}>
            {englishName}
          </Text>
          <Text style={[styles.surahMeta, { color: theme.subText }]} numberOfLines={1}>
            {metaText}
          </Text>
        </View>

        <Text
          style={[
            styles.surahArabic,
            { color: isDark ? theme.brandLightGreen : theme.brandForestInk },
          ]}
        >
          {item.name_arabic || ''}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderVerseItem = ({ item }) => {
    const translation = getVerseTranslation(item);
    return (
      <View
        testID={`verse-card-${item.verse_key}`}
        style={[
          styles.verseCard,
          {
            backgroundColor: theme.card,
            borderColor: theme.utilityCardBorder,
          },
        ]}
      >
        <View style={styles.verseHeader}>
          <View
            style={[
              styles.verseKeyPill,
              {
                backgroundColor: isDark ? 'rgba(14, 137, 83, 0.22)' : 'rgba(14, 137, 83, 0.1)',
              },
            ]}
          >
            <Text
              style={[
                styles.verseKeyText,
                { color: isDark ? theme.brandLightGreen : theme.brandEmerald },
              ]}
            >
              {item.verse_key}
            </Text>
          </View>
        </View>

        <Text style={[styles.arabicText, { color: theme.text }]}>
          {item.text_uthmani}
        </Text>

        {translation ? (
          <Text style={[styles.translationText, { color: theme.subText }]}>
            {translation}
          </Text>
        ) : null}
      </View>
    );
  };

  if (selectedChapter) {
    const englishName = getChapterEnglishName(selectedChapter);
    const translation = getChapterTranslation(selectedChapter);

    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.readerTopBar}>
          <TouchableOpacity
            testID="quran-back-button"
            style={[
              styles.backButton,
              { backgroundColor: theme.utilityCardBg, borderColor: theme.utilityCardBorder },
            ]}
            onPress={handleBackToIndex}
            accessibilityLabel="Back to Surahs"
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={isDark ? theme.text : theme.brandForestInk}
            />
          </TouchableOpacity>

          <View style={styles.readerTitleWrap}>
            <Text style={[styles.readerTitle, { color: theme.text }]} numberOfLines={1}>
              {englishName}
            </Text>
            <Text style={[styles.readerSubtitle, { color: theme.subText }]} numberOfLines={1}>
              {translation ? `${translation} • ` : ''}
              {selectedChapter.verses_count} Ayahs
            </Text>
          </View>

          <Text
            style={[
              styles.readerArabicName,
              { color: isDark ? theme.brandLightGreen : theme.brandForestInk },
            ]}
          >
            {selectedChapter.name_arabic || ''}
          </Text>
        </View>

        {versesLoading ? (
          <View style={styles.centerState} testID="quran-verses-loading">
            <ActivityIndicator size="large" color={theme.brandEmerald} />
            <Text style={[styles.stateText, { color: theme.subText }]}>
              Loading verses...
            </Text>
          </View>
        ) : versesError ? (
          <View style={styles.centerState} testID="quran-verses-error">
            <Ionicons name="cloud-offline-outline" size={44} color={theme.subText} />
            <Text style={[styles.errorTitle, { color: theme.text }]}>
              Unable to Load Surah
            </Text>
            <Text style={[styles.stateText, { color: theme.subText }]}>
              {versesError}
            </Text>
            <TouchableOpacity
              testID="quran-verses-retry"
              style={[styles.retryButton, { backgroundColor: theme.brandEmerald }]}
              onPress={() => loadSurah(selectedChapter)}
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={verses}
            keyExtractor={(item) => item.verse_key}
            renderItem={renderVerseItem}
            contentContainerStyle={styles.versesListContent}
            ListFooterComponent={
              <Text style={[styles.attribution, { color: theme.subText }]}>
                {QURAN_ATTRIBUTION}
              </Text>
            }
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Quran</Text>
        <View
          testID="quran-surah-count-pill"
          style={[
            styles.countPill,
            {
              backgroundColor: theme.utilityCardBg,
              borderColor: theme.utilityCardBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.countPillText,
              { color: isDark ? theme.brandLightGreen : theme.brandForestInk },
            ]}
          >
            114 Surahs
          </Text>
        </View>
      </View>

      <FlatList
        data={chaptersLoading || chaptersError ? [] : filteredChapters}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderSurahItem}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {continueChapter ? (
              <TouchableOpacity
                testID="quran-continue-card"
                activeOpacity={0.85}
                onPress={() => loadSurah(continueChapter)}
                style={styles.continueCardWrapper}
              >
                <LinearGradient
                  colors={theme.prayerCardGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.continueCard}
                >
                  <View style={styles.continueCardTop}>
                    <View style={[styles.continueBadge, { backgroundColor: theme.prayerCardPillBg }]}>
                      <Ionicons name="book-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.continueBadgeText}>Continue Reading</Text>
                    </View>
                    <Text style={styles.continueArabic}>
                      {continueChapter.name_arabic || ''}
                    </Text>
                  </View>
                  <Text style={styles.continueTitle}>
                    {getChapterEnglishName(continueChapter)}
                  </Text>
                  <Text style={styles.continueSubtitle}>
                    Surah {continueChapter.id} • {continueChapter.verses_count} Ayahs
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            ) : null}

            <View
              style={[
                styles.searchContainer,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.utilityCardBorder,
                },
              ]}
            >
              <Ionicons name="search" size={18} color={theme.subText} />
              <TextInput
                testID="quran-search-input"
                style={[styles.searchInput, { color: theme.text }]}
                placeholder="Search Surah by name or number..."
                placeholderTextColor={theme.subText}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                autoCorrect={false}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={18} color={theme.subText} />
                </TouchableOpacity>
              ) : null}
            </View>
          </>
        }
        ListEmptyComponent={
          chaptersLoading ? (
            <View style={styles.centerState} testID="quran-loading">
              <ActivityIndicator size="large" color={theme.brandEmerald} />
              <Text style={[styles.stateText, { color: theme.subText }]}>
                Loading Surahs...
              </Text>
            </View>
          ) : chaptersError ? (
            <View style={styles.centerState} testID="quran-error">
              <Ionicons name="cloud-offline-outline" size={44} color={theme.subText} />
              <Text style={[styles.errorTitle, { color: theme.text }]}>
                Unable to Load Quran
              </Text>
              <Text style={[styles.stateText, { color: theme.subText }]}>
                {chaptersError}
              </Text>
              <TouchableOpacity
                testID="quran-retry-button"
                style={[styles.retryButton, { backgroundColor: theme.brandEmerald }]}
                onPress={loadChapters}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.centerState} testID="quran-empty-search">
              <Text style={[styles.stateText, { color: theme.subText }]}>
                No Surahs match &quot;{searchQuery}&quot;.
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          !chaptersLoading && !chaptersError ? (
            <Text style={[styles.attribution, { color: theme.subText }]}>
              {QURAN_ATTRIBUTION}
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  headerTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 24,
    letterSpacing: -0.5,
  },
  countPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  countPillText: {
    fontFamily: 'Syne-Bold',
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  continueCardWrapper: {
    marginBottom: 16,
    borderRadius: 20,
    overflow: 'hidden',
  },
  continueCard: {
    padding: 20,
    borderRadius: 20,
  },
  continueCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  continueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  continueBadgeText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
    color: '#FFFFFF',
  },
  continueArabic: {
    fontSize: 22,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  continueTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 20,
    color: '#FFFFFF',
    marginBottom: 4,
  },
  continueSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 2,
  },
  surahRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
    gap: 12,
  },
  numberBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberBadgeText: {
    fontFamily: 'Syne-Bold',
    fontSize: 13,
  },
  surahInfo: {
    flex: 1,
  },
  surahEnglish: {
    fontFamily: 'Syne-Bold',
    fontSize: 15,
    marginBottom: 2,
  },
  surahMeta: {
    fontSize: 12,
  },
  surahArabic: {
    fontSize: 20,
    fontWeight: '600',
  },
  readerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerTitleWrap: {
    flex: 1,
  },
  readerTitle: {
    fontFamily: 'Unbounded-Bold',
    fontSize: 17,
  },
  readerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  readerArabicName: {
    fontSize: 22,
    fontWeight: '600',
  },
  versesListContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
  },
  verseCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  verseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  verseKeyPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verseKeyText: {
    fontFamily: 'Syne-Bold',
    fontSize: 11,
  },
  arabicText: {
    fontSize: 26,
    lineHeight: 46,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginBottom: 8,
  },
  translationText: {
    fontSize: 14,
    lineHeight: 22,
    marginTop: 4,
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 10,
  },
  errorTitle: {
    fontFamily: 'Syne-Bold',
    fontSize: 17,
    marginTop: 6,
  },
  stateText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 12,
  },
  retryButtonText: {
    fontFamily: 'Syne-Bold',
    fontSize: 14,
    color: '#FFFFFF',
  },
  attribution: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
});
