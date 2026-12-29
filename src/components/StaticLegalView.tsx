import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface StaticLegalViewProps {
  type: 'terms' | 'privacy' | 'copyright';
  onBack: () => void;
}

const CONTENT = {
  terms: {
    title: 'Terms of Service',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Open reading access',
        body: 'MangaZen lets visitors browse and read all published chapters directly without creating an account. Optional accounts introduced in later phases provide cross-device sync, ratings, reviews, and creator submission tools.',
      },
      {
        heading: 'Original content & respectful use',
        body: 'All demonstration titles bundled in this platform are original placeholder works. Users must not redistribute copyrighted materials or misuse platform APIs.',
      },
      {
        heading: 'Moderation and availability',
        body: 'Published titles, chapters, and community features may be updated or removed to maintain quality, comply with takedown requests, or ensure platform reliability.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Guest reading data',
        body: 'When reading as a guest, your chapter progress, page bookmarks, My List selections, and display preferences are stored locally in your browser via localStorage and never leave your device until you choose to sign in.',
      },
      {
        heading: 'Database isolation',
        body: 'User profile fields and reading state saved to Cloud Firestore are strictly restricted by security rules so only the owning account and authorized administrators can access private records.',
      },
      {
        heading: 'No third-party tracking clutter',
        body: 'MangaZen keeps reading free of intrusive ad trackers or unnecessary data collection.',
      },
    ],
  },
  copyright: {
    title: 'Copyright & Takedown Notice',
    updated: 'Updated December 2026',
    sections: [
      {
        heading: 'Demo catalog notice',
        body: 'Every cover illustration, synopsis, and comic chapter shown in MangaZen is an original fictional demonstration created exclusively for this platform.',
      },
      {
        heading: 'Reporting unauthorized content',
        body: 'If you believe content published on MangaZen infringes your copyright, include the title URL, proof of ownership, and contact email so our administrators can review and remove the material promptly.',
      },
      {
        heading: 'Creator publishing permissions',
        body: 'MangaZen requires explicit ownership or publishing authorization before any submitted work enters editorial review as a draft.',
      },
    ],
  },
};

export const StaticLegalView: React.FC<StaticLegalViewProps> = ({ type, onBack }) => {
  const doc = CONTENT[type];
  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>

      <div className="glass-panel rounded-3xl p-8 sm:p-10 space-y-8">
        <header className="border-b border-[var(--glass-border)] pb-6">
          <h1 className="font-display text-3xl font-bold tracking-tight">{doc.title}</h1>
          <p className="mt-2 text-xs text-[var(--text-muted)]">{doc.updated}</p>
        </header>

        <div className="space-y-6">
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h2 className="font-display text-lg font-semibold">{section.heading}</h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{section.body}</p>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
};
