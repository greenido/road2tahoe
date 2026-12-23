import {
  formatBlockTime,
  HIGH_WIND_MPH,
  mainPassFor,
  OUTLOOK_BLOCK_HOURS,
  OUTLOOK_MAX_AGE_MS,
  snowRisk,
  upcomingBlocks,
  type DepartureAdvice,
  type OutlookBlock,
  type PassOutlook,
} from './outlook';
import { computeTravelEstimate, getChainDelayMinutes } from './routing';
import { evaluateVehicleVerdict } from './verdict';
import type {
  ChainControlLevel,
  Coordinates,
  CorridorConfig,
  OriginId,
  PassMetadata,
  TripDirection,
  TripPlan,
  TripRisk,
  VehicleProfile,
  VehicleVerdict,
} from '../types/tahoe';

/**
 * A trip that starts later is judged by the snow forecast for when it crosses
 * the pass. Today's chain controls and road signs say little about it.
 */

const HOUR_MS = 60 * 60 * 1000;
const BLOCK_MS = OUTLOOK_BLOCK_HOURS * HOUR_MS;

/** Leaving sooner than this counts as leaving now: current controls still apply. */
export const PLAN_AHEAD_MS = HOUR_MS;

/** Snow this long before the crossing still means controls: plows need hours. */
const LOOK_BACK_MS = 6 * HOUR_MS;
/** Drive times are estimates, so look a little past the crossing too. */
const LOOK_AHEAD_MS = 3 * HOUR_MS;

/** From the Tahoe side the pass is close; a generous half hour. */
const HOME_MINUTES_TO_SUMMIT = 30;

export function isPlannedTrip(departAt: number | null, now: number): departAt is number {
  return departAt !== null && departAt - now > PLAN_AHEAD_MS;
}

/** Conservative time to reach the pass: the whole drive, or a short hop from Tahoe. */
export function minutesToSummit(
  tripDirection: TripDirection,
  travel: { baseMinutes: number; trafficMinutes: number },
): number {
  return tripDirection === 'home'
    ? HOME_MINUTES_TO_SUMMIT
    : travel.baseMinutes + travel.trafficMinutes;
}

// Like chain levels: unknown is never "no snow", but known snow outranks it.
const RISK_RANK: Record<TripRisk, number> = { none: 0, unknown: 1, possible: 2, likely: 3 };

const startOf = (b: OutlookBlock) => Date.parse(b.start);

export function planTrip({
  outlook,
  pass,
  now,
  departAt,
  minutesToPass,
}: {
  outlook: PassOutlook | undefined;
  pass: PassMetadata;
  now: number;
  departAt: number;
  minutesToPass: number;
}): TripPlan {
  const crossAt = departAt + minutesToPass * 60000;
  const unknown: TripPlan = {
    departAt,
    crossAt,
    passName: pass.name,
    risk: 'unknown',
    snowfallIn: null,
    gustMph: null,
    leaveBy: null,
  };
  if (!outlook || now - Date.parse(outlook.updatedAt) > OUTLOOK_MAX_AGE_MS) return unknown;

  const blocks = upcomingBlocks(outlook, now);
  const covered = blocks.some((b) => startOf(b) <= crossAt && crossAt < startOf(b) + BLOCK_MS);
  if (!covered) return unknown;

  const around = blocks.filter(
    (b) => startOf(b) < crossAt + LOOK_AHEAD_MS && startOf(b) + BLOCK_MS > crossAt - LOOK_BACK_MS,
  );
  const risks = around.map((b) => snowRisk(b, pass.elevationFt));
  const risk = risks.reduce((a, b) => (RISK_RANK[b] > RISK_RANK[a] ? b : a));
  const gust = Math.max(...around.map((b) => b.gustMph ?? 0));

  let leaveBy: number | null = null;
  if (risk === 'likely') {
    // Walk back to where this storm starts: crossing before that avoids it.
    let i = blocks.indexOf(around[risks.indexOf('likely')]);
    while (i > 0 && snowRisk(blocks[i - 1], pass.elevationFt) === 'likely') i -= 1;
    const latest = startOf(blocks[i]) - minutesToPass * 60000;
    if (latest > now && latest < departAt) leaveBy = latest;
  }

  return {
    ...unknown,
    risk,
    snowfallIn: Math.round(around.reduce((sum, b) => sum + (b.snowfallIn ?? 0), 0) * 10) / 10,
    gustMph: gust >= HIGH_WIND_MPH ? gust : null,
    leaveBy,
  };
}

/** One corridor's forecast and drive time (before any snow delay) for a departure. */
export function planCorridorTrip(
  config: CorridorConfig,
  trip: {
    originId: OriginId;
    gpsCoords: Coordinates | null;
    tripDirection: TripDirection;
    departAt: number;
    now: number;
    outlookByPassId: Record<string, PassOutlook>;
  },
): { plan: TripPlan; driveMinutes: number; trafficLabel: string | null } | null {
  const pass = mainPassFor(config.id);
  if (!pass) return null;
  const travel = computeTravelEstimate(
    config,
    trip.originId,
    trip.gpsCoords,
    'R-0',
    [],
    trip.tripDirection,
    { departAt: trip.departAt },
  );
  return {
    plan: planTrip({
      outlook: trip.outlookByPassId[pass.id],
      pass,
      now: trip.now,
      departAt: trip.departAt,
      minutesToPass: minutesToSummit(trip.tripDirection, travel),
    }),
    driveMinutes: travel.totalMinutes,
    trafficLabel: travel.trafficLabel,
  };
}

