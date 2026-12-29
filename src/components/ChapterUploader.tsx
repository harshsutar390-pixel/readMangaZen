import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  GripVertical,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { publishChapterWithPages } from '../lib/adminService';
import {
  formatBytes,
  processChapterFiles,
  ProcessedWebPPage,
  revokeProcessedPage,
} from '../lib/chapterProcessor';
import { MangaTitle } from '../types/manga';

interface ChapterUploaderProps {
  catalog: MangaTitle[];
  defaultMangaId?: string;
  onPublished: (
    mangaId: string,
    chapterNumber: number,
    chapterTitle: string,
    pageCount: number,
    urls: string[],
    published: boolean
  ) => void;
  onActivityChange?: (activity: { active: boolean; pct: number; label: string }) => void;
  onToast: (msg: string) => void;
}

export const ChapterUploader: React.FC<ChapterUploaderProps> = ({
  catalog,
  defaultMangaId,
  onPublished,
  onActivityChange,
  onToast,
}) => {
  const [selectedMangaId, setSelectedMangaId] = useState(defaultMangaId || catalog[0]?.id || '');
  const [chapterNumber, setChapterNumber] = useState(1);
  const [chapterTitle, setChapterTitle] = useState('');
  const [publishNow, setPublishNow] = useState(false);
  const [pages, setPages] = useState<ProcessedWebPPage[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const pagesRef = useRef<ProcessedWebPPage[]>(pages);
  pagesRef.current = pages;
  const selectedManga = catalog.find((m) => m.id === selectedMangaId) || catalog[0];

  // When a series is picked from Catalog tab, switch target only if not busy uploading/processing
  useEffect(() => {
    if (!defaultMangaId || uploading || processing) return;
    setSelectedMangaId(defaultMangaId);
  }, [defaultMangaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fall back cleanly if the previously selected series was deleted or catalog loaded late
  useEffect(() => {
    if (catalog.length === 0) return;
    if (!selectedMangaId || !catalog.some((m) => m.id === selectedMangaId)) {
      setSelectedMangaId(defaultMangaId && catalog.some((m) => m.id === defaultMangaId) ? defaultMangaId : catalog[0].id);
    }
  }, [catalog, selectedMangaId, defaultMangaId]);

  useEffect(() => {
    if (selectedManga && !uploading && !processing) {
      setChapterNumber(selectedManga.chapters.length + 1);
    }
  }, [selectedMangaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Notify AdminPanel of live upload/processing progress so tab switching shows a live banner
  useEffect(() => {
    if (!onActivityChange) return;
    if (uploading) {
      onActivityChange({
        active: true,
        pct: progressPct,
        label: statusText || `Uploading Chapter ${chapterNumber}…`,
      });
    } else if (processing) {
      onActivityChange({
        active: true,
        pct: 0,
        label: processingStatus || 'Processing pages to WebP…',
      });
    } else {
      onActivityChange({ active: false, pct: 0, label: '' });
    }
  }, [uploading, processing, progressPct, statusText, processingStatus, chapterNumber, onActivityChange]);

  useEffect(() => {
    return () => {
      pagesRef.current.forEach(revokeProcessedPage);
    };
  }, []);

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setProcessing(true);
    setProcessingStatus('Extracting and converting pages to WebP…');
    setWarnings([]);
    try {
      const result = await processChapterFiles(files, (status) => {
        setProcessingStatus(status);
      });
      setPages((prev) => [...prev, ...result.pages]);
      setWarnings(result.warnings);
      if (result.pages.length > 0) {
        onToast(`Converted ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'} to WebP`);
      }
    } finally {
      setProcessing(false);
      setProcessingStatus('');
    }
  };

  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const removePage = (id: string) => {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) revokeProcessedPage(target);
      return prev.filter((p) => p.id !== id);
    });
  };

  const clearAll = () => {
    pages.forEach(revokeProcessedPage);
    setPages([]);
    setWarnings([]);
    setProgressPct(0);
    setStatusText('');
  };

  const totalOrig = pages.reduce((acc, p) => acc + p.originalSize, 0);
  const totalWebp = pages.reduce((acc, p) => acc + p.webpSize, 0);
  const savedPct = totalOrig > 0 ? Math.max(0, Math.round((1 - totalWebp / totalOrig) * 100)) : 0;

  const handleUpload = async () => {
    if (!selectedManga) return;
    if (!chapterTitle.trim()) {
      onToast('Enter a chapter title before publishing');
      return;
    }
    if (pages.length === 0) {
      onToast('Add at least one page image or CBZ/ZIP archive');
      return;
    }

    setUploading(true);
    setProgressPct(2);
    setStatusText('Preparing WebP pages for upload…');
    try {
      const { uploadedUrls } = await publishChapterWithPages(
        selectedManga,
        chapterNumber,
        chapterTitle,
        pages,
        publishNow,
        (pct, label) => {
          setProgressPct(pct);
          setStatusText(label);
        }
      );
      onPublished(
        selectedManga.id,
        chapterNumber,
        chapterTitle.trim(),
        pages.length,
        uploadedUrls,
        publishNow
      );
      onToast(`Chapter ${chapterNumber} saved (${publishNow ? 'published' : 'draft'})`);
      clearAll();
      setChapterTitle('');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Upload failed — verify Firebase Storage setup and rules.';
      setWarnings([message]);
      setStatusText('Upload stopped');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold">Chapter Upload & WebP Pipeline</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Drop PNG/JPG/WebP pages, CBZ/ZIP archives (max 20 MB each), or PDF chapters (max 100 MB). Pages are ordered naturally, rendered and compressed to WebP in the browser, previewable and reorderable before upload.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Series</span>
            <select
              value={selectedMangaId}
              onChange={(e) => setSelectedMangaId(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-sm text-[var(--text-primary)]"
            >
              {catalog.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Chapter number</span>
            <input
              type="number"
              min={0}
              max={10000}
              value={chapterNumber}
              onChange={(e) => setChapterNumber(Math.max(0, Number(e.target.value)))}
              className="font-mono-num mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-sm text-[var(--text-primary)]"
            />
          </label>

          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Chapter title</span>
            <input
              type="text"
              maxLength={180}
              value={chapterTitle}
              onChange={(e) => setChapterTitle(e.target.value)}
              placeholder="e.g. Dusk Over the Ridge"
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/75 px-3 text-sm text-[var(--text-primary)]"
            />
          </label>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingOver(true);
          }}
          onDragLeave={() => setDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingOver(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            draggingOver
              ? 'border-[var(--accent-violet)] bg-[var(--accent-violet)]/10'
              : 'border-[var(--glass-border-strong)] bg-[var(--bg-canvas)]/35 hover:border-[var(--accent-violet)]'
          }`}
        >
          <UploadCloud className="h-8 w-8 text-[var(--accent-violet)]" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
            {processing
              ? processingStatus || 'Extracting and converting pages to WebP…'
              : 'Drop images, CBZ, ZIP, or PDF files here'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            or click to select files from your computer
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.cbz,.zip,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {warnings.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-[var(--text-primary)]">
            {warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        )}
      </div>

      {/* Preview & Reorder Grid */}
      {pages.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-4">
            <div className="text-xs text-[var(--text-secondary)]">
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">{pages.length}</span> WebP pages ready
              <span className="mx-2 opacity-40" aria-hidden="true">·</span>
              <span className="font-mono-num">{formatBytes(totalOrig)} → {formatBytes(totalWebp)}</span>
              {savedPct > 0 && (
                <>
                  <span className="mx-2 opacity-40" aria-hidden="true">·</span>
                  <span className="font-mono-num text-[var(--accent-cyan)]">{savedPct}% smaller</span>
                </>
              )}
              <span className="mx-2 opacity-40" aria-hidden="true">·</span>
              <span>Drag pages to reorder (9:16 preview)</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-violet)]"
                />
                Publish immediately
              </label>

              <button
                type="button"
                disabled={uploading}
                onClick={clearAll}
                className="rounded-xl border border-[var(--glass-border)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Clear
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleUpload()}
                className="min-h-[40px] rounded-xl bg-[var(--accent-solid)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
              >
                {uploading ? `Uploading ${progressPct}%…` : publishNow ? 'Upload & Publish' : 'Upload as Draft'}
              </button>
            </div>
          </div>

          {uploading && (
            <div className="space-y-2">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--glass-border)]">
                <div
                  className="h-full bg-gradient-to-r from-[var(--accent-violet)] via-[var(--accent-pink)] to-[var(--accent-cyan)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-xs text-[var(--text-muted)]">{statusText}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pages.map((page, idx) => {
              const isDragging = dragIndex === idx;
              const isDropTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
              return (
                <div
                  key={page.id}
                  draggable={!uploading}
                  onDragStart={(e) => {
                    if ((e.target as HTMLElement)?.closest('button')) {
                      e.preventDefault();
                      return;
                    }
                    setDragIndex(idx);
                    setDragOverIndex(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverIndex !== idx) setDragOverIndex(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === idx) setDragOverIndex(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fromRaw = e.dataTransfer.getData('text/plain');
                    const fromIdx =
                      dragIndex !== null
                        ? dragIndex
                        : Number.isFinite(Number(fromRaw))
                        ? Number(fromRaw)
                        : null;
                    if (fromIdx !== null && fromIdx !== idx) movePage(fromIdx, idx);
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`group overflow-hidden rounded-xl border bg-[var(--bg-canvas)]/55 transition-all duration-200 ${
                    isDragging
                      ? 'opacity-50 scale-[0.96] border-[var(--accent-violet)] ring-2 ring-[var(--accent-violet)]/40'
                      : isDropTarget
                      ? 'border-[var(--accent-violet)] ring-2 ring-[var(--accent-violet)]/75 scale-[1.02] shadow-lg shadow-violet-950/30'
                      : 'border-[var(--glass-border)] hover:border-[var(--glass-border-strong)]'
                  }`}
                >
                  <div className="relative aspect-[9/16] w-full overflow-hidden bg-black/20">
                    <img
                      src={page.previewUrl}
                      alt={`Page ${idx + 1} WebP preview`}
                      className="h-full w-full object-contain"
                    />
                    <span className="font-mono-num absolute left-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {idx + 1}
                    </span>
                    <span
                      title="Drag to reorder page"
                      className="absolute right-2 top-2 inline-flex h-6 w-6 cursor-grab active:cursor-grabbing items-center justify-center rounded-md bg-black/70 text-white/85 backdrop-blur-sm hover:text-white"
                    >
                      <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>

                <div className="space-y-2 p-2.5">
                  <p className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                    {page.originalName}
                  </p>
                  <p className="font-mono-num text-[10px] text-[var(--text-muted)]">
                    {page.width}×{page.height} · {formatBytes(page.webpSize)}
                  </p>
                  <div className="flex items-center justify-between pt-0.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePage(idx, idx - 1)}
                        aria-label={`Move page ${idx + 1} left`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--glass-border)] hover:bg-[var(--glass-border)]/50 disabled:opacity-30"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pages.length - 1}
                        onClick={() => movePage(idx, idx + 1)}
                        aria-label={`Move page ${idx + 1} right`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--glass-border)] hover:bg-[var(--glass-border)]/50 disabled:opacity-30"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePage(page.id)}
                      aria-label={`Remove page ${idx + 1}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--glass-border)] text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
