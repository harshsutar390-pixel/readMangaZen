import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bookmark, Check, ChevronLeft, ChevronRight, Info, Play } from 'lucide-react';
import { formatViews } from '../data/demoCatalog';
import { MangaTitle, ReadingProgress } from '../types/manga';

interface HeroBannerProps {
  items: MangaTitle[];
  myList: string[];
  progressMap: Record<string, ReadingProgress>;
  reduceMotion: boolean;
  onReadNow: (manga: MangaTitle) => void;
  onOpenDetail: (manga: MangaTitle) => void;
  onToggleList: (mangaId: string) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  items,
  myList,
  progressMap,
  reduceMotion,
  onReadNow,
  onOpenDetail,
  onToggleList,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedBanners, setFailedBanners] = useState<Record<string, boolean>>({});

  const safeItems = items.length > 0 ? items : [];
  const safeIndex = safeItems.length > 0 ? Math.min(activeIndex, safeItems.length - 1) : 0;
  const current = safeItems[safeIndex];

  useEffect(() => {
    if (safeItems.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= safeItems.length) {
      setActiveIndex(0);
    }
  }, [safeItems.length, activeIndex]);

  useEffect(() => {
    if (safeItems.length <= 1 || paused || reduceMotion) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % safeItems.length);
    }, 7500);
    return () => window.clearInterval(id);
  }, [safeItems.length, paused, reduceMotion]);

  // Preload adjacent hero slide banners so carousel transitions appear instant
  useEffect(() => {
    if (safeItems.length <= 1) return;
    const neighbors = [
      safeItems[(safeIndex + 1) % safeItems.length],
      safeItems[(safeIndex - 1 + safeItems.length) % safeItems.length],
    ];
    neighbors.forEach((item) => {
      if (item?.bannerUrl && !failedBanners[item.bannerUrl]) {
        const img = new Image();
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.src = item.bannerUrl;
      }
    });
  }, [safeItems, safeIndex, failedBanners]);

  if (!current) return null;

  const inList = myList.includes(current.id);
  const progress = progressMap[current.id];

  const go = (delta: number) => {
    setActiveIndex((prev) => (prev + delta + safeItems.length) % safeItems.length);
  };

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-[var(--glass-border)] bg-[#0b0b14]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label="Featured manga spotlight"
    >
      <div className="relative min-h-[430px] w-full sm:min-h-[480px] lg:min-h-[540px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={reduceMotion ? false : { opacity: 0.25, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0.15 }}
            transition={{ duration: reduceMotion ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            {current.bannerUrl && !failedBanners[current.bannerUrl] ? (
              <img
                src={current.bannerUrl}
                alt={`${current.title} featured artwork`}
                loading="eager"
                decoding="async"
                fetchPriority={safeIndex === 0 ? 'high' : 'auto'}
                referrerPolicy="no-referrer"
                onError={() => {
                  const url = current.bannerUrl;
                  if (url) {
                    setFailedBanners((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
                  }
                }}
                className="h-full w-full object-cover object-center"
              />
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background: `linear-gradient(135deg, ${current.accentPalette.from}, ${current.accentPalette.via}, ${current.accentPalette.to})`,
                }}
              />
            )}
            {/* Measured contrast scrim ensuring WCAG AA readability across all light/dark/sepia themes */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#07070d]/92 via-[#07070d]/62 to-[#07070d]/15" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07070d]/90 via-transparent to-[#07070d]/25" />
          </motion.div>
        </AnimatePresence>

        {/* Content overlay */}
        <div className="relative z-10 flex min-h-[430px] flex-col justify-end p-6 sm:min-h-[480px] sm:p-10 lg:min-h-[540px] lg:p-14">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-white/75">
              {current.genres.join(' · ')}
              <span className="mx-2 opacity-50" aria-hidden="true">·</span>
              <span className="font-mono-num">
                {current.ratingCount > 0 ? `${current.rating.toFixed(1)} rating` : 'No ratings yet'}
              </span>
              <span className="mx-2 opacity-50" aria-hidden="true">·</span>
              <span className="capitalize">{current.status}</span>
            </p>

            <h1 className="font-display text-balance mt-3 text-[clamp(2.25rem,4.5vw,3.9rem)] font-bold leading-[1.03] tracking-tight text-white">
              {current.title}
            </h1>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/82 sm:text-base line-clamp-3">
              {current.synopsis}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/65">
              <span>By {current.author}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{current.chapterCount} chapters</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{formatViews(current.views)} reads</span>
              <span aria-hidden="true">·</span>
              <span className="uppercase">{current.ageRating}</span>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                onClick={() => onReadNow(current)}
                className="zen-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-6 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 shadow-lg shadow-violet-900/40 transition-colors hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                {progress ? `Continue Ch. ${progress.chapterNumber}` : 'Read Now'}
              </motion.button>

              <motion.button
                type="button"
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                onClick={() => onToggleList(current.id)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/22 bg-white/10 px-5 py-2.5 text-sm font-medium text-white backdrop-blur-md whitespace-nowrap shrink-0 transition-colors hover:bg-white/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {inList ? <Check className="h-4 w-4" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
                {inList ? 'In My List' : 'Add to My List'}
              </motion.button>

              <motion.button
                type="button"
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                onClick={() => onOpenDetail(current)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white/85 whitespace-nowrap shrink-0 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
                Details
              </motion.button>
            </div>
          </div>

          {/* Slide controls */}
          {safeItems.length > 1 && (
            <div className="mt-8 flex items-center justify-between gap-4 border-t border-white/12 pt-5">
              <div className="flex items-center gap-2" role="tablist" aria-label="Featured slides">
                {safeItems.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeIndex}
                    aria-label={`Show ${item.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      idx === safeIndex ? 'w-10 bg-white' : 'w-4 bg-white/35 hover:bg-white/60'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 26 }}
                  onClick={() => go(-1)}
                  aria-label="Previous featured manga"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/8 text-white backdrop-blur-md transition-colors hover:bg-white/18"
                >
                  <ChevronLeft className="h-4 w-4" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 26 }}
                  onClick={() => go(1)}
                  aria-label="Next featured manga"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-white/8 text-white backdrop-blur-md transition-colors hover:bg-white/18"
                >
                  <ChevronRight className="h-4 w-4" />
                </motion.button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
