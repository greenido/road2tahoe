import { CalendarClock } from 'lucide-react';
import {
  departureAdvice,
  formatBlockTime,
  HIGH_WIND_MPH,
  mainPassFor,
  OUTLOOK_BLOCK_HOURS,
  snowRisk,
  upcomingBlocks,
  type OutlookTone,
  type PassOutlook,
  type SnowRisk,
} from '../lib/outlook';
import { formatAge } from '../lib/time';
import type { CorridorStatus, TripDirection } from '../types/tahoe';

interface DeparturePlannerProps {
  corridors: CorridorStatus[];
  /** null in simulator mode: the planner is hidden. */
  outlookByPassId: Record<string, PassOutlook> | null;
  tripDirection: TripDirection;
  now?: number;
}

/** From the Tahoe side the pass is close; a generous half hour. */
const HOME_MINUTES_TO_SUMMIT = 30;

const TONE_STYLES: Record<OutlookTone, string> = {
  ok: 'text-emerald-300',
  caution: 'text-amber-200',
  warning: 'text-orange-300',
  unknown: 'text-slate-300',
};

const RISK_STYLES: Record<SnowRisk, string> = {
  none: 'bg-slate-800',
  possible: 'bg-sky-700',
  likely: 'bg-sky-300',
};

const RISK_LABEL: Record<SnowRisk, string> = {
  none: 'no snow',
  possible: 'light snow possible',
  likely: 'snow likely',
};

function originPhrase(label: string) {
  return label === 'My GPS Location' ? 'where you are' : label;
}

/** When to leave: a 48-hour snow strip and plain advice for each pass. */
export function DeparturePlanner({
  corridors,
  outlookByPassId,
  tripDirection,
  now = Date.now(),
}: DeparturePlannerProps) {
  if (outlookByPassId === null || corridors.length === 0) return null;

  const updatedTimes = Object.values(outlookByPassId).map((o) =>
    Date.parse(o.updatedAt),
  );
  const oldest = updatedTimes.length > 0 ? Math.min(...updatedTimes) : null;

  return (
    <section
      data-testid="departure-planner"
      aria-label="When to leave"
      className="rounded-xl border border-slate-700 bg-slate-900/70 p-3 space-y-3"
    >
      <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-300">
        <CalendarClock className="h-4 w-4" />
        When to leave · next 48 h at the summit
      </h2>

      <ul className="space-y-3">
        {corridors.map((c) => {
          const pass = mainPassFor(c.config.id);
          if (!pass) return null;
          const outlook = outlookByPassId[pass.id];
          const advice = departureAdvice({
            outlook,
            pass,
            now,
            minutesToSummit:
              tripDirection === 'home'
                ? HOME_MINUTES_TO_SUMMIT
                : c.travel.baseMinutes + c.travel.trafficMinutes,
            originLabel:
              tripDirection === 'home' ? 'Tahoe' : originPhrase(c.travel.originLabel),
          });
          const blocks = outlook ? upcomingBlocks(outlook, now) : [];

          return (
            <li key={c.config.id} data-testid={`planner-${c.config.id}`}>
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 whitespace-nowrap rounded bg-sky-500/15 px-1.5 py-0.5 text-xs font-black text-sky-300 border border-sky-400/30">
                  {c.config.badge}
                </span>
                <p className={`text-sm font-bold ${TONE_STYLES[advice.tone]}`}>
                  {advice.headline}
                </p>
              </div>
              <p className="mt-0.5 text-[0.8125rem] text-slate-300">{advice.detail}</p>

              {blocks.length > 0 && (
                <div className="mt-1.5">
                  <ol
                    className="grid gap-px"
                    style={{ gridTemplateColumns: `repeat(${blocks.length}, minmax(0, 1fr))` }}
                    aria-label={`${pass.name} snow by ${OUTLOOK_BLOCK_HOURS}-hour block`}
                  >
                    {blocks.map((b) => {
                      const risk = snowRisk(b, pass.elevationFt);
                      const windy = (b.gustMph ?? 0) >= HIGH_WIND_MPH;
                      const label = [
                        formatBlockTime(b.start),
                        RISK_LABEL[risk],
                        b.snowfallIn ? `${b.snowfallIn} in` : null,
                        b.snowLevelFt !== null
                          ? `snow level ${b.snowLevelFt.toLocaleString()} ft`
                          : null,
                        windy ? `gusts ${b.gustMph} mph` : null,
                      ]
                        .filter(Boolean)
                        .join(', ');
                      return (
                        <li
                          key={b.start}
                          title={label}
                          aria-label={label}
                          data-risk={risk}
                          className={`relative h-5 first:rounded-l last:rounded-r ${RISK_STYLES[risk]}`}
                        >
                          {windy && (
                            <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-400" />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  <div
                    className="mt-0.5 grid text-[0.625rem] text-slate-500"
                    style={{ gridTemplateColumns: `repeat(${blocks.length}, minmax(0, 1fr))` }}
                    aria-hidden="true"
                  >
                    {blocks.map((b, i) => (
                      <span key={b.start} className="whitespace-nowrap">
                        {i % 4 === 0 ? formatBlockTime(b.start) : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-slate-400">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-3 rounded-sm bg-sky-300" /> Snow likely
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-3 rounded-sm bg-sky-700" /> Light / possible
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Gusts {HIGH_WIND_MPH}+ mph
        </span>
        {oldest !== null && (
          <span>NWS forecast {formatAge((now - oldest) / 60000)}</span>
        )}
      </div>
    </section>
  );
}
