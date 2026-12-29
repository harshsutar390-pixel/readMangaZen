import { AppTheme, PageBookmark, ReaderSettings, ReadingProgress } from '../types/manga';

const PREF_KEYS = {
  theme: 'mangazen_theme_v1',
  reduceMotion: 'mangazen_reduce_motion_v1',
  readerSettings: 'mangazen_reader_settings_v2',
};

const LEGACY_SHARED_KEYS = [
  'mangazen_progress_v1',
  'mangazen_mylist_v1',
  'mangazen_bookmarks_v1',
  'mangazen_read_chapters_v1',
  'mangazen_user_ratings_v1',
];

function sanitizeScope(scope?: string | null): string {
  const cleaned = (scope || 'guest').replace(/[^a-zA-Z0-9_\-]/g, '');
  return cleaned.length > 0 ? cleaned : 'guest';
}

function scopedKeys(scope?: string | null) {
  const prefix = `mangazen_${sanitizeScope(scope)}_`;
  return {
    progress: `${prefix}progress_v1`,
    myList: `${prefix}mylist_v1`,
    bookmarks: `${prefix}bookmarks_v1`,
    readChapters: `${prefix}read_chapters_v1`,
    ratings: `${prefix}ratings_v1`,
  };
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors gracefully
  }
}

/**
 * Removes legacy unscoped keys so old shared/demo data can never bleed into user accounts.
 */
export function clearLegacySharedKeys(): void {
  LEGACY_SHARED_KEYS.forEach((key) => safeRemove(key));
}

export function clearGuestLibraryData(): void {
  const keys = scopedKeys('guest');
  safeRemove(keys.progress);
  safeRemove(keys.myList);
  safeRemove(keys.bookmarks);
  safeRemove(keys.readChapters);
  safeRemove(keys.ratings);
  clearLegacySharedKeys();
}

export function loadProgressMap(scope = 'guest'): Record<string, ReadingProgress> {
  return safeRead<Record<string, ReadingProgress>>(scopedKeys(scope).progress, {});
}

export function saveProgress(
  entry: ReadingProgress,
  scope = 'guest'
): Record<string, ReadingProgress> {
  const map = loadProgressMap(scope);
  map[entry.mangaId] = entry;
  safeWrite(scopedKeys(scope).progress, map);
  return { ...map };
}

export function loadMyList(scope = 'guest'): string[] {
  return safeRead<string[]>(scopedKeys(scope).myList, []);
}

export function toggleMyListItem(mangaId: string, scope = 'guest'): string[] {
  const list = loadMyList(scope);
  const next = list.includes(mangaId) ? list.filter((id) => id !== mangaId) : [mangaId, ...list];
  safeWrite(scopedKeys(scope).myList, next);
  return next;
}

export function loadReadChapters(scope = 'guest'): Record<string, string[]> {
  return safeRead<Record<string, string[]>>(scopedKeys(scope).readChapters, {});
}

export function markChapterRead(
  mangaId: string,
  chapterId: string,
  scope = 'guest'
): Record<string, string[]> {
  const map = loadReadChapters(scope);
  const existing = map[mangaId] ?? [];
  if (!existing.includes(chapterId)) {
    map[mangaId] = [...existing, chapterId];
    safeWrite(scopedKeys(scope).readChapters, map);
  }
  return { ...map };
}

export function loadBookmarks(scope = 'guest'): PageBookmark[] {
  return safeRead<PageBookmark[]>(scopedKeys(scope).bookmarks, []);
}

export function toggleBookmark(entry: PageBookmark, scope = 'guest'): PageBookmark[] {
  const list = loadBookmarks(scope);
  const exists = list.some(
    (b) => b.mangaId === entry.mangaId && b.chapterId === entry.chapterId && b.page === entry.page
  );
  const next = exists
    ? list.filter(
        (b) => !(b.mangaId === entry.mangaId && b.chapterId === entry.chapterId && b.page === entry.page)
      )
    : [entry, ...list];
  safeWrite(scopedKeys(scope).bookmarks, next);
  return next;
}

export function loadUserRatings(scope = 'guest'): Record<string, number> {
  return safeRead<Record<string, number>>(scopedKeys(scope).ratings, {});
}

export function saveUserRatings(ratings: Record<string, number>, scope = 'guest'): void {
  safeWrite(scopedKeys(scope).ratings, ratings);
}

export function saveAllProgress(map: Record<string, ReadingProgress>, scope = 'guest'): void {
  safeWrite(scopedKeys(scope).progress, map);
}

export function saveAllMyList(list: string[], scope = 'guest'): void {
  safeWrite(scopedKeys(scope).myList, list);
}

export function saveAllBookmarks(list: PageBookmark[], scope = 'guest'): void {
  safeWrite(scopedKeys(scope).bookmarks, list);
}

export function saveAllReadChapters(map: Record<string, string[]>, scope = 'guest'): void {
  safeWrite(scopedKeys(scope).readChapters, map);
}

export function loadTheme(): AppTheme {
  const saved = safeRead<AppTheme>(PREF_KEYS.theme, 'dark');
  return saved === 'light' || saved === 'sepia' ? saved : 'dark';
}

export function saveTheme(theme: AppTheme): void {
  safeWrite(PREF_KEYS.theme, theme);
}

export function loadReduceMotion(): boolean {
  return safeRead<boolean>(PREF_KEYS.reduceMotion, false);
}

export function saveReduceMotion(enabled: boolean): void {
  safeWrite(PREF_KEYS.reduceMotion, enabled);
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  mode: 'flip',
  direction: 'ltr',
  brightness: 100,
  theme: 'dark',
  zoom: 1,
};

export function loadReaderSettings(): ReaderSettings {
  const saved = safeRead<Partial<ReaderSettings> | null>(PREF_KEYS.readerSettings, null);
  if (!saved) return { ...DEFAULT_READER_SETTINGS };
  return {
    mode:
      saved.mode === 'flip' ||
      saved.mode === 'single' ||
      saved.mode === 'spread' ||
      saved.mode === 'webtoon'
        ? saved.mode
        : DEFAULT_READER_SETTINGS.mode,
    direction: saved.direction === 'rtl' || saved.direction === 'ltr' ? saved.direction : 'ltr',
    brightness:
      typeof saved.brightness === 'number' && Number.isFinite(saved.brightness)
        ? saved.brightness
        : DEFAULT_READER_SETTINGS.brightness,
    theme:
      saved.theme === 'dark' || saved.theme === 'light' || saved.theme === 'sepia'
        ? saved.theme
        : DEFAULT_READER_SETTINGS.theme,
    zoom:
      typeof saved.zoom === 'number' && Number.isFinite(saved.zoom)
        ? saved.zoom
        : DEFAULT_READER_SETTINGS.zoom,
  };
}

export function saveReaderSettings(settings: ReaderSettings): void {
  safeWrite(PREF_KEYS.readerSettings, settings);
}
