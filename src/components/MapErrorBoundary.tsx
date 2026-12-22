import { Component, type ReactNode } from 'react';
import { MapPinOff, RefreshCw } from 'lucide-react';

interface MapErrorBoundaryProps {
  children: ReactNode;
  /** Called before trying again: the failed download has to be started anew. */
  onRetry: () => void;
}

/**
 * The map's code is downloaded when its tab opens, which can fail with no
 * signal or right after an update. Without this, React would take the whole
 * app off the screen, chain controls included.
 */
export class MapErrorBoundary extends Component<
  MapErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private retry = () => {
    this.props.onRetry();
    this.setState({ failed: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        data-testid="map-error"
        className="rounded-xl border border-amber-400/50 bg-slate-900 p-4 space-y-3"
      >
        <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
          <MapPinOff className="h-5 w-5 text-amber-400" />
          The map couldn't load
        </h2>
        <p className="text-sm text-slate-300">
          Routes, Cams and Prep still work. Try again when you have signal. If it
          still won't load, the app was probably updated: reload to get the new
          version.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={this.retry}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-[0.8125rem] font-bold text-slate-950 hover:bg-sky-400"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-lg border border-slate-700 bg-slate-800 px-3 text-[0.8125rem] font-bold text-slate-100 hover:bg-slate-700"
          >
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
