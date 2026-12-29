import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ALL_GENRES, formatViews } from '../data/demoCatalog';
import {
  addGenreRecord,
  AdminBanRecord,
  AdminGenreRecord,
  AdminReportRecord,
  AdminRequestRecord,
  approveRequestAsDraft,
  createBanRecord,
  createOrUpdateManga,
  deleteAllMangasFromDatabase,
  deleteGenreRecord,
  deleteMangaRecord,
  fetchAdminCollections,
  rejectRequestRecord,
  removeBanRecord,
  resolveReportRecord,
  saveHeroOrder,
  slugifyId,
  toggleMangaFlag,
  updateMangaBanner,
  uploadBannerImage,
  uploadCoverImage,
} from '../lib/adminService';
import { AgeRating, MangaStatus, MangaTitle, ReadingDirection } from '../types/manga';
import { ChapterUploader } from './ChapterUploader';

type AdminTab = 'overview' | 'catalog' | 'upload' | 'taxonomy' | 'moderation';

interface AdminPanelProps {
  catalog: MangaTitle[];
  onCatalogMutated: (nextCatalog: MangaTitle[]) => void;
  onExit: () => void;
  onRequestSignIn: () => void;
  onToast: (msg: string) => void;
}

interface EditorState {
  isNew: boolean;
  id: string;
  title: string;
  author: string;
  synopsis: string;
  coverUrl: string;
  bannerUrl: string;
  status: MangaStatus;
  ageRating: AgeRating;
  language: string;
  readingDirection: ReadingDirection;
  genres: string[];
  year: number;
  published: boolean;
  featured: boolean;
  featuredOrder?: number;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  catalog,
  onCatalogMutated,
  onExit,
  onRequestSignIn,
  onToast,
}) => {
  const { user, isAdmin, isVerified } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [genres, setGenres] = useState<AdminGenreRecord[]>([]);
  const [requests, setRequests] = useState<AdminRequestRecord[]>([]);
  const [reports, setReports] = useState<AdminReportRecord[]>([]);
  const [bans, setBans] = useState<AdminBanRecord[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  const [newGenreName, setNewGenreName] = useState('');
  const [banUserId, setBanUserId] = useState('');
  const [banReason, setBanReason] = useState('');
  const [rejectDraft, setRejectDraft] = useState<{ id: string; reason: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [savingEditor, setSavingEditor] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [heroBannerDrafts, setHeroBannerDrafts] = useState<Record<string, string>>({});
  const [heroBusyId, setHeroBusyId] = useState<string | null>(null);
  const [reorderingHero, setReorderingHero] = useState(false);
  const [dragHeroIdx, setDragHeroIdx] = useState<number | null>(null);
  const [dragOverHeroIdx, setDragOverHeroIdx] = useState<number | null>(null);
  const [failedBannerUrls, setFailedBannerUrls] = useState<Record<string, boolean>>({});
  const [uploadTargetMangaId, setUploadTargetMangaId] = useState<string | undefined>(undefined);
  const [uploadActivity, setUploadActivity] = useState<{
    active: boolean;
    pct: number;
    label: string;
  }>({ active: false, pct: 0, label: '' });
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  useEffect(() => {
    if (!isAdmin) return;
    setLoadingAdmin(true);
    void fetchAdminCollections()
      .then((res) => {
        setGenres(res.genres);
        setRequests(res.requests);
        setReports(res.reports);
        setBans(res.bans);
      })
      .finally(() => setLoadingAdmin(false));
  }, [isAdmin]);

  const metrics = useMemo(() => {
    const totalViews = catalog.reduce((sum, m) => sum + m.views, 0);
    const totalChapters = catalog.reduce((sum, m) => sum + m.chapterCount, 0);
    const publishedCount = catalog.filter((m) => m.published).length;
    const featuredCount = catalog.filter((m) => m.featured).length;
    const pendingRequests = requests.filter((r) => r.status === 'pending').length;
    return { totalViews, totalChapters, publishedCount, featuredCount, pendingRequests };
  }, [catalog, requests]);

  const popularTitles = useMemo(
    () => [...catalog].sort((a, b) => b.views - a.views).slice(0, 6),
    [catalog]
  );

  const featuredSlides = useMemo(
    () =>
      catalog
        .filter((m) => m.featured)
        .sort((a, b) => (a.featuredOrder ?? 999) - (b.featuredOrder ?? 999)),
    [catalog]
  );

  const nonFeaturedCatalog = useMemo(
    () => catalog.filter((m) => !m.featured),
    [catalog]
  );

  // Non-admin gate
  if (!user || !isVerified || !isAdmin) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 text-center">
        <div className="glass-panel-strong rounded-3xl p-8 space-y-4">
          <h1 className="font-display text-2xl font-bold">Administrator access required</h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {user
              ? 'Your current account does not hold administrator privileges. Admin roles are assigned on the server only.'
              : 'Sign in with a verified administrator account to manage catalog content, chapter uploads, and moderation.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!user && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="min-h-[42px] rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="min-h-[42px] rounded-xl border border-[var(--glass-border-strong)] px-5 text-sm font-medium hover:bg-[var(--glass-border)]/40"
            >
              Back to MangaZen
            </button>
          </div>
        </div>
      </div>
    );
  }

  const openNewEditor = () => {
    setEditor({
      isNew: true,
      id: '',
      title: '',
      author: '',
      synopsis: '',
      coverUrl: '',
      bannerUrl: '',
      status: 'ongoing',
      ageRating: 'teen',
      language: 'EN',
      readingDirection: 'ltr',
      genres: ['Fantasy'],
      year: new Date().getFullYear(),
      published: false,
      featured: false,
    });
  };

  const openEditEditor = (m: MangaTitle) => {
    setEditor({
      isNew: false,
      id: m.id,
      title: m.title,
      author: m.author,
      synopsis: m.synopsis,
      coverUrl: m.coverUrl || '',
      bannerUrl: m.bannerUrl || '',
      status: m.status,
      ageRating: m.ageRating,
      language: m.language,
      readingDirection: m.readingDirection,
      genres: [...m.genres],
      year: m.year,
      published: m.published,
      featured: m.featured,
      featuredOrder: m.featuredOrder,
    });
  };

  const handleSaveManga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const requestedId = editor.isNew ? slugifyId(editor.id || editor.title) : editor.id;
    const nextOrder =
      editor.featured && typeof editor.featuredOrder !== 'number'
        ? featuredSlides.length
        : editor.featuredOrder;
    const existingManga = editor.isNew
      ? undefined
      : catalog.find((m) => m.id === requestedId);
    setSavingEditor(true);
    try {
      const savedId = await createOrUpdateManga(
        {
          id: requestedId,
          title: editor.title,
          author: editor.author,
          synopsis: editor.synopsis,
          coverUrl: editor.coverUrl || undefined,
          bannerUrl: editor.isNew ? editor.bannerUrl || undefined : editor.bannerUrl,
          status: editor.status,
          ageRating: editor.ageRating,
          language: editor.language,
          readingDirection: editor.readingDirection,
          genres: editor.genres,
          year: editor.year,
          published: editor.published,
          featured: editor.featured,
          featuredOrder: nextOrder,
          rating: existingManga?.rating ?? 0,
          chapterCount: existingManga?.chapterCount ?? 0,
          views: existingManga?.views ?? 0,
        },
        editor.isNew
      );

      if (editor.isNew) {
        const created: MangaTitle = {
          id: savedId,
          title: editor.title.trim(),
          author: editor.author.trim(),
          synopsis: editor.synopsis.trim(),
          coverUrl: editor.coverUrl || undefined,
          bannerUrl: editor.bannerUrl.trim() || undefined,
          accentPalette: { from: '#2e1065', via: '#1e1b4b', to: '#0e7490', ink: '#f5f3ff', motif: 'moon' },
          genres: editor.genres,
          status: editor.status,
          ageRating: editor.ageRating,
          language: editor.language,
          readingDirection: editor.readingDirection,
          rating: 0,
          ratingCount: 0,
          ratingDistribution: [0, 0, 0, 0, 0],
          chapterCount: 0,
          views: 0,
          year: editor.year,
          published: editor.published,
          featured: editor.featured,
          featuredOrder: nextOrder,
          tags: editor.genres,
          chapters: [],
          reviews: [],
          updatedAtLabel: 'Just now',
        };
        onCatalogMutated([created, ...catalog]);
        onToast(`Created ${created.title}`);
      } else {
        onCatalogMutated(
          catalog.map((m) =>
            m.id === savedId
              ? {
                  ...m,
                  title: editor.title.trim(),
                  author: editor.author.trim(),
                  synopsis: editor.synopsis.trim(),
                  coverUrl: editor.coverUrl || m.coverUrl,
                  bannerUrl: editor.bannerUrl.trim() || undefined,
                  status: editor.status,
                  ageRating: editor.ageRating,
                  language: editor.language,
                  readingDirection: editor.readingDirection,
                  genres: editor.genres,
                  year: editor.year,
                  published: editor.published,
                  featured: editor.featured,
                  featuredOrder: nextOrder,
                }
              : m
          )
        );
        onToast(`Updated ${editor.title}`);
      }
      setEditor(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save manga to Firestore';
      onToast(
        msg.includes('Missing or insufficient permissions')
          ? 'Permission denied — verify you are signed in as clipheramedia@gmail.com and refresh the page'
          : msg.slice(0, 140)
      );
    } finally {
      setSavingEditor(false);
    }
  };

  const handleToggleFlag = async (manga: MangaTitle, field: 'published' | 'featured') => {
    const nextVal = !manga[field];
    const nextOrder =
      field === 'featured' && nextVal
        ? featuredSlides.length
        : manga.featuredOrder;
    try {
      await toggleMangaFlag(manga, field, nextVal, nextOrder);
      onCatalogMutated(
        catalog.map((m) =>
          m.id === manga.id
            ? {
                ...m,
                [field]: nextVal,
                ...(field === 'featured' && nextVal ? { featuredOrder: nextOrder } : {}),
              }
            : m
        )
      );
      onToast(
        field === 'published'
          ? nextVal
            ? `Published ${manga.title}`
            : `Unpublished ${manga.title}`
          : nextVal
          ? `Added ${manga.title} to hero carousel`
          : `Removed ${manga.title} from hero carousel`
      );
    } catch {
      onToast('Update failed — check Firestore permissions');
    }
  };

  const handleReorderHeroSlide = async (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= featuredSlides.length ||
      toIdx >= featuredSlides.length ||
      reorderingHero
    ) {
      return;
    }
    const nextSlides = [...featuredSlides];
    const [moved] = nextSlides.splice(fromIdx, 1);
    nextSlides.splice(toIdx, 0, moved);
    const orderMap = new Map(nextSlides.map((m, i) => [m.id, i]));
    setReorderingHero(true);
    try {
      await saveHeroOrder(nextSlides);
      onCatalogMutated(
        catalog.map((m) =>
          orderMap.has(m.id) ? { ...m, featured: true, featuredOrder: orderMap.get(m.id) } : m
        )
      );
      onToast('Hero carousel order saved');
    } catch {
      onToast('Could not save carousel order');
    } finally {
      setReorderingHero(false);
    }
  };

  const handleMoveHeroSlide = async (index: number, delta: -1 | 1) => {
    await handleReorderHeroSlide(index, index + delta);
  };

  const handleAddToCarousel = async (manga: MangaTitle) => {
    setHeroBusyId(manga.id);
    try {
      const nextSlides = [...featuredSlides, manga];
      await saveHeroOrder(nextSlides);
      const orderMap = new Map(nextSlides.map((m, i) => [m.id, i]));
      onCatalogMutated(
        catalog.map((m) =>
          orderMap.has(m.id) ? { ...m, featured: true, featuredOrder: orderMap.get(m.id) } : m
        )
      );
      onToast(
        manga.published
          ? `Added "${manga.title}" to carousel`
          : `Added "${manga.title}" (publish it to show publicly)`
      );
    } catch {
      onToast('Could not add manga to carousel');
    } finally {
      setHeroBusyId(null);
    }
  };

  const handleRemoveFromCarousel = async (manga: MangaTitle) => {
    setHeroBusyId(manga.id);
    try {
      await toggleMangaFlag(manga, 'featured', false);
      const remaining = featuredSlides.filter((m) => m.id !== manga.id);
      const orderMap = new Map(remaining.map((m, i) => [m.id, i]));
      onCatalogMutated(
        catalog.map((m) => {
          if (m.id === manga.id) return { ...m, featured: false };
          if (orderMap.has(m.id)) return { ...m, featuredOrder: orderMap.get(m.id) };
          return m;
        })
      );
      if (remaining.length > 0) {
        await saveHeroOrder(remaining).catch(() => {});
      }
      onToast(`Removed "${manga.title}" from carousel`);
    } catch {
      onToast('Could not remove manga from carousel');
    } finally {
      setHeroBusyId(null);
    }
  };

  const handleHeroBannerUpload = async (manga: MangaTitle, file: File) => {
    setHeroBusyId(manga.id);
    try {
      const url = await uploadBannerImage(manga.id, file);
      await updateMangaBanner(manga, url);
      onCatalogMutated(
        catalog.map((m) => (m.id === manga.id ? { ...m, bannerUrl: url } : m))
      );
      setHeroBannerDrafts((prev) => ({ ...prev, [manga.id]: url }));
      onToast(`Carousel banner updated for "${manga.title}"`);
    } catch (err) {
      onToast(err instanceof Error ? err.message.slice(0, 140) : 'Banner upload failed');
    } finally {
      setHeroBusyId(null);
    }
  };

  const handleSaveHeroBannerUrl = async (manga: MangaTitle, rawUrl: string) => {
    const clean = rawUrl.trim();
    setHeroBusyId(manga.id);
    try {
      await updateMangaBanner(manga, clean);
      onCatalogMutated(
        catalog.map((m) => (m.id === manga.id ? { ...m, bannerUrl: clean || undefined } : m))
      );
      setHeroBannerDrafts((prev) => {
        const next = { ...prev };
        delete next[manga.id];
        return next;
      });
      onToast(clean ? `Saved banner URL for "${manga.title}"` : `Cleared banner for "${manga.title}"`);
    } catch (err) {
      onToast(err instanceof Error ? err.message.slice(0, 140) : 'Could not update banner URL');
    } finally {
      setHeroBusyId(null);
    }
  };

  const handleDeleteManga = async (id: string) => {
    try {
      await deleteMangaRecord(id);
      onCatalogMutated(catalog.filter((m) => m.id !== id));
      setConfirmDeleteId(null);
      onToast('Series deleted');
    } catch {
      onToast('Delete failed');
    }
  };

  const handleDeleteAllMangas = async () => {
    setDeletingAll(true);
    try {
      const removedCount = await deleteAllMangasFromDatabase();
      onCatalogMutated([]);
      setConfirmDeleteAll(false);
      setConfirmDeleteId(null);
      onToast(
        removedCount > 0
          ? `Permanently deleted ${removedCount} ${removedCount === 1 ? 'series' : 'series'} from database`
          : 'Database catalog is already empty'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message.slice(0, 140) : 'Failed to clear catalog');
    } finally {
      setDeletingAll(false);
    }
  };

  const handleAddGenre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGenreName.trim()) return;
    try {
      const created = await addGenreRecord(newGenreName);
      setGenres((prev) => [...prev, created]);
      setNewGenreName('');
      onToast(`Added genre "${created.name}"`);
    } catch {
      onToast('Could not add genre');
    }
  };

  const handleDeleteGenre = async (id: string) => {
    try {
      await deleteGenreRecord(id);
      setGenres((prev) => prev.filter((g) => g.id !== id));
      onToast('Genre removed');
    } catch {
      onToast('Could not remove genre');
    }
  };

  const handleApproveRequest = async (req: AdminRequestRecord) => {
    try {
      const draftId = await approveRequestAsDraft(req);
      setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: 'approved' } : r)));
      onCatalogMutated([
        {
          id: draftId,
          title: req.title,
          author: req.author,
          synopsis: req.synopsis,
          accentPalette: { from: '#1e1b4b', via: '#4c1d95', to: '#831843', ink: '#f5f3ff', motif: 'lantern' },
          genres: [],
          status: 'ongoing',
          ageRating: 'teen',
          language: req.language,
          readingDirection: 'ltr',
          rating: 0,
          ratingCount: 0,
          ratingDistribution: [0, 0, 0, 0, 0],
          chapterCount: 0,
          views: 0,
          year: new Date().getFullYear(),
          published: false,
          featured: false,
          tags: [],
          chapters: [],
          reviews: [],
          updatedAtLabel: 'Draft',
        },
        ...catalog,
      ]);
      onToast(`Approved "${req.title}" as a draft manga`);
    } catch {
      onToast('Could not approve request');
    }
  };

  const handleRejectRequest = async () => {
    if (!rejectDraft || !rejectDraft.reason.trim()) return;
    try {
      await rejectRequestRecord(rejectDraft.id, rejectDraft.reason);
      setRequests((prev) =>
        prev.map((r) =>
          r.id === rejectDraft.id ? { ...r, status: 'rejected', rejectionReason: rejectDraft.reason } : r
        )
      );
      setRejectDraft(null);
      onToast('Request rejected with reason');
    } catch {
      onToast('Could not reject request');
    }
  };

  const handleResolveReport = async (id: string, status: 'resolved' | 'dismissed') => {
    try {
      await resolveReportRecord(id, status);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      onToast(`Marked report ${status}`);
    } catch {
      onToast('Could not update report');
    }
  };

  const handleAddBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banUserId.trim() || !banReason.trim() || !user) return;
    try {
      await createBanRecord(banUserId.trim(), banReason.trim(), user.uid);
      setBans((prev) => [...prev, { userId: banUserId.trim(), reason: banReason.trim(), bannedBy: user.uid }]);
      setBanUserId('');
      setBanReason('');
      onToast('User ban recorded');
    } catch {
      onToast('Could not save ban (check valid user ID format)');
    }
  };

  const handleRemoveBan = async (uid: string) => {
    try {
      await removeBanRecord(uid);
      setBans((prev) => prev.filter((b) => b.userId !== uid));
      onToast('Ban lifted');
    } catch {
      onToast('Could not lift ban');
    }
  };

  const handleCoverUpload = async (file: File) => {
    if (!editor) return;
    const tempId = editor.isNew ? slugifyId(editor.id || editor.title || `cover-${Date.now()}`) : editor.id;
    setUploadingCover(true);
    try {
      const url = await uploadCoverImage(tempId, file);
      setEditor((prev) => (prev ? { ...prev, coverUrl: url } : prev));
      onToast('Cover uploaded');
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message.slice(0, 140)
          : 'Cover upload failed — check storage setup'
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const handleEditorBannerUpload = async (file: File) => {
    if (!editor) return;
    const tempId = editor.isNew ? slugifyId(editor.id || editor.title || `banner-${Date.now()}`) : editor.id;
    setUploadingBanner(true);
    try {
      const url = await uploadBannerImage(tempId, file);
      setEditor((prev) => (prev ? { ...prev, bannerUrl: url } : prev));
      onToast('Carousel banner uploaded');
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message.slice(0, 140)
          : 'Banner upload failed — check storage setup'
      );
    } finally {
      setUploadingBanner(false);
    }
  };

  const toggleEditorGenre = (g: string) => {
    setEditor((prev) => {
      if (!prev) return prev;
      const exists = prev.genres.includes(g);
      return {
        ...prev,
        genres: exists ? prev.genres.filter((x) => x !== g) : [...prev.genres, g].slice(0, 10),
      };
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to storefront
          </button>
          <h1 className="font-display text-3xl font-bold tracking-tight">Admin Console</h1>
        </div>

        <button
          type="button"
          onClick={openNewEditor}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Manga
        </button>
      </div>

      {/* Clean horizontal tab bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--glass-border)] pb-3">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'catalog', label: `Catalog (${catalog.length})` },
          { id: 'upload', label: 'Upload Chapter' },
          { id: 'taxonomy', label: 'Hero Carousel & Genres' },
          { id: 'moderation', label: `Moderation (${metrics.pendingRequests})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as AdminTab)}
            className={`min-h-[38px] rounded-xl px-4 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'bg-[var(--accent-solid)] text-white'
                : 'border border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.id === 'upload' && uploadActivity.active ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-cyan)]" aria-hidden="true" />
                {item.label}
                {uploadActivity.pct > 0 && (
                  <span className="font-mono-num opacity-85">({uploadActivity.pct}%)</span>
                )}
              </span>
            ) : (
              item.label
            )}
          </button>
        ))}
      </div>

      {/* Live background upload / PDF conversion banner when viewing other tabs */}
      {uploadActivity.active && tab !== 'upload' && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--accent-violet)]/40 px-5 py-3.5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="truncate text-xs font-medium text-[var(--text-primary)]">
              {uploadActivity.label || 'Chapter upload running in the background…'}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-border)]">
              <div
                className="h-full bg-gradient-to-r from-[var(--accent-violet)] via-[var(--accent-pink)] to-[var(--accent-cyan)] transition-all duration-300"
                style={{ width: `${uploadActivity.pct > 0 ? uploadActivity.pct : 35}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('upload')}
            className="min-h-[34px] rounded-lg bg-[var(--accent-solid)] px-3.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[var(--accent-solid-hover)]"
          >
            View upload
          </button>
        </div>
      )}

      {/* TAB 1: Overview */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {[
              { label: 'Total views', value: formatViews(metrics.totalViews) },
              { label: 'Published series', value: String(metrics.publishedCount) },
              { label: 'Total chapters', value: String(metrics.totalChapters) },
              { label: 'Featured heroes', value: String(metrics.featuredCount) },
              { label: 'Pending requests', value: String(metrics.pendingRequests) },
            ].map((stat) => (
              <div key={stat.label} className="glass-panel rounded-2xl p-5">
                <p className="text-xs text-[var(--text-muted)]">{stat.label}</p>
                <p className="font-display font-mono-num mt-2 text-2xl font-bold">{stat.value}</p>
              </div>
            ))}
          </div>

          <section className="glass-panel rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Popular Titles</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Title</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Views</th>
                    <th className="py-2.5 px-4 font-medium text-right">Rating</th>
                    <th className="py-2.5 pl-4 font-medium text-right">Chapters</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {popularTitles.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--glass-border)]/20">
                      <td className="py-3 pr-4 font-medium">{m.title}</td>
                      <td className="py-3 px-4 text-xs capitalize text-[var(--text-secondary)]">
                        {m.published ? m.status : 'draft'}
                      </td>
                      <td className="font-mono-num py-3 px-4 text-right">{formatViews(m.views)}</td>
                      <td className="font-mono-num py-3 px-4 text-right">
                        {m.ratingCount > 0 ? m.rating.toFixed(1) : '—'}
                      </td>
                      <td className="font-mono-num py-3 pl-4 text-right">{m.chapterCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Catalog CRUD */}
      {tab === 'catalog' && (
        <section className="glass-panel overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] px-5 py-3.5">
            <p className="text-xs text-[var(--text-secondary)]">
              {catalog.length === 0
                ? 'No manga in database.'
                : `${catalog.length} ${catalog.length === 1 ? 'series' : 'series'} in database`}
            </p>
            {catalog.length > 0 && (
              confirmDeleteAll ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-300">Delete all {catalog.length} series?</span>
                  <button
                    type="button"
                    disabled={deletingAll}
                    onClick={() => void handleDeleteAllMangas()}
                    className="min-h-[32px] rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {deletingAll ? 'Deleting…' : 'Confirm delete all'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingAll}
                    onClick={() => setConfirmDeleteAll(false)}
                    className="min-h-[32px] rounded-lg border border-[var(--glass-border)] px-2.5 text-xs disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete all manga
                </button>
              )
            )}
          </div>
          {catalog.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-display text-base font-semibold">Your catalog is empty</p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                All built-in starter manga have been removed. Click New Manga above to add your own series.
              </p>
            </div>
          ) : (
          <div className="divide-y divide-[var(--glass-border)]">
            {catalog.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display truncate text-base font-semibold">{m.title}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {m.author} · {m.published ? 'Published' : 'Draft'}
                    {m.featured ? ' · Featured' : ''} ·{' '}
                    <span className="font-mono-num">{m.chapterCount} ch</span> ·{' '}
                    <span className="font-mono-num">{formatViews(m.views)} views</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleFlag(m, 'published')}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 text-xs font-medium hover:bg-[var(--glass-border)]/40"
                  >
                    {m.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {m.published ? 'Unpublish' : 'Publish'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleFlag(m, 'featured')}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                      m.featured
                        ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                        : 'border-[var(--glass-border)] hover:bg-[var(--glass-border)]/40'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${m.featured ? 'fill-current' : ''}`} />
                    {m.featured ? 'Featured' : 'Feature'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (uploadActivity.active) {
                        onToast('Finish the current chapter upload before switching series');
                      } else {
                        setUploadTargetMangaId(m.id);
                      }
                      setTab('upload');
                    }}
                    className="min-h-[34px] rounded-lg border border-[var(--glass-border)] px-3 text-xs font-medium hover:bg-[var(--glass-border)]/40"
                  >
                    + Chapter
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditEditor(m)}
                    aria-label={`Edit ${m.title}`}
                    className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[var(--glass-border)] hover:bg-[var(--glass-border)]/40"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>

                  {confirmDeleteId === m.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDeleteManga(m.id)}
                        className="min-h-[34px] rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] rounded-lg border border-[var(--glass-border)] px-2 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(m.id)}
                      aria-label={`Delete ${m.title}`}
                      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[var(--glass-border)] text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          )}
        </section>
      )}

      {/* TAB 3: Chapter Uploader (kept mounted so tab switches never cancel uploads) */}
      <div className={tab === 'upload' ? 'block' : 'hidden'}>
        <ChapterUploader
          catalog={catalog}
          defaultMangaId={uploadTargetMangaId}
          onActivityChange={setUploadActivity}
          onToast={onToast}
          onPublished={(mangaId, chNum, chTitle, pageCount, urls, isPublished) => {
            onCatalogMutated(
              catalogRef.current.map((m) => {
                if (m.id !== mangaId) return m;
                const newChapter = {
                  id: `${mangaId}-ch-${chNum}`.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128),
                  mangaId,
                  number: chNum,
                  title: chTitle,
                  releaseDate: 'Today',
                  pageCount,
                  published: isPublished,
                  pages: urls.map((url, idx) => ({
                    index: idx,
                    pageNumber: idx + 1,
                    label: `Page ${idx + 1}`,
                    imageUrl: url,
                    panel: { layout: 'hero' as const, scene: 'rooftop' as const, mood: 'violet' as const },
                  })),
                };
                const existingRest = m.chapters.filter(
                  (c) => c.id !== newChapter.id && c.number !== chNum
                );
                const nextChapters = [...existingRest, newChapter].sort((a, b) => a.number - b.number);
                return {
                  ...m,
                  chapterCount: Math.max(m.chapterCount, nextChapters.length, chNum),
                  chapters: nextChapters,
                };
              })
            );
          }}
        />
      </div>

      {/* TAB 4: Hero Carousel Manager & Genres */}
      {tab === 'taxonomy' && (
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="glass-panel rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold">Hero Carousel Slides ({featuredSlides.length})</h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Drag slides to reorder, or use arrows, and upload a dedicated wide 16:9 banner image for each slide.
                  </p>
                </div>
              </div>

              {featuredSlides.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--glass-border-strong)] px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                  No manga are currently featured. Pick any series below to add it to the homepage carousel.
                </div>
              ) : (
                <div className="space-y-4">
                  {featuredSlides.map((m, idx) => {
                    const draftUrl = heroBannerDrafts[m.id] ?? m.bannerUrl ?? '';
                    const isBusy = heroBusyId === m.id;
                    const isDragging = dragHeroIdx === idx;
                    const isDropTarget = dragOverHeroIdx === idx && dragHeroIdx !== null && dragHeroIdx !== idx;
                    return (
                      <div
                        key={m.id}
                        draggable={!reorderingHero && !isBusy}
                        onDragStart={(e) => {
                          if ((e.target as HTMLElement)?.closest('input, button, label')) {
                            e.preventDefault();
                            return;
                          }
                          setDragHeroIdx(idx);
                          setDragOverHeroIdx(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverHeroIdx !== idx) setDragOverHeroIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverHeroIdx === idx) setDragOverHeroIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const fromRaw = e.dataTransfer.getData('text/plain');
                          const fromIdx =
                            dragHeroIdx !== null ? dragHeroIdx : Number.isFinite(Number(fromRaw)) ? Number(fromRaw) : null;
                          setDragHeroIdx(null);
                          setDragOverHeroIdx(null);
                          if (fromIdx !== null && fromIdx !== idx) {
                            void handleReorderHeroSlide(fromIdx, idx);
                          }
                        }}
                        onDragEnd={() => {
                          setDragHeroIdx(null);
                          setDragOverHeroIdx(null);
                        }}
                        className={`overflow-hidden rounded-2xl border p-4 space-y-3 transition-all duration-200 ${
                          isDragging
                            ? 'opacity-50 scale-[0.985] border-[var(--accent-violet)] ring-2 ring-[var(--accent-violet)]/40 bg-[var(--bg-canvas)]/60'
                            : isDropTarget
                            ? 'border-[var(--accent-violet)] ring-2 ring-[var(--accent-violet)]/70 bg-[var(--accent-violet)]/10 -translate-y-0.5 shadow-lg shadow-violet-950/30'
                            : 'border-[var(--glass-border)] bg-[var(--bg-canvas)]/45 hover:border-[var(--glass-border-strong)]'
                        }`}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row">
                          <div className="flex items-start gap-2.5 shrink-0">
                            <span
                              title="Drag to reorder slide"
                              className="mt-1 hidden sm:inline-flex h-8 w-6 cursor-grab active:cursor-grabbing items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--glass-border)]/40 hover:text-[var(--text-primary)]"
                            >
                              <GripVertical className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-[var(--glass-border)] sm:w-52">
                            {m.bannerUrl && !failedBannerUrls[m.bannerUrl] ? (
                              <img
                                src={m.bannerUrl}
                                alt={`${m.title} carousel banner`}
                                referrerPolicy="no-referrer"
                                onError={() => {
                                  const url = m.bannerUrl;
                                  if (url) {
                                    setFailedBannerUrls((prev) =>
                                      prev[url] ? prev : { ...prev, [url]: true }
                                    );
                                  }
                                }}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div
                                className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-white/80"
                                style={{
                                  background: `linear-gradient(135deg, ${m.accentPalette.from}, ${m.accentPalette.via}, ${m.accentPalette.to})`,
                                }}
                              >
                                <ImageIcon className="h-4 w-4 opacity-75" />
                                <span>
                                  {m.bannerUrl ? 'File missing — re-upload' : 'Gradient fallback'}
                                </span>
                              </div>
                            )}
                            <span className="font-mono-num absolute left-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              #{idx + 1}
                            </span>
                            </div>
                          </div>

                          <div className="min-w-0 flex-1 space-y-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-display text-base font-semibold">{m.title}</p>
                                <p className="text-xs text-[var(--text-muted)]">
                                  {m.author} · {m.published ? 'Live on storefront' : 'Draft — publish to show publicly'}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0 || reorderingHero || isBusy}
                                  onClick={() => void handleMoveHeroSlide(idx, -1)}
                                  aria-label={`Move ${m.title} up`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--glass-border)] hover:bg-[var(--glass-border)]/40 disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === featuredSlides.length - 1 || reorderingHero || isBusy}
                                  onClick={() => void handleMoveHeroSlide(idx, 1)}
                                  aria-label={`Move ${m.title} down`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--glass-border)] hover:bg-[var(--glass-border)]/40 disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRemoveFromCarousel(m)}
                                  className="min-h-[32px] rounded-lg border border-[var(--glass-border)] px-2.5 text-[11px] font-medium text-rose-400 hover:bg-rose-500/15 disabled:opacity-40"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                maxLength={1000}
                                value={draftUrl}
                                onChange={(e) =>
                                  setHeroBannerDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                                }
                                placeholder="Dedicated banner image URL (https://...) or upload"
                                className="min-h-[36px] min-w-[180px] flex-1 rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs"
                              />
                              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--glass-border-strong)] px-3 text-xs font-medium hover:bg-[var(--glass-border)]/40">
                                <Upload className="h-3.5 w-3.5" />
                                {isBusy ? 'Saving…' : 'Upload banner'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={isBusy}
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleHeroBannerUpload(m, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                disabled={isBusy || draftUrl.trim() === (m.bannerUrl ?? '').trim()}
                                onClick={() => void handleSaveHeroBannerUrl(m, draftUrl)}
                                className="min-h-[36px] rounded-lg bg-[var(--accent-solid)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-40"
                              >
                                Save URL
                              </button>
                              {m.bannerUrl && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveHeroBannerUrl(m, '')}
                                  className="min-h-[36px] rounded-lg border border-[var(--glass-border)] px-2.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="glass-panel rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold">Add Manga to Carousel</h3>
              {nonFeaturedCatalog.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">All series are already in the carousel.</p>
              ) : (
                <div className="divide-y divide-[var(--glass-border)]">
                  {nonFeaturedCatalog.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{m.title}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {m.published ? 'Published' : 'Draft'} · {m.genres.join(' · ') || 'No genres'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={heroBusyId === m.id}
                        onClick={() => void handleAddToCarousel(m)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--glass-border-strong)] px-3 text-xs font-medium hover:border-[var(--accent-violet)] hover:text-[var(--text-primary)] disabled:opacity-40 shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add to Carousel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="glass-panel rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-lg font-semibold">Genres</h2>
            <form onSubmit={(e) => void handleAddGenre(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={40}
                value={newGenreName}
                onChange={(e) => setNewGenreName(e.target.value)}
                placeholder="New genre name…"
                className="min-h-[42px] flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white"
              >
                Add
              </button>
            </form>

            {genres.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Built-in genres are active ({ALL_GENRES.join(', ')}). Custom Firestore genres you add appear here.
              </p>
            ) : (
              <div className="divide-y divide-[var(--glass-border)]">
                {genres.map((g) => (
                  <div key={g.id} className="flex items-center justify-between py-2.5">
                    <span className="text-sm">{g.name}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteGenre(g.id)}
                      className="text-xs text-rose-400 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: Moderation (Requests, Reports/Takedowns, Bans) */}
      {tab === 'moderation' && (
        <div className="space-y-8">
          <section className="glass-panel rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Manga Requests</h2>
            {loadingAdmin ? (
              <p className="text-xs text-[var(--text-muted)]">Loading requests…</p>
            ) : requests.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No creator submissions waiting for review.</p>
            ) : (
              <div className="divide-y divide-[var(--glass-border)]">
                {requests.map((r) => (
                  <div key={r.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">
                        {r.title} <span className="font-normal text-[var(--text-muted)]">by {r.author}</span>
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">{r.synopsis}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Status: <span className="capitalize">{r.status}</span> · {r.contactEmail}
                      </p>
                    </div>
                    {r.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleApproveRequest(r)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--accent-solid)] px-3 text-xs font-semibold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve Draft
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectDraft({ id: r.id, reason: '' })}
                          className="min-h-[36px] rounded-lg border border-[var(--glass-border)] px-3 text-xs text-rose-400"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {rejectDraft && (
              <div className="flex flex-col gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 sm:flex-row">
                <input
                  type="text"
                  value={rejectDraft.reason}
                  onChange={(e) => setRejectDraft({ ...rejectDraft, reason: e.target.value })}
                  placeholder="Rejection reason visible to submitter…"
                  className="min-h-[40px] flex-1 rounded-lg border border-[var(--glass-border)] bg-[var(--bg-canvas)] px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleRejectRequest()}
                  className="min-h-[40px] rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white"
                >
                  Confirm reject
                </button>
                <button
                  type="button"
                  onClick={() => setRejectDraft(null)}
                  className="min-h-[40px] rounded-lg border border-[var(--glass-border)] px-3 text-xs"
                >
                  Cancel
                </button>
              </div>
            )}
          </section>

          <div className="grid gap-8 lg:grid-cols-2">
            <section className="glass-panel rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">Reports & Takedowns</h2>
              {reports.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No open reports or takedown notices.</p>
              ) : (
                <div className="divide-y divide-[var(--glass-border)]">
                  {reports.map((rep) => (
                    <div key={rep.id} className="space-y-2 py-3">
                      <p className="text-xs font-semibold">
                        {rep.kind === 'takedown' ? 'Takedown' : 'Review report'} · Target: {rep.targetId}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">{rep.reason}</p>
                      {rep.status === 'open' ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleResolveReport(rep.id, 'resolved')}
                            className="rounded-lg bg-[var(--accent-solid)] px-3 py-1 text-[11px] font-medium text-white"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResolveReport(rep.id, 'dismissed')}
                            className="rounded-lg border border-[var(--glass-border)] px-3 py-1 text-[11px]"
                          >
                            Dismiss
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] capitalize text-[var(--text-muted)]">{rep.status}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="glass-panel rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold">User Bans</h2>
              <form onSubmit={(e) => void handleAddBan(e)} className="space-y-2.5">
                <input
                  type="text"
                  value={banUserId}
                  onChange={(e) => setBanUserId(e.target.value)}
                  placeholder="User UID"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder="Reason for ban"
                    className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white"
                  >
                    Ban
                  </button>
                </div>
              </form>
              {bans.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No banned user records.</p>
              ) : (
                <div className="divide-y divide-[var(--glass-border)]">
                  {bans.map((b) => (
                    <div key={b.userId} className="flex items-center justify-between py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono-num truncate font-medium">{b.userId}</p>
                        <p className="text-[var(--text-muted)]">{b.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemoveBan(b.userId)}
                        className="text-[var(--accent-cyan)] hover:underline shrink-0"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Add / Edit Manga Modal */}
      {editor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setEditor(null)} />
          <form
            onSubmit={(e) => void handleSaveManga(e)}
            className="glass-panel-strong relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">
                {editor.isNew ? 'Add New Manga' : `Edit ${editor.title}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditor(null)}
                aria-label="Close editor"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[var(--glass-border)]/50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Title</span>
                <input
                  required
                  maxLength={160}
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-sm text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Author</span>
                <input
                  required
                  maxLength={120}
                  value={editor.author}
                  onChange={(e) => setEditor({ ...editor, author: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-sm text-[var(--text-primary)]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
              <span>Synopsis</span>
              <textarea
                required
                rows={3}
                maxLength={2000}
                value={editor.synopsis}
                onChange={(e) => setEditor({ ...editor, synopsis: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 p-3 text-sm text-[var(--text-primary)]"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-4">
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Status</span>
                <select
                  value={editor.status}
                  onChange={(e) => setEditor({ ...editor, status: e.target.value as MangaStatus })}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-2.5 text-xs"
                >
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                  <option value="hiatus">Hiatus</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Age</span>
                <select
                  value={editor.ageRating}
                  onChange={(e) => setEditor({ ...editor, ageRating: e.target.value as AgeRating })}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-2.5 text-xs"
                >
                  <option value="all">All</option>
                  <option value="teen">Teen</option>
                  <option value="mature">Mature</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Direction</span>
                <select
                  value={editor.readingDirection}
                  onChange={(e) => setEditor({ ...editor, readingDirection: e.target.value as ReadingDirection })}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-2.5 text-xs"
                >
                  <option value="rtl">RTL Manga</option>
                  <option value="ltr">LTR Comic</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-[var(--text-secondary)]">
                <span>Year</span>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={editor.year}
                  onChange={(e) => setEditor({ ...editor, year: Number(e.target.value) })}
                  className="font-mono-num mt-1 min-h-[40px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-2.5 text-xs"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[var(--text-secondary)]">Cover image (portrait, upload or URL)</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={1000}
                  value={editor.coverUrl}
                  onChange={(e) => setEditor({ ...editor, coverUrl: e.target.value })}
                  placeholder="https://... or upload below"
                  className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs"
                />
                <label className="cursor-pointer rounded-xl border border-[var(--glass-border-strong)] px-3.5 py-2.5 text-xs font-medium hover:bg-[var(--glass-border)]/40">
                  {uploadingCover ? 'Uploading…' : 'Upload cover'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCoverUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[var(--text-secondary)]">Hero carousel banner (16:9 landscape, optional)</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={1000}
                  value={editor.bannerUrl}
                  onChange={(e) => setEditor({ ...editor, bannerUrl: e.target.value })}
                  placeholder="https://... or upload dedicated carousel image"
                  className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-xs"
                />
                <label className="cursor-pointer rounded-xl border border-[var(--glass-border-strong)] px-3.5 py-2.5 text-xs font-medium hover:bg-[var(--glass-border)]/40">
                  {uploadingBanner ? 'Uploading…' : 'Upload banner'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleEditorBannerUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {editor.bannerUrl && (
                  <button
                    type="button"
                    onClick={() => setEditor({ ...editor, bannerUrl: '' })}
                    className="min-h-[40px] rounded-xl border border-[var(--glass-border)] px-3 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Clear
                  </button>
                )}
              </div>
              {editor.bannerUrl && (
                <div className="aspect-video w-full max-w-sm overflow-hidden rounded-xl border border-[var(--glass-border)]">
                  {!failedBannerUrls[editor.bannerUrl] ? (
                    <img
                      src={editor.bannerUrl}
                      alt="Carousel banner preview"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        const url = editor.bannerUrl;
                        if (url) {
                          setFailedBannerUrls((prev) =>
                            prev[url] ? prev : { ...prev, [url]: true }
                          );
                        }
                      }}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--bg-canvas)]/70 p-4 text-center text-xs text-[var(--text-muted)]">
                      <ImageIcon className="h-5 w-5 opacity-70" />
                      <span>Image file not found on server — please re-upload or paste a URL</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs text-[var(--text-secondary)]">Genres</p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_GENRES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleEditorGenre(g)}
                    className={`rounded-lg px-2.5 py-1 text-xs ${
                      editor.genres.includes(g)
                        ? 'bg-[var(--accent-solid)] text-white'
                        : 'border border-[var(--glass-border)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={editor.published}
                  onChange={(e) => setEditor({ ...editor, published: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent-violet)]"
                />
                Published
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={editor.featured}
                  onChange={(e) => setEditor({ ...editor, featured: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent-violet)]"
                />
                Featured in Hero Banner
              </label>
            </div>

            <div className="flex justify-end gap-3 border-t border-[var(--glass-border)] pt-4">
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="min-h-[42px] rounded-xl border border-[var(--glass-border)] px-5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEditor}
                className="min-h-[42px] rounded-xl bg-[var(--accent-solid)] px-6 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
              >
                {savingEditor ? 'Saving…' : editor.isNew ? 'Create Manga' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
