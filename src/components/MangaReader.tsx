import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import HTMLFlipBook from 'react-pageflip';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Grid3X3,
  List,
  Maximize2,
  Minimize2,
  Rows3,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AppTheme,
  Chapter,
  MangaPage,
  MangaTitle,
  PageBookmark,
  ReaderSettings,
  ReadingDirection,
  ReadingMode,
} from '../types/manga';
import { MangaPageArt } from './MangaPageArt';

interface MangaReaderProps {
  manga: MangaTitle;
  chapter: Chapter;
  initialPage?: number;
  settings: ReaderSettings;
  bookmarks: PageBookmark[];
  reduceMotion: boolean;
  onUpdateSettings: (next: ReaderSettings) => void;
  onToggleBookmark: (entry: PageBookmark) => void;
  onProgressChange: (pageIndex: number) => void;
  onSelectChapter: (chapter: Chapter) => void;
  onClose: () => void;
}

interface FlipPageProps {
  page: MangaPage;
  seriesTitle: string;
  chapterNumber: number;
  theme: AppTheme;
  isRightToLeft: boolean;
}

const FlipPageCard = React.forwardRef<HTMLDivElement, FlipPageProps>(
  ({ page, seriesTitle, chapterNumber, theme, isRightToLeft }, ref) => (
    <div ref={ref} className="h-full w-full overflow-hidden shadow-inner">
      <MangaPageArt
        page={page}
        seriesTitle={seriesTitle}
        chapterNumber={chapterNumber}
        theme={theme}
        isRightToLeft={isRightToLeft}
      />
    </div>
  )
);
FlipPageCard.displayName = 'FlipPageCard';

