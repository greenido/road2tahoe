import { CORRIDOR_CONFIGS } from '../data/corridors';
import {
  maxChainLevel,
  pickSummitCamera,
  type CaltransFeedKey,
} from './caltrans';
import { mainPassFor, type PassOutlook } from './outlook';
import { minutesToSummit, planDelay, plannedVerdict, planTrip } from './plan';
import { buildNavigationUrls, computeTravelEstimate } from './routing';
import { getSimulatedWorldState } from './simulator';
import { sortByUrgency } from './signUrgency';
import { signDelayFor } from './traffic';
import { CHECKING_CLOSURES_VERDICT, evaluateVehicleVerdict, staleVerdict } from './verdict';
import type {
  ChainControlLevel,
  Coordinates,
  CorridorId,
  CorridorStatus,
  NormalizedCamera,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  OriginId,
  SierraAlert,
  SimulatorMode,
  SubConnectorId,
  SubConnectorStatus,
  SummitWeather,
  TripDirection,
  VehicleProfile,
} from '../types/tahoe';

/** Live data older than this stops producing GO / INSTALL verdicts. */
export const STALE_AFTER_MINUTES = 20;

/** The chain-control feed each road's status comes from. */
const CHAIN_FEED_FOR: Record<CorridorId | SubConnectorId, CaltransFeedKey> = {
  i80: 'ccD03',
  us50: 'ccD03',
  sr89: 'ccD03',
  sr267: 'ccD03',
  sr89_north: 'ccD03',
  sr88: 'ccD10',
};

/**
 * Caltrans checkpoint direction for each trip direction. SR-89 West Shore is
 * driven both ways to reach Tahoe, so it stays non-directional (worst of both).
 */
const CHECKPOINT_DIRECTION: Record<
  CorridorId | SubConnectorId,
  Record<TripDirection, string> | null
> = {
  i80: { to_tahoe: 'East', home: 'West' },
  us50: { to_tahoe: 'East', home: 'West' },
  sr88: { to_tahoe: 'East', home: 'West' },
  sr267: { to_tahoe: 'South', home: 'North' },
  sr89_north: { to_tahoe: 'South', home: 'North' },
  sr89: null,
};

/** The road a sign stands on; its direction only makes sense on that road. */
const SIGN_ROAD: Record<string, CorridorId | SubConnectorId> = {
  'I-80': 'i80',
  'US-50': 'us50',
  'SR-88': 'sr88',
  'SR-267': 'sr267',
};

/**
 * Splits signs into the ones this trip drives towards and the ones only
 * opposite traffic sees. A sign we can't place (no direction, SR-89, or a
 * direction that isn't one of its road's two) is kept. Both lists put the most
 * urgent message first; on a tie, signs sure to face this trip lead.
 */
export function splitSignsByDirection(
  signs: NormalizedCmsSign[],
  tripDirection: TripDirection,
): { yours: NormalizedCmsSign[]; opposite: NormalizedCmsSign[] } {
  const facing: NormalizedCmsSign[] = [];
  const unsure: NormalizedCmsSign[] = [];
  const opposite: NormalizedCmsSign[] = [];
  for (const sign of signs) {
    const road = SIGN_ROAD[sign.route];
    const dirs = road ? CHECKPOINT_DIRECTION[road] : null;
    const is = (wanted: string | undefined) =>
      wanted?.toLowerCase() === sign.direction.toLowerCase();
    if (is(dirs?.[tripDirection])) facing.push(sign);
    else if (is(dirs?.[tripDirection === 'home' ? 'to_tahoe' : 'home'])) opposite.push(sign);
    else unsure.push(sign);
  }
  return { yours: sortByUrgency([...facing, ...unsure]), opposite: sortByUrgency(opposite) };
}

interface RoadLevel {
  level: ChainControlLevel;
  oppositeLevel: ChainControlLevel | null;
  /** Checkpoints that apply to the chosen direction of travel. */
  checkpoints: NormalizedChainCheckpoint[];
  reason: 'ok' | 'feed_failed' | 'no_checkpoints' | 'closed';
}

