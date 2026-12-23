import { CORRIDOR_CONFIGS } from '../data/corridors';
import { HIGH_WIND_MPH, type PassOutlook } from './outlook';
import { isPlannedTrip, planCorridorTrip, planDelay, worstPlan } from './plan';
import { pacificParts } from './traffic';
import type {
  Coordinates,
  OriginId,
  ResortRouteStatus,
  TripDirection,
  TripPlan,
} from '../types/tahoe';

/**
 * Best time to leave: the same forecast and typical traffic a hand-picked time
 * gets, tried for every hour of the day. It says nothing about chain controls
 * or closures, which nobody can know ahead.
 */

const HOUR_MS = 60 * 60 * 1000;
/** Departures people would accept (Pacific): 5 AM through 9 PM. */
const FIRST_HOUR = 5;
const LAST_HOUR = 21;
/** A smaller gain than this is within the error of the estimate. */
const WORTH_MINUTES = 15;
/** Driving this much longer is worth it to miss light snow or high wind. */
const ROUGH_WEATHER_MINUTES = 30;

export type DepartureSuggestion =
  | {
      kind: 'better';
      departAt: number;
      /** Against the time picked now; negative when the drive is longer. */
      minutesSaved: number;
      /** What it avoids, e.g. "likely snow at Donner Summit". */
      avoids: string[];
      /** What it doesn't avoid, e.g. "Light snow possible at Echo Summit". */
      caution: string | null;
    }
  | { kind: 'no_better' }
  /** Snow is likely at every hour we would suggest. */
  | { kind: 'snow_all_day' };

interface Option {
  departAt: number;
  minutes: number;
  trafficLabel: string | null;
  plan: TripPlan;
}

export interface BestDepartureInput {
  route: ResortRouteStatus;
  originId: OriginId;
  gpsCoords: Coordinates | null;
  tripDirection: TripDirection;
  /** null = leaving now. */
  departAt: number | null;
  now: number;
  outlookByPassId: Record<string, PassOutlook>;
}

const isRough = (plan: TripPlan) => plan.risk === 'possible' || plan.gustMph !== null;
const cost = (o: Option) => o.minutes + (isRough(o.plan) ? ROUGH_WEATHER_MINUTES : 0);

/** Missing likely snow beats any time saved; after that, the shorter drive. */
function isBetter(a: Option, b: Option, byMinutes: number): boolean {
  const snowA = a.plan.risk === 'likely';
  const snowB = b.plan.risk === 'likely';
  return snowA !== snowB ? snowB : cost(b) - cost(a) >= byMinutes;
}

/** Hours to try: the next 24 when leaving now, else the day that was picked. */
function hoursToTry(departAt: number | null, now: number): number[] {
  const day = (ms: number) => {
    const { month, day: d } = pacificParts(ms);
    return `${month}-${d}`;
  };
  const from = departAt === null ? now : Math.max(now, departAt - 24 * HOUR_MS);
  const to = (departAt ?? now) + 24 * HOUR_MS;
  const hours: number[] = [];
  for (let t = Math.ceil(from / HOUR_MS) * HOUR_MS; t <= to; t += HOUR_MS) {
    const { hour } = pacificParts(t);
    if (hour < FIRST_HOUR || hour > LAST_HOUR || !isPlannedTrip(t, now)) continue;
    if (departAt !== null && day(t) !== day(departAt)) continue;
    hours.push(t);
  }
  return hours;
}

export function suggestDeparture(input: BestDepartureInput): DepartureSuggestion | null {
  const { route, departAt, now } = input;
  // No forecast can say when a closed road reopens.
  if (route.chainLevel === 'CLOSED') return null;

  const roads = [route.route.corridorId, ...route.route.lastMileRoads];
  const configs = roads.flatMap((id) => CORRIDOR_CONFIGS.find((c) => c.id === id) ?? []);

  const evaluate = (at: number): Option | null => {
    const trips = configs.map((config) =>
      planCorridorTrip(config, { ...input, departAt: at }),
    );
    const plans = trips.flatMap((t) => t?.plan ?? []);
    const main = trips[0];
    // One pass without a forecast makes the whole trip a guess.
    if (!main || plans.some((p) => p.risk === 'unknown')) return null;
    const plan = worstPlan(plans);
    return {
      departAt: at,
      minutes: main.driveMinutes + route.route.extraMinutes + planDelay(plan).minutes,
      trafficLabel: main.trafficLabel,
      plan,
    };
  };

  const wantedAt = departAt ?? now;
  const wanted = evaluate(wantedAt);
  if (!wanted) return null;

  const hours = hoursToTry(departAt, now);
  const options = hours.flatMap((at) => evaluate(at) ?? []);
  // Only a full forecast supports a claim about the whole day.
  const sawEveryHour = options.length === hours.length;
  const distance = (o: Option) => Math.abs(o.departAt - wantedAt);
  const best = options.reduce<Option | null>((a, b) => {
    if (!a || isBetter(b, a, 1)) return b;
    // Equally good: stay close to the time they had in mind.
    return !isBetter(a, b, 1) && distance(b) < distance(a) ? b : a;
  }, null);

  if (!best) return null;
  if (best.plan.risk === 'likely') {
    // Every other hour has it too, so a shorter drive isn't a better time.
    return wanted.plan.risk === 'likely' && sawEveryHour ? { kind: 'snow_all_day' } : null;
  }
  if (isBetter(best, wanted, WORTH_MINUTES)) {
    return {
      kind: 'better',
      departAt: best.departAt,
      minutesSaved: wanted.minutes - best.minutes,
      avoids: whatItAvoids(wanted, best),
      caution: isRough(best.plan) ? describeRough(best.plan) : null,
    };
  }

  // "Nothing better" endorses leaving now, so today's road has to agree.
  const roadIsFine =
    departAt !== null && isPlannedTrip(departAt, now)
      ? true
      : route.chainLevel === 'R-0' &&
        route.corridor.travel.signDelay === null &&
        !['NO DATA', 'CHECKING'].includes(route.verdict.code);
  return roadIsFine && sawEveryHour ? { kind: 'no_better' } : null;
}

function describeRough({ risk, passName, gustMph }: TripPlan): string {
  return risk === 'possible'
    ? `Light snow possible at ${passName}`
    : `Gusts to ${gustMph} mph at ${passName}`;
}

function whatItAvoids(from: Option, to: Option): string[] {
  const { plan } = from;
  const avoids: string[] = [];
  if (plan.risk === 'likely') avoids.push(`likely snow at ${plan.passName}`);
  if (plan.risk === 'possible' && to.plan.risk === 'none') {
    avoids.push(`possible light snow at ${plan.passName}`);
  }
  if (plan.gustMph !== null && to.plan.gustMph === null) {
    avoids.push(`gusts over ${HIGH_WIND_MPH} mph`);
  }
  if (from.trafficLabel && from.trafficLabel !== to.trafficLabel) {
    avoids.push(from.trafficLabel);
  }
  return avoids;
}
