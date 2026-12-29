import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { ALL_GENRES, ALL_LANGUAGES } from '../data/demoCatalog';
import { AgeRating, MangaStatus, MangaTitle, ReadingProgress, SortOption } from '../types/manga';
import { MangaCard } from './MangaCard';

interface BrowseViewProps {
  catalog: MangaTitle[];
  initialQuery?: string;
  initialGenre?: string;
  myList: string[];
  progressMap: Record<string, ReadingProgress>;
  onSelect: (manga: MangaTitle) => void;
  onReadNow: (manga: MangaTitle) => void;
  onToggleList: (mangaId: string) => void;
}

export const BrowseView: React.FC<BrowseViewProps> = ({
  catalog,
  initialQuery = '',
  initialGenre = 'All',
  myList,
  progressMap,
  onSelect,
  onReadNow,
  onToggleList,
}) => {
  const [queryText, setQueryText] = useState(initialQuery);
  const [genre, setGenre] = useState(initialGenre);
  const [status, setStatus] = useState<'all' | MangaStatus>('all');
  const [language, setLanguage] = useState('all');
  const [ageRating, setAgeRating] = useState<'all_ages_filter' | AgeRating>('all_ages_filter');
  const [minRating, setMinRating] = useState(0);
  const [sortBy, setSortBy] = useState<SortOption>('popular');
  const [showFilters, setShowFilters] = useState(true);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (q) {
          const hay = `${item.title} ${item.author} ${item.synopsis} ${item.genres.join(' ')} ${item.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (genre !== 'All' && !item.genres.includes(genre)) return false;
        if (status !== 'all' && item.status !== status) return false;
        if (language !== 'all' && item.language !== language) return false;
        if (ageRating !== 'all_ages_filter' && item.ageRating !== ageRating) return false;
        if (item.rating < minRating) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'top_rated') return b.rating - a.rating;
        if (sortBy === 'latest') return b.year - a.year || b.chapterCount - a.chapterCount;
        return b.views - a.views;
      });
  }, [catalog, queryText, genre, status, language, ageRating, minRating, sortBy]);

  const resetAll = () => {
    setQueryText('');
    setGenre('All');
    setStatus('all');
    setLanguage('all');
    setAgeRating('all_ages_filter');
    setMinRating(0);
    setSortBy('popular');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Browse Library
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Search across <span className="font-mono-num">{catalog.length}</span> original titles by genre, language, rating, and status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-2 self-start rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 md:self-auto"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          {showFilters ? 'Hide filters' : 'Show filters'}
        </button>
      </div>

      {/* Search & filter controls */}
      <div className="glass-panel rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search titles, authors, or themes..."
              aria-label="Search manga catalog"
              className="min-h-[44px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/60 pl-10 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-violet)] focus:outline-none"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="sort-select" className="text-xs text-[var(--text-muted)] whitespace-nowrap">
              Sort
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="min-h-[44px] rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/80 px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-violet)] focus:outline-none"
            >
              <option value="popular">Popular</option>
              <option value="latest">Latest</option>
              <option value="top_rated">Top rated</option>
            </select>
          </div>
        </div>

        {showFilters && (
          <div className="space-y-4 border-t border-[var(--glass-border)] pt-4">
            {/* Genre filter buttons */}
            <div className="flex flex-wrap gap-2">
              {['All', ...ALL_GENRES].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenre(g)}
                  className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    genre === g
                      ? 'bg-[var(--accent-solid)] text-[var(--accent-on-solid)]'
                      : 'border border-[var(--glass-border)] bg-[var(--bg-canvas)]/40 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            {/* Structured filter selects */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs text-[var(--text-muted)]">
                <span>Status</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'all' | MangaStatus)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">All statuses</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                  <option value="hiatus">Hiatus</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-muted)]">
                <span>Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">All languages</option>
                  {ALL_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-muted)]">
                <span>Age rating</span>
                <select
                  value={ageRating}
                  onChange={(e) => setAgeRating(e.target.value as 'all_ages_filter' | AgeRating)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="all_ages_filter">Any rating</option>
                  <option value="all">All ages</option>
                  <option value="teen">Teen</option>
                  <option value="mature">Mature</option>
                </select>
              </label>

              <label className="space-y-1 text-xs text-[var(--text-muted)]">
                <span>Min rating</span>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value={0}>Any score</option>
                  <option value={4.5}>4.5 and up</option>
                  <option value={4.7}>4.7 and up</option>
                  <option value={4.8}>4.8 and up</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Results count & grid */}
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span className="font-mono-num">
          {filtered.length} {filtered.length === 1 ? 'title' : 'titles'} shown
        </span>
        {(queryText || genre !== 'All' || status !== 'all' || language !== 'all' || ageRating !== 'all_ages_filter' || minRating > 0) && (
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-violet)] hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset filters
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl px-6 py-16 text-center">
          <p className="font-display text-lg font-semibold">No titles match those filters</p>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Try clearing a genre or lowering the minimum rating to discover more stories.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-5 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-solid-hover)]"
          >
            Show all titles
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-5">
          {filtered.map((manga) => (
            <MangaCard
              key={manga.id}
              manga={manga}
              progress={progressMap[manga.id]}
              inMyList={myList.includes(manga.id)}
              onSelect={onSelect}
              onReadNow={onReadNow}
              onToggleList={onToggleList}
            />
          ))}
        </div>
      )}
    </div>
  );
};
