import { RESORTS } from '../data/resorts';
import { maxChainLevel } from './caltrans';
import {
  buildDirectionsUrls,
  formatDurationMinutes,
  getChainDelayMinutes,
} from './routing';
import { evaluateVehicleVerdict } from './verdict';
import type {
  ChainControlLevel,
  Coordinates,
  CorridorStatus,
  LastMileStatus,
  OriginId,
  Resort,
  ResortRoute,
  ResortRouteStatus,
  ResortStatus,
  RoadId,
  TripDirection,
  VehicleProfile,
  VerdictTone,
} from '../types/tahoe';

export interface ResortContext {
  corridors: CorridorStatus[];
  vehicle: VehicleProfile;
  originId: OriginId;
  gpsCoords: Coordinates | null;
  tripDirection: TripDirection;
}

const ROAD_LABELS: Record<RoadId, string> = {
  i80: 'I-80 Donner',
  us50: 'US-50 Echo Summit',
  sr88: 'SR-88 Carson Pass',
  sr89: 'SR-89 West Shore / Luther Pass',
  sr267: 'SR-267 Brockway',
  sr89_north: 'SR-89 Truckee → Tahoe City',
};

const TONE_RANK: Record<VerdictTone, number> = {
  ok: 0,
  caution: 1,
  warning: 2,
  danger: 3,
  unknown: 4,
};

/**
 * Chain level for a road driven as a last stretch. A corridor used this way may
 * be driven against its usual direction (e.g. US-50 westbound to Sierra-at-
 * Tahoe), so take the worse of both directions.
 */
function lastMileLevel(road: RoadId, corridors: CorridorStatus[]): ChainControlLevel {
  for (const c of corridors) {
    if (c.config.id === road) {
      return maxChainLevel([c.chainLevel, c.oppositeChainLevel ?? c.chainLevel]);
    }
    const sub = c.subConnectors.find((s) => s.id === road);
    if (sub) return sub.chainLevel;
  }
  return 'UNKNOWN';
}

export function evaluateResortRoute(
  resort: Resort,
  route: ResortRoute,
  ctx: ResortContext,
): ResortRouteStatus {
  const corridor = ctx.corridors.find((c) => c.config.id === route.corridorId);
  if (!corridor) {
    throw new Error(`Unknown corridor ${route.corridorId} for ${resort.id}`);
  }

  const lastMile: LastMileStatus[] = route.lastMileRoads.map((road) => ({
    road,
    label: ROAD_LABELS[road],
    level: lastMileLevel(road, ctx.corridors),
  }));
  const levels = [corridor.chainLevel, ...lastMile.map((l) => l.level)];
  // A known restriction outranks UNKNOWN in maxChainLevel, but a route with any
  // unknown stretch can't be called clear.
  const worst = maxChainLevel(levels);
  const chainLevel: ChainControlLevel =
    worst === 'R-0' && levels.includes('UNKNOWN') ? 'UNKNOWN' : worst;

  // Stale data: keep the corridor's "data is N min old" verdict.
  const verdict =
    corridor.verdict.tone === 'unknown' && corridor.chainLevel !== 'UNKNOWN'
      ? corridor.verdict
      : evaluateVehicleVerdict(chainLevel, ctx.vehicle);

  const totalMinutes = Math.max(
    15,
    corridor.travel.totalMinutes +
      route.extraMinutes +
      getChainDelayMinutes(chainLevel).minutes -
      getChainDelayMinutes(corridor.chainLevel).minutes,
  );

  return {
    route,
    corridor,
    chainLevel,
    lastMile,
    verdict,
    miles: Math.max(1, corridor.travel.miles + route.extraMiles),
    totalMinutes,
    formattedDuration: formatDurationMinutes(totalMinutes),
    ...buildDirectionsUrls(
      resort.coords,
      route.stops,
      ctx.originId,
      ctx.gpsCoords,
      ctx.tripDirection,
    ),
  };
}

export function evaluateResort(resort: Resort, ctx: ResortContext): ResortStatus {
  const primary = evaluateResortRoute(resort, resort.primary, ctx);
  const alternate = resort.alternate
    ? evaluateResortRoute(resort, resort.alternate, ctx)
    : null;

  // Suggest the alternate only when it is clearly better for this car: a
  // better verdict, not just a few minutes faster. Never suggest NO DATA.
  const altIsBetter =
    alternate !== null &&
    alternate.verdict.tone !== 'unknown' &&
    TONE_RANK[alternate.verdict.tone] < TONE_RANK[primary.verdict.tone];

  return {
    resort,
    primary,
    alternate,
    recommended: altIsBetter ? 'alternate' : 'primary',
    recommendationReason: altIsBetter
      ? `${primary.corridor.config.badge} is ${
          primary.verdict.tone === 'unknown'
            ? 'missing current data'
            : `${primary.verdict.code} for your car`
        } — ${alternate!.corridor.config.badge} is ${alternate!.verdict.code}.`
      : null,
  };
}

export function evaluateAllResorts(ctx: ResortContext): ResortStatus[] {
  return RESORTS.map((resort) => evaluateResort(resort, ctx));
}
