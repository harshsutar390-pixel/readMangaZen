import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bookmark,
  Clock,
  Compass,
  Home,
  Search,
  User as UserIcon,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeroBanner } from './components/HeroBanner';
import { MangaCard } from './components/MangaCard';
import { MangaShelf } from './components/MangaShelf';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SkeletonRow } from './components/SkeletonRow';

const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const BrowseView = lazy(() =>
  import('./components/BrowseView').then((m) => ({ default: m.BrowseView }))
);
const MangaDetailView = lazy(() =>
  import('./components/MangaDetailView').then((m) => ({ default: m.MangaDetailView }))
);
const MangaReader = lazy(() =>
  import('./components/MangaReader').then((m) => ({ default: m.MangaReader }))
);
const MangaRequestView = lazy(() =>
  import('./components/MangaRequestView').then((m) => ({ default: m.MangaRequestView }))
);
const StaticLegalView = lazy(() =>
  import('./components/StaticLegalView').then((m) => ({ default: m.StaticLegalView }))
);
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { fetchCatalog, fetchChaptersForManga, recordMangaView } from './lib/mangaService';
import { computeRecommendations } from './lib/recommendations';
import {
  clearGuestLibraryData,
  clearLegacySharedKeys,
  loadBookmarks,
  loadMyList,
  loadProgressMap,
  loadReadChapters,
  loadReaderSettings,
  loadReduceMotion,
  loadTheme,
  loadUserRatings,
  markChapterRead,
  saveAllBookmarks,
  saveAllMyList,
  saveAllProgress,
  saveAllReadChapters,
  saveProgress,
  saveReaderSettings,
  saveReduceMotion,
  saveTheme,
  saveUserRatings,
  toggleBookmark,
  toggleMyListItem,
} from './lib/storage';
import {
  mergeGuestDataToCloud,
  syncBookmarkToCloud,
  syncMyListItemToCloud,
  syncProgressToCloud,
  syncReadChapterToCloud,
} from './lib/syncService';
import {
  AppTheme,
  AppView,
  Chapter,
  MangaTitle,
  PageBookmark,
  ReaderSettings,
  ReadingProgress,
} from './types/manga';

