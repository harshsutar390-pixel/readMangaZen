import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'subtle' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'subtle' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'panel'
      ? 'inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--glass-border-strong)] bg-[var(--glass-bg)] text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-violet)]'
      : 'inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent-violet)]';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={baseClass}>
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={baseClass}>
          <Share className="h-3.5 w-3.5" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Install MangaZen on iOS"
          >
            <div className="glass-panel-strong relative w-full max-w-sm rounded-3xl p-6">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close installation guide"
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--glass-border)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
              <h3 className="font-display text-lg font-semibold pr-8">Install MangaZen</h3>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li>
                  1. Tap the <strong className="text-[var(--text-primary)]">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and select <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
                </li>
                <li>
                  3. Launch MangaZen directly from your home screen with offline caching.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[40px] w-full rounded-xl bg-[var(--accent-solid)] text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
