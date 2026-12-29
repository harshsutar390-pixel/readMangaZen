import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred while rendering this view.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 text-center">
          <div className="glass-panel rounded-2xl p-8">
            <h2 className="font-display text-2xl font-semibold">Something interrupted the page</h2>
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              Please reload to continue reading. Your saved reading position stays safely in your browser.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl bg-[var(--accent-solid)] px-5 py-2.5 text-sm font-medium text-[var(--accent-on-solid)] transition-colors hover:bg-[var(--accent-solid-hover)]"
            >
              Reload MangaZen
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