export function resolveRoadLevel(
  road: CorridorId | SubConnectorId,
  allCheckpoints: NormalizedChainCheckpoint[],
  tripDirection: TripDirection,
  failedFeeds: CaltransFeedKey[],
  hasFullClosure: boolean,
): RoadLevel {
  const dirs = CHECKPOINT_DIRECTION[road];
  const matches = (cp: NormalizedChainCheckpoint, wanted: string) =>
    !cp.direction || cp.direction.toLowerCase() === wanted.toLowerCase();

  let checkpoints = dirs
    ? allCheckpoints.filter((cp) => matches(cp, dirs[tripDirection]))
    : allCheckpoints;
  // If Caltrans stops tagging directions, fall back to the worst of both ways.
  if (checkpoints.length === 0) checkpoints = allCheckpoints;

  const oppositeCheckpoints = dirs
    ? allCheckpoints.filter((cp) =>
        matches(cp, dirs[tripDirection === 'home' ? 'to_tahoe' : 'home']),
      )
    : [];

  if (hasFullClosure) {
    return {
      level: 'CLOSED',
      oppositeLevel: null,
      checkpoints,
      reason: 'closed',
    };
  }

  if (failedFeeds.includes(CHAIN_FEED_FOR[road])) {
    return {
      level: 'UNKNOWN',
      oppositeLevel: dirs ? 'UNKNOWN' : null,
      checkpoints: [],
      reason: 'feed_failed',
    };
  }

  if (allCheckpoints.length === 0) {
    return {
      level: 'UNKNOWN',
      oppositeLevel: dirs ? 'UNKNOWN' : null,
      checkpoints: [],
      reason: 'no_checkpoints',
    };
  }

  return {
    level: maxChainLevel(checkpoints.map((cp) => cp.level)),
    oppositeLevel:
      oppositeCheckpoints.length > 0
        ? maxChainLevel(oppositeCheckpoints.map((cp) => cp.level))
        : null,
    checkpoints,
    reason: 'ok',
  };
}

const CORRIDOR_TO_PASS_ID: Record<CorridorId, string> = {
  i80: 'donner',
  us50: 'echo',
  sr88: 'carson',
  sr89: 'emerald_bay',
};

function makeFallbackWeather(passId: string): SummitWeather {
  return {
    passId,
    tempF: null,
    windSpeed: '--',
    windDirection: '',
    shortForecast: 'Loading summit forecast...',
    detailedForecast: '',
    precipChance: null,
    periods: [],
    source: 'unavailable',
  };
}

export interface SynthesizeInput {
  simulatorMode: SimulatorMode;
  originId: OriginId;
  gpsCoords: Coordinates | null;
  vehicle: VehicleProfile | null;
  chainCheckpoints: NormalizedChainCheckpoint[];
  cameras: NormalizedCamera[];
  cmsSigns: NormalizedCmsSign[];
  closures: NormalizedLaneClosure[];
  weatherByPassId: Record<string, SummitWeather>;
  alerts: SierraAlert[];
  tripDirection?: TripDirection;
  /** Caltrans feeds that failed on the last sync. */
  failedFeeds?: CaltransFeedKey[];
  /** The closure list is still loading, so nothing can be called clear yet. */
  closuresPending?: boolean;
  /** Minutes since the live data was last known current; null if unknown. */
  dataAgeMinutes?: number | null;
  /** Departure time (ms) for typical-traffic estimates; omit for free flow. */
  departAt?: number;
  /**
   * Set when the trip starts later: judge it by the snow forecast at the
   * crossing instead of current controls and signs. Ignored by the simulator.
   */
  planned?: {
    departAt: number;
    now: number;
    outlookByPassId: Record<string, PassOutlook>;
  } | null;
}

export interface SynthesizedDashboard {
  corridors: CorridorStatus[];
  alerts: SierraAlert[];
  passLevelsByPassId: Record<string, ChainControlLevel>;
  passWeatherByPassId: Record<string, SummitWeather>;
}

