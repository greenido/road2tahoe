import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { formatAge } from '../lib/time';
import type { FeedHealth } from '../types/tahoe';

interface FeedStatusBannerProps {
  feedHealth: FeedHealth;
  isRefreshing: boolean;
  onRefresh: () => void;
}

/** Explains why the header is not green: which feeds failed, or how old the data is. */
export function FeedStatusBanner({
  feedHealth,
  isRefreshing,
  onRefresh,
}: FeedStatusBannerProps) {
  const { status, ageMinutes, failedFeeds } = feedHealth;
  if (status === 'live' || status === 'loading') return null;

  const age = ageMinutes !== null ? formatAge(ageMinutes) : null;
  const isOffline = status === 'offline';

  let title: string;
  let body: string;
  if (isOffline) {
    title = age
      ? `Can't reach Caltrans — showing data from ${age}`
      : "Can't reach Caltrans or NOAA";
    body = age
      ? 'No connection on the last refresh. Verdicts switch to NO DATA once the data is 20 minutes old.'
      : 'No live data has loaded yet. Do not assume any pass is clear.';
  } else if (status === 'stale') {
    title = `Live data is ${age ?? 'out of date'}`;
    body = 'Verdicts are paused until fresh data loads. Refresh before you drive.';
  } else {
    title = 'Some live feeds failed to load';
    body = `Roads that depend on them show NO DATA: ${failedFeeds.join('; ')}.`;
  }

  return (
    <div
      role="alert"
      data-testid="feed-status-banner"
      className={`border-b px-3 py-2 ${
        isOffline
          ? 'border-red-400/60 bg-red-950/80 text-red-50'
          : 'border-amber-400/60 bg-amber-950/70 text-amber-50'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-start gap-2.5">
        {isOffline ? (
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
        ) : (
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        )}
        <div className="min-w-0 flex-1 text-[0.8125rem] leading-snug">
          <p className="font-extrabold">{title}</p>
          <p className="opacity-90">{body}</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-current/40 px-3 text-[0.8125rem] font-bold disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Retry
        </button>
      </div>
    </div>
  );
}
