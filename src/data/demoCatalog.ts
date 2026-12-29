import { MangaTitle } from '../types/manga';

export const ALL_GENRES = [
  'Action',
  'Adventure',
  'Drama',
  'Fantasy',
  'Historical',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Supernatural',
  'Thriller',
];

export const ALL_LANGUAGES = ['EN', 'JP', 'ES'];

// Built-in starter catalog removed permanently — all manga now come exclusively from Firestore.
export const DEMO_CATALOG: MangaTitle[] = [];

export function formatViews(views: number): string {
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M`;
  if (views >= 1000) return `${Math.round(views / 1000)}K`;
  return String(views);
}
