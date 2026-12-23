import { useState } from 'react';
import {
  AlertOctagon,
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudSnow,
  Construction,
  MapPin,
  Navigation,
  Thermometer,
  Wind,
} from 'lucide-react';
import { ChainBadge, VerdictBadge } from './Badges';
import { CameraImage } from './CameraImage';
import { resortsForCorridor } from '../data/resorts';
import { formatPacificDateTime } from '../lib/time';
import type {
  CameraCorridorFilter,
  CorridorId,
  CorridorStatus,
  NormalizedCamera,
  NormalizedCmsSign,
  ResortId,
} from '../types/tahoe';

interface CorridorCardProps {
  status: CorridorStatus;
  /** True when the selected resort's main or backup route uses this pass. */
  highlighted?: boolean;
  /** On phones a closed card shows only its status; wide screens show it all. */
  open?: boolean;
  onToggle?: () => void;
  onSelectResort?: (id: ResortId) => void;
  cameraRefreshBucket: number;
  onZoomCamera: (cam: NormalizedCamera) => void;
  onOpenCorridorCams: (filter: CameraCorridorFilter) => void;
  onFocusCorridorMap: (corridorId: CorridorId) => void;
}

const SIGNS_LISTED = 3;

/** Both pages of the message: the urgent part can be on the second. */
function signText({ phase1Lines, phase2Lines }: NormalizedCmsSign): string {
  return [phase1Lines, phase2Lines]
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.join(' / '))
    .join(' — ');
}

