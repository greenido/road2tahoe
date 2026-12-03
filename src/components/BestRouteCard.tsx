import type { ReactNode } from 'react';
import { Clock, Sparkles } from 'lucide-react';
import { pickBestRoute } from '../lib/recommend';
import { ChainBadge, VerdictBadge } from './Badges';
import type { CorridorId, CorridorStatus } from '../types/tahoe';

interface BestRouteCardProps {
  corridors: CorridorStatus[];
}

function scrollToCorridor(id: CorridorId) {
  document
    .getElementById(`corridor-${id}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** The answer first: which pass is easiest for this car right now. */
export function BestRouteCard({ corridors }: BestRouteCardProps) {
  const result = pickBestRoute(corridors);

  let heading: string;
  let body: ReactNode;
  if (result.kind === 'best') {
    const { best } = result;
    const goingHome = best.travel.tripDirection === 'home';
    heading = 'Easiest pass right now';
    body = (
      <button
        type="button"
        onClick={() => scrollToCorridor(best.config.id)}
        className="w-full min-h-11 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-sky-500/15 px-2 py-0.5 text-sm font-black text-sky-300 border border-sky-400/30">
            {best.config.badge}
          </span>
          <span className="text-base font-extrabold text-white">
            {best.config.passName}
          </span>
          <VerdictBadge code={best.verdict.code} tone={best.verdict.tone} />
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-200">
          <Clock className="h-4 w-4 text-sky-400" />
          <strong className="tabular-nums">{best.travel.formattedDuration}</strong>
          <span className="text-slate-400">
            {goingHome
              ? `to ${best.travel.originLabel}`
              : `to ${best.config.primaryDestinationLabel.replace(/ via .*$/, '')}`}
          </span>
        </p>
      </button>
    );
  } else if (result.kind === 'all_blocked') {
    heading = 'No good route for your car right now';
    body = (
      <p className="text-sm text-rose-100">
        Every pass is closed or needs chains you don't have. Check the cards
        below, or wait it out.
      </p>
    );
  } else {
    heading = "Can't recommend a route";
    body = (
      <p className="text-sm text-slate-200">
        There is no current chain-control data. Do not assume any pass is
        clear.
      </p>
    );
  }

  return (
    <section
      data-testid="best-route-card"
      aria-label="Best route recommendation"
      className={`rounded-xl border p-3 space-y-2.5 ${
        result.kind === 'best'
          ? 'border-sky-400/50 bg-sky-950/40'
          : result.kind === 'all_blocked'
            ? 'border-rose-500/50 bg-rose-950/40'
            : 'border-slate-500/60 bg-slate-900'
      }`}
    >
      <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-300">
        <Sparkles className="h-4 w-4" />
        {heading}
      </h2>
      {body}
      {result.others.length > 0 && (
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">
          {result.others.map((c) => (
            <li key={c.config.id}>
              <button
                type="button"
                onClick={() => scrollToCorridor(c.config.id)}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 text-left text-[0.8125rem] hover:border-slate-600"
              >
                <span className="font-bold text-slate-200">{c.config.badge}</span>
                <span className="flex items-center gap-1.5">
                  <ChainBadge level={c.chainLevel} size="sm" />
                  <span className="tabular-nums text-slate-400">
                    {c.travel.formattedDuration}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