/** The riskiest leg of a route that crosses several passes. */
export function worstPlan(plans: TripPlan[]): TripPlan {
  return plans.reduce((a, b) => (RISK_RANK[b.risk] > RISK_RANK[a.risk] ? b : a));
}

/** Snow at the crossing usually means R-2, so allow the same time for it. */
export function planDelay(plan: TripPlan): { minutes: number; reason: string } {
  switch (plan.risk) {
    case 'likely': {
      const { minutes } = getChainDelayMinutes('R-2');
      return { minutes, reason: `+${minutes}m allowance for likely snow` };
    }
    case 'possible':
      return { minutes: 0, reason: 'Light snow possible — allow extra time' };
    case 'none':
      return { minutes: 0, reason: 'No snow delay in the forecast' };
    case 'unknown':
      return { minutes: 0, reason: 'No forecast yet — snow delay unknown' };
  }
}

/** With the date: past the forecast range a weekday alone is ambiguous. */
function formatTripDate(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(ms));
}

/** What the forecast says about crossing the pass on this trip. */
export function tripAdvice(plan: TripPlan, originLabel: string): DepartureAdvice {
  const when = `when you cross, about ${formatBlockTime(plan.crossAt)}`;
  const wind = plan.gustMph ? ` Gusts to ${plan.gustMph} mph.` : '';
  switch (plan.risk) {
    case 'unknown':
      return {
        tone: 'unknown',
        headline: `No snow forecast for ${plan.passName} on ${formatTripDate(plan.crossAt)}`,
        detail: 'NWS forecasts reach about 7 days ahead. Refresh, or check again closer to your trip.',
      };
    case 'likely':
      return {
        tone: 'warning',
        headline: `Snow likely at ${plan.passName} ${when}`,
        detail: `${plan.snowfallIn} in forecast around then. ${
          plan.leaveBy
            ? `To cross ahead of it, leave ${originLabel} by about ${formatBlockTime(
                Math.floor(plan.leaveBy / HOUR_MS) * HOUR_MS,
              )}.`
            : 'Expect chain controls, or pick another time.'
        }${wind}`,
      };
    case 'possible':
      return {
        tone: 'caution',
        headline: `Light snow possible at ${plan.passName} ${when}`,
        detail: `Chain controls could go up. Carry chains.${wind}`,
      };
    case 'none':
      return {
        tone: plan.gustMph ? 'caution' : 'ok',
        headline: `No snow expected at ${plan.passName} ${when}`,
        detail: `Forecasts change. Check again before you leave.${wind}`,
      };
  }
}

/**
 * Stands in for the chain-control verdict on a later trip. `currentLevel` is
 * today's level along the route: it never decides the trip, but a road that is
 * closed or under controls now is not reported as simply fine.
 */
export function plannedVerdict(
  plan: TripPlan,
  currentLevel: ChainControlLevel,
  vehicle: VehicleProfile | null,
): VehicleVerdict {
  const { headline } = tripAdvice(plan, '');
  const wind = plan.gustMph ? ` Gusts to ${plan.gustMph} mph.` : '';
  const ifControls = (level: ChainControlLevel) =>
    vehicle
      ? `If ${level} goes up: ${evaluateVehicleVerdict(level, vehicle).headline}.`
      : 'Pick your car to see what it would need.';

  if (currentLevel === 'CLOSED') {
    return {
      code: 'CLOSED NOW',
      tone: 'danger',
      headline: 'Closed right now — may not reopen by your trip',
      detail: `${headline}. Confirm it is open before you leave.${wind}`,
      maxSpeedMph: null,
    };
  }
  const underControls = ['R-1', 'R-2', 'R-3'].includes(currentLevel);
  const nowNote = underControls ? ` ${currentLevel} is in effect now.` : '';

  switch (plan.risk) {
    case 'unknown':
      return {
        code: 'NO FORECAST',
        tone: 'unknown',
        headline,
        detail: `Check again closer to your trip.${nowNote}`,
        maxSpeedMph: null,
      };
    case 'likely':
      return {
        code: 'SNOW LIKELY',
        tone: 'warning',
        headline,
        detail: `Expect chain controls. ${ifControls('R-2')}${wind}${nowNote}`,
        maxSpeedMph: null,
      };
    case 'possible':
      return {
        code: 'SNOW POSSIBLE',
        tone: 'caution',
        headline,
        detail: `Chain controls could go up. ${ifControls('R-1')}${wind}${nowNote}`,
        maxSpeedMph: null,
      };
    case 'none':
      return {
        code: underControls ? 'CHECK AGAIN' : 'NO SNOW DUE',
        tone: underControls || plan.gustMph ? 'caution' : 'ok',
        headline,
        detail: `Check chain controls again before you leave.${wind}${nowNote}`,
        maxSpeedMph: null,
      };
  }
}
