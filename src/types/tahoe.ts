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

/** Reader-chosen text size; scales the whole UI from the root font size. */
export type TextSize = 'normal' | 'large' | 'larger' | 'largest';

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
  | 'NO DATA'
  /** Chain controls are up, but the driver hasn't told us their car yet. */
  | 'PICK CAR'
  /** Chain levels are in, road closures are still loading. */
  | 'CHECKING'
  // Later departures: a forecast for the crossing, not current controls.
  | 'SNOW LIKELY'
  | 'SNOW POSSIBLE'
  | 'NO SNOW DUE'
  | 'CHECK AGAIN'
  | 'CLOSED NOW'
  | 'NO FORECAST';

export type VerdictTone = 'ok' | 'caution' | 'warning' | 'danger' | 'unknown';

export interface VehicleVerdict {
  code: VerdictCode;
  tone: VerdictTone;
  headline: string;
  detail: string;
  maxSpeedMph: number | null;
}

/** Starting points with known drive times to each pass. */
export type PresetOriginId =
  | 'los_altos'
  | 'san_jose'
  | 'peninsula'
  | 'san_francisco'
  | 'marin'
  | 'oakland'
  | 'walnut_creek'
  | 'sacramento'
  | 'davis';

/** 'gps' = where the phone is now; 'home' = a spot the driver saved. */
export type OriginId = PresetOriginId | 'gps' | 'home';

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface OriginPreset {
  id: PresetOriginId;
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

/** Any road whose chain level we track: a corridor or an I-80 connector. */
export type RoadId = CorridorId | SubConnectorId;

export type ResortId =
  | 'palisades'
  | 'alpine'
  | 'northstar'
  | 'sugar_bowl'
  | 'boreal'
  | 'homewood'
  | 'heavenly'
  | 'sierra'
  | 'kirkwood';

export interface ResortRoute {
  /** The pass this route crosses. */
  corridorId: CorridorId;
  via: string;
  /** Other roads past the corridor whose chain controls also apply. */
  lastMileRoads: RoadId[];
  /** From the corridor's end point to the resort lot (negative = before it). */
  extraMiles: number;
  extraMinutes: number;
  /** Google Maps stops, in the to-Tahoe order, that keep it on this route. */
  stops: string[];
  /** True when a nav app ignoring the stops could pick a worse road. */
  stopsMatter: boolean;
}

export interface Resort {
  id: ResortId;
  name: string;
  shortName: string;
  coords: Coordinates;
  baseElevationFt: number;
  conditionsUrl: string;
  primary: ResortRoute;
  alternate: ResortRoute | null;
}

export interface LastMileStatus {
  road: RoadId;
  label: string;
  level: ChainControlLevel;
}

export interface ResortRouteStatus {
  route: ResortRoute;
  corridor: CorridorStatus;
  /** Worst level along the whole route (pass + last mile). */
  chainLevel: ChainControlLevel;
  lastMile: LastMileStatus[];
  verdict: VehicleVerdict;
  /** The riskiest pass on the way, for a later departure; null when leaving now. */
  plan: TripPlan | null;
  miles: number;
  totalMinutes: number;
  formattedDuration: string;
  googleMapsUrl: string;
  appleMapsUrl: string;
  wazeUrl: string;
}

export interface ResortStatus {
  resort: Resort;
  primary: ResortRouteStatus;
  alternate: ResortRouteStatus | null;
  /** Which route we suggest right now. */
  recommended: 'primary' | 'alternate';
  /** Why the alternate is suggested, when it is. */
  recommendationReason: string | null;
}

export interface CorridorConfig {
  id: CorridorId;
  badge: string;
  name: string;
  passName: string;
  summitElevationFt: number;
  summitCoords: Coordinates;
  nwsGridForecastUrl: string;
  primaryDestinationLabel: string;
  destinationCoords: Coordinates;
  googleMapsWaypoints?: string;
  winterWarning?: string;
  snowZoneSummary: string;
  baseRoutesByOrigin: Record<
    PresetOriginId,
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
  /** When the hazard starts and ends (ISO), when NWS says. */
  onset?: string | null;
  ends?: string | null;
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

/** A delay a Caltrans overhead sign reports (traffic hold, escort, spinout…). */
export interface SignDelay {
  minutes: number;
  /** The sign text that triggered it. */
  text: string;
}

/** Snow risk for a later trip; 'unknown' = no usable forecast for that time. */
export type TripRisk = 'none' | 'possible' | 'likely' | 'unknown';

/** A later trip over one pass, judged by the forecast for the crossing. */
export interface TripPlan {
  departAt: number;
  /** Estimated time at the pass (ms). */
  crossAt: number;
  passName: string;
  risk: TripRisk;
  /** Forecast snow in the hours around the crossing. */
  snowfallIn: number | null;
  /** Strongest gust around the crossing, when high enough to matter. */
  gustMph: number | null;
  /** Leaving by then (ms) crosses ahead of the storm, when still possible. */
  leaveBy: number | null;
}

export interface TravelEstimate {
  miles: number;
  baseMinutes: number;
  /** Extra minutes from typical traffic at the departure time. */
  trafficMinutes: number;
  /** e.g. "Fri afternoon getaway traffic"; null when traffic is light. */
  trafficLabel: string | null;
  /** Delay reported on Caltrans signs for this direction, if any. */
  signDelay: SignDelay | null;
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
  /** Set for a later departure; null when leaving now. */
  plan: TripPlan | null;
  travel: TravelEstimate;
  weather: SummitWeather;
  /** Signs facing this trip's direction, or that we can't tell; most urgent first. */
  cmsSigns: NormalizedCmsSign[];
  /** Signs only the opposite direction of travel sees. */
  oppositeCmsSigns: NormalizedCmsSign[];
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
