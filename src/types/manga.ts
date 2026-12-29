export type AppTheme = 'dark' | 'light' | 'sepia';
export type ReadingMode = 'flip' | 'single' | 'spread' | 'webtoon';
export type ReadingDirection = 'rtl' | 'ltr';
export type MangaStatus = 'ongoing' | 'completed' | 'hiatus';
export type AgeRating = 'all' | 'teen' | 'mature';
export type SortOption = 'popular' | 'latest' | 'top_rated';

export type AppView = 'home' | 'browse' | 'detail' | 'reader' | 'mylist' | 'history' | 'request' | 'admin' | 'terms' | 'privacy' | 'copyright';

export interface PanelBeat {
  layout: 'hero' | 'split' | 'trio' | 'wide';
  scene: 'rooftop' | 'lantern' | 'conservatory' | 'ocean' | 'harbor' | 'train' | 'workshop' | 'bridge';
  narration?: string;
  dialogue?: string;
  speaker?: string;
  sfx?: string;
  mood: 'indigo' | 'violet' | 'cyan' | 'amber' | 'rose' | 'slate';
}

export interface MangaPage {
  index: number; // 0-based
  pageNumber: number; // 1-based
  label: string;
  imageUrl?: string; // optional generated cover image for opening splash
  panel: PanelBeat;
}

export interface Chapter {
  id: string;
  mangaId: string;
  number: number;
  title: string;
  releaseDate: string;
  pageCount: number;
  published: boolean;
  pages: MangaPage[];
}

export interface ReviewPreview {
  id: string;
  author: string;
  rating: number;
  date: string;
  body: string;
  spoiler?: boolean;
  helpful: number;
}

export interface MangaTitle {
  id: string;
  title: string;
  author: string;
  artist?: string;
  synopsis: string;
  coverUrl?: string;
  bannerUrl?: string;
  accentPalette: {
    from: string;
    via: string;
    to: string;
    ink: string;
    motif: 'katana' | 'arch' | 'waves' | 'envelopes' | 'lantern' | 'metro' | 'leaf' | 'kintsugi' | 'clock' | 'rain' | 'moon' | 'compass';
  };
  genres: string[];
  status: MangaStatus;
  ageRating: AgeRating;
  language: string;
  readingDirection: ReadingDirection;
  rating: number;
  ratingCount: number;
  ratingDistribution: [number, number, number, number, number]; // 5★ to 1★ percentages
  chapterCount: number;
  views: number;
  year: number;
  published: boolean;
  featured: boolean;
  featuredOrder?: number;
  trendingRank?: number;
  recommendationReason?: string;
  tags: string[];
  chapters: Chapter[];
  reviews: ReviewPreview[];
  updatedAtLabel: string;
}

export interface ReadingProgress {
  mangaId: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  page: number; // 0-based page index
  totalPages: number;
  updatedAt: number;
}

export interface PageBookmark {
  id: string;
  mangaId: string;
  chapterId: string;
  chapterNumber: number;
  page: number;
  label: string;
  createdAt: number;
}

export interface ReaderSettings {
  mode: ReadingMode;
  direction: ReadingDirection;
  brightness: number; // 40..120
  theme: AppTheme;
  zoom: number; // 0.8..1.8
}
