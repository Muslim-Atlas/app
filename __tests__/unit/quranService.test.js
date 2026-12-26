import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fetchChapters,
  fetchReciters,
  fetchSurahVerses,
  fetchTranslationsList,
  QURAN_ATTRIBUTION,
  validateChapterCatalog,
} from '../../src/services/quranService';

const makeCatalog = () => {
  const counts = [7, 286, ...Array(111).fill(53), 60];
  return { chapters: counts.map((verses_count, index) => ({ id: index + 1, verses_count })) };
};

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('Quran service (MA-38)', () => {
  const originalFetch = global.fetch;
  const originalProxyUrl = process.env.EXPO_PUBLIC_QURAN_PROXY_URL;

  beforeEach(async () => {
    await AsyncStorage.clear();
    process.env.EXPO_PUBLIC_QURAN_PROXY_URL = 'https://quran-proxy.example.workers.dev';
    global.fetch = jest.fn();
  });

  afterAll(() => {
    global.fetch = originalFetch;
    if (originalProxyUrl === undefined) delete process.env.EXPO_PUBLIC_QURAN_PROXY_URL;
    else process.env.EXPO_PUBLIC_QURAN_PROXY_URL = originalProxyUrl;
  });

  it('enforces the canonical 114-surah and 6,236-ayah catalog invariants', () => {
    expect(validateChapterCatalog(makeCatalog())).toBe(true);
    expect(validateChapterCatalog({ chapters: makeCatalog().chapters.slice(0, 113) })).toBe(false);
    expect(validateChapterCatalog({
      chapters: makeCatalog().chapters.map((chapter, index) => index === 1
        ? { ...chapter, verses_count: 285 }
        : chapter),
    })).toBe(false);
  });

  it('fetches and caches the verified chapter catalog', async () => {
    global.fetch.mockResolvedValue(response(makeCatalog()));

    const first = await fetchChapters();
    const second = await fetchChapters();

    expect(first.chapters).toHaveLength(114);
    expect(second).toEqual(first);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe('https://quran-proxy.example.workers.dev/api/quran/chapters?language=en');
    expect(QURAN_ATTRIBUTION).toBe('Quran data provided by Quran Foundation');
  });

  it('returns provider verse text verbatim for Surahs 1 and 9 without synthetic Bismillah changes', async () => {
    const chapter1 = makeCatalog();
    const verses = Object.fromEntries([1, 9].map((chapter) => {
      const count = chapter1.chapters[chapter - 1].verses_count;
      const firstText = chapter === 1
        ? 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ الْحَمْدُ لِلَّهِ'
        : 'بَرَاءَةٌ مِنَ اللَّهِ وَرَسُولِهِ';
      return [chapter, Array.from({ length: count }, (_, index) => ({
        chapter_id: chapter,
        verse_number: index + 1,
        verse_key: `${chapter}:${index + 1}`,
        text_uthmani: index === 0 ? firstText : `نَصُّ الْآيَةِ ${index + 1}`,
        text_indopak_nastaleeq: `نص ${index + 1}`,
      }))];
    }));
    global.fetch.mockImplementation((url) => {
      if (url.includes('/chapters?')) return Promise.resolve(response(chapter1));
      const chapter = Number(url.match(/by_chapter\/(\d+)/)[1]);
      return Promise.resolve(response({ verses: verses[chapter] }));
    });

    await expect(fetchSurahVerses(1)).resolves.toEqual(verses[1]);
    await expect(fetchSurahVerses(9)).resolves.toEqual(verses[9]);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('rejects a partial surah and an invalid chapter number without caching changed Quran text', async () => {
    global.fetch.mockImplementation((url) => url.includes('/chapters?')
      ? Promise.resolve(response(makeCatalog()))
      : Promise.resolve(response({ verses: [] })));

    await expect(fetchSurahVerses(2)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(fetchSurahVerses(115)).rejects.toMatchObject({ code: 'INVALID_CHAPTER' });
    expect(await AsyncStorage.getItem('@quran:v1:surah:2:text_uthmani,text_indopak_nastaleeq:::')).toBeNull();
  });

  it('loads previously cached chapters while offline and reports a clear cache miss for uncached resources', async () => {
    global.fetch.mockResolvedValue(response(makeCatalog()));
    const catalog = await fetchChapters();
    global.fetch.mockRejectedValue(new Error('offline'));
    await expect(fetchChapters()).resolves.toEqual(catalog);
    await expect(fetchTranslationsList()).rejects.toMatchObject({ code: 'OFFLINE_CACHE_MISS' });
  });

  it('validates translation and reciter resource schemas before storing them', async () => {
    global.fetch.mockImplementation((url) => url.includes('/translations?')
      ? Promise.resolve(response({ translations: [{ id: 20, name: 'English' }] }))
      : Promise.resolve(response({ recitations: [{ id: 7, name: 'Reciter' }] })));

    await expect(fetchTranslationsList()).resolves.toEqual({ translations: [{ id: 20, name: 'English' }] });
    await expect(fetchReciters()).resolves.toEqual({ recitations: [{ id: 7, name: 'Reciter' }] });
  });

  it('falls back to public Quran.com API v4 when EXPO_PUBLIC_QURAN_PROXY_URL is unset', async () => {
    delete process.env.EXPO_PUBLIC_QURAN_PROXY_URL;
    const catalog = makeCatalog();
    const publicVerses = Array.from({ length: 7 }, (_, index) => ({
      id: index + 1,
      verse_number: index + 1,
      verse_key: `1:${index + 1}`,
      text_uthmani: `آية ${index + 1}`,
      text_indopak_nastaleeq: `آیت ${index + 1}`,
    }));
    global.fetch.mockImplementation((url) => {
      if (url.includes('/chapters?')) return Promise.resolve(response(catalog));
      if (url.includes('/resources/translations?')) {
        return Promise.resolve(response({ translations: [{ id: 20, name: 'English' }] }));
      }
      if (url.includes('/resources/recitations?')) {
        return Promise.resolve(response({ recitations: [{ id: 7, name: 'Reciter' }] }));
      }
      return Promise.resolve(response({ verses: publicVerses }));
    });

    await expect(fetchChapters()).resolves.toEqual(catalog);
    await expect(fetchTranslationsList()).resolves.toEqual({ translations: [{ id: 20, name: 'English' }] });
    await expect(fetchReciters()).resolves.toEqual({ recitations: [{ id: 7, name: 'Reciter' }] });
    const verses = await fetchSurahVerses(1);
    expect(verses).toHaveLength(7);
    expect(verses[0].chapter_id).toBe(1);
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://api.quran.com/api/v4/chapters?language=en',
      'https://api.quran.com/api/v4/resources/translations?language=en',
      'https://api.quran.com/api/v4/resources/recitations?language=en',
      'https://api.quran.com/api/v4/verses/by_chapter/1?fields=text_uthmani%2Ctext_indopak_nastaleeq&per_page=300&page=1',
    ]);
  });

  it('rejects invalid or insecure proxy URLs when explicitly configured', async () => {
    process.env.EXPO_PUBLIC_QURAN_PROXY_URL = 'http://insecure.example.com';
    await expect(fetchChapters()).rejects.toMatchObject({ code: 'PROXY_HTTPS_REQUIRED' });

    process.env.EXPO_PUBLIC_QURAN_PROXY_URL = 'not-a-url';
    await expect(fetchChapters()).rejects.toMatchObject({ code: 'PROXY_URL_INVALID' });
  });
});