function MangaZenShell({
  theme,
  onThemeChange,
}: {
  theme: AppTheme;
  onThemeChange: (next: AppTheme) => void;
}) {
  const { authReady, user, profile, isAdmin, isVerified, updateUserTheme } = useAuth();

  const [catalog, setCatalog] = useState<MangaTitle[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [view, setView] = useState<AppView>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/admin' ? 'admin' : 'home'
  );
  const [browseGenre, setBrowseGenre] = useState<string>('All');
  const [selectedMangaId, setSelectedMangaId] = useState<string | null>(null);
  const [activeReader, setActiveReader] = useState<{
    mangaId: string;
    chapterId: string;
    initialPage: number;
  } | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const currentScope = user?.uid ?? 'guest';

  const [reduceMotion, setReduceMotion] = useState<boolean>(() => loadReduceMotion());
  const [myList, setMyList] = useState<string[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});
  const [readChaptersMap, setReadChaptersMap] = useState<Record<string, string[]>>({});
  const [bookmarks, setBookmarks] = useState<PageBookmark[]>([]);
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => loadReaderSettings());
  const [userRatings, setUserRatings] = useState<Record<string, number>>({});
  const [syncState, setSyncState] = useState<'guest' | 'syncing' | 'synced' | 'unverified'>('guest');
  const [toast, setToast] = useState<string | null>(null);

  const mergedUidRef = useRef<string | null>(null);
  const progressSyncTimerRef = useRef<number | null>(null);
  const loadedChaptersRef = useRef<Set<string>>(new Set());
  const prevScopeRef = useRef<string | null>(null);

  // Remove legacy global unscoped keys so old shared/demo data can never bleed across accounts
  useEffect(() => {
    clearLegacySharedKeys();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('reduce-motion', reduceMotion);
    saveReduceMotion(reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    const onPopState = () => {
      setView(window.location.pathname === '/admin' ? 'admin' : 'home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openAdminView = () => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
    setView('admin');
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const exitAdminView = () => {
    if (window.location.pathname === '/admin') {
      window.history.pushState({}, '', '/');
    }
    setView('home');
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  // Apply synced cloud theme when user profile loads
  useEffect(() => {
    if (profile?.theme && profile.theme !== theme) {
      onThemeChange(profile.theme);
    }
    // Only apply once per profile change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid]);

  // Load catalog from Firestore after auth state resolves so admins see drafts & new manga reliably
  useEffect(() => {
    if (!authReady) return;
    let active = true;
    loadedChaptersRef.current.clear();
    void fetchCatalog({ includeDrafts: isAdmin }).then(({ items }) => {
      if (!active) return;
      setCatalog(items);
      setLoadingCatalog(false);
    });
    return () => {
      active = false;
    };
  }, [authReady, isAdmin]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  // Isolate local personal state whenever active account changes (sign-in, sign-out, account switch)
  useEffect(() => {
    if (!authReady) return;
    if (progressSyncTimerRef.current) {
      window.clearTimeout(progressSyncTimerRef.current);
      progressSyncTimerRef.current = null;
    }

    const switchingUsers = prevScopeRef.current !== null && prevScopeRef.current !== currentScope;
    prevScopeRef.current = currentScope;

    if (switchingUsers) {
      setActiveReader(null);
      mergedUidRef.current = null;
    }

    setProgressMap(loadProgressMap(currentScope));
    setMyList(loadMyList(currentScope));
    setBookmarks(loadBookmarks(currentScope));
    setReadChaptersMap(loadReadChapters(currentScope));
    setUserRatings(loadUserRatings(currentScope));
  }, [authReady, currentScope]);

  // Merge guest localStorage data into Cloud Firestore after verified sign-in, then clear guest storage
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      mergedUidRef.current = null;
      setSyncState('guest');
      return;
    }
    if (!isVerified) {
      setSyncState('unverified');
      return;
    }
    if (loadingCatalog || mergedUidRef.current === user.uid) return;

    const uid = user.uid;
    let cancelled = false;
    setSyncState('syncing');
    mergedUidRef.current = uid;

    void mergeGuestDataToCloud(
      uid,
      catalog,
      loadProgressMap('guest'),
      loadMyList('guest'),
      loadBookmarks('guest'),
      loadReadChapters('guest')
    )
      .then(({ merged, mergedCount }) => {
        if (cancelled) return;
        // Clear guest scope once merged so another user signing in on this browser never inherits it
        clearGuestLibraryData();

        setProgressMap(merged.progressMap);
        setMyList(merged.myList);
        setBookmarks(merged.bookmarks);
        setReadChaptersMap(merged.readChaptersMap);
        saveAllProgress(merged.progressMap, uid);
        saveAllMyList(merged.myList, uid);
        saveAllBookmarks(merged.bookmarks, uid);
        saveAllReadChapters(merged.readChaptersMap, uid);
        setSyncState('synced');
        if (mergedCount > 0) {
          showToast(`Synced ${mergedCount} saved ${mergedCount === 1 ? 'item' : 'items'} to your account`);
        }
      })
      .catch(() => {
        if (cancelled) return;
        mergedUidRef.current = null;
        setSyncState('guest');
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isVerified, loadingCatalog, catalog]);

  // Clear pending debounced progress save on unmount
  useEffect(() => {
    return () => {
      if (progressSyncTimerRef.current) window.clearTimeout(progressSyncTimerRef.current);
    };
  }, []);

  const handleSetTheme = (next: AppTheme) => {
    onThemeChange(next);
    if (user && isVerified) {
      void updateUserTheme(next);
    }
  };

  const selectedManga = useMemo(
    () => catalog.find((m) => m.id === selectedMangaId) ?? null,
    [catalog, selectedMangaId]
  );

  const activeReaderData = useMemo(() => {
    if (!activeReader) return null;
    const manga = catalog.find((m) => m.id === activeReader.mangaId);
    const chapter = manga?.chapters.find((c) => c.id === activeReader.chapterId);
    if (!manga || !chapter) return null;
    return { manga, chapter, initialPage: activeReader.initialPage };
  }, [activeReader, catalog]);

  // Public storefront strictly shows published series only
  const publishedCatalog = useMemo(() => catalog.filter((m) => m.published), [catalog]);

  // OTT Row Derivations
  const featuredItems = useMemo(
    () =>
      publishedCatalog
        .filter((m) => m.featured)
        .sort((a, b) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999)),
    [publishedCatalog]
  );
  const continueItems = useMemo(() => {
    return Object.values(progressMap)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((p) => publishedCatalog.find((m) => m.id === p.mangaId))
      .filter((m): m is MangaTitle => Boolean(m));
  }, [progressMap, publishedCatalog]);

  const trendingItems = useMemo(
    () => [...publishedCatalog].sort((a, b) => (a.trendingRank ?? 99) - (b.trendingRank ?? 99)).slice(0, 8),
    [publishedCatalog]
  );
  const top10Items = useMemo(
    () => [...publishedCatalog].sort((a, b) => b.rating - a.rating || b.views - a.views).slice(0, 10),
    [publishedCatalog]
  );
  const newReleaseItems = useMemo(
    () => [...publishedCatalog].sort((a, b) => b.year - a.year || b.chapterCount - a.chapterCount).slice(0, 8),
    [publishedCatalog]
  );
  const recentlyUpdatedItems = useMemo(
    () => publishedCatalog.filter((m) => m.status === 'ongoing').slice(0, 8),
    [publishedCatalog]
  );
  const recommendationsResult = useMemo(
    () => computeRecommendations(publishedCatalog, progressMap, myList, userRatings, 8),
    [publishedCatalog, progressMap, myList, userRatings]
  );
  const recommendedItems = useMemo(
    () => recommendationsResult.items.map((r) => r.manga),
    [recommendationsResult]
  );
  const chaptersReadCount = useMemo(() => {
    const unique = new Set<string>();
    Object.values(readChaptersMap).forEach((ids) => {
      ids.forEach((id) => unique.add(id));
    });
    return unique.size;
  }, [readChaptersMap]);

  const handleUserRated = (mangaId: string, stars: number) => {
    setUserRatings((prev) => {
      const next = { ...prev, [mangaId]: stars };
      saveUserRatings(next, currentScope);
      return next;
    });
  };
  const handleRatingStatsChanged = (
    mangaId: string,
    stats: {
      rating: number;
      ratingCount: number;
      ratingDistribution: [number, number, number, number, number];
    }
  ) => {
    setCatalog((prev) =>
      prev.map((m) =>
        m.id === mangaId
          ? {
              ...m,
              rating: stats.rating,
              ratingCount: stats.ratingCount,
              ratingDistribution: stats.ratingDistribution,
            }
          : m
      )
    );
  };
  const trackMangaView = (manga: MangaTitle, chapterId?: string) => {
    if (!manga.published) return;
    void recordMangaView(manga.id, chapterId).then((incremented) => {
      if (!incremented) return;
      setCatalog((prev) =>
        prev.map((m) => (m.id === manga.id ? { ...m, views: m.views + 1 } : m))
      );
    });
  };
  const fantasyActionItems = useMemo(
    () => publishedCatalog.filter((m) => m.genres.some((g) => g === 'Fantasy' || g === 'Action')),
    [publishedCatalog]
  );
  const mysterySciFiItems = useMemo(
    () => publishedCatalog.filter((m) => m.genres.some((g) => g === 'Mystery' || g === 'Sci-Fi')),
    [publishedCatalog]
  );
  const myListItems = useMemo(
    () => myList.map((id) => publishedCatalog.find((m) => m.id === id)).filter((m): m is MangaTitle => Boolean(m)),
    [myList, publishedCatalog]
  );

  const mergeChaptersIntoCatalog = (mangaId: string, remoteChapters: Chapter[]) => {
    if (remoteChapters.length === 0) return;
    setCatalog((prev) =>
      prev.map((m) => {
        if (m.id !== mangaId) return m;
        const byNumber = new Map<number, Chapter>();
        m.chapters.forEach((c) => byNumber.set(c.number, c));
        remoteChapters.forEach((rc) => byNumber.set(rc.number, rc));
        const merged = Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
        return {
          ...m,
          chapterCount: Math.max(m.chapterCount, merged.length),
          chapters: merged,
        };
      })
    );
  };

  const ensureChaptersLoaded = async (manga: MangaTitle): Promise<Chapter[]> => {
    const key = `${manga.id}:${isAdmin ? 'admin' : 'public'}`;
    if (loadedChaptersRef.current.has(key)) {
      return manga.chapters;
    }
    loadedChaptersRef.current.add(key);
    const remoteChapters = await fetchChaptersForManga(manga.id, isAdmin);
    if (remoteChapters.length > 0) {
      mergeChaptersIntoCatalog(manga.id, remoteChapters);
      const byNumber = new Map<number, Chapter>();
      manga.chapters.forEach((c) => byNumber.set(c.number, c));
      remoteChapters.forEach((rc) => byNumber.set(rc.number, rc));
      return Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
    }
    return manga.chapters;
  };

  // Navigation Handlers
  const openDetail = (manga: MangaTitle) => {
    setSelectedMangaId(manga.id);
    setView('detail');
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    void ensureChaptersLoaded(manga);
    trackMangaView(manga);
  };

  const openReader = (manga: MangaTitle, chapter?: Chapter, startPage?: number) => {
    const startWithChapters = (chapters: Chapter[]) => {
      const existing = progressMap[manga.id];
      const targetChapter =
        chapter ||
        (existing && chapters.find((c) => c.id === existing.chapterId)) ||
        chapters[0];
      if (!targetChapter) {
        showToast('No chapters available yet for this series');
        return;
      }
      const page =
        typeof startPage === 'number'
          ? startPage
          : existing?.chapterId === targetChapter.id
          ? existing.page
          : 0;
      setActiveReader({ mangaId: manga.id, chapterId: targetChapter.id, initialPage: page });
      trackMangaView(manga, targetChapter.id);
      setReadChaptersMap(markChapterRead(manga.id, targetChapter.id, currentScope));
      if (user && isVerified) {
        void syncReadChapterToCloud(user.uid, manga.id, targetChapter.id).catch(() => {
          // Saved locally in user scope; merges on next session
        });
      }
    };

    if (chapter) {
      startWithChapters(manga.chapters);
      return;
    }

    if (manga.chapters.length === 0) {
      void ensureChaptersLoaded(manga).then(startWithChapters);
      return;
    }

    startWithChapters(manga.chapters);
    void ensureChaptersLoaded(manga);
  };

  const handleToggleList = (mangaId: string) => {
    const next = toggleMyListItem(mangaId, currentScope);
    setMyList(next);
    const added = next.includes(mangaId);
    showToast(added ? 'Added to My List' : 'Removed from My List');

    if (user && isVerified) {
      void syncMyListItemToCloud(user.uid, mangaId, added).catch(() => {
        showToast('Saved locally — cloud sync will retry later');
      });
    }
  };

  const handleShare = async (manga: MangaTitle) => {
    const shareText = `${manga.title} by ${manga.author} on MangaZen`;
    try {
      if (navigator.share) {
        await navigator.share({ title: manga.title, text: shareText, url: window.location.href });
        return;
      }
      await navigator.clipboard.writeText(`${shareText} — ${window.location.href}`);
      showToast('Link copied to clipboard');
    } catch {
      showToast('Ready to share');
    }
  };

  const handleProgressChange = (manga: MangaTitle, chapter: Chapter, pageIndex: number) => {
    const entry: ReadingProgress = {
      mangaId: manga.id,
      chapterId: chapter.id,
      chapterNumber: chapter.number,
      chapterTitle: chapter.title,
      page: pageIndex,
      totalPages: chapter.pageCount,
      updatedAt: Date.now(),
    };
    const nextMap = saveProgress(entry, currentScope);
    setProgressMap(nextMap);

    // Debounce cloud writes (>= 1.2s) to protect Firestore write quota during page flipping
    if (user && isVerified) {
      const targetUid = user.uid;
      if (progressSyncTimerRef.current) window.clearTimeout(progressSyncTimerRef.current);
      progressSyncTimerRef.current = window.setTimeout(() => {
        void syncProgressToCloud(targetUid, entry).catch(() => {
          // Progress stays safely in user-scoped localStorage and merges on next session
        });
      }, 1200);
    }
  };

  const handleToggleBookmark = (entry: PageBookmark) => {
    const next = toggleBookmark(entry, currentScope);
    setBookmarks(next);
    const saved = next.some((b) => b.id === entry.id);
    showToast(saved ? `Bookmarked page ${entry.page + 1}` : 'Bookmark removed');

    if (user && isVerified) {
      void syncBookmarkToCloud(user.uid, entry, saved).catch(() => {
        // Saved locally; merges on next session
      });
    }
  };

  const handleUpdateReaderSettings = (next: ReaderSettings) => {
    setReaderSettings(next);
    saveReaderSettings(next);
  };

  const navigateBrowseWithGenre = (genre: string) => {
    setBrowseGenre(genre);
    setView('browse');
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const userInitial = (profile?.displayName || user?.displayName || user?.email || 'R')
    .charAt(0)
    .toUpperCase();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean 3-zone sticky glassmorphic header */}
      <header className="sticky top-0 z-30 border-b border-[var(--glass-border)] bg-[var(--glass-bg-strong)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:h-16 sm:px-8">
          <button
            type="button"
            onClick={() => {
              setView('home');
              window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
            }}
            className="group inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-violet)] rounded-lg"
          >
            <img
              src="/logo.png"
              alt="MangaZen logo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15 shadow-sm transition-transform duration-200 group-hover:scale-105"
            />
            <span>MangaZen</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-secondary)]" aria-label="Primary navigation">
            {[
              { id: 'home', label: 'Discover' },
              { id: 'browse', label: 'Browse' },
              { id: 'mylist', label: 'My List' },
              { id: 'history', label: 'History' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id as AppView);
                  if (item.id === 'browse') setBrowseGenre('All');
                  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
                }}
                className={`whitespace-nowrap shrink-0 py-1 underline-offset-8 transition-colors hover:text-[var(--text-primary)] ${
                  view === item.id ? 'text-[var(--text-primary)] underline decoration-[var(--accent-violet)] decoration-2' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-on-solid)] whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--accent-solid-hover)]"
          >
            {user ? (
              <>
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
                  {userInitial}
                </span>
                <span className="max-w-[96px] truncate">
                  {profile?.displayName || user.displayName || 'Account'}
                </span>
              </>
            ) : (
              <>
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-24 pt-6 sm:px-8 sm:pb-16 sm:pt-8">
        {view === 'home' && (
          <div className="space-y-12">
            <HeroBanner
              items={featuredItems}
              myList={myList}
              progressMap={progressMap}
              reduceMotion={reduceMotion}
              onReadNow={(m) => openReader(m)}
              onOpenDetail={openDetail}
              onToggleList={handleToggleList}
            />

            {/* Compact Genre, Search & Reading Preference Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateBrowseWithGenre('All')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent-violet)]"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Search library
                </button>
                {['Fantasy', 'Sci-Fi', 'Mystery', 'Action', 'Slice of Life'].map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => navigateBrowseWithGenre(genre)}
                    className="min-h-[36px] rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent-violet)] hover:text-[var(--text-primary)]"
                  >
                    {genre}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] p-1" role="group" aria-label="Color theme">
                  {(['dark', 'light', 'sepia'] as AppTheme[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleSetTheme(t)}
                      className={`min-h-[30px] rounded-lg px-3 py-1 text-xs font-medium capitalize whitespace-nowrap shrink-0 transition-colors ${
                        theme === t
                          ? 'bg-[var(--accent-solid)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setReduceMotion((v) => !v)}
                  aria-pressed={reduceMotion}
                  className="min-h-[34px] text-xs font-medium text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  {reduceMotion ? 'Motion reduced' : 'Reduce motion'}
                </button>
              </div>
            </div>

            {loadingCatalog ? (
              <div className="space-y-10">
                <SkeletonRow title="Trending Now" />
                <SkeletonRow title="Top 10" />
              </div>
            ) : publishedCatalog.length === 0 ? (
              <div className="glass-panel rounded-3xl px-6 py-20 text-center">
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  No manga published yet
                </h1>
                <p className="mx-auto mt-2.5 max-w-md text-sm text-[var(--text-secondary)]">
                  The library is currently empty. New series will appear here as soon as they are published.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={openAdminView}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)]"
                    >
                      Open Admin Console
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setView('request')}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)]"
                    >
                      Submit a Manga
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0.7 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.3 }}
                className="space-y-12"
              >
                {continueItems.length > 0 && (
                  <MangaShelf
                    title="Continue Reading"
                    subtitle={
                      syncState === 'synced'
                        ? 'Synced across your signed-in devices'
                        : 'Pick up on the exact chapter and page you left'
                    }
                    items={continueItems}
                    myList={myList}
                    progressMap={progressMap}
                    onSelect={openDetail}
                    onReadNow={(m) => openReader(m)}
                    onToggleList={handleToggleList}
                  />
                )}

                <MangaShelf
                  title="Trending Now"
                  subtitle="Most read original chapters this week"
                  items={trendingItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                  onViewAll={() => navigateBrowseWithGenre('All')}
                />

                <MangaShelf
                  title="Top 10"
                  subtitle="Highest rated series across MangaZen"
                  items={top10Items}
                  ranked
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                />

                <MangaShelf
                  title={recommendationsResult.isPersonalized ? 'Recommended for You' : 'Popular Picks'}
                  subtitle={recommendationsResult.leadReason}
                  items={recommendedItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                />

                <MangaShelf
                  title="New Releases"
                  subtitle="Latest debuts ready to flip through with no sign-in required"
                  items={newReleaseItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                />

                <MangaShelf
                  title="Recently Updated"
                  subtitle="Ongoing serials with fresh chapters"
                  items={recentlyUpdatedItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                />

                <MangaShelf
                  title="Fantasy & Action"
                  items={fantasyActionItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                  onViewAll={() => navigateBrowseWithGenre('Fantasy')}
                />

                <MangaShelf
                  title="Mystery & Sci-Fi"
                  items={mysterySciFiItems}
                  myList={myList}
                  progressMap={progressMap}
                  onSelect={openDetail}
                  onReadNow={(m) => openReader(m)}
                  onToggleList={handleToggleList}
                  onViewAll={() => navigateBrowseWithGenre('Sci-Fi')}
                />
              </motion.div>
            )}
          </div>
        )}

        {view === 'browse' && (
          <Suspense fallback={<SkeletonRow title="Browse Library" />}>
            <BrowseView
              catalog={publishedCatalog}
              initialGenre={browseGenre}
              myList={myList}
              progressMap={progressMap}
              onSelect={openDetail}
              onReadNow={(m) => openReader(m)}
              onToggleList={handleToggleList}
            />
          </Suspense>
        )}

        {view === 'detail' && selectedManga && (
          <Suspense fallback={<SkeletonRow title="Loading series" />}>
            <MangaDetailView
              manga={selectedManga}
              catalog={publishedCatalog}
              myList={myList}
              readChapters={readChaptersMap[selectedManga.id] ?? []}
              progress={progressMap[selectedManga.id]}
              progressMap={progressMap}
              onBack={() => setView('home')}
              onStartChapter={(m, ch, p) => openReader(m, ch, p)}
              onSelectManga={openDetail}
              onToggleList={handleToggleList}
              onShare={(m) => void handleShare(m)}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onUserRated={handleUserRated}
              onRatingStatsChanged={handleRatingStatsChanged}
              onToast={showToast}
            />
          </Suspense>
        )}

        {view === 'mylist' && (
          <section className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">My List</h1>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  {syncState === 'synced'
                    ? 'Synced to your MangaZen account across devices.'
                    : syncState === 'unverified'
                    ? 'Verify your email in your account menu to sync this list to the cloud.'
                    : 'Saved locally in your browser. Sign in anytime to merge and sync.'}
                </p>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] px-4 py-2 text-xs font-medium hover:border-[var(--accent-violet)]"
                >
                  Sign in to sync
                </button>
              )}
            </div>
            {myListItems.length === 0 ? (
              <div className="glass-panel rounded-2xl px-6 py-16 text-center">
                <p className="font-display text-lg font-semibold">Your reading list is empty</p>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Tap Add to My List on any series to keep it handy here.
                </p>
                <button
                  type="button"
                  onClick={() => navigateBrowseWithGenre('All')}
                  className="mt-5 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-medium text-white"
                >
                  Discover titles
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 sm:gap-5">
                {myListItems.map((manga) => (
                  <MangaCard
                    key={manga.id}
                    manga={manga}
                    progress={progressMap[manga.id]}
                    inMyList
                    onSelect={openDetail}
                    onReadNow={(m) => openReader(m)}
                    onToggleList={handleToggleList}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {view === 'history' && (
          <section className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Reading History</h1>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  {syncState === 'synced'
                    ? `${chaptersReadCount} ${chaptersReadCount === 1 ? 'chapter' : 'chapters'} read · Synced to your account.`
                    : `${chaptersReadCount} ${chaptersReadCount === 1 ? 'chapter' : 'chapters'} read · Saved locally in this session.`}
                </p>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] px-4 py-2 text-xs font-medium hover:border-[var(--accent-violet)]"
                >
                  Sign in to sync
                </button>
              )}
            </div>
            {continueItems.length === 0 ? (
              <div className="glass-panel rounded-2xl px-6 py-16 text-center">
                <p className="font-display text-lg font-semibold">No reading history yet</p>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Open any chapter to start reading — your page position saves automatically.
                </p>
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className="mt-5 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-medium text-white"
                >
                  Start reading
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--glass-border)] rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)]">
                {continueItems.map((manga) => {
                  const prog = progressMap[manga.id];
                  return (
                    <button
                      key={manga.id}
                      type="button"
                      onClick={() => openReader(manga)}
                      className="flex min-h-[72px] w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[var(--glass-border)]/40"
                    >
                      <div className="min-w-0">
                        <h2 className="font-display truncate text-base font-semibold">{manga.title}</h2>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          Chapter {prog.chapterNumber}: {prog.chapterTitle}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-xs font-medium text-[var(--accent-cyan)]">
                          Page {prog.page + 1} / {prog.totalPages}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Resume</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {view === 'request' && (
          <Suspense fallback={<div className="glass-panel h-64 animate-pulse rounded-3xl" />}>
            <MangaRequestView
              onBack={() => setView('home')}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onToast={showToast}
            />
          </Suspense>
        )}

        {view === 'admin' && (
          <Suspense fallback={<div className="glass-panel h-64 animate-pulse rounded-3xl" />}>
            <AdminPanel
              catalog={catalog}
              onCatalogMutated={setCatalog}
              onExit={exitAdminView}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onToast={showToast}
            />
          </Suspense>
        )}

        {(view === 'terms' || view === 'privacy' || view === 'copyright') && (
          <Suspense fallback={<div className="glass-panel h-48 animate-pulse rounded-3xl" />}>
            <StaticLegalView type={view} onBack={() => setView('home')} />
          </Suspense>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[var(--glass-border)] bg-[var(--glass-bg)] pb-20 md:pb-0">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2">
              <img
                src="/logo.png"
                alt="MangaZen logo"
                referrerPolicy="no-referrer"
                className="h-6 w-6 rounded-md object-cover ring-1 ring-white/12"
              />
              <p className="font-display text-base font-semibold">MangaZen</p>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Original demo library for calm, distraction-free reading.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--text-secondary)]">
            <PWAInstallButton />
            <button type="button" onClick={() => setView('request')} className="hover:text-[var(--text-primary)]">
              Submit a Manga
            </button>
            <button type="button" onClick={() => setView('terms')} className="hover:text-[var(--text-primary)]">
              Terms
            </button>
            <button type="button" onClick={() => setView('privacy')} className="hover:text-[var(--text-primary)]">
              Privacy
            </button>
            <button type="button" onClick={() => setView('copyright')} className="hover:text-[var(--text-primary)]">
              Copyright & Takedown
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-4 items-center border-t border-[var(--glass-border)] bg-[var(--glass-bg-strong)] backdrop-blur-xl pb-safe md:hidden"
        aria-label="Mobile navigation"
      >
        {[
          { id: 'home', label: 'Discover', icon: Home },
          { id: 'browse', label: 'Browse', icon: Compass },
          { id: 'mylist', label: 'My List', icon: Bookmark },
          { id: 'history', label: 'History', icon: Clock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id as AppView)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[var(--accent-violet)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Fullscreen Kindle-Style Manga Reader Overlay */}
      {activeReaderData && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
              Opening reader…
            </div>
          }
        >
          <MangaReader
            manga={activeReaderData.manga}
            chapter={activeReaderData.chapter}
            initialPage={activeReaderData.initialPage}
            settings={readerSettings}
            bookmarks={bookmarks}
            reduceMotion={reduceMotion}
            onUpdateSettings={handleUpdateReaderSettings}
            onToggleBookmark={handleToggleBookmark}
            onProgressChange={(pageIdx) =>
              handleProgressChange(activeReaderData.manga, activeReaderData.chapter, pageIdx)
            }
            onSelectChapter={(ch) => openReader(activeReaderData.manga, ch, 0)}
            onClose={() => setActiveReader(null)}
          />
        </Suspense>
      )}

      {/* Account / Sign-in Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        stats={{
          myListCount: myListItems.length,
          startedCount: continueItems.length,
          chaptersReadCount,
          bookmarkCount: bookmarks.length,
          ratingsCount: Object.keys(userRatings).length,
        }}
        syncState={syncState}
        onToast={showToast}
        onOpenAdmin={openAdminView}
        onOpenRequest={() => {
          setView('request');
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }}
      />

      {/* Offline connectivity indicator */}
      <OfflineIndicator />

      {/* Lightweight toast feedback */}
      {toast && (
        <div className="glass-panel-strong fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] md:bottom-8">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState<AppTheme>(() => loadTheme());

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light', 'sepia');
    root.classList.add(theme);
    saveTheme(theme);
  }, [theme]);

  return (
    <ErrorBoundary>
      <AuthProvider initialTheme={theme}>
        <MangaZenShell theme={theme} onThemeChange={setTheme} />
      </AuthProvider>
    </ErrorBoundary>
  );
}
