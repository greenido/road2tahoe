import { MapPin, Mountain } from 'lucide-react';
import { ChainBadge, VerdictBadge } from './Badges';
import type { CorridorId, CorridorStatus } from '../types/tahoe';

interface PassOverviewCardProps {
  corridors: CorridorStatus[];
}

function scrollToCorridor(id: CorridorId) {
  document
    .getElementById(`corridor-${id}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function focusResortPicker() {
  const picker = document.querySelector<HTMLSelectElement>(
    '[data-testid="resort-picker"]',
  );
  picker?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  picker?.focus();
}

/**
 * Pass status for this car before a resort is picked. Each pass ends somewhere
 * different (Truckee, South Lake, Kirkwood…), so drive times are not
 * comparable and nothing is ranked until the driver says where they're going.
 */
export function PassOverviewCard({ corridors }: PassOverviewCardProps) {
  // A later trip past the forecast range is "no forecast", not missing road data.
  const planned = corridors.some((c) => c.plan !== null);
  const noData =
    corridors.length === 0 ||
    (!planned &&
      corridors.every(
        (c) => c.verdict.tone === 'unknown' && c.verdict.code !== 'CHECKING',
      ));

  return (
    <section
      data-testid="pass-overview-card"
      aria-label="Pass status overview"
      className={`rounded-xl border p-3 space-y-2.5 ${
        noData
          ? 'border-slate-500/60 bg-slate-900'
          : 'border-sky-400/50 bg-sky-950/40'
      }`}
    >
      <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-300">
        <Mountain className="h-4 w-4" />
        {planned ? 'Pass forecast for your trip' : 'Pass status for your car'}
      </h2>

      {noData ? (
        <p className="text-sm text-slate-200">
          There is no current chain-control data. Do not assume any pass is
          clear.
        </p>
      ) : (
        <button
          type="button"
          data-testid="pick-resort-prompt"
          onClick={focusResortPicker}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-sky-500/40 bg-slate-950/60 px-2.5 text-left text-sm text-slate-200 hover:border-sky-400"
        >
          <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
          <span>
            <strong className="text-white">Pick where you're skiing</strong>{' '}
            to get the best route and drive time.
          </span>
        </button>
      )}

      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {corridors.map((c) => (
          <li key={c.config.id}>
            <button
              type="button"
              data-testid={`pass-overview-${c.config.id}`}
              onClick={() => scrollToCorridor(c.config.id)}
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 text-left text-[0.8125rem] hover:border-slate-600"
            >
              <span className="min-w-0 truncate">
                <span className="font-bold text-slate-200">{c.config.badge}</span>{' '}
                <span className="text-slate-400">{c.config.passName}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {!planned && <ChainBadge level={c.chainLevel} size="sm" />}
                <VerdictBadge code={c.verdict.code} tone={c.verdict.tone} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
