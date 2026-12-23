import { ArrowRight } from 'lucide-react';
import { formatBlockTime } from '../lib/outlook';
import { formatDurationMinutes } from '../lib/routing';
import type { DepartureSuggestion } from '../lib/bestDeparture';

interface DepartureSuggestionLineProps {
  suggestion: DepartureSuggestion;
  /** The picked time; null = leaving now. */
  departAt: number | null;
  onChoose: (departAt: number) => void;
}

function describe({ minutesSaved, avoids, caution }: DepartureSuggestion & { kind: 'better' }): string {
  // Estimates: nearest 5 minutes, and nothing at all when it is a wash.
  const minutes = Math.round(Math.abs(minutesSaved) / 5) * 5;
  const drive =
    minutes === 0
      ? null
      : `About ${formatDurationMinutes(minutes)} ${minutesSaved > 0 ? 'shorter' : 'longer'}`;
  const text = [drive, avoids.length > 0 ? `avoids ${avoids.join(' and ')}` : null]
    .filter(Boolean)
    .join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.${caution ? ` ${caution} then.` : ''}`;
}

/** A better time to leave, one tap away, or a line saying there isn't one. */
export function DepartureSuggestionLine({
  suggestion,
  departAt,
  onChoose,
}: DepartureSuggestionLineProps) {
  if (suggestion.kind !== 'better') {
    const when = departAt === null ? 'in the next 24 hours' : 'that day';
    return (
      <p data-testid="departure-suggestion" className="text-xs text-slate-300">
        {suggestion.kind === 'snow_all_day'
          ? `Snow is likely whenever you leave ${when}.`
          : `No clearly better time to leave ${when}, going by the forecast and typical traffic.`}
      </p>
    );
  }
  return (
    <button
      type="button"
      data-testid="departure-suggestion"
      onClick={() => onChoose(suggestion.departAt)}
      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1.5 text-left hover:border-emerald-300"
    >
      <span className="min-w-0">
        <span className="block text-[0.8125rem] font-bold text-emerald-200">
          Better: leave {formatBlockTime(suggestion.departAt)}
        </span>
        <span className="block text-xs text-slate-300">{describe(suggestion)}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-emerald-300" />
    </button>
  );
}
