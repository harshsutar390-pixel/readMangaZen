import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Cloud,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatAuthError, useAuth } from '../contexts/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: {
    myListCount: number;
    startedCount: number;
    chaptersReadCount: number;
    bookmarkCount: number;
    ratingsCount?: number;
  };
  syncState: 'guest' | 'syncing' | 'synced' | 'unverified';
  onToast: (message: string) => void;
  onOpenAdmin?: () => void;
  onOpenRequest?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  stats,
  syncState,
  onToast,
  onOpenAdmin,
  onOpenRequest,
}) => {
  const {
    user,
    profile,
    isAdmin,
    isVerified,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    refreshAuthUser,
    resetPassword,
    updateUserDisplayName,
    signOut,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [editingName, setEditingName] = useState('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isPopupError, setIsPopupError] = useState(false);

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsPopupError(false);
  };

  useEffect(() => {
    setIsEditingName(false);
    setEditingName('');
    setErrorMsg(null);
    setInfoMsg(null);
    setIsPopupError(false);
  }, [user?.uid, isOpen]);

  const handleGoogle = async () => {
    resetMessages();
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onToast('Signed in with Google');
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/popup-blocked' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setIsPopupError(true);
      }
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onToast('Signed in');
        onClose();
      } else if (mode === 'signup') {
        await signUpWithEmail(displayName, email, password);
        setInfoMsg('Account created. Check your inbox to verify your email and enable cloud sync.');
      } else {
        await resetPassword(email);
        setInfoMsg('Password reset link sent. Check your inbox to continue.');
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    resetMessages();
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setInfoMsg('Verification email sent. Open the link in your inbox, then tap Refresh status.');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshVerification = async () => {
    resetMessages();
    setSubmitting(true);
    try {
      const verifiedNow = await refreshAuthUser();
      if (verifiedNow) {
        onToast('Email verified — cloud sync enabled');
        setInfoMsg('Email verified! Syncing your library and progress now.');
      } else {
        setInfoMsg('Not verified yet. Click the link in your email first, then check again.');
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingName.trim()) return;
    resetMessages();
    setSubmitting(true);
    try {
      await updateUserDisplayName(editingName);
      setIsEditingName(false);
      onToast('Display name updated');
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await signOut();
      onToast('Signed out — continuing as guest');
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={user ? 'Account settings' : 'Sign in to MangaZen'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="glass-panel-strong relative z-10 flex w-full max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-3xl"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close account modal"
              className="absolute right-3.5 top-3.5 z-20 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--glass-bg-strong)]/80 text-[var(--text-secondary)] backdrop-blur-md hover:bg-[var(--glass-border)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="overflow-y-auto overscroll-contain p-5 sm:p-7">
            {user ? (
              <div className="space-y-5">
                <div className="flex items-center gap-4 pr-8">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent-violet)] to-[var(--accent-pink)] font-display text-lg font-bold text-white shrink-0">
                    {(profile?.displayName || user.displayName || user.email || 'R')
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display truncate text-lg font-semibold">
                      {profile?.displayName || user.displayName || 'Reader'}
                    </h2>
                    <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {isAdmin ? 'Admin · ' : ''}
                      {syncState === 'synced'
                        ? 'Synced to cloud'
                        : syncState === 'syncing'
                        ? 'Syncing library…'
                        : 'Pending email verification'}
                    </p>
                  </div>
                </div>

                {/* Email verification notice if unverified */}
                {!isVerified && (
                  <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-3">
                    <div className="flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                      <Mail className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                      <p className="leading-relaxed">
                        Verify your email to merge guest progress and sync My List across devices. You can keep reading immediately while unverified.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleResend()}
                        className="rounded-lg border border-current/20 px-3 py-1.5 text-xs font-medium hover:bg-white/10 disabled:opacity-50"
                      >
                        Resend email
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleRefreshVerification()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Refresh status
                      </button>
                    </div>
                  </div>
                )}

                {isVerified && (
                  <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--accent-cyan)]" aria-hidden="true" />
                    <span>Reading progress, My List, and bookmarks sync automatically.</span>
                  </div>
                )}

                {/* Quick profile stats */}
                <div className="grid grid-cols-2 gap-3 border-y border-[var(--glass-border)] py-3.5 text-center sm:grid-cols-4">
                  <div>
                    <p className="font-mono-num text-xl font-semibold">{stats.startedCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">Started</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-xl font-semibold">{stats.chaptersReadCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">Chapters</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-xl font-semibold">{stats.myListCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">My List</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-xl font-semibold">{stats.bookmarkCount}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">Bookmarks</p>
                  </div>
                </div>

                {/* Inline display name edit */}
                {isEditingName ? (
                  <form onSubmit={(e) => void handleSaveName(e)} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={80}
                      placeholder="Display name"
                      className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3 text-sm focus:border-[var(--accent-violet)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[40px] rounded-xl bg-[var(--accent-solid)] px-4 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingName(profile?.displayName || user.displayName || '');
                      setIsEditingName(true);
                    }}
                    className="text-xs font-medium text-[var(--accent-violet)] hover:underline"
                  >
                    Edit display name
                  </button>
                )}

                {errorMsg && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {errorMsg}
                  </p>
                )}
                {infoMsg && (
                  <p className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-[var(--text-primary)]">
                    {infoMsg}
                  </p>
                )}

                {/* Earned reader badges */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">Reader milestones</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {[
                      stats.chaptersReadCount >= 1 || stats.startedCount >= 1 ? 'First Chapter' : null,
                      stats.chaptersReadCount >= 5 ? 'Page Turner' : null,
                      stats.startedCount >= 3 ? 'Avid Reader' : null,
                      stats.myListCount >= 2 ? 'Curator' : null,
                      stats.bookmarkCount >= 1 ? 'Archivist' : null,
                      (stats.ratingsCount ?? 0) >= 1 ? 'Reviewer' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Start reading chapters to unlock milestones'}
                  </p>
                </div>

                {onOpenRequest && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRequest();
                    }}
                    className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-violet)]"
                  >
                    Submit a Manga Request
                  </button>
                )}

                {isAdmin && onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[var(--accent-solid)] text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)]"
                  >
                    Open Admin Console (/admin)
                  </button>
                )}

                <PWAInstallButton variant="panel" />

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--glass-border)]/50 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="pr-8">
                  <h2 className="font-display text-2xl font-bold tracking-tight">
                    {mode === 'signin'
                      ? 'Sync your library'
                      : mode === 'signup'
                      ? 'Create an account'
                      : 'Reset password'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {mode === 'reset'
                      ? 'Enter your email and we will send a reset link.'
                      : 'Reading is always open to guests. Sign in to merge local progress and sync My List across devices.'}
                  </p>
                </div>

                {mode !== 'reset' && (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleGoogle()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--glass-border-strong)] bg-white/95 px-4 text-sm font-semibold text-[#14141f] transition-colors hover:bg-white disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4 text-[#6d28d9]" aria-hidden="true" />
                      Continue with Google
                    </button>

                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                      <div className="h-px flex-1 bg-[var(--glass-border)]" />
                      <span>or use email</span>
                      <div className="h-px flex-1 bg-[var(--glass-border)]" />
                    </div>
                  </>
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
                  {mode === 'signup' && (
                    <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
                      <span>Display name</span>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your reader name"
                        className="min-h-[44px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-violet)] focus:outline-none"
                      />
                    </label>
                  )}

                  <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
                    <span>Email</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-[44px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-violet)] focus:outline-none"
                    />
                  </label>

                  {mode !== 'reset' && (
                    <label className="block space-y-1 text-xs text-[var(--text-secondary)]">
                      <span>Password</span>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="min-h-[44px] w-full rounded-xl border border-[var(--glass-border)] bg-[var(--bg-canvas)]/70 px-3.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-violet)] focus:outline-none"
                      />
                    </label>
                  )}

                  {errorMsg && (
                    <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
                      <p>{errorMsg}</p>
                      {isPopupError && typeof window !== 'undefined' && (
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block font-semibold text-white underline underline-offset-4 hover:text-cyan-200"
                        >
                          Open MangaZen in a new tab
                        </a>
                      )}
                    </div>
                  )}
                  {infoMsg && (
                    <p className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-[var(--text-primary)]">
                      {infoMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
                  >
                    <Cloud className="h-4 w-4" aria-hidden="true" />
                    {submitting
                      ? 'Working…'
                      : mode === 'signin'
                      ? 'Sign in'
                      : mode === 'signup'
                      ? 'Create account'
                      : 'Send reset link'}
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--text-secondary)]">
                  {mode === 'signin' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          resetMessages();
                          setMode('signup');
                        }}
                        className="hover:text-[var(--text-primary)] hover:underline"
                      >
                        Create account
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetMessages();
                          setMode('reset');
                        }}
                        className="hover:text-[var(--text-primary)] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </>
                  )}
                  {mode !== 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setMode('signin');
                      }}
                      className="hover:text-[var(--text-primary)] hover:underline"
                    >
                      Back to sign in
                    </button>
                  )}
                </div>
              </div>
            )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
