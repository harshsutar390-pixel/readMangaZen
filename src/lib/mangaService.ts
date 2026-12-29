import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AgeRating, Chapter, MangaStatus, MangaTitle, ReadingDirection } from '../types/manga';

const VIEW_DEDUPE_TTL_MS = 30 * 60 * 1000; // 30 minutes per session
const VIEW_KEY_PREFIX = 'mangazen_view_v1:';

export function computeRatingsFromStars(starsList: number[]): {
  rating: number;
  ratingCount: number;
  ratingDistribution: [number, number, number, number, number];
} {
  const buckets: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let count = 0;
  let sum = 0;
  for (const raw of starsList) {
    const stars = Math.round(raw);
    if (stars >= 1 && stars <= 5) {
      count += 1;
      sum += stars;
      buckets[5 - stars] += 1;
    }
  }
  if (count === 0) {
    return {
      rating: 0,
      ratingCount: 0,
      ratingDistribution: [0, 0, 0, 0, 0],
    };
  }
  const dist = buckets.map((b) => Math.round((b / count) * 100)) as [
    number,
    number,
    number,
    number,
    number,
  ];
  return {
    rating: Number((sum / count).toFixed(2)),
    ratingCount: count,
    ratingDistribution: dist,
  };
}

function wasRecentlyViewed(key: string): boolean {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < VIEW_DEDUPE_TTL_MS;
  } catch {
    return false;
  }
}

