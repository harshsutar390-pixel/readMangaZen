import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Play,
  Share2,
  Star,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatViews } from '../data/demoCatalog';
import {
  CloudReview,
  deleteMangaReview,
  fetchMangaRatings,
  fetchMangaReviews,
  MangaRatingsSummary,
  submitMangaRating,
  submitMangaReview,
  submitReportTicket,
  toggleReviewHelpfulVote,
  updateMangaReview,
} from '../lib/communityService';
import { syncMangaRatingAggregate } from '../lib/adminService';
import { Chapter, MangaTitle, ReadingProgress } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';
import { MangaShelf } from './MangaShelf';

interface MangaDetailViewProps {
  manga: MangaTitle;
  catalog: MangaTitle[];
  myList: string[];
  readChapters: string[];
  progress?: ReadingProgress;
  progressMap: Record<string, ReadingProgress>;
  onBack: () => void;
  onStartChapter: (manga: MangaTitle, chapter: Chapter, startPage?: number) => void;
  onSelectManga: (manga: MangaTitle) => void;
  onToggleList: (mangaId: string) => void;
  onShare: (manga: MangaTitle) => void;
  onRequestSignIn: () => void;
  onUserRated: (mangaId: string, stars: number) => void;
  onRatingStatsChanged?: (
    mangaId: string,
    stats: {
      rating: number;
      ratingCount: number;
      ratingDistribution: [number, number, number, number, number];
    }
  ) => void;
  onToast: (msg: string) => void;
}

