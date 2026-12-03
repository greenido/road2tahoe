/**
 * 'UNKNOWN' means we could not determine the chain status (feed failed, no
 * checkpoints reported, or an unrecognized Caltrans status code). It must never
 * be rendered as "clear".
 */
export type ChainControlLevel =
  | 'R-0'
  | 'R-1'
  | 'R-2'
  | 'R-3'
  | 'CLOSED'
  | 'UNKNOWN';

/** Which way the user is driving: Bay Area → Tahoe, or Tahoe → home. */
export type TripDirection = 'to_tahoe' | 'home';

export type VehicleDrivetrain = '2wd' | '2wd_snow' | 'awd' | 'awd_snow';

export interface VehicleProfile {
  drivetrain: VehicleDrivetrain;
  carryingChains: boolean;
}

export type VerdictCode =
  | 'GO'
  | 'CARRY CHAINS'
  | 'INSTALL CHAINS'
  | 'TURN BACK'
  | 'ROAD CLOSED'
  | 'NO DATA';

export type VerdictTone = 'ok' | 'caution' | 'warning' | 'danger' | 'unknown';

export interface VehicleVerdict {
  code: VerdictCode;
  tone: VerdictTone;
  headline: string;
  detail: string;
  maxSpeedMph: number | null;
}

export type OriginId =
  | 'los_altos'
  | 'san_francisco'
  | 'oakland'
  | 'sacramento'
  | 'gps';

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface OriginPreset {
  id: Exclude<OriginId, 'gps'>;
  label: string;
  shortLabel: string;
  coords: Coordinates;
  mapQuery: string;
}

export type CorridorId = 'i80' | 'us50' | 'sr88' | 'sr89';

export type SubConnectorId = 'sr267' | 'sr89_north';

export type CameraCorridorFilter = 'all' | 'i80' | 'sr267' | 'us50' | 'sr88' | 'sr89';

export type SimulatorMode =
  | 'live'
  | 'r1_light_snow'
  | 'r2_sierra_storm'
  | 'r3_pass_closures';

export type ActiveTab = 'routes' | 'cams' | 'map' | 'prep';

export interface PassMetadata {
  id: string;
  name: string;
  highway: string;
  corridorId: CorridorId;
  elevationFt: number;
  coords: Coordinates;
  nwsGridForecastUrl: string;
}

export interface ResortPin {
  name: string;
  corridorId: CorridorId;
  highwayAccess: string;
  baseElevationFt: number;
  coords: Coordinates;
}

export interface CorridorConfig {
  id: CorridorId;
  badge: string;
  name: string;
  passName: string;
  summitElevationFt: number;
  summitCoords: Coordinates;
  nwsGridForecastUrl: string;
  resorts: string[];
  primaryDestinationLabel: string;
  destinationCoords: Coordinates;
  googleMapsWaypoints?: string;
  winterWarning?: string;
  snowZoneSummary: string;
  baseRoutesByOrigin: Record<
    Exclude<OriginId, 'gps'>,
    { miles: number; baseMinutes: number }
  >;
  polyline: [number, number][];
}

export interface NormalizedChainCheckpoint {
  id: string;
  route: string;
  corridorId: CorridorId;
  subConnectorId?: SubConnectorId;
  locationName: string;
  nearbyPlace: string;
  county: string;
  direction: string;
  elevationFt: number;
  milepost: number;
  latitude: number;
  longitude: number;
  level: ChainControlLevel;
  description: string;
  updatedAt: string;
  /** When this checkpoint's current status took effect (ISO string), or null. */
  statusSince: string | null;
}

export interface NormalizedCamera {
  id: string;
  route: string;
  corridorId: CorridorId;
  filterGroup: Exclude<CameraCorridorFilter, 'all'>;
  name: string;
  nearbyPlace: string;
  county: string;
  elevationFt: number;
  milepost: number;
  latitude: number;
  longitude: number;
  imageUrl: string;
  previousImageUrl?: string;
  streamUrl?: string;
  updateFrequencyMinutes: number;
}

export interface NormalizedCmsSign {
  id: string;
  route: string;
  corridorId: CorridorId;
  locationName: string;
  nearbyPlace: string;
  direction: string;
  elevationFt: number;
  phase1Lines: string[];
  phase2Lines: string[];
  updatedAt: string;
}

export interface NormalizedLaneClosure {
  id: string;
  route: string;
  corridorId: CorridorId;
  beginLocation: string;
  endLocation: string;
  direction: string;
  typeOfClosure: string;
  typeOfWork: string;
  facility: string;
  lanesClosed: string;
  estimatedDelay: string;
  isFullMainlineClosure: boolean;
}

export interface ForecastPeriodSummary {
  name: string;
  temperatureF: number;
  windSpeed: string;
  windDirection: string;
  shortForecast: string;
  precipChance: number | null;
  isDaytime: boolean;
}

export interface SummitWeather {
  passId: string;
  tempF: number | null;
  windSpeed: string;
  windDirection: string;
  shortForecast: string;
  detailedForecast: string;
  precipChance: number | null;
  periods: ForecastPeriodSummary[];
  source: 'live' | 'simulated' | 'unavailable';
}

export interface SierraAlert {
  id: string;
  event: string;
  severity: string;
  headline: string;
  areaDesc: string;
  expires: string | null;
  instruction: string;
}

export interface SubConnectorStatus {
  id: SubConnectorId;
  badge: string;
  name: string;
  elevationFt: number;
  resorts: string;
  chainLevel: ChainControlLevel;
  summary: string;
  weather?: SummitWeather;
}

export interface TravelEstimate {
  miles: number;
  baseMinutes: number;
  delayMinutes: number;
  totalMinutes: number;
  formattedDuration: string;
  delayReason: string;
  originLabel: string;
  tripDirection: TripDirection;
}

export interface CorridorStatus {
  config: CorridorConfig;
  chainLevel: ChainControlLevel;
  /** Chain level for the opposite direction of travel, when the corridor is directional. */
  oppositeChainLevel: ChainControlLevel | null;
  statusSummary: string;
  activeCheckpoints: NormalizedChainCheckpoint[];
  verdict: VehicleVerdict;
  travel: TravelEstimate;
  weather: SummitWeather;
  cmsSigns: NormalizedCmsSign[];
  closures: NormalizedLaneClosure[];
  cameras: NormalizedCamera[];
  summitCamera: NormalizedCamera | null;
  subConnectors: SubConnectorStatus[];
  googleMapsUrl: string;
  appleMapsUrl: string;
  wazeUrl: string;
}

/** Overall health of the live data shown to the user. */
export type FeedHealthStatus = 'loading' | 'live' | 'partial' | 'stale' | 'offline';

export interface FeedHealth {
  status: FeedHealthStatus;
  /** Minutes since the data was last known to be current, or null before the first sync. */
  ageMinutes: number | null;
  /** Human-readable list of feeds that failed on the last sync. */
  failedFeeds: string[];
}
