import React from 'react';

export const SkeletonRow: React.FC<{ title?: string }> = ({ title }) => {
  return (
    <section className="space-y-4">
      {title ? (
        <div className="h-6 w-48 animate-pulse rounded-lg bg-[var(--glass-border)]" aria-label={title} />
      ) : (
        <div className="h-6 w-40 animate-pulse rounded-lg bg-[var(--glass-border)]" />
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="space-y-2.5">
            <div className="aspect-[3/4] w-full animate-pulse rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)]" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-[var(--glass-border)]" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-[var(--glass-border)]" />
          </div>
        ))}
      </div>
    </section>
  );
};
