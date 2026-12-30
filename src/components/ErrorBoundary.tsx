import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error): void {
    console.error('[VHS Archive ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#121212] p-8 text-center text-[#f0ede6]">
          <p className="font-mono text-xs tracking-[0.24em] text-[#c9382a] uppercase">
            Render Error
          </p>
          <h1 className="mt-3 font-display text-3xl">Something went wrong</h1>
          <p className="mt-3 max-w-md text-sm text-[#9b968c]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 border border-[#f0ede6]/30 px-5 py-2 text-xs font-medium tracking-[0.2em] uppercase hover:bg-[#f0ede6] hover:text-[#121212] transition-colors"
          >
            Reload Archive
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
