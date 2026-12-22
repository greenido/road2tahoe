import { useState } from 'react';
import { Car, Clock, ExternalLink, MapPin, Navigation, Share2, X } from 'lucide-react';
import { buildShareUrl, shareTrip } from '../lib/share';
import { planDelay } from '../lib/plan';
import { ChainBadge, VerdictBadge } from './Badges';
import type { ResortRouteStatus, ResortStatus } from '../types/tahoe';

interface ResortRouteCardProps {
  status: ResortStatus;
  onClear: () => void;
}

function RouteBlock({
  route,
  label,
  featured,
  goingHome,
  homeLabel,
}: {
  route: ResortRouteStatus;
  label: string;
  featured: boolean;
  goingHome: boolean;
  homeLabel: string;
}) {
  const { corridor, plan } = route;
  const snowMinutes = plan ? planDelay(plan).minutes : 0;
  const id = `${corridor.config.id}-${featured ? 'main' : 'other'}`;
  return (
    <div
      data-testid={`resort-route-${featured ? 'recommended' : 'other'}`}
      className={`rounded-lg border p-2.5 space-y-2 ${
        featured ? 'border-sky-400/40 bg-slate-950/70' : 'border-slate-800 bg-slate-950/40'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[0.6875rem] font-extrabold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-400">
          {plan && 'Now'}
          <ChainBadge level={route.chainLevel} size="sm" />
        </span>
      </div>
      <p className="text-sm font-bold text-white">
        <span className="mr-1.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-xs font-black text-sky-300 border border-sky-400/30">
          {corridor.config.badge}
        </span>
        {route.route.via}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <VerdictBadge code={route.verdict.code} tone={route.verdict.tone} />
        <span className="text-[0.8125rem] text-slate-100">{route.verdict.headline}</span>
      </div>
      {plan && <p className="text-xs text-slate-300">{route.verdict.detail}</p>}
      <p className="flex items-center gap-1.5 text-[0.8125rem] text-slate-300">
        <Clock className={featured ? 'h-5 w-5 text-sky-400' : 'h-4 w-4 text-sky-400'} />
        <strong
          data-testid={featured ? 'resort-glance-time' : undefined}
          className={`tabular-nums text-white ${featured ? 'text-2xl font-black' : ''}`}
        >
          {route.formattedDuration}
        </strong>
        <span>
          · {route.miles} mi {goingHome ? `to ${homeLabel}` : 'to the lot'}
        </span>
      </p>
      {(snowMinutes > 0 ||
        corridor.travel.trafficLabel ||
        corridor.travel.signDelay) && (
        <p className="text-xs text-amber-200/90">
          Includes{' '}
          {[
            snowMinutes > 0 ? `+${snowMinutes}m for likely snow` : null,
            corridor.travel.signDelay
              ? `+${corridor.travel.signDelay.minutes}m for “${corridor.travel.signDelay.text}”`
              : null,
            corridor.travel.trafficLabel
              ? `typical ${corridor.travel.trafficLabel}`
              : null,
          ]
            .filter(Boolean)
            .join(' and ')}
          .
        </p>
      )}
      {route.lastMile.length > 0 && (
        <ul className="space-y-1">
          {route.lastMile.map((stretch) => (
            <li
              key={stretch.road}
              className="flex items-center justify-between gap-2 text-xs text-slate-300"
            >
              <span>Last stretch: {stretch.label}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                {plan && 'Now'}
                <ChainBadge level={stretch.level} size="sm" />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-3 gap-2">
        <a
          href={route.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={`resort-google-${id}`}
          className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-[0.8125rem] font-bold transition ${
            featured
              ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
              : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
          }`}
        >
          <Navigation className="h-4 w-4 shrink-0" />
          Google
        </a>
        <a
          href={route.appleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[0.8125rem] font-bold text-slate-100 hover:bg-slate-700 transition"
        >
          <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
          Apple
        </a>
        <a
          href={route.wazeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[0.8125rem] font-bold text-slate-100 hover:bg-slate-700 transition"
        >
          <Car className="h-4 w-4 shrink-0 text-sky-400" />
          Waze
        </a>
      </div>
      {route.route.stopsMatter && (
        <p className="text-xs leading-snug text-amber-200/90">
          Apple Maps and Waze can't add stops. Make sure they go {route.route.via};
          Google Maps adds the stops for you.
        </p>
      )}
    </div>
  );
}

/** Best road to one resort right now, with the backup route beside it. */
export function ResortRouteCard({ status, onClear }: ResortRouteCardProps) {
  const { resort, primary, alternate, recommended, recommendationReason } = status;
  const best = recommended === 'alternate' && alternate ? alternate : primary;
  const other = best === primary ? alternate : primary;
  const goingHome = best.corridor.travel.tripDirection === 'home';
  const homeLabel = best.corridor.travel.originLabel;
  const [shareNote, setShareNote] = useState<string | null>(null);

  const handleShare = async () => {
    const url = buildShareUrl({
      resort: resort.id,
      dir: best.corridor.travel.tripDirection,
    });
    const result = await shareTrip(
      url,
      goingHome ? `Home from ${resort.shortName}` : `Road to ${resort.name}`,
    );
    setShareNote(
      result === 'copied'
        ? 'Link copied'
        : result === 'failed'
          ? `Copy this link: ${url}`
          : null,
    );
  };

  return (
    <section
      data-testid="resort-route-card"
      aria-label={`Route to ${resort.name}`}
      className="rounded-xl border border-sky-400/50 bg-sky-950/40 p-3 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-white leading-tight">
            {goingHome ? `Home from ${resort.shortName}` : resort.name}
          </h2>
          <p className="mt-0.5 text-[0.8125rem] text-slate-300">
            Base {resort.baseElevationFt.toLocaleString()} ft ·{' '}
            <a
              href={resort.conditionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="resort-conditions-link"
              className="inline-flex items-center gap-1 font-semibold text-sky-300 underline-offset-2 hover:underline"
            >
              Snow report & lifts
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            data-testid="share-trip"
            onClick={() => void handleShare()}
            aria-label="Share this route"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-sky-300 hover:text-white"
          >
            <Share2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear resort and compare all passes"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      {shareNote && (
        <p
          data-testid="share-note"
          role="status"
          className="break-all text-xs font-semibold text-sky-200"
        >
          {shareNote}
        </p>
      )}

      {recommendationReason && (
        <p
          data-testid="resort-recommendation-reason"
          className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-2 text-[0.8125rem] font-semibold text-amber-100"
        >
          Take the backup route: {recommendationReason}
        </p>
      )}

      <RouteBlock
        route={best}
        label={best === primary ? 'Main route' : 'Backup route — suggested now'}
        featured
        goingHome={goingHome}
        homeLabel={homeLabel}
      />
      {other && (
        <RouteBlock
          route={other}
          label={other === primary ? 'Main route' : 'Backup route'}
          featured={false}
          goingHome={goingHome}
          homeLabel={homeLabel}
        />
      )}
    </section>
  );
}
