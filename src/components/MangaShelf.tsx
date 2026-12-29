import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MangaTitle, ReadingProgress } from '../types/manga';
import { MangaCard } from './MangaCard';

interface MangaShelfProps {
  id?: string;
  title: string;
  subtitle?: string;
  items: MangaTitle[];
  ranked?: boolean;
  myList: string[];
  progressMap: Record<string, ReadingProgress>;
  onSelect: (manga: MangaTitle) => void;
  onReadNow: (manga: MangaTitle) => void;
  onToggleList: (mangaId: string) => void;
  onViewAll?: () => void;
}

export const MangaShelf: React.FC<MangaShelfProps> = ({
  id,
  title,
  subtitle,
  items,
  ranked = false,
  myList,
  progressMap,
  onSelect,
  onReadNow,
  onToggleList,
  onViewAll,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (items.length === 0) return null;

  const scrollBy = (direction: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(280, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <section id={id} className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-xs text-[var(--text-muted)] sm:text-sm">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="mr-1 text-xs font-medium text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              See all
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            aria-label={`Scroll ${title} left`}
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] transition-all hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] active:scale-90 sm:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            aria-label={`Scroll ${title} right`}
            className="hidden h-9 w-9 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] transition-all hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] active:scale-90 sm:inline-flex"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar scroll-smooth-shelf flex gap-4 overflow-x-auto overscroll-x-contain pb-3 pt-1 snap-x snap-mandatory sm:gap-5"
      >
        {items.map((manga, idx) => (
          <div
            key={manga.id}
            className={`snap-start shrink-0 ${
              ranked ? 'w-[180px] sm:w-[210px] lg:w-[225px]' : 'w-[152px] sm:w-[178px] lg:w-[196px]'
            }`}
          >
            <MangaCard
              manga={manga}
              rank={ranked ? idx + 1 : undefined}
              progress={progressMap[manga.id]}
              inMyList={myList.includes(manga.id)}
              onSelect={onSelect}
              onReadNow={onReadNow}
              onToggleList={onToggleList}
            />
          </div>
        ))}
      </div>
    </section>
  );
};