export const MangaReader: React.FC<MangaReaderProps> = ({
  manga,
  chapter,
  initialPage = 0,
  settings,
  bookmarks,
  reduceMotion,
  onUpdateSettings,
  onToggleBookmark,
  onProgressChange,
  onSelectChapter,
  onClose,
}) => {
  const totalPages = chapter.pages.length;
  const clampPage = useCallback(
    (p: number) => Math.max(0, Math.min(totalPages - 1, p)),
    [totalPages]
  );

  const [currentPage, setCurrentPage] = useState<number>(() => clampPage(initialPage));
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'toc' | 'thumbs' | 'settings'>('none');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 }
  );
  const isCompactViewport = viewportSize.width < 860;

  const flipBookRef = useRef<{ pageFlip?: () => { flipNext: () => void; flipPrev: () => void; flip: (n: number) => void } } | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; dist: number | null }>({ x: 0, y: 0, dist: null });
  const containerRef = useRef<HTMLDivElement>(null);
  const webtoonRefs = useRef<Array<HTMLDivElement | null>>([]);

  // Display order reverses page array visually in Book Flip / RTL mode
  const orderedPages = useMemo(() => {
    if (settings.direction === 'rtl' && settings.mode === 'flip') {
      return [...chapter.pages].reverse();
    }
    return chapter.pages;
  }, [chapter.pages, settings.direction, settings.mode]);

  const currentChapterIndex = manga.chapters.findIndex((c) => c.id === chapter.id);
  const nextChapter = currentChapterIndex >= 0 ? manga.chapters[currentChapterIndex + 1] : undefined;
  const prevChapter = currentChapterIndex > 0 ? manga.chapters[currentChapterIndex - 1] : undefined;

  const isBookmarked = bookmarks.some(
    (b) => b.mangaId === manga.id && b.chapterId === chapter.id && b.page === currentPage
  );

  const chapterBookmarks = bookmarks.filter(
    (b) => b.mangaId === manga.id && b.chapterId === chapter.id
  );

  // Sync viewport size for responsive 9:16 flipbook layout
  useEffect(() => {
    const onResize = () =>
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Reset page when switching chapters
  useEffect(() => {
    setCurrentPage(clampPage(initialPage));
  }, [chapter.id, initialPage, clampPage]);

  // Persist reading progress
  useEffect(() => {
    onProgressChange(currentPage);
  }, [currentPage, chapter.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Preload nearby image assets
  useEffect(() => {
    const candidates = [currentPage - 1, currentPage, currentPage + 1, currentPage + 2]
      .filter((idx) => idx >= 0 && idx < totalPages)
      .map((idx) => chapter.pages[idx]?.imageUrl)
      .filter((url): url is string => Boolean(url));

    candidates.forEach((url) => {
      const img = new Image();
      img.src = url;
    });
  }, [currentPage, chapter.pages, totalPages]);

  // Auto-hide toolbar timer
  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (activeDrawer !== 'none') return;
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3600);
  }, [activeDrawer]);

  useEffect(() => {
    wakeControls();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [wakeControls]);

  // Webtoon IntersectionObserver to track reading progress on scroll
  useEffect(() => {
    if (settings.mode !== 'webtoon') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) {
          const idx = Number(visible[0].target.getAttribute('data-page-index'));
          if (!Number.isNaN(idx)) setCurrentPage(idx);
        }
      },
      { threshold: [0.35, 0.65] }
    );
    webtoonRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [settings.mode, chapter.id]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await containerRef.current?.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Fullscreen may be restricted inside some preview iframes
    }
  }, []);

  const goToPage = useCallback(
    (target: number) => {
      const clamped = clampPage(target);
      setCurrentPage(clamped);

      if (settings.mode === 'flip') {
        const flipIndex = settings.direction === 'rtl' ? totalPages - 1 - clamped : clamped;
        try {
          flipBookRef.current?.pageFlip?.()?.flip(flipIndex);
        } catch {
          // Ignore if flipbook not ready
        }
      } else if (settings.mode === 'webtoon') {
        webtoonRefs.current[clamped]?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [clampPage, settings.mode, settings.direction, totalPages, reduceMotion]
  );

  const stepPage = useCallback(
    (delta: number) => {
      const step = settings.mode === 'spread' ? delta * 2 : delta;
      goToPage(currentPage + step);
    },
    [currentPage, goToPage, settings.mode]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        if (activeDrawer !== 'none') {
          setActiveDrawer('none');
        } else {
          onClose();
        }
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        void toggleFullscreen();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        stepPage(settings.direction === 'rtl' ? -1 : 1);
        wakeControls();
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPage(settings.direction === 'rtl' ? 1 : -1);
        wakeControls();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrawer, onClose, settings.direction, stepPage, toggleFullscreen, wakeControls]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchStartRef.current.dist = Math.hypot(dx, dy);
    } else if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dist: null };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStartRef.current.dist) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / touchStartRef.current.dist;
      if (Math.abs(ratio - 1) > 0.08) {
        const nextZoom = Math.max(0.8, Math.min(1.8, Number((settings.zoom * ratio).toFixed(2))));
        onUpdateSettings({ ...settings, zoom: nextZoom });
        touchStartRef.current.dist = dist;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (settings.mode === 'webtoon' || touchStartRef.current.dist !== null) {
      touchStartRef.current.dist = null;
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? 0;
    const dx = endX - touchStartRef.current.x;
    if (Math.abs(dx) > 54) {
      const swipeLeft = dx < 0;
      const delta = settings.direction === 'rtl' ? (swipeLeft ? -1 : 1) : swipeLeft ? 1 : -1;
      stepPage(delta);
    }
  };

  // Compute spread pair for Two-Page Spread mode
  const spreadPair = useMemo(() => {
    const start = currentPage % 2 === 0 ? currentPage : Math.max(0, currentPage - 1);
    const first = chapter.pages[start];
    const second = chapter.pages[start + 1];
    return settings.direction === 'rtl'
      ? { left: second, right: first }
      : { left: first, right: second };
  }, [chapter.pages, currentPage, settings.direction]);

  const backdropStyle =
    settings.theme === 'light'
      ? 'bg-[#e8e7e2] text-[#17171f]'
      : settings.theme === 'sepia'
      ? 'bg-[#dfd2bc] text-[#2c2117]'
      : 'bg-[#07070c] text-[#f3f3f8]';

  const chromeStyle =
    settings.theme === 'light'
      ? 'bg-white/86 border-black/10 text-[#17171f]'
      : settings.theme === 'sepia'
      ? 'bg-[#f4ead7]/90 border-[#6e563c]/20 text-[#2c2117]'
      : 'bg-[#12121f]/82 border-white/12 text-[#f3f3f8]';

  const setMode = (mode: ReadingMode) => onUpdateSettings({ ...settings, mode });
  const setDirection = (direction: ReadingDirection) => onUpdateSettings({ ...settings, direction });

  // Exact 9:16 portrait manga page dimensions scaled to fit the current viewport
  const maxBookH = isCompactViewport
    ? Math.max(368, Math.min(576, viewportSize.height - 148))
    : Math.max(448, Math.min(720, viewportSize.height - 156));
  const maxBookW = isCompactViewport
    ? Math.max(207, viewportSize.width - 28)
    : Math.max(252, Math.floor((viewportSize.width - 72) / 2));
  const flipHeight = Math.round(Math.min(maxBookH, (maxBookW * 16) / 9));
  const flipWidth = Math.round((flipHeight * 9) / 16);
  const flipInitialIndex = settings.direction === 'rtl' ? totalPages - 1 - currentPage : currentPage;

  const isAtEnd = currentPage >= totalPages - 1;

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden transition-colors duration-200 ${backdropStyle}`}
      onMouseMove={() => {
        if (!controlsVisible) wakeControls();
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top auto-hiding glass toolbar */}
      <header
        className={`fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-3 border-b px-3 backdrop-blur-xl transition-transform duration-300 sm:h-16 sm:px-6 ${chromeStyle} ${
          controlsVisible || activeDrawer !== 'none' ? 'translate-y-0' : '-translate-y-full'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10 dark:hover:bg-white/10"
            aria-label="Close reader"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display truncate text-sm font-semibold sm:text-base">{manga.title}</h1>
            <p className="truncate text-[11px] opacity-70">
              Chapter {chapter.number}: {chapter.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onToggleBookmark({
                id: `${manga.id}-${chapter.id}-${currentPage}`,
                mangaId: manga.id,
                chapterId: chapter.id,
                chapterNumber: chapter.number,
                page: currentPage,
                label: `Ch. ${chapter.number} · Page ${currentPage + 1}`,
                createdAt: Date.now(),
              })
            }
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10"
          >
            {isBookmarked ? (
              <BookmarkCheck className="h-4 w-4 text-[var(--accent-pink)]" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'toc' ? 'none' : 'toc')}
            aria-label="Table of contents and bookmarks"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10"
          >
            <List className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'thumbs' ? 'none' : 'thumbs')}
            aria-label="Page thumbnails"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10"
          >
            <Grid3X3 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveDrawer(activeDrawer === 'settings' ? 'none' : 'settings')}
            aria-label="Reader settings"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-black/10 sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Reading Viewport with Brightness Filter */}
      <main
        className={`relative flex-1 ${
          settings.mode === 'webtoon' ? 'overflow-y-auto pt-16 pb-28' : 'flex items-center justify-center overflow-hidden'
        }`}
        style={{ filter: `brightness(${settings.brightness}%)` }}
      >
        {/* Tap Zones (hidden in webtoon scroll mode) */}
        {settings.mode !== 'webtoon' && (
          <>
            <button
              type="button"
              aria-label={settings.direction === 'rtl' ? 'Next page' : 'Previous page'}
              onClick={() => stepPage(settings.direction === 'rtl' ? 1 : -1)}
              className="absolute inset-y-16 left-0 z-20 w-[20%] cursor-pointer bg-transparent focus-visible:outline-none"
            />
            <button
              type="button"
              aria-label="Toggle reader controls"
              onClick={() => {
                if (activeDrawer !== 'none') setActiveDrawer('none');
                else setControlsVisible((v) => !v);
              }}
              className="absolute inset-y-16 left-[20%] right-[20%] z-10 cursor-pointer bg-transparent focus-visible:outline-none"
            />
            <button
              type="button"
              aria-label={settings.direction === 'rtl' ? 'Previous page' : 'Next page'}
              onClick={() => stepPage(settings.direction === 'rtl' ? -1 : 1)}
              className="absolute inset-y-16 right-0 z-20 w-[20%] cursor-pointer bg-transparent focus-visible:outline-none"
            />
          </>
        )}

        {/* Mode 1: Realistic Book Flip (react-pageflip) */}
        {settings.mode === 'flip' && (
          <div
            className="relative z-30 flex items-center justify-center transition-transform duration-200"
            style={{ transform: `scale(${settings.zoom})` }}
          >
            <div className="manga-book-shadow rounded-md">
              <HTMLFlipBook
                key={`${chapter.id}-${settings.direction}-${flipWidth}x${flipHeight}`}
                ref={flipBookRef as React.Ref<never>}
                width={flipWidth}
                height={flipHeight}
                size="fixed"
                minWidth={207}
                maxWidth={432}
                minHeight={368}
                maxHeight={768}
                showCover={false}
                maxShadowOpacity={0.55}
                mobileScrollSupport={false}
                usePortrait={isCompactViewport}
                startPage={flipInitialIndex}
                flippingTime={reduceMotion ? 10 : 620}
                className="mx-auto"
                style={{}}
                drawShadow
                autoSize={false}
                clickEventForward={false}
                useMouseEvents
                swipeDistance={30}
                showPageCorners
                disableFlipByClick={false}
                startZIndex={0}
                onFlip={(e: { data: number }) => {
                  const raw = e.data;
                  const logical = settings.direction === 'rtl' ? totalPages - 1 - raw : raw;
                  setCurrentPage(clampPage(logical));
                }}
              >
                {orderedPages.map((p) => (
                  <FlipPageCard
                    key={p.index}
                    page={p}
                    seriesTitle={manga.title}
                    chapterNumber={chapter.number}
                    theme={settings.theme}
                    isRightToLeft={settings.direction === 'rtl'}
                  />
                ))}
              </HTMLFlipBook>
            </div>
          </div>
        )}

        {/* Mode 2: Single Page Kindle Focus (9:16) */}
        {settings.mode === 'single' && (
          <div
            className="relative z-20 flex h-[80vh] w-full max-w-[500px] items-center justify-center px-4 transition-transform duration-200"
            style={{ transform: `scale(${settings.zoom})` }}
            onClick={() => setControlsVisible((v) => !v)}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${chapter.id}-${currentPage}`}
                initial={reduceMotion ? false : { opacity: 0, x: settings.direction === 'rtl' ? -24 : 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, x: settings.direction === 'rtl' ? 24 : -24 }}
                transition={{ duration: reduceMotion ? 0 : 0.22 }}
                className="manga-book-shadow aspect-[9/16] max-h-full w-auto max-w-full overflow-hidden rounded-lg"
              >
                <MangaPageArt
                  page={chapter.pages[currentPage]}
                  seriesTitle={manga.title}
                  chapterNumber={chapter.number}
                  theme={settings.theme}
                  isRightToLeft={settings.direction === 'rtl'}
                />
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        {/* Mode 3: Two-Page Spread (9:16 per page) */}
        {settings.mode === 'spread' && (
          <div
            className="relative z-20 flex h-[80vh] w-full max-w-5xl items-center justify-center gap-0 px-4 transition-transform duration-200"
            style={{ transform: `scale(${settings.zoom})` }}
            onClick={() => setControlsVisible((v) => !v)}
          >
            <div className="manga-book-shadow flex h-full max-h-[760px] items-stretch overflow-hidden rounded-lg">
              {spreadPair.left ? (
                <div className="aspect-[9/16] h-full border-r border-black/20">
                  <MangaPageArt
                    page={spreadPair.left}
                    seriesTitle={manga.title}
                    chapterNumber={chapter.number}
                    theme={settings.theme}
                    isRightToLeft={settings.direction === 'rtl'}
                  />
                </div>
              ) : (
                <div className="hidden aspect-[9/16] h-full bg-black/15 sm:block" />
              )}
              {spreadPair.right ? (
                <div className="aspect-[9/16] h-full">
                  <MangaPageArt
                    page={spreadPair.right}
                    seriesTitle={manga.title}
                    chapterNumber={chapter.number}
                    theme={settings.theme}
                    isRightToLeft={settings.direction === 'rtl'}
                  />
                </div>
              ) : (
                <div className="hidden aspect-[9/16] h-full bg-black/15 sm:block" />
              )}
            </div>
          </div>
        )}

        {/* Mode 4: Vertical Scroll (Webtoon, 9:16) */}
        {settings.mode === 'webtoon' && (
          <div
            className="mx-auto flex w-full max-w-[520px] flex-col gap-3 px-2 sm:px-4"
            onClick={() => setControlsVisible((v) => !v)}
          >
            {chapter.pages.map((p, idx) => (
              <div
                key={p.index}
                data-page-index={idx}
                ref={(el) => {
                  webtoonRefs.current[idx] = el;
                }}
                className="aspect-[9/16] w-full overflow-hidden rounded-lg shadow-lg"
                style={{ transform: settings.zoom === 1 ? undefined : `scale(${settings.zoom})`, transformOrigin: 'top center' }}
              >
                <MangaPageArt
                  page={p}
                  seriesTitle={manga.title}
                  chapterNumber={chapter.number}
                  theme={settings.theme}
                  isRightToLeft={settings.direction === 'rtl'}
                />
              </div>
            ))}

            {/* Next Chapter card at end of Webtoon scroll */}
            <div className={`mt-6 rounded-2xl border p-6 text-center backdrop-blur-xl ${chromeStyle}`}>
              <p className="font-mono-num text-xs opacity-65">Finished Chapter {chapter.number}</p>
              <h3 className="font-display mt-1 text-xl font-semibold">
                {nextChapter ? `Up next: Chapter ${nextChapter.number}` : 'You are caught up'}
              </h3>
              {nextChapter && <p className="mt-1 text-sm opacity-75">{nextChapter.title}</p>}
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {nextChapter ? (
                  <button
                    type="button"
                    onClick={() => onSelectChapter(nextChapter)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
                  >
                    Read Next Chapter
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-semibold text-white"
                  >
                    Back to Series
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Next Chapter Prompt floating card for non-webtoon modes on final page */}
        {settings.mode !== 'webtoon' && isAtEnd && nextChapter && (
          <div className="pointer-events-auto absolute bottom-24 left-1/2 z-30 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm">
            <div className={`flex items-center justify-between gap-4 rounded-2xl border p-4 shadow-2xl backdrop-blur-xl ${chromeStyle}`}>
              <div className="min-w-0">
                <p className="text-[11px] opacity-65">Chapter {chapter.number} complete</p>
                <p className="font-display truncate text-sm font-semibold">
                  Ch. {nextChapter.number}: {nextChapter.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectChapter(nextChapter)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[var(--accent-solid-hover)]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom auto-hiding progress bar & mode strip */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-40 border-t px-4 py-3 backdrop-blur-xl transition-transform duration-300 sm:px-6 pb-safe ${chromeStyle} ${
          controlsVisible || activeDrawer !== 'none' ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <div className="mx-auto flex max-w-4xl flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => prevChapter && onSelectChapter(prevChapter)}
              className="hidden min-h-[36px] items-center gap-1 text-xs font-medium opacity-80 hover:opacity-100 disabled:opacity-30 sm:inline-flex whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev ch.
            </button>

            <span className="font-mono-num w-14 text-left text-xs opacity-75">
              {currentPage + 1} / {totalPages}
            </span>

            <input
              type="range"
              min={0}
              max={Math.max(0, totalPages - 1)}
              value={currentPage}
              aria-label="Page slider"
              onChange={(e) => goToPage(Number(e.target.value))}
              className={`zen-slider flex-1 ${settings.direction === 'rtl' ? 'rotate-180' : ''}`}
            />

            <button
              type="button"
              onClick={() => setDirection(settings.direction === 'rtl' ? 'ltr' : 'rtl')}
              className="font-mono-num min-h-[32px] rounded-lg border border-current/15 px-2.5 text-[11px] font-medium uppercase opacity-85 hover:opacity-100 whitespace-nowrap shrink-0"
            >
              {settings.direction}
            </button>

            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter && onSelectChapter(nextChapter)}
              className="hidden min-h-[36px] items-center gap-1 text-xs font-medium opacity-80 hover:opacity-100 disabled:opacity-30 sm:inline-flex whitespace-nowrap shrink-0"
            >
              Next ch.
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </footer>

      {/* Slide-over Drawers: Settings / Thumbnails / Table of Contents */}
      <AnimatePresence>
        {activeDrawer !== 'none' && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActiveDrawer('none')}
              className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={reduceMotion ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={reduceMotion ? undefined : { x: '100%' }}
              transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              className={`fixed right-0 top-0 bottom-0 z-50 flex w-full max-w-[340px] flex-col border-l shadow-2xl backdrop-blur-2xl ${chromeStyle}`}
            >
              <div className="flex items-center justify-between border-b border-current/10 px-5 py-4">
                <h2 className="font-display text-base font-semibold">
                  {activeDrawer === 'settings'
                    ? 'Reader Settings'
                    : activeDrawer === 'thumbs'
                    ? 'Page Thumbnails'
                    : 'Chapters & Bookmarks'}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('none')}
                  aria-label="Close drawer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-black/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                {activeDrawer === 'settings' && (
                  <>
                    <div className="space-y-2.5">
                      <p className="text-xs font-medium opacity-70">Reading mode</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'flip', label: 'Book flip', icon: BookOpen },
                          { id: 'single', label: 'Single page', icon: FileText },
                          { id: 'spread', label: 'Two-page', icon: Columns2 },
                          { id: 'webtoon', label: 'Vertical', icon: Rows3 },
                        ].map((m) => {
                          const Icon = m.icon;
                          const active = settings.mode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setMode(m.id as ReadingMode)}
                              className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors ${
                                active
                                  ? 'border-[var(--accent-violet)] bg-[var(--accent-solid)] text-white'
                                  : 'border-current/15 hover:bg-black/5'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-xs font-medium opacity-70">Reading direction</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'rtl', label: 'Right to left' },
                          { id: 'ltr', label: 'Left to right' },
                        ].map((dir) => (
                          <button
                            key={dir.id}
                            type="button"
                            onClick={() => setDirection(dir.id as ReadingDirection)}
                            className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium ${
                              settings.direction === dir.id
                                ? 'border-[var(--accent-violet)] bg-[var(--accent-solid)] text-white'
                                : 'border-current/15 hover:bg-black/5'
                            }`}
                          >
                            {dir.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-xs font-medium opacity-70">Paper theme</p>
                      <div className="grid grid-cols-3 gap-2">
                        {(['dark', 'light', 'sepia'] as AppTheme[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onUpdateSettings({ ...settings, theme: t })}
                            className={`min-h-[40px] rounded-xl border text-xs font-medium capitalize ${
                              settings.theme === t
                                ? 'border-[var(--accent-violet)] bg-[var(--accent-solid)] text-white'
                                : 'border-current/15 hover:bg-black/5'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 opacity-70">
                          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                          Brightness
                        </span>
                        <span className="font-mono-num">{settings.brightness}%</span>
                      </div>
                      <input
                        type="range"
                        min={45}
                        max={120}
                        value={settings.brightness}
                        onChange={(e) => onUpdateSettings({ ...settings, brightness: Number(e.target.value) })}
                        className="zen-slider w-full"
                      />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="opacity-70">Zoom</span>
                        <span className="font-mono-num">{Math.round(settings.zoom * 100)}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              zoom: Math.max(0.8, Number((settings.zoom - 0.1).toFixed(2))),
                            })
                          }
                          aria-label="Zoom out"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-current/15 hover:bg-black/5"
                        >
                          <ZoomOut className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, zoom: 1 })}
                          className="flex-1 min-h-[40px] rounded-xl border border-current/15 text-xs font-medium hover:bg-black/5"
                        >
                          Reset 100%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              ...settings,
                              zoom: Math.min(1.8, Number((settings.zoom + 0.1).toFixed(2))),
                            })
                          }
                          aria-label="Zoom in"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-current/15 hover:bg-black/5"
                        >
                          <ZoomIn className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {activeDrawer === 'thumbs' && (
                  <div className="grid grid-cols-2 gap-3">
                    {chapter.pages.map((p) => (
                      <button
                        key={p.index}
                        type="button"
                        onClick={() => {
                          goToPage(p.index);
                          setActiveDrawer('none');
                        }}
                        className={`overflow-hidden rounded-xl border-2 text-left transition-transform hover:scale-[1.02] ${
                          p.index === currentPage ? 'border-[var(--accent-violet)]' : 'border-transparent'
                        }`}
                      >
                        <div className="aspect-[9/16] w-full overflow-hidden">
                          <MangaPageArt
                            page={p}
                            seriesTitle={manga.title}
                            chapterNumber={chapter.number}
                            theme={settings.theme}
                            isRightToLeft={settings.direction === 'rtl'}
                          />
                        </div>
                        <p className="font-mono-num py-1.5 text-center text-[11px] opacity-80">
                          Page {p.pageNumber}
                        </p>
                      </button>
                    ))}
                  </div>
                )}

                {activeDrawer === 'toc' && (
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <p className="text-xs font-medium opacity-70">Chapters</p>
                      <div className="divide-y divide-current/10 rounded-xl border border-current/12">
                        {manga.chapters.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              onSelectChapter(ch);
                              setActiveDrawer('none');
                            }}
                            className={`flex w-full items-center justify-between px-3.5 py-3 text-left text-xs transition-colors hover:bg-black/5 ${
                              ch.id === chapter.id ? 'font-semibold text-[var(--accent-violet)]' : ''
                            }`}
                          >
                            <span className="truncate">
                              Ch. {ch.number}: {ch.title}
                            </span>
                            <span className="font-mono-num ml-2 opacity-60 shrink-0">{ch.pageCount}p</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-medium opacity-70">Bookmarks in this chapter</p>
                      {chapterBookmarks.length === 0 ? (
                        <p className="text-xs opacity-60">
                          Tap the bookmark icon in the top bar to save pages here.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {chapterBookmarks.map((bm) => (
                            <button
                              key={bm.id}
                              type="button"
                              onClick={() => {
                                goToPage(bm.page);
                                setActiveDrawer('none');
                              }}
                              className="flex w-full items-center justify-between rounded-xl border border-current/12 px-3.5 py-2.5 text-left text-xs hover:bg-black/5"
                            >
                              <span>{bm.label}</span>
                              <span className="font-mono-num opacity-65">p.{bm.page + 1}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
