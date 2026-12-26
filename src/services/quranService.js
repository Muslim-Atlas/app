import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_VERSION = 'v1';
const CACHE_PREFIX = `@quran:${CACHE_VERSION}:`;
const CHAPTER_COUNT = 114;
const TOTAL_AYAH_COUNT = 6236;
const VERSES_PER_PAGE = 300;
const ATTRIBUTION = 'Quran data provided by Quran Foundation';
const PUBLIC_API_BASE_URL = 'https://api.quran.com/api/v4';
const PUBLIC_ENDPOINT_MAP = {
  translations: 'resources/translations',
  reciters: 'resources/recitations',
};

export class QuranServiceError extends Error {
  constructor(message, code = 'QURAN_SERVICE_ERROR') {
    super(message);
    this.name = 'QuranServiceError';
    this.code = code;
  }
}

const cacheKey = (key) => `${CACHE_PREFIX}${key}`;

const readCache = async (key, validate) => {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(key));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (entry?.version !== CACHE_VERSION || !validate(entry.data)) {
      await AsyncStorage.removeItem(cacheKey(key));
      return null;
    }
    return entry.data;
  } catch {
    await AsyncStorage.removeItem(cacheKey(key)).catch(() => {});
    return null;
  }
};

const writeCache = async (key, data) => {
  await AsyncStorage.setItem(cacheKey(key), JSON.stringify({ version: CACHE_VERSION, data }));
};

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const validateChapterCatalog = (payload) => {
  const chapters = payload?.chapters;
  if (!Array.isArray(chapters) || chapters.length !== CHAPTER_COUNT) return false;
  if (!chapters.every((chapter, index) => (
    chapter?.id === index + 1 && Number.isInteger(chapter.verses_count) && chapter.verses_count > 0
  ))) return false;
  return chapters.reduce((sum, chapter) => sum + chapter.verses_count, 0) === TOTAL_AYAH_COUNT
    && chapters[0].verses_count === 7
    && chapters[1].verses_count === 286;
};

const validateResourceList = (payload, key) => (
  Array.isArray(payload?.[key])
  && payload[key].every((entry) => Number.isInteger(entry?.id) && typeof entry.name === 'string')
);

const validateVerseList = (payload, chapterNumber, expectedCount) => (
  Array.isArray(payload)
  && payload.length === expectedCount
  && payload.every((verse, index) => (
    isRecord(verse)
    && verse.chapter_id === chapterNumber
    && verse.verse_number === index + 1
    && verse.verse_key === `${chapterNumber}:${index + 1}`
    && typeof verse.text_uthmani === 'string'
    && verse.text_uthmani.length > 0
    && (verse.text_indopak_nastaleeq == null || typeof verse.text_indopak_nastaleeq === 'string')
  ))
);

const getProxyBaseUrl = () => {
  const configured = process.env.EXPO_PUBLIC_QURAN_PROXY_URL?.trim();
  if (!configured) {
    return null;
  }
  let url;
  try {
    url = new URL(configured);
  } catch {
    throw new QuranServiceError('Quran proxy URL is invalid.', 'PROXY_URL_INVALID');
  }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new QuranServiceError('Quran proxy must use HTTPS.', 'PROXY_HTTPS_REQUIRED');
  }
  return url.toString().replace(/\/$/, '');
};

const requestJson = async (path, query = {}) => {
  const queryString = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') queryString.set(key, String(value));
  });
  const encodedQuery = queryString.toString();
  const proxyBaseUrl = getProxyBaseUrl();
  const targetUrl = proxyBaseUrl
    ? `${proxyBaseUrl}/api/quran/${path}`
    : `${PUBLIC_API_BASE_URL}/${PUBLIC_ENDPOINT_MAP[path] || path}`;
  const url = `${targetUrl}${encodedQuery ? `?${encodedQuery}` : ''}`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new QuranServiceError(`Quran proxy request failed (${response.status}).`, 'UPSTREAM_REQUEST_FAILED');
  }
  return response.json();
};

const getCachedOrFetch = async (key, validate, fetcher) => {
  const cached = await readCache(key, validate);
  if (cached) return cached;
  try {
    const response = await fetcher();
    if (!validate(response)) {
      throw new QuranServiceError('Quran Foundation returned data that failed integrity checks.', 'INVALID_RESPONSE');
    }
    await writeCache(key, response);
    return response;
  } catch (error) {
    if (error instanceof QuranServiceError && error.code === 'INVALID_RESPONSE') throw error;
    throw error instanceof QuranServiceError
      ? error
      : new QuranServiceError('Quran data is unavailable online and no verified cache entry exists.', 'OFFLINE_CACHE_MISS');
  }
};

export const fetchChapters = ({ language = 'en' } = {}) => {
  const key = `chapters:${language}`;
  return getCachedOrFetch(key, validateChapterCatalog, () => requestJson('chapters', { language }));
};

export const fetchSurahVerses = async (chapterNumber, {
  fields = 'text_uthmani,text_indopak_nastaleeq',
  translations,
  recitation,
  language,
} = {}) => {
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > CHAPTER_COUNT) {
    throw new QuranServiceError('Surah number must be between 1 and 114.', 'INVALID_CHAPTER');
  }

  const catalog = await fetchChapters({ language: 'en' });
  const expectedCount = catalog.chapters[chapterNumber - 1].verses_count;
  const key = `surah:${chapterNumber}:${fields}:${translations || ''}:${recitation || ''}:${language || ''}`;
  const cached = await readCache(key, (verses) => validateVerseList(verses, chapterNumber, expectedCount));
  if (cached) return cached;

  try {
    const verses = [];
    let page = 1;
    let totalPages = 1;
    do {
      const payload = await requestJson(`verses/by_chapter/${chapterNumber}`, {
        fields,
        translations,
        recitation,
        language,
        per_page: VERSES_PER_PAGE,
        page,
      });
      if (!Array.isArray(payload?.verses)) {
        throw new QuranServiceError('Quran Foundation returned an invalid verse response.', 'INVALID_RESPONSE');
      }
      verses.push(...payload.verses.map((verse) => (
        isRecord(verse) && verse.chapter_id == null
          ? { ...verse, chapter_id: chapterNumber }
          : verse
      )));
      totalPages = Number.isInteger(payload.pagination?.total_pages)
        ? payload.pagination.total_pages
        : 1;
      if (totalPages < 1 || totalPages > 2) {
        throw new QuranServiceError('Quran Foundation returned an unexpected pagination shape.', 'INVALID_RESPONSE');
      }
      page += 1;
    } while (page <= totalPages);

    if (!validateVerseList(verses, chapterNumber, expectedCount)) {
      throw new QuranServiceError('Quran Foundation returned a partial or invalid surah.', 'INVALID_RESPONSE');
    }
    await writeCache(key, verses);
    return verses;
  } catch (error) {
    if (error instanceof QuranServiceError && error.code === 'INVALID_RESPONSE') throw error;
    throw new QuranServiceError('Surah is unavailable online and no verified cache entry exists.', 'OFFLINE_CACHE_MISS');
  }
};

export const fetchTranslationsList = ({ language = 'en' } = {}) => {
  const key = `translations:${language}`;
  return getCachedOrFetch(key, (payload) => validateResourceList(payload, 'translations'), () => (
    requestJson('translations', { language })
  ));
};

export const fetchReciters = ({ language = 'en' } = {}) => {
  const key = `reciters:${language}`;
  return getCachedOrFetch(key, (payload) => validateResourceList(payload, 'recitations'), () => (
    requestJson('reciters', { language })
  ));
};

export const QURAN_ATTRIBUTION = ATTRIBUTION;