export function synthesizeDashboard(
  input: SynthesizeInput,
): SynthesizedDashboard {
  const sim =
    input.simulatorMode === 'live'
      ? null
      : getSimulatedWorldState(input.simulatorMode);

  const effectiveWeatherByPassId: Record<string, SummitWeather> = sim
    ? sim.weatherByPassId
    : input.weatherByPassId;

  const effectiveAlerts = sim ? sim.alerts : input.alerts;
  const tripDirection = input.tripDirection ?? 'to_tahoe';
  const failedFeeds = input.failedFeeds ?? [];
  const ageMinutes = input.dataAgeMinutes ?? null;
  const isStale = !sim && ageMinutes !== null && ageMinutes >= STALE_AFTER_MINUTES;

  // Compute SR-267 & SR-89 North sub-connector chain levels for I-80 card
  const sr267Level: ChainControlLevel = sim
    ? sim.subConnectorLevels.sr267
    : resolveRoadLevel(
        'sr267',
        input.chainCheckpoints.filter((cp) => cp.subConnectorId === 'sr267'),
        tripDirection,
        failedFeeds,
        input.closures.some(
          (c) => c.route === 'SR-267' && c.isFullMainlineClosure,
        ),
      ).level;

  const sr89NorthLevel: ChainControlLevel = sim
    ? sim.subConnectorLevels.sr89_north
    : resolveRoadLevel(
        'sr89_north',
        input.chainCheckpoints.filter((cp) => cp.subConnectorId === 'sr89_north'),
        tripDirection,
        failedFeeds,
        input.closures.some(
          (c) =>
            c.route === 'SR-89' && c.corridorId === 'i80' && c.isFullMainlineClosure,
        ),
      ).level;

  const passLevelsByPassId: Record<string, ChainControlLevel> = {
    brockway: sr267Level,
  };

  const corridors: CorridorStatus[] = CORRIDOR_CONFIGS.map((config) => {
    const mainlineCheckpoints = input.chainCheckpoints.filter(
      (cp) => cp.corridorId === config.id && !cp.subConnectorId,
    );
    const corridorClosures = input.closures.filter(
      (cl) => cl.corridorId === config.id,
    );
    const hasMainlineFullClosure = corridorClosures.some(
      (cl) => cl.isFullMainlineClosure,
    );

    const road = resolveRoadLevel(
      config.id,
      mainlineCheckpoints,
      tripDirection,
      failedFeeds,
      hasMainlineFullClosure,
    );
    const activeCheckpoints = road.checkpoints.filter(
      (cp) => cp.level !== 'R-0',
    );

    const chainLevel: ChainControlLevel = sim
      ? sim.corridorLevels[config.id]
      : road.level;
    const oppositeChainLevel = sim ? null : road.oppositeLevel;

    const passId = CORRIDOR_TO_PASS_ID[config.id];
    passLevelsByPassId[passId] = chainLevel;

    let statusSummary: string;
    if (sim) {
      statusSummary = sim.corridorSummaries[config.id];
    } else if (road.reason === 'feed_failed') {
      statusSummary =
        'Chain status unavailable — the Caltrans chain-control feed did not load';
    } else if (road.reason === 'no_checkpoints') {
      statusSummary =
        'Chain status unavailable — Caltrans reported no checkpoints for this road';
    } else if (chainLevel === 'CLOSED') {
      const closedSegment = corridorClosures.find((c) => c.isFullMainlineClosure);
      statusSummary = closedSegment
        ? `Mainline closed from ${closedSegment.beginLocation} to ${closedSegment.endLocation}`
        : activeCheckpoints[0]?.description ?? 'Highway closed by Caltrans';
    } else if (activeCheckpoints.length > 0) {
      const names = [
        ...new Set(activeCheckpoints.slice(0, 3).map((c) => c.locationName)),
      ].join(', ');
      statusSummary = `${chainLevel} active at ${names} (${activeCheckpoints.length} checkpoint${activeCheckpoints.length === 1 ? '' : 's'})`;
    } else {
      statusSummary = `Open pavement — no Caltrans chain controls (${road.checkpoints.length} checkpoints clear)`;
    }

    const pass = mainPassFor(config.id);
    const plan =
      !sim && input.planned && pass
        ? planTrip({
            outlook: input.planned.outlookByPassId[pass.id],
            pass,
            now: input.planned.now,
            departAt: input.planned.departAt,
            minutesToPass: minutesToSummit(
              tripDirection,
              computeTravelEstimate(
                config,
                input.originId,
                input.gpsCoords,
                'R-0',
                [],
                tripDirection,
                { departAt: input.planned.departAt },
              ),
            ),
          })
        : null;

    const carVerdict = evaluateVehicleVerdict(chainLevel, input.vehicle);
    const verdict = plan
      ? plannedVerdict(plan, chainLevel, input.vehicle)
      : isStale && ageMinutes !== null
        ? staleVerdict(chainLevel, ageMinutes)
        : !sim && input.closuresPending && carVerdict.tone === 'ok'
          ? CHECKING_CLOSURES_VERDICT
          : carVerdict;
    const corridorCms = sim
      ? [
          ...sim.cmsSigns.filter((s) => s.corridorId === config.id),
          ...input.cmsSigns.filter((s) => s.corridorId === config.id).slice(0, 1),
        ]
      : input.cmsSigns.filter((s) => s.corridorId === config.id);
    const signs = splitSignsByDirection(corridorCms, tripDirection);
    // Old signs are no evidence of a hold now, nor today's of one later.
    const signDelay = isStale || plan
      ? null
      : signDelayFor(
          corridorCms,
          CHECKPOINT_DIRECTION[config.id]?.[tripDirection] ?? null,
        );

    const travel = computeTravelEstimate(
      config,
      input.originId,
      input.gpsCoords,
      plan ? 'R-0' : chainLevel,
      plan ? [] : corridorClosures,
      tripDirection,
      {
        departAt: plan ? plan.departAt : input.departAt,
        signDelay,
        roadDelay: plan ? planDelay(plan) : undefined,
      },
    );
    const weather =
      effectiveWeatherByPassId[passId] ?? makeFallbackWeather(passId);

    const corridorCameras = input.cameras.filter(
      (cam) =>
        cam.corridorId === config.id ||
        (config.id === 'sr89' && /hwy 50 at hwy 89/i.test(cam.name)),
    );
    const summitCamera = pickSummitCamera(config.id, input.cameras);
    const { googleMapsUrl, appleMapsUrl, wazeUrl } = buildNavigationUrls(
      config,
      input.originId,
      input.gpsCoords,
      tripDirection,
    );

    const subConnectors: SubConnectorStatus[] =
      config.id === 'i80'
        ? [
            {
              id: 'sr267',
              badge: 'SR-267',
              name: 'Brockway Summit',
              elevationFt: 7199,
              resorts: 'Northstar / Kings Beach',
              chainLevel: sr267Level,
              summary:
                sr267Level === 'R-0'
                  ? 'Clear Truckee → Northstar → Kings Beach'
                  : sr267Level === 'UNKNOWN'
                    ? 'Brockway Summit status unavailable'
                    : `${sr267Level} over Brockway Summit`,
              weather: effectiveWeatherByPassId.brockway,
            },
            {
              id: 'sr89_north',
              badge: 'SR-89 N',
              name: 'Truckee → Tahoe City',
              elevationFt: 6246,
              resorts: 'Palisades Tahoe / Alpine Meadows',
              chainLevel: sr89NorthLevel,
              summary:
                sr89NorthLevel === 'R-0'
                  ? 'Clear Truckee → Olympic Valley → Tahoe City'
                  : sr89NorthLevel === 'UNKNOWN'
                    ? 'Truckee River Canyon status unavailable'
                    : `${sr89NorthLevel} along Truckee River Canyon`,
            },
          ]
        : [];

    return {
      config,
      chainLevel,
      oppositeChainLevel,
      statusSummary,
      activeCheckpoints,
      verdict,
      plan,
      travel,
      weather,
      cmsSigns: signs.yours,
      oppositeCmsSigns: signs.opposite,
      closures: corridorClosures,
      cameras: corridorCameras,
      summitCamera,
      subConnectors,
      googleMapsUrl,
      appleMapsUrl,
      wazeUrl,
    };
  });

  return {
    corridors,
    alerts: effectiveAlerts,
    passLevelsByPassId,
    passWeatherByPassId: effectiveWeatherByPassId,
  };
}
