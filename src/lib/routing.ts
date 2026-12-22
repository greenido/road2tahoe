import { CORRIDOR_CONFIGS, ORIGIN_PRESETS } from '../data/corridors';
import { typicalTraffic } from './traffic';
import type {
  ChainControlLevel,
  Coordinates,
  CorridorConfig,
  NormalizedLaneClosure,
  OriginId,
  SignDelay,
  TravelEstimate,
  TripDirection,
} from '../types/tahoe';

/**
 * A start point given by coordinates rather than a preset: the phone's GPS
 * fix, or the spot the driver saved as home. `coords` carries either one.
 */
export function customOrigin(
  originId: OriginId,
  coords: Coordinates | null,
): { coords: Coordinates; label: string } | null {
  if (!coords) return null;
  if (originId === 'gps') return { coords, label: 'My GPS Location' };
  if (originId === 'home') return { coords, label: 'Home' };
  return null;
}

/** Preset to fall back on when a custom origin has no coordinates. */
function presetFor(originId: OriginId) {
  return ORIGIN_PRESETS.find((p) => p.id === originId) ?? ORIGIN_PRESETS[0];
}

export function formatDurationMinutes(totalMinutes: number): string {
  const safe = Math.max(1, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function haversineMiles(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMiles = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * earthRadiusMiles * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function getChainDelayMinutes(level: ChainControlLevel): {
  minutes: number;
  reason: string;
} {
  switch (level) {
    case 'R-0':
      return { minutes: 0, reason: 'Dry / clear mountain pace' };
    case 'R-1':
      return {
        minutes: 25,
        reason: '+25m R-1 checkpoint screening & 30 mph snow zone',
      };
    case 'R-2':
      return {
        minutes: 55,
        reason: '+55m R-2 chain-up queues & 25–30 mph summit crawl',
      };
    case 'R-3':
      return {
        minutes: 110,
        reason: '+1h 50m severe R-3 whiteout & mandatory chaining',
      };
    case 'CLOSED':
      return {
        minutes: 180,
        reason: 'Pass closed — indefinite hold or multi-hour detour',
      };
    case 'UNKNOWN':
      return {
        minutes: 0,
        reason: 'Chain status unavailable — delay unknown',
      };
  }
}

export function computeTravelEstimate(
  corridor: CorridorConfig,
  originId: OriginId,
  gpsCoords: Coordinates | null,
  chainLevel: ChainControlLevel,
  closures: NormalizedLaneClosure[] = [],
  tripDirection: TripDirection = 'to_tahoe',
  options: {
    /** Departure time (ms); adds typical traffic for that time. */
    departAt?: number;
    /** Delay reported on Caltrans signs for this direction. */
    signDelay?: SignDelay | null;
    /** Replaces the delay for current chain controls (a later trip's forecast). */
    roadDelay?: { minutes: number; reason: string };
  } = {},
): TravelEstimate {
  let miles: number;
  let baseMinutes: number;
  let originLabel: string;

  const custom = customOrigin(originId, gpsCoords);
  if (custom) {
    // Winding Sierra road factor ~1.32x straight-line distance, ~53 mph average highway speed
    const directMiles = haversineMiles(custom.coords, corridor.destinationCoords);
    miles = Math.max(8, Math.round(directMiles * 1.32));
    baseMinutes = Math.max(12, Math.round((miles / 53) * 60));
    originLabel = custom.label;
  } else {
    const preset = presetFor(originId);
    const base = corridor.baseRoutesByOrigin[preset.id];
    miles = base.miles;
    baseMinutes = base.baseMinutes;
    originLabel = preset.shortLabel;
  }

  const chainDelay = options.roadDelay ?? getChainDelayMinutes(chainLevel);
  const mainlineLaneWorkCount = closures.filter(
    (c) =>
      !c.isFullMainlineClosure &&
      /mainline|conventional|freeway/i.test(c.facility),
  ).length;
  const workZoneDelay = mainlineLaneWorkCount > 0 && chainLevel !== 'CLOSED' ? 10 : 0;

  // A closed pass is a hold, not a traffic jam: don't stack traffic on it.
  const traffic =
    options.departAt !== undefined && chainLevel !== 'CLOSED'
      ? typicalTraffic(options.departAt, tripDirection)
      : { factor: 1, label: null };
  const trafficMinutes = Math.round(baseMinutes * (traffic.factor - 1));
  const signDelay = chainLevel !== 'CLOSED' ? options.signDelay ?? null : null;
  const signMinutes = signDelay?.minutes ?? 0;

  const delayMinutes = chainDelay.minutes + workZoneDelay + trafficMinutes + signMinutes;
  const totalMinutes = baseMinutes + delayMinutes;
  const roadReason =
    workZoneDelay > 0 && chainDelay.minutes === 0
      ? `+${workZoneDelay}m active Caltrans lane work`
      : workZoneDelay > 0
        ? `${chainDelay.reason} (+${workZoneDelay}m lane work)`
        : chainDelay.reason;
  const delayReason = [
    roadReason,
    signMinutes > 0 ? `+${signMinutes}m reported on Caltrans signs` : null,
    trafficMinutes > 0 ? `+${formatDurationMinutes(trafficMinutes)} typical ${traffic.label}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    miles,
    baseMinutes,
    trafficMinutes,
    trafficLabel: trafficMinutes > 0 ? traffic.label : null,
    signDelay,
    delayMinutes,
    totalMinutes,
    formattedDuration: formatDurationMinutes(totalMinutes),
    delayReason,
    originLabel,
    tripDirection,
  };
}

export interface NavigationUrls {
  googleMapsUrl: string;
  appleMapsUrl: string;
  wazeUrl: string;
}

/**
 * Google / Apple / Waze links between home (or GPS) and a point in Tahoe.
 * `stops` are in to-Tahoe order and are reversed for the trip home; only
 * Google Maps accepts them.
 */
export function buildDirectionsUrls(
  tahoeCoords: Coordinates,
  stops: string[],
  originId: OriginId,
  gpsCoords: Coordinates | null,
  tripDirection: TripDirection = 'to_tahoe',
): NavigationUrls {
  const tahoeEnd = `${tahoeCoords.lat},${tahoeCoords.lon}`;
  const custom = customOrigin(originId, gpsCoords);
  const customParam = custom
    ? `${custom.coords.lat.toFixed(5)},${custom.coords.lon.toFixed(5)}`
    : '';
  const usingGps = originId === 'gps' && custom !== null;
  const savedHome = originId === 'home' && custom !== null;
  const homePreset = presetFor(originId);
  const homeQuery = savedHome ? customParam : homePreset.mapQuery;

  let start: string;
  let end: string;
  if (tripDirection === 'home') {
    // Heading home: GPS means "where I am now"; otherwise start from the Tahoe end.
    start = usingGps ? customParam : tahoeEnd;
    end = homeQuery;
  } else {
    start = custom ? customParam : homePreset.mapQuery;
    end = tahoeEnd;
  }

  const googleParams = new URLSearchParams({
    api: '1',
    origin: start,
    destination: end,
    travelmode: 'driving',
  });

  if (stops.length > 0) {
    const ordered = tripDirection === 'home' ? [...stops].reverse() : stops;
    googleParams.set('waypoints', ordered.join('|'));
  }

  const appleParams = new URLSearchParams({
    saddr: start,
    daddr: end,
    dirflg: 'd',
  });

  // Waze always starts from the phone's current location and takes one
  // destination (no stops), so it gets coordinates for the far end only.
  const wazeTarget =
    tripDirection === 'home'
      ? savedHome
        ? custom!.coords
        : homePreset.coords
      : tahoeCoords;
  const wazeParams = new URLSearchParams({
    ll: `${wazeTarget.lat},${wazeTarget.lon}`,
    navigate: 'yes',
  });

  return {
    googleMapsUrl: `https://www.google.com/maps/dir/?${googleParams.toString()}`,
    appleMapsUrl: `https://maps.apple.com/?${appleParams.toString()}`,
    wazeUrl: `https://www.waze.com/ul?${wazeParams.toString()}`,
  };
}

export function buildNavigationUrls(
  corridor: CorridorConfig,
  originId: OriginId,
  gpsCoords: Coordinates | null,
  tripDirection: TripDirection = 'to_tahoe',
): NavigationUrls {
  const stops = corridor.googleMapsWaypoints
    ? corridor.googleMapsWaypoints.replace(/\+/g, ' ').split('|')
    : [];
  return buildDirectionsUrls(
    corridor.destinationCoords,
    stops,
    originId,
    gpsCoords,
    tripDirection,
  );
}

export function getCorridorById(id: CorridorConfig['id']): CorridorConfig {
  return (
    CORRIDOR_CONFIGS.find((c) => c.id === id) ?? CORRIDOR_CONFIGS[0]
  );
}