export const MangaDetailView: React.FC<MangaDetailViewProps> = ({
  manga,
  catalog,
  myList,
  readChapters,
  progress,
  progressMap,
  onBack,
  onStartChapter,
  onSelectManga,
  onToggleList,
  onShare,
  onRequestSignIn,
  onUserRated,
  onRatingStatsChanged,
  onToast,
}) => {
  const { user, profile, isAdmin, isVerified } = useAuth();
  const [revealedSpoilers, setRevealedSpoilers] = useState<string[]>([]);
  const [ratingsSummary, setRatingsSummary] = useState<MangaRatingsSummary>({
    userStars: null,
    cloudCount: 0,
    cloudSum: 0,
    cloudBuckets: [0, 0, 0, 0, 0],
  });
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [cloudReviews, setCloudReviews] = useState<CloudReview[]>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(true);

  // Composer / edit / report states
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewSpoiler, setReviewSpoiler] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const inList = myList.includes(manga.id);
  const resumeChapter =
    (progress && manga.chapters.find((c) => c.id === progress.chapterId)) || manga.chapters[0];

  useEffect(() => {
    let active = true;
    setLoadingCommunity(true);
    Promise.all([
      fetchMangaRatings(manga.id, user?.uid),
      fetchMangaReviews(manga.id, user?.uid),
    ])
      .then(([rSum, rList]) => {
        if (!active) return;
        setRatingsSummary(rSum);
        setCloudReviews(rList);
        if (rSum.userStars) setReviewRating(rSum.userStars);
        const avg = rSum.cloudCount > 0 ? Number((rSum.cloudSum / rSum.cloudCount).toFixed(2)) : 0;
        const dist = rSum.cloudBuckets.map((b) =>
          rSum.cloudCount > 0 ? Math.round((b / rSum.cloudCount) * 100) : 0
        ) as [number, number, number, number, number];
        onRatingStatsChanged?.(manga.id, {
          rating: avg,
          ratingCount: rSum.cloudCount,
          ratingDistribution: dist,
        });
        if (isAdmin && Math.abs(manga.rating - avg) > 0.01) {
          void syncMangaRatingAggregate(manga.id, avg);
        }
      })
      .finally(() => {
        if (active) setLoadingCommunity(false);
      });
    return () => {
      active = false;
    };
  }, [manga.id, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Use exclusively real Firestore ratings (never fake baseline defaults)
  const combinedRatings = useMemo(() => {
    const totalCount = ratingsSummary.cloudCount;
    const avg = totalCount > 0 ? ratingsSummary.cloudSum / totalCount : 0;
    const dist = ratingsSummary.cloudBuckets.map((b) =>
      totalCount > 0 ? Math.round((b / totalCount) * 100) : 0
    ) as [number, number, number, number, number];
    return { totalCount, avg, dist };
  }, [ratingsSummary]);

  const similarTitles = useMemo(() => {
    return catalog
      .filter((item) => item.id !== manga.id)
      .map((item) => ({
        item,
        score: item.genres.filter((g) => manga.genres.includes(g)).length,
      }))
      .sort((a, b) => b.score - a.score || b.item.rating - a.item.rating)
      .slice(0, 6)
      .map((entry) => entry.item);
  }, [catalog, manga]);

  const toggleSpoiler = (id: string) => {
    setRevealedSpoilers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const requireVerifiedAuth = (): boolean => {
    if (!user) {
      onRequestSignIn();
      return false;
    }
    if (!isVerified) {
      onToast('Verify your email in your account menu to post ratings or reviews');
      return false;
    }
    return true;
  };

  const handleRate = async (stars: number) => {
    if (!requireVerifiedAuth() || !user) return;
    const prev = ratingsSummary.userStars;
    const nextBuckets: [number, number, number, number, number] = [...ratingsSummary.cloudBuckets];
    let nextCount = ratingsSummary.cloudCount;
    let nextSum = ratingsSummary.cloudSum;
    if (prev) {
      nextBuckets[5 - prev] = Math.max(0, nextBuckets[5 - prev] - 1);
      nextSum -= prev;
    } else {
      nextCount += 1;
    }
    nextBuckets[5 - stars] += 1;
    nextSum += stars;
    const nextAvg = nextCount > 0 ? Number((nextSum / nextCount).toFixed(2)) : 0;
    const nextDist = nextBuckets.map((b) =>
      nextCount > 0 ? Math.round((b / nextCount) * 100) : 0
    ) as [number, number, number, number, number];

    setRatingsSummary({
      userStars: stars,
      cloudCount: nextCount,
      cloudSum: nextSum,
      cloudBuckets: nextBuckets,
    });
    setReviewRating(stars);
    onUserRated(manga.id, stars);
    onRatingStatsChanged?.(manga.id, {
      rating: nextAvg,
      ratingCount: nextCount,
      ratingDistribution: nextDist,
    });
    try {
      await submitMangaRating(manga.id, user.uid, stars);
      if (isAdmin) {
        void syncMangaRatingAggregate(manga.id, nextAvg);
      }
      onToast(`Rated ${stars} out of 5 stars`);
    } catch {
      onToast('Could not save rating right now');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireVerifiedAuth() || !user) return;
    if (reviewBody.trim().length < 3) {
      onToast('Write at least a short sentence for your review');
      return;
    }
    setSavingReview(true);
    try {
      if (editingReviewId) {
        await updateMangaReview(manga.id, editingReviewId, {
          rating: reviewRating,
          body: reviewBody,
          spoiler: reviewSpoiler,
        });
        setCloudReviews((prev) =>
          prev.map((r) =>
            r.id === editingReviewId
              ? { ...r, rating: reviewRating, body: reviewBody.trim(), spoiler: reviewSpoiler }
              : r
          )
        );
        onToast('Review updated');
      } else {
        const created = await submitMangaReview({
          mangaId: manga.id,
          ownerId: user.uid,
          authorName: profile?.displayName || user.displayName || 'Reader',
          rating: reviewRating,
          body: reviewBody,
          spoiler: reviewSpoiler,
        });
        setCloudReviews((prev) => [created, ...prev]);
        onToast('Review published');
      }
      setComposerOpen(false);
      setEditingReviewId(null);
      setReviewBody('');
      setReviewSpoiler(false);
    } catch {
      onToast('Could not save review');
    } finally {
      setSavingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await deleteMangaReview(manga.id, reviewId);
      setCloudReviews((prev) => prev.filter((r) => r.id !== reviewId));
      setConfirmDeleteId(null);
      onToast('Review deleted');
    } catch {
      onToast('Could not delete review');
    }
  };

  const handleHelpfulVote = async (review: CloudReview) => {
    if (!requireVerifiedAuth() || !user) return;
    try {
      const { voted, helpfulCount } = await toggleReviewHelpfulVote(manga.id, review, user.uid);
      setCloudReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, votedByMe: voted, helpfulCount } : r))
      );
    } catch {
      onToast('Could not record helpful vote');
    }
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireVerifiedAuth() || !user || !reportingId || !reportReason.trim()) return;
    try {
      await submitReportTicket({
        ownerId: user.uid,
        kind: 'review_report',
        targetId: reportingId,
        reason: reportReason,
      });
      setReportingId(null);
      setReportReason('');
      onToast('Report sent to moderators');
    } catch {
      onToast('Could not submit report');
    }
  };

  const activeStarDisplay = hoverStar || ratingsSummary.userStars || 0;

  return (
    <div className="space-y-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to library
      </button>

      {/* Hero Banner & Cover Header */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--glass-border)] bg-[#0c0c15]">
        <div className="absolute inset-0">
          {manga.bannerUrl ? (
            <img
              src={manga.bannerUrl}
              alt={`${manga.title} banner`}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-50"
            />
          ) : (
            <div
              className="h-full w-full opacity-75"
              style={{
                background: `linear-gradient(135deg, ${manga.accentPalette.from}, ${manga.accentPalette.via}, ${manga.accentPalette.to})`,
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090912] via-[#090912]/80 to-[#090912]/45" />
        </div>

        <div className="relative z-10 grid gap-8 p-6 sm:p-10 lg:grid-cols-[240px_1fr] lg:items-end lg:p-12">
          <div className="mx-auto w-[190px] sm:w-[220px] lg:mx-0 lg:w-full">
            <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
              <MangaCoverArt manga={manga} priority className="aspect-[3/4] w-full" />
            </div>
          </div>

          <div className="space-y-5 text-white">
            <div className="space-y-2">
              <p className="text-xs font-medium text-white/75">
                {manga.genres.join(' · ')}
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                <span className="capitalize">{manga.status}</span>
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                <span className="uppercase">{manga.ageRating}</span>
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                <span>{manga.language}</span>
              </p>
              <h1 className="font-display text-balance text-3xl font-bold tracking-tight sm:text-5xl">
                {manga.title}
              </h1>
              <p className="text-sm text-white/75">
                By {manga.author}
                {manga.artist && manga.artist !== manga.author ? ` · Art by ${manga.artist}` : ''}
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                <span className="font-mono-num">{manga.year}</span>
              </p>
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-white/85 sm:text-base">
              {manga.synopsis}
            </p>

            <div className="flex flex-wrap items-center gap-6 border-t border-white/12 pt-4 text-xs text-white/80">
              <div>
                <p className="text-white/55">Rating</p>
                <p className="mt-0.5 flex items-center gap-1 font-mono-num text-base font-semibold text-white">
                  <Star
                    className={`h-4 w-4 ${
                      combinedRatings.totalCount > 0
                        ? 'fill-current text-amber-400'
                        : 'text-white/40'
                    }`}
                    aria-hidden="true"
                  />
                  {combinedRatings.totalCount > 0 ? combinedRatings.avg.toFixed(1) : '—'}
                  <span className="text-xs font-normal text-white/60">
                    {combinedRatings.totalCount > 0
                      ? `(${combinedRatings.totalCount})`
                      : '(no ratings)'}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-white/55">Chapters</p>
                <p className="mt-0.5 font-mono-num text-base font-semibold text-white">
                  {manga.chapterCount}
                </p>
              </div>
              <div>
                <p className="text-white/55">Reads</p>
                <p className="mt-0.5 font-mono-num text-base font-semibold text-white">
                  {formatViews(manga.views)}
                </p>
              </div>
              <div>
                <p className="text-white/55">Format</p>
                <p className="mt-0.5 text-base font-semibold text-white uppercase">
                  {manga.readingDirection === 'rtl' ? 'RTL Manga' : 'LTR Comic'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {resumeChapter && (
                <button
                  type="button"
                  onClick={() => onStartChapter(manga, resumeChapter, progress ? progress.page : 0)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[var(--accent-solid-hover)] whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  {progress
                    ? `Continue Ch. ${progress.chapterNumber} · p.${progress.page + 1}`
                    : 'Start Reading'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleList(manga.id)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-white/22 bg-white/10 px-5 py-2.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/18 whitespace-nowrap shrink-0"
              >
                {inList ? <Check className="h-4 w-4" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
                {inList ? 'In My List' : 'Add to My List'}
              </button>

              <button
                type="button"
                onClick={() => onShare(manga)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-white/16 bg-white/6 px-4 py-2.5 text-sm font-medium text-white/90 transition-colors hover:bg-white/14 whitespace-nowrap shrink-0"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Split: Chapter List + Ratings & Reviews */}
      <div className="grid gap-10 lg:grid-cols-[1.3fr_0.95fr]">
        {/* Chapters */}
        <section className="space-y-4">
          <div className="flex items-end justify-between border-b border-[var(--glass-border)] pb-3">
            <h2 className="font-display text-2xl font-semibold">Chapters</h2>
            <span className="font-mono-num text-xs text-[var(--text-muted)]">
              {manga.chapters.length} available to read now
            </span>
          </div>

          <div className="divide-y divide-[var(--glass-border)] rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur-xl">
            {manga.chapters.length === 0 ? (
              <p className="p-6 text-sm text-[var(--text-secondary)]">
                No chapters published yet. Check back soon.
              </p>
            ) : (
              manga.chapters.map((chapter) => {
                const isRead = readChapters.includes(chapter.id);
                const isCurrent = progress?.chapterId === chapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() =>
                      onStartChapter(manga, chapter, isCurrent && progress ? progress.page : 0)
                    }
                    className="flex min-h-[64px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[var(--glass-border)]/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-num text-xs font-medium text-[var(--accent-violet)]">
                          Ch. {String(chapter.number).padStart(2, '0')}
                        </span>
                        <span className={`truncate text-sm font-medium ${isRead ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}>
                          {chapter.title}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {chapter.releaseDate} · <span className="font-mono-num">{chapter.pageCount} pages</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {isCurrent && progress && (
                        <span className="font-mono-num text-xs text-[var(--accent-cyan)]">
                          Page {progress.page + 1}
                        </span>
                      )}
                      {isRead && (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Read
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Interactive Ratings & Reviews */}
        <section className="space-y-6">
          <div className="glass-panel rounded-2xl p-6 space-y-5">
            <div className="flex items-end justify-between">
              <h2 className="font-display text-xl font-semibold">Ratings</h2>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {combinedRatings.totalCount === 0
                  ? 'No ratings yet'
                  : `${combinedRatings.totalCount} ${combinedRatings.totalCount === 1 ? 'rating' : 'ratings'}`}
              </span>
            </div>

            <div className="flex items-center gap-5">
              <div className="text-center shrink-0">
                <p className="font-display font-mono-num text-4xl font-bold leading-none">
                  {combinedRatings.totalCount > 0 ? combinedRatings.avg.toFixed(1) : '—'}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {combinedRatings.totalCount > 0 ? 'out of 5' : 'unrated'}
                </p>
              </div>

              <div className="flex-1 space-y-1.5">
                {[5, 4, 3, 2, 1].map((stars, idx) => {
                  const pct = combinedRatings.dist[idx];
                  return (
                    <div key={stars} className="flex items-center gap-2 text-xs">
                      <span className="font-mono-num w-4 text-right text-[var(--text-muted)]">
                        {stars}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--glass-border)]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[var(--accent-violet)] to-[var(--accent-pink)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-num w-8 text-right text-[11px] text-[var(--text-muted)]">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Interactive 1–5 Star Rating Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--glass-border)] pt-4">
              <span className="text-xs text-[var(--text-secondary)]">
                {ratingsSummary.userStars ? `Your rating: ${ratingsSummary.userStars}★` : 'Rate this series'}
              </span>
              <div
                className="flex items-center gap-1"
                onMouseLeave={() => setHoverStar(0)}
                role="group"
                aria-label="Rate 1 to 5 stars"
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`Rate ${star} stars`}
                    onMouseEnter={() => setHoverStar(star)}
                    onClick={() => void handleRate(star)}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        star <= activeStarDisplay
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--text-muted)]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Community Reviews */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">Reader Reviews</h3>
              <button
                type="button"
                onClick={() => {
                  if (!requireVerifiedAuth()) return;
                  setEditingReviewId(null);
                  setReviewBody('');
                  setReviewSpoiler(false);
                  setComposerOpen((v) => !v);
                }}
                className="text-xs font-medium text-[var(--accent-violet)] hover:underline"
              >
                {composerOpen ? 'Close form' : 'Write a review'}
              </button>
            </div>

            {composerOpen && (
              <form
                onSubmit={(e) => void handleSubmitReview(e)}
                className="glass-panel rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    {editingReviewId ? 'Edit your review' : 'Share your thoughts'}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setReviewRating(s)}
                        aria-label={`Review ${s} stars`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            s <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-[var(--text-muted)]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  required
                  minLength={3}
                  maxLength={2000}
                  rows={3}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  placeholder="What stood out about the art, pacing, or story?"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 p-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-violet)] focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={reviewSpoiler}
                      onChange={(e) => setReviewSpoiler(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent-pink)]"
                    />
                    Contains spoilers
                  </label>
                  <button
                    type="submit"
                    disabled={savingReview}
                    className="min-h-[38px] rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
                  >
                    {savingReview ? 'Saving…' : editingReviewId ? 'Update' : 'Post review'}
                  </button>
                </div>
              </form>
            )}

            {loadingCommunity && (
              <p className="text-xs text-[var(--text-muted)]">Loading community reviews…</p>
            )}

            {/* Cloud User Reviews */}
            {cloudReviews.map((review) => {
              const hidden = review.spoiler && !revealedSpoilers.includes(review.id);
              const canManage = user?.uid === review.ownerId || isAdmin;
              return (
                <article key={review.id} className="glass-panel rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">{review.authorName}</span>
                    <span className="font-mono-num text-[var(--text-muted)]">
                      {review.rating}.0 ★ · {review.dateLabel}
                    </span>
                  </div>
                  <p
                    className={`text-sm leading-relaxed text-[var(--text-secondary)] transition ${
                      hidden ? 'select-none blur-sm' : ''
                    }`}
                  >
                    {review.body}
                  </p>
                  {review.spoiler && (
                    <button
                      type="button"
                      onClick={() => toggleSpoiler(review.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-pink)] hover:underline"
                    >
                      {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {hidden ? 'Reveal spoiler' : 'Hide spoiler'}
                    </button>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-border)] pt-2.5 text-xs text-[var(--text-muted)]">
                    <button
                      type="button"
                      onClick={() => void handleHelpfulVote(review)}
                      className={`inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] ${
                        review.votedByMe ? 'text-[var(--accent-cyan)] font-medium' : ''
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" />
                      Helpful (<span className="font-mono-num">{review.helpfulCount}</span>)
                    </button>

                    <div className="flex items-center gap-3">
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReviewId(review.id);
                              setReviewRating(review.rating);
                              setReviewBody(review.body);
                              setReviewSpoiler(review.spoiler);
                              setComposerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          {confirmDeleteId === review.id ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteReview(review.id)}
                              className="font-semibold text-rose-400 hover:underline"
                            >
                              Confirm delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(review.id)}
                              className="inline-flex items-center gap-1 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
                        </>
                      )}
                      {user?.uid !== review.ownerId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!requireVerifiedAuth()) return;
                            setReportingId(review.id);
                          }}
                          className="inline-flex items-center gap-1 hover:text-amber-400"
                        >
                          <Flag className="h-3 w-3" />
                          Report
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Inline Report Form */}
            {reportingId && (
              <form
                onSubmit={(e) => void handleSendReport(e)}
                className="glass-panel rounded-2xl border-amber-400/30 p-4 space-y-2.5"
              >
                <p className="text-xs font-medium">Report review to moderators</p>
                <input
                  type="text"
                  required
                  maxLength={1000}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe why this review violates guidelines…"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportingId(null)}
                    className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Send report
                  </button>
                </div>
              </form>
            )}

            {/* Demo Baseline Reviews */}
            {manga.reviews.map((review) => {
              const hidden = Boolean(review.spoiler) && !revealedSpoilers.includes(review.id);
              return (
                <article key={review.id} className="glass-panel rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">{review.author}</span>
                    <span className="font-mono-num text-[var(--text-muted)]">
                      {review.rating}.0 ★ · {review.date}
                    </span>
                  </div>
                  <p
                    className={`text-sm leading-relaxed text-[var(--text-secondary)] transition ${
                      hidden ? 'select-none blur-sm' : ''
                    }`}
                  >
                    {review.body}
                  </p>
                  {review.spoiler && (
                    <button
                      type="button"
                      onClick={() => toggleSpoiler(review.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-pink)] hover:underline"
                    >
                      {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {hidden ? 'Reveal spoiler review' : 'Hide spoiler'}
                    </button>
                  )}
                </article>
              );
            })}

            {!loadingCommunity && cloudReviews.length === 0 && manga.reviews.length === 0 && (
              <div className="glass-panel rounded-2xl p-5 text-sm text-[var(--text-secondary)]">
                No reviews yet. Be the first reader to share a review.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Similar Titles */}
      <MangaShelf
        title="Similar Titles"
        subtitle="Picked by shared genres and reader tone"
        items={similarTitles}
        myList={myList}
        progressMap={progressMap}
        onSelect={onSelectManga}
        onReadNow={(m) => onStartChapter(m, m.chapters[0], 0)}
        onToggleList={onToggleList}
      />
    </div>
  );
};
