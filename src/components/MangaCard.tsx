import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Check, Play, Star } from 'lucide-react';
import { MangaTitle, ReadingProgress } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

interface MangaCardProps {
  manga: MangaTitle;
  rank?: number;
  progress?: ReadingProgress;
  inMyList: boolean;
  onSelect: (manga: MangaTitle) => void;
  onReadNow: (manga: MangaTitle) => void;
  onToggleList: (mangaId: string) => void;
}

export const MangaCard: React.FC<MangaCardProps> = ({
  manga,
  rank,
  progress,
  inMyList,
  onSelect,
  onReadNow,
  onToggleList,
}) => {
  const [showPreview, setShowPreview] = useState(false);
  const timerRef = useRef<number | null>(null);
  const pressRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (pressRef.current) window.clearTimeout(pressRef.current);
  };

  useEffect(() => () => clearTimers(), []);

  const progressPct =
    progress && progress.totalPages > 0
      ? Math.min(100, Math.round(((progress.page + 1) / progress.totalPages) * 100))
      : 0;

  return (
    <div
      className="group relative flex flex-col focus-within:z-20"
      onMouseEnter={() => {
        clearTimers();
        timerRef.current = window.setTimeout(() => setShowPreview(true), 240);
      }}
      onMouseLeave={() => {
        clearTimers();
        setShowPreview(false);
      }}
      onTouchStart={() => {
        clearTimers();
        pressRef.current = window.setTimeout(() => setShowPreview(true), 420);
      }}
      onTouchEnd={() => clearTimers()}
      onTouchCancel={() => clearTimers()}
    >
      <button
        type="button"
        onClick={() => onSelect(manga)}
        className="relative w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-violet)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] rounded-xl"
      >
        <div className="relative flex items-end">
          {typeof rank === 'number' && (
            <span
              className="font-display pointer-events-none mr-[-10px] z-10 select-none text-[52px] font-bold leading-[0.8] tracking-tighter text-transparent sm:text-[64px]"
              style={{ WebkitTextStroke: '1.5px var(--text-muted)' }}
              aria-hidden="true"
            >
              {rank}
            </span>
          )}
          <div className="relative flex-1 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] transition-transform duration-300 ease-out group-hover:-translate-y-1">
            <MangaCoverArt manga={manga} className="aspect-[3/4] w-full" />
            {progress && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-black/55">
                <div
                  className="h-full bg-gradient-to-r from-[var(--accent-violet)] via-[var(--accent-pink)] to-[var(--accent-cyan)]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-2.5 space-y-1 px-0.5">
          <h3 className="font-display truncate text-sm font-semibold leading-snug text-[var(--text-primary)]">
            {manga.title}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            {manga.ratingCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-mono-num text-[var(--text-secondary)]">
                <Star className="h-3 w-3 fill-current text-amber-400" aria-hidden="true" />
                {manga.rating.toFixed(1)}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">Unrated</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="truncate">{manga.genres[0]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num shrink-0">
              {progress ? `Ch.${progress.chapterNumber}` : `${manga.chapterCount} ch`}
            </span>
          </div>
        </div>
      </button>

      {/* Hover / long-press glassmorphic preview popover */}
      {showPreview && (
        <div
          className="glass-panel-strong absolute left-1/2 top-2 z-30 hidden w-[264px] -translate-x-1/2 rounded-2xl p-3.5 text-left transition-opacity duration-200 md:block"
          onMouseEnter={() => clearTimers()}
          onMouseLeave={() => setShowPreview(false)}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-display truncate text-sm font-semibold text-[var(--text-primary)]">
                {manga.title}
              </h4>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {manga.genres.slice(0, 2).join(' · ')}
                {manga.ratingCount > 0 ? ` · ${manga.rating.toFixed(1)}★` : ''}
              </p>
            </div>
          </div>
          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            {manga.synopsis}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReadNow(manga);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-2 text-xs font-medium text-[var(--accent-on-solid)] whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--accent-solid-hover)]"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              {progress ? 'Continue' : 'Read'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleList(manga.id);
              }}
              aria-label={inMyList ? 'Remove from My List' : 'Add to My List'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] text-[var(--text-primary)] shrink-0 transition-colors hover:border-[var(--accent-violet)]"
            >
              {inMyList ? <Check className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