function markRecentlyViewed(key: string): void {
  try {
    window.sessionStorage.setItem(key, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Records a +1 view in Firestore using atomic increment(1) with session deduplication
 * so refreshing or flipping pages never double-counts a visit.
 * Returns true if Firestore was incremented.
 */
export async function recordMangaView(
  mangaId: string,
  chapterId?: string
): Promise<boolean> {
  if (!mangaId) return false;
  const seriesKey = `${VIEW_KEY_PREFIX}${mangaId}`;

  if (!chapterId) {
    if (wasRecentlyViewed(seriesKey)) return false;
    markRecentlyViewed(seriesKey);
  } else {
    const chapterKey = `${VIEW_KEY_PREFIX}${mangaId}:ch:${chapterId}`;
    const firstChapterFlag = `${VIEW_KEY_PREFIX}${mangaId}:ch_started`;
    if (wasRecentlyViewed(chapterKey)) return false;
    markRecentlyViewed(chapterKey);
    // If detail view already counted this visit and this is the first chapter opened,
    // don't double-count the same initial visit.
    if (wasRecentlyViewed(seriesKey) && !wasRecentlyViewed(firstChapterFlag)) {
      markRecentlyViewed(firstChapterFlag);
      return false;
    }
    markRecentlyViewed(firstChapterFlag);
    markRecentlyViewed(seriesKey);
  }

  try {
    await updateDoc(doc(db, 'mangas', mangaId), {
      views: increment(1),
    });
    return true;
  } catch {
    // Reset session marker on failure so a later visit can retry
    try {
      if (!chapterId) {
        window.sessionStorage.removeItem(seriesKey);
      } else {
        window.sessionStorage.removeItem(`${VIEW_KEY_PREFIX}${mangaId}:ch:${chapterId}`);
      }
    } catch {
      // Ignore
    }
    return false;
  }
}

const DEFAULT_PALETTES: MangaTitle['accentPalette'][] = [
  { from: '#2e1065', via: '#1e1b4b', to: '#0e7490', ink: '#f5f3ff', motif: 'moon' },
  { from: '#1e1b4b', via: '#4c1d95', to: '#831843', ink: '#f5f3ff', motif: 'lantern' },
  { from: '#0f172a', via: '#312e81', to: '#155e75', ink: '#ecfeff', motif: 'compass' },
  { from: '#1c1917', via: '#3f3f46', to: '#7c2d12', ink: '#fef3c7', motif: 'kintsugi' },
];

function mapRemoteManga(id: string, d: Record<string, unknown>): MangaTitle {
  const status: MangaStatus =
    d.status === 'completed' || d.status === 'hiatus' || d.status === 'ongoing'
      ? d.status
      : 'ongoing';
  const ageRating: AgeRating =
    d.ageRating === 'all' || d.ageRating === 'mature' || d.ageRating === 'teen'
      ? d.ageRating
      : 'teen';
  const readingDirection: ReadingDirection =
    d.readingDirection === 'ltr' || d.readingDirection === 'rtl'
      ? d.readingDirection
      : 'ltr';
  const genres = Array.isArray(d.genres)
    ? d.genres.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
    : [];
  const palette = DEFAULT_PALETTES[id.length % DEFAULT_PALETTES.length];

  return {
    id,
    title: typeof d.title === 'string' && d.title.trim() ? d.title : id,
    author: typeof d.author === 'string' && d.author.trim() ? d.author : 'Unknown',
    synopsis: typeof d.synopsis === 'string' && d.synopsis.trim() ? d.synopsis : '',
    coverUrl: typeof d.coverUrl === 'string' && d.coverUrl.trim() ? d.coverUrl : undefined,
    bannerUrl:
      typeof d.bannerUrl === 'string'
        ? d.bannerUrl.trim() || undefined
        : undefined,
    accentPalette: palette,
    genres,
    status,
    ageRating,
    language: typeof d.language === 'string' && d.language.trim() ? d.language : 'EN',
    readingDirection,
    rating: 0,
    ratingCount: 0,
    ratingDistribution: [0, 0, 0, 0, 0],
    chapterCount: typeof d.chapterCount === 'number' ? d.chapterCount : 0,
    views: typeof d.views === 'number' ? d.views : 0,
    year: typeof d.year === 'number' ? d.year : new Date().getFullYear(),
    published: typeof d.published === 'boolean' ? d.published : true,
    featured: typeof d.featured === 'boolean' ? d.featured : false,
    featuredOrder: typeof d.featuredOrder === 'number' ? d.featuredOrder : undefined,
    tags: genres,
    chapters: [],
    reviews: [],
    updatedAtLabel: 'Saved',
  };
}

/**
 * Fetches manga catalog exclusively from Cloud Firestore and computes real
 * ratings directly from each series' ratings subcollection (never fake defaults).
 */
export async function fetchCatalog(options?: {
  includeDrafts?: boolean;
}): Promise<{ items: MangaTitle[]; source: 'firestore' }> {
  const path = 'mangas';
  const includeDrafts = Boolean(options?.includeDrafts);
  try {
    const q = includeDrafts
      ? query(collection(db, path), limit(100))
      : query(collection(db, path), where('published', '==', true), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return { items: [], source: 'firestore' };
    }

    const baseItems: MangaTitle[] = snap.docs.map((docSnap) =>
      mapRemoteManga(docSnap.id, docSnap.data() as Record<string, unknown>)
    );

    const items = await Promise.all(
      baseItems.map(async (item) => {
        try {
          const rSnap = await getDocs(
            query(
              collection(db, 'mangas', item.id, 'ratings'),
              where('mangaId', '==', item.id),
              limit(200)
            )
          );
          if (rSnap.empty) return item;
          const starsList = rSnap.docs
            .map((rd) => rd.data().stars)
            .filter((s): s is number => typeof s === 'number');
          const stats = computeRatingsFromStars(starsList);
          return {
            ...item,
            rating: stats.rating,
            ratingCount: stats.ratingCount,
            ratingDistribution: stats.ratingDistribution,
          };
        } catch {
          return item;
        }
      })
    );

    return { items, source: 'firestore' };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Return empty catalog cleanly if remote fetch fails
    }
    return { items: [], source: 'firestore' };
  }
}

/**
 * Loads persisted chapter records (including uploaded pageUrls) for a series from Firestore.
 */
export async function fetchChaptersForManga(
  mangaId: string,
  includeDrafts = false
): Promise<Chapter[]> {
  const path = `mangas/${mangaId}/chapters`;
  try {
    const q = includeDrafts
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('published', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return [];

    const chapters: Chapter[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const rawUrls = Array.isArray(d.pageUrls)
        ? d.pageUrls.filter((u): u is string => typeof u === 'string' && !u.startsWith('data:'))
        : [];
      const pageCount =
        typeof d.pageCount === 'number' && d.pageCount > 0 ? d.pageCount : rawUrls.length || 1;
      const pages = (rawUrls.length > 0 ? rawUrls : Array.from({ length: pageCount }, () => undefined)).map(
        (imageUrl, idx) => ({
          index: idx,
          pageNumber: idx + 1,
          label: `Page ${idx + 1}`,
          imageUrl,
          panel: {
            layout: 'hero' as const,
            scene: 'rooftop' as const,
            mood: 'violet' as const,
          },
        })
      );

      chapters.push({
        id: docSnap.id,
        mangaId,
        number: typeof d.number === 'number' ? d.number : chapters.length + 1,
        title: typeof d.title === 'string' ? d.title : `Chapter ${d.number ?? chapters.length + 1}`,
        releaseDate: 'Saved',
        pageCount,
        published: Boolean(d.published),
        pages,
      });
    });

    return chapters.sort((a, b) => a.number - b.number);
  } catch {
    return [];
  }
}
