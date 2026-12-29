import React, { useEffect, useState } from 'react';
import { ArrowLeft, Send, UploadCloud } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ALL_GENRES, ALL_LANGUAGES } from '../data/demoCatalog';
import {
  fetchMyMangaRequests,
  getRemainingCooldownSeconds,
  MAX_PENDING_REQUESTS,
  submitMangaRequest,
  UserMangaRequestRecord,
} from '../lib/communityService';

interface MangaRequestViewProps {
  onBack: () => void;
  onRequestSignIn: () => void;
  onToast: (msg: string) => void;
}

export const MangaRequestView: React.FC<MangaRequestViewProps> = ({
  onBack,
  onRequestSignIn,
  onToast,
}) => {
  const { user, isVerified } = useAuth();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [language, setLanguage] = useState('EN');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Fantasy']);
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [proofNotes, setProofNotes] = useState('');
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [sampleFile, setSampleFile] = useState<File | null>(null);

  const [myRequests, setMyRequests] = useState<UserMangaRequestRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState<number>(() => getRemainingCooldownSeconds());

  useEffect(() => {
    if (user?.email && !contactEmail) setContactEmail(user.email);
  }, [user?.email, contactEmail]);

  useEffect(() => {
    if (!user || !isVerified) return;
    setLoadingList(true);
    void fetchMyMangaRequests(user.uid)
      .then(setMyRequests)
      .finally(() => setLoadingList(false));
  }, [user, isVerified]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const pendingCount = myRequests.filter((r) => r.status === 'pending').length;

  const toggleGenre = (g: string) => {
    setSelectedGenres((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g].slice(0, 6)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user || !isVerified) {
      onRequestSignIn();
      return;
    }
    if (cooldown > 0) {
      setErrorMsg(`Please wait ${cooldown}s before submitting another request.`);
      return;
    }
    if (pendingCount >= MAX_PENDING_REQUESTS) {
      setErrorMsg(`You already have ${MAX_PENDING_REQUESTS} pending requests. Wait for review before sending another.`);
      return;
    }
    if (!ownershipConfirmed) {
      setErrorMsg('Please confirm you own this work or have permission to publish it.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitMangaRequest({
        ownerId: user.uid,
        title,
        author,
        synopsis,
        language,
        contactEmail,
        ownershipConfirmed,
        proofNotes: [
          selectedGenres.length ? `Genres: ${selectedGenres.join(', ')}` : '',
          proofNotes,
        ]
          .filter(Boolean)
          .join('\n'),
        coverFile,
        sampleFile,
      });
      setMyRequests((prev) => [created, ...prev]);
      setTitle('');
      setAuthor('');
      setSynopsis('');
      setProofNotes('');
      setOwnershipConfirmed(false);
      setCoverFile(null);
      setSampleFile(null);
      setCooldown(getRemainingCooldownSeconds());
      onToast('Manga request submitted for review');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="glass-panel-strong rounded-3xl p-8 space-y-4">
          <h1 className="font-display text-2xl font-bold">Submit a Manga Request</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Sign in with a verified account to submit original or authorized works for editorial review.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onRequestSignIn}
              className="min-h-[42px] rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-white"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[42px] rounded-xl border border-[var(--glass-border-strong)] px-5 text-sm font-medium"
            >
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <div className="space-y-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        <h1 className="font-display text-3xl font-bold tracking-tight">Request a Manga</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Approved requests create a private draft for admin review. Nothing appears publicly until an administrator publishes it.
        </p>
      </div>

      {!isVerified && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-[var(--text-primary)]">
          Verify your email in the account menu before submitting a publishing request.
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Title</span>
            <input
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm text-[var(--text-primary)]"
            />
          </label>
          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Author</span>
            <input
              required
              maxLength={120}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm text-[var(--text-primary)]"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
          <span>Synopsis</span>
          <textarea
            required
            rows={4}
            maxLength={2000}
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 p-3 text-sm text-[var(--text-primary)]"
          />
        </label>

        <div className="space-y-2">
          <span className="text-xs text-[var(--text-secondary)]">Genres (up to 6)</span>
          <div className="flex flex-wrap gap-1.5">
            {ALL_GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => toggleGenre(g)}
                className={`rounded-lg px-2.5 py-1.5 text-xs ${
                  selectedGenres.includes(g)
                    ? 'bg-[var(--accent-solid)] text-white'
                    : 'border border-[var(--glass-border)] text-[var(--text-secondary)]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm"
            >
              {ALL_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs text-[var(--text-secondary)]">
            <span>Contact email</span>
            <input
              type="email"
              required
              maxLength={254}
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--glass-border-strong)] p-3.5 text-xs hover:border-[var(--accent-violet)]">
            <UploadCloud className="h-5 w-5 shrink-0 text-[var(--accent-violet)]" />
            <div className="min-w-0">
              <p className="font-medium text-[var(--text-primary)] truncate">
                {coverFile ? coverFile.name : 'Cover image (max 5 MB)'}
              </p>
              <p className="text-[var(--text-muted)]">PNG, JPG, or WebP</p>
            </div>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--glass-border-strong)] p-3.5 text-xs hover:border-[var(--accent-violet)]">
            <UploadCloud className="h-5 w-5 shrink-0 text-[var(--accent-cyan)]" />
            <div className="min-w-0">
              <p className="font-medium text-[var(--text-primary)] truncate">
                {sampleFile ? sampleFile.name : 'Sample / full file (max 15 MB)'}
              </p>
              <p className="text-[var(--text-muted)]">Images, CBZ, ZIP, or PDF</p>
            </div>
            <input
              type="file"
              accept="image/*,.cbz,.zip,.pdf"
              className="hidden"
              onChange={(e) => setSampleFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
          <span>Proof of ownership or editorial notes</span>
          <textarea
            rows={2}
            maxLength={800}
            value={proofNotes}
            onChange={(e) => setProofNotes(e.target.value)}
            placeholder="Link to portfolio, publisher agreement, or notes for reviewers…"
            className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 p-3 text-sm text-[var(--text-primary)]"
          />
        </label>

        <label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-[var(--text-primary)]">
          <input
            type="checkbox"
            required
            checked={ownershipConfirmed}
            onChange={(e) => setOwnershipConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-violet)]"
          />
          <span>I own this work or have permission to publish it on MangaZen.</span>
        </label>

        {errorMsg && (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="font-mono-num text-xs text-[var(--text-muted)]">
            {pendingCount}/{MAX_PENDING_REQUESTS} pending slots used
            {cooldown > 0 ? ` · Cooldown ${cooldown}s` : ''}
          </span>
          <button
            type="submit"
            disabled={submitting || !isVerified || cooldown > 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-solid)] px-6 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Submitting…' : 'Submit Request'}
          </button>
        </div>
      </form>

      {/* User's Submitted Requests Status Tracker */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold">My Submissions</h2>
        {loadingList ? (
          <p className="text-xs text-[var(--text-muted)]">Loading your submissions…</p>
        ) : myRequests.length === 0 ? (
          <div className="glass-panel rounded-2xl p-6 text-sm text-[var(--text-secondary)]">
            You have not submitted any manga requests yet.
          </div>
        ) : (
          <div className="divide-y divide-[var(--glass-border)] rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)]">
            {myRequests.map((req) => (
              <div key={req.id} className="space-y-1.5 p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-display text-base font-semibold">{req.title}</p>
                  <span
                    className={`text-xs font-medium capitalize ${
                      req.status === 'approved'
                        ? 'text-[var(--accent-cyan)]'
                        : req.status === 'rejected'
                        ? 'text-rose-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  By {req.author} · {req.language}
                </p>
                {req.status === 'rejected' && req.rejectionReason && (
                  <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    Reason: {req.rejectionReason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