function SignList({ title, signs }: { title: string; signs: NormalizedCmsSign[] }) {
  if (signs.length === 0) return null;
  return (
    <div>
      <h3 className="font-bold text-slate-200 mb-1">
        {title} (
        {signs.length > SIGNS_LISTED ? `${SIGNS_LISTED} of ${signs.length}` : signs.length})
      </h3>
      <div className="space-y-1.5">
        {signs.slice(0, SIGNS_LISTED).map((sign) => (
          <div
            key={sign.id}
            className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 font-mono text-[0.6875rem] text-amber-300"
          >
            <span className="font-sans text-slate-400 mr-2">
              [{sign.locationName} {sign.direction}]
            </span>
            {signText(sign)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CorridorCard({
  status,
  highlighted = false,
  open = true,
  onToggle,
  onSelectResort,
  cameraRefreshBucket,
  onZoomCamera,
  onOpenCorridorCams,
  onFocusCorridorMap,
}: CorridorCardProps) {
  const [expanded, setExpanded] = useState(false);
  const {
    config,
    chainLevel,
    oppositeChainLevel,
    statusSummary,
    activeCheckpoints,
    verdict,
    plan,
    travel,
    weather,
    cmsSigns,
    oppositeCmsSigns,
    closures,
    cameras,
    summitCamera,
    subConnectors,
    googleMapsUrl,
    appleMapsUrl,
    wazeUrl,
  } = status;

  // CSS, not unmounting: from `lg` up every card is open whatever `open` says.
  const whenOpen = open ? '' : 'max-lg:hidden';
  const bodyId = `corridor-body-${config.id}`;

  const topBorderAccent =
    chainLevel === 'R-0'
      ? 'border-t-emerald-500'
      : chainLevel === 'UNKNOWN'
        ? 'border-t-slate-400'
        : chainLevel === 'R-1'
        ? 'border-t-amber-400'
        : chainLevel === 'R-2'
          ? 'border-t-orange-500'
          : 'border-t-red-500';

  const camFilterForCorridor: CameraCorridorFilter =
    config.id === 'i80'
      ? 'i80'
      : config.id === 'us50'
        ? 'us50'
        : config.id === 'sr88'
          ? 'sr88'
          : 'sr89';

  return (
    <article
      id={`corridor-${config.id}`}
      data-testid={`corridor-card-${config.id}`}
      className={`relative flex scroll-mt-28 flex-col rounded-xl border border-t-4 ${topBorderAccent} bg-slate-900/90 shadow-lg overflow-hidden ${
        highlighted ? 'border-sky-400/70 ring-2 ring-sky-400/40' : 'border-slate-800'
      }`}
    >
      {/* Card Header: Highway + Pass Elevation + Chain Badge */}
      <div id={bodyId} className="flex flex-col gap-3 p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="rounded bg-sky-500/15 px-2 py-0.5 text-xs font-black tracking-wide text-sky-300 border border-sky-400/30">
                {config.badge}
              </span>
              <h2 className="text-base font-extrabold text-white leading-tight">
                {config.name}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {config.passName} ({config.summitElevationFt.toLocaleString()} ft)
            </p>
            <div className={`mt-1.5 flex flex-wrap gap-1.5 ${whenOpen}`}>
              {resortsForCorridor(config.id).map((resort) => (
                <button
                  key={resort.id}
                  type="button"
                  data-testid={`resort-chip-${resort.id}`}
                  onClick={() => onSelectResort?.(resort.id)}
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-700 bg-slate-950 px-3.5 text-[0.8125rem] font-semibold text-slate-200 hover:border-sky-400/60 hover:text-white"
                >
                  {resort.shortName}
                </button>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-slate-400">
              {plan && 'Now'}
              <ChainBadge level={chainLevel} />
              {onToggle && (
                <button
                  type="button"
                  data-testid={`corridor-toggle-${config.id}`}
                  onClick={onToggle}
                  aria-expanded={open}
                  aria-controls={bodyId}
                  aria-label={`${config.name} details`}
                  // Closed, the whole card is the tap target.
                  className={`-my-2.5 -mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-sky-400 lg:hidden ${
                    open ? '' : "after:absolute after:inset-0 after:content-['']"
                  }`}
                >
                  {open ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                </button>
              )}
            </span>
            {oppositeChainLevel && oppositeChainLevel !== chainLevel && (
              <span
                data-testid={`opposite-direction-${config.id}`}
                className="text-[0.625rem] font-semibold text-slate-400"
              >
                {travel.tripDirection === 'home' ? 'To Tahoe' : 'Return trip'}:{' '}
                {oppositeChainLevel === 'UNKNOWN' ? 'no data' : oppositeChainLevel}
              </span>
            )}
          </div>
        </div>

        {/* Personal Vehicle Verdict + Drive Time Strip */}
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <VerdictBadge code={verdict.code} tone={verdict.tone} />
              <span className="text-[0.8125rem] font-semibold text-slate-100">
                {verdict.headline}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-sky-400" />
              <span>{travel.formattedDuration}</span>
              <span className="text-slate-500 font-normal">•</span>
              <span className="text-slate-300 font-semibold">
                {travel.miles} mi
              </span>
            </div>
          </div>
          <p className={`text-xs text-slate-300 leading-snug ${whenOpen}`}>
            {verdict.detail}
          </p>
          {travel.signDelay && (
            <p
              data-testid={`sign-delay-${config.id}`}
              className={`rounded border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-xs font-semibold text-amber-100 ${whenOpen}`}
            >
              Caltrans sign: “{travel.signDelay.text}” (+{travel.signDelay.minutes}m)
            </p>
          )}
          <div className={`flex flex-wrap items-center justify-between gap-1 pt-0.5 text-xs text-slate-400 ${whenOpen}`}>
            <span>
              {travel.tripDirection === 'home' ? 'To' : 'From'}{' '}
              <strong className="text-slate-200">{travel.originLabel}</strong>:{' '}
              {travel.delayReason}
            </span>
            {verdict.maxSpeedMph && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-amber-300 border border-amber-400/30">
                MAX {verdict.maxSpeedMph} MPH ZONE
              </span>
            )}
          </div>
        </div>

        {/* Prominent Winter GPS / Avalanche Warning (SR-88 Mormon Emigrant Trail & SR-89 Emerald Bay) */}
        {config.winterWarning && (
          <div
            data-testid={`winter-warning-${config.id}`}
            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${whenOpen} ${
              config.id === 'sr88'
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                : 'border-sky-400/40 bg-sky-500/10 text-sky-100'
            }`}
          >
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p className="leading-snug font-medium">{config.winterWarning}</p>
          </div>
        )}

        {/* Sub-Connectors (SR-267 Northstar & SR-89 Palisades/Alpine on I-80 card) */}
        {subConnectors.length > 0 && (
          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${whenOpen}`}>
            {subConnectors.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-sky-300">
                      {sub.badge}
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {sub.name}
                    </span>
                  </div>
                  <p className="truncate text-xs text-slate-400">
                    {sub.resorts} ({sub.elevationFt.toLocaleString()} ft)
                    {sub.weather?.tempF != null ? ` • ${sub.weather.tempF}°F` : ''}
                  </p>
                </div>
                <ChainBadge level={sub.chainLevel} size="sm" />
              </div>
            ))}
          </div>
        )}

        {/* Summit Weather Strip (NOAA / NWS) */}
        <div className={`grid grid-cols-3 gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2 text-center ${whenOpen}`}>
          <div className="px-1">
            <div className="flex items-center justify-center gap-1 text-[0.625rem] uppercase tracking-wider text-slate-400">
              <Thermometer className="h-3 w-3 text-sky-400" />
              Summit
            </div>
            <p className="mt-0.5 text-sm font-extrabold text-white tabular-nums">
              {weather.tempF !== null ? `${weather.tempF}°F` : '--'}
            </p>
          </div>
          <div className="border-x border-slate-800 px-1">
            <div className="flex items-center justify-center gap-1 text-[0.625rem] uppercase tracking-wider text-slate-400">
              <Wind className="h-3 w-3 text-sky-400" />
              Ridge Wind
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-slate-100">
              {weather.windSpeed}{' '}
              <span className="text-slate-400 font-normal">
                {weather.windDirection}
              </span>
            </p>
          </div>
          <div className="px-1">
            <div className="flex items-center justify-center gap-1 text-[0.625rem] uppercase tracking-wider text-slate-400">
              <CloudSnow className="h-3 w-3 text-sky-400" />
              {weather.source === 'simulated' ? 'Sim NWS' : 'NWS Live'}
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-sky-200">
              {weather.shortForecast}
            </p>
          </div>
        </div>

        {/* Active Overhead Highway Sign (CMS) Preview */}
        {cmsSigns.length > 0 && (
          <div className={`rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 font-mono ${whenOpen}`}>
            <div className="flex items-center justify-between text-[0.625rem] text-slate-400 font-sans mb-1">
              <span className="font-semibold text-amber-300/90">
                {plan ? 'CMS Sign now' : 'CMS Sign'} • {cmsSigns[0].locationName} ({cmsSigns[0].direction})
              </span>
              <span>{cmsSigns[0].elevationFt.toLocaleString()} ft</span>
            </div>
            <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">
              {signText(cmsSigns[0])}
            </p>
          </div>
        )}

        {/* Inline Summit Cam Preview */}
        {summitCamera ? (
          <div className={whenOpen}>
            <CameraImage
              camera={summitCamera}
              refreshBucket={cameraRefreshBucket}
              onSelect={onZoomCamera}
              compact
              // Lazy when closed, so a hidden picture isn't downloaded.
              eager={open && (config.id === 'i80' || config.id === 'us50')}
            />
          </div>
        ) : (
          <div className={`rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-400 ${whenOpen}`}>
            Checkpoint status: {statusSummary}
          </div>
        )}

        {/* 1-Tap Navigation Buttons + Quick Actions */}
        <div className={`grid grid-cols-3 gap-2 pt-0.5 ${whenOpen}`}>
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-2 text-[0.8125rem] font-bold text-slate-950 hover:bg-sky-400 transition shadow-sm"
          >
            <Navigation className="h-4 w-4 shrink-0" />
            Google
          </a>
          <a
            href={appleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[0.8125rem] font-bold text-slate-100 hover:border-slate-500 hover:bg-slate-700 transition"
          >
            <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
            Apple
          </a>
          <a
            href={wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`waze-link-${config.id}`}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[0.8125rem] font-bold text-slate-100 hover:border-slate-500 hover:bg-slate-700 transition"
          >
            <Car className="h-4 w-4 shrink-0 text-sky-400" />
            Waze
          </a>
        </div>
        {config.googleMapsWaypoints && (
          <p
            data-testid={`waze-note-${config.id}`}
            className={`-mt-1 text-xs leading-snug text-amber-200/90 ${whenOpen}`}
          >
            Waze can't add stops: make sure it routes through Jackson &amp; Pine
            Grove on SR-88, not Mormon Emigrant Trail. Google adds those stops
            for you.
          </p>
        )}

        {/* Footer Action Bar: Expand Details / All Corridor Cams / View on Map */}
        <div className={`flex items-center justify-between gap-2 border-t border-slate-800/80 pt-1 text-[0.8125rem] ${whenOpen}`}>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate-300 hover:text-white"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5 text-sky-400" />
                Hide details
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5 text-sky-400" />
                Forecast &amp; closures ({closures.length})
              </>
            )}
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenCorridorCams(camFilterForCorridor)}
              className="inline-flex min-h-11 items-center gap-1 px-1 font-semibold text-sky-300 hover:text-sky-200"
            >
              <Camera className="h-3.5 w-3.5" />
              {cameras.length} Cams
            </button>
            <button
              type="button"
              onClick={() => onFocusCorridorMap(config.id)}
              className="inline-flex min-h-11 items-center gap-1 px-1 font-semibold text-slate-300 hover:text-white"
            >
              Map ↗
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Corridor Drawer */}
      {expanded && (
        <div className={`border-t border-slate-800 bg-slate-950/90 px-3.5 py-3 sm:px-4 space-y-3 text-xs ${whenOpen}`}>
          <div>
            <h3 className="font-bold text-slate-200 mb-1">
              Caltrans Chain Checkpoints &amp; Snow Zone
            </h3>
            <p className="text-slate-400">{statusSummary}</p>
            {activeCheckpoints.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {activeCheckpoints.slice(0, 6).map((cp) => (
                  <li
                    key={cp.id}
                    className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-slate-300"
                  >
                    <ChainBadge level={cp.level} size="sm" />
                    <span className="font-semibold">{cp.locationName}</span>
                    {cp.direction && (
                      <span className="text-slate-500">({cp.direction}bound)</span>
                    )}
                    {cp.statusSince && (
                      <span className="text-slate-400">
                        since {formatPacificDateTime(cp.statusSince)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[0.6875rem] text-slate-500 mt-0.5">
              Progression: {config.snowZoneSummary}
            </p>
          </div>

          {weather.periods.length > 0 && (
            <div>
              <h3 className="font-bold text-slate-200 mb-1.5">
                NOAA Summit Forecast ({config.passName})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {weather.periods.map((period) => (
                  <div
                    key={period.name}
                    className="rounded border border-slate-800 bg-slate-900/80 p-2"
                  >
                    <p className="truncate text-[0.625rem] font-semibold text-slate-400">
                      {period.name}
                    </p>
                    <p className="text-sm font-bold text-white mt-0.5">
                      {period.temperatureF}°F
                    </p>
                    <p className="truncate text-[0.6875rem] text-sky-300">
                      {period.shortForecast}
                    </p>
                    <p className="text-[0.625rem] text-slate-400">
                      Wind {period.windSpeed} {period.windDirection}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <SignList title="More signs your way" signs={cmsSigns.slice(1)} />
          <SignList title="Signs in the other direction" signs={oppositeCmsSigns} />

          <div>
            <h3 className="flex items-center gap-1.5 font-bold text-slate-200 mb-1">
              <Construction className="h-3.5 w-3.5 text-amber-400" />
              Active Caltrans Lane &amp; Ramp Work ({closures.length})
            </h3>
            {closures.length === 0 ? (
              <p className="text-slate-400">
                No active 10-97 Caltrans lane or ramp closures reported on this corridor.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {closures.slice(0, 5).map((cl) => (
                  <li
                    key={cl.id}
                    className="rounded border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[0.6875rem] text-slate-300"
                  >
                    <span className="font-semibold text-amber-300">
                      {cl.typeOfClosure} ({cl.facility}):
                    </span>{' '}
                    {cl.beginLocation} → {cl.endLocation} • {cl.typeOfWork} (Lanes:{' '}
                    {cl.lanesClosed || 'Shoulder'})
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
