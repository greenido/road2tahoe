import type {
  CorridorConfig,
  OriginPreset,
  PassMetadata,
} from '../types/tahoe';

export const ORIGIN_PRESETS: OriginPreset[] = [
  {
    id: 'los_altos',
    label: 'Los Altos / South Bay',
    shortLabel: 'Los Altos',
    coords: { lat: 37.3852, lon: -122.1141 },
    mapQuery: 'Los Altos, CA',
  },
  {
    id: 'san_francisco',
    label: 'San Francisco',
    shortLabel: 'San Francisco',
    coords: { lat: 37.7749, lon: -122.4194 },
    mapQuery: 'San Francisco, CA',
  },
  {
    id: 'oakland',
    label: 'Oakland / East Bay',
    shortLabel: 'Oakland',
    coords: { lat: 37.8044, lon: -122.2712 },
    mapQuery: 'Oakland, CA',
  },
  {
    id: 'sacramento',
    label: 'Sacramento',
    shortLabel: 'Sacramento',
    coords: { lat: 38.5816, lon: -121.4944 },
    mapQuery: 'Sacramento, CA',
  },
];

export const PASS_ELEVATION_BENCHMARKS: PassMetadata[] = [
  {
    id: 'donner',
    name: 'Donner Summit',
    highway: 'I-80',
    corridorId: 'i80',
    elevationFt: 7259,
    coords: { lat: 39.3399, lon: -120.344 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/87,94/forecast',
  },
  {
    id: 'brockway',
    name: 'Brockway Summit',
    highway: 'SR-267',
    corridorId: 'i80',
    elevationFt: 7199,
    coords: { lat: 39.2618, lon: -120.0716 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/REV/34,96/forecast',
  },
  {
    id: 'echo',
    name: 'Echo Summit',
    highway: 'US-50',
    corridorId: 'us50',
    elevationFt: 7382,
    coords: { lat: 38.813, lon: -120.03 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/94,69/forecast',
  },
  {
    id: 'carson',
    name: 'Carson Pass',
    highway: 'SR-88',
    corridorId: 'sr88',
    elevationFt: 8574,
    coords: { lat: 38.694, lon: -119.988 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/94,63/forecast',
  },
  {
    id: 'emerald_bay',
    name: 'Emerald Bay',
    highway: 'SR-89',
    corridorId: 'sr89',
    elevationFt: 6800,
    coords: { lat: 38.9542, lon: -120.1102 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/REV/30,83/forecast',
  },
];

export const CORRIDOR_CONFIGS: CorridorConfig[] = [
  {
    id: 'i80',
    badge: 'I-80',
    name: 'I-80 Donner Pass',
    passName: 'Donner Summit',
    summitElevationFt: 7259,
    summitCoords: { lat: 39.3399, lon: -120.344 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/87,94/forecast',
    primaryDestinationLabel: 'Truckee / Northstar via I-80 E',
    destinationCoords: { lat: 39.328, lon: -120.1833 },
    snowZoneSummary: 'Colfax → Gold Run → Nyack → Kingvale → Donner Summit → Truckee',
    baseRoutesByOrigin: {
      los_altos: { miles: 222, baseMinutes: 225 },
      san_francisco: { miles: 192, baseMinutes: 195 },
      oakland: { miles: 184, baseMinutes: 182 },
      sacramento: { miles: 102, baseMinutes: 100 },
    },
    polyline: [
      [38.5816, -121.4944],
      [38.7521, -121.288],
      [38.8966, -121.0769],
      [39.1007, -120.9533],
      [39.1818, -120.8266],
      [39.286, -120.6653],
      [39.3168, -120.427],
      [39.3399, -120.344],
      [39.322, -120.262],
      [39.328, -120.1833],
    ],
  },
  {
    id: 'us50',
    badge: 'US-50',
    name: 'US-50 Echo Summit',
    passName: 'Echo Summit',
    summitElevationFt: 7382,
    summitCoords: { lat: 38.813, lon: -120.03 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/94,69/forecast',
    primaryDestinationLabel: 'South Lake Tahoe / Heavenly via US-50 E',
    destinationCoords: { lat: 38.9399, lon: -119.9772 },
    snowZoneSummary: 'Placerville → Riverton / Kyburz → Twin Bridges → Echo Summit → Meyers',
    baseRoutesByOrigin: {
      los_altos: { miles: 215, baseMinutes: 228 },
      san_francisco: { miles: 188, baseMinutes: 202 },
      oakland: { miles: 180, baseMinutes: 190 },
      sacramento: { miles: 104, baseMinutes: 112 },
    },
    polyline: [
      [38.5816, -121.4944],
      [38.6612, -121.126],
      [38.7296, -120.7985],
      [38.7697, -120.588],
      [38.7711, -120.4454],
      [38.7745, -120.296],
      [38.8103, -120.1235],
      [38.813, -120.03],
      [38.856, -120.013],
      [38.9399, -119.9772],
    ],
  },
  {
    id: 'sr88',
    badge: 'SR-88',
    name: 'SR-88 Carson Pass / Spur',
    passName: 'Carson Pass / Spur',
    summitElevationFt: 8574,
    summitCoords: { lat: 38.694, lon: -119.988 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/STO/94,63/forecast',
    primaryDestinationLabel: 'Kirkwood via SR-88 E (Jackson / Pine Grove)',
    destinationCoords: { lat: 38.6848, lon: -120.0652 },
    googleMapsWaypoints: 'Jackson,CA|Pine+Grove,CA',
    winterWarning:
      'WINTER GPS TRAP: Never take Mormon Emigrant Trail (Iron Mountain Rd / FR-5N01) between Pollock Pines and SR-88 — it is unplowed and gated closed all winter. Stay on SR-88 through Jackson & Pine Grove.',
    snowZoneSummary: 'Jackson → Pine Grove → Peddler Hill → Silver Lake → Carson Spur → Carson Pass',
    baseRoutesByOrigin: {
      los_altos: { miles: 196, baseMinutes: 215 },
      san_francisco: { miles: 182, baseMinutes: 205 },
      oakland: { miles: 170, baseMinutes: 192 },
      sacramento: { miles: 92, baseMinutes: 110 },
    },
    polyline: [
      [38.128, -121.272],
      [38.3488, -120.7741],
      [38.4121, -120.6588],
      [38.504, -120.453],
      [38.591, -120.258],
      [38.659, -120.12],
      [38.698, -120.088],
      [38.6848, -120.0652],
      [38.694, -119.988],
    ],
  },
  {
    id: 'sr89',
    badge: 'SR-89',
    name: 'SR-89 Emerald Bay / West Shore',
    passName: 'Emerald Bay / Luther Pass',
    summitElevationFt: 6800,
    summitCoords: { lat: 38.9542, lon: -120.1102 },
    nwsGridForecastUrl: 'https://api.weather.gov/gridpoints/REV/30,83/forecast',
    primaryDestinationLabel: 'Tahoe City / Emerald Bay via SR-89',
    destinationCoords: { lat: 39.1677, lon: -120.1452 },
    winterWarning:
      'Avalanche Chute Notice: SR-89 around Emerald Bay (Bliss State Park to Bayview) closes frequently during and after Sierra snowstorms. Use SR-28 + US-50 East Shore if closed.',
    snowZoneSummary: 'Truckee → Olympic Valley → Tahoe City → Tahoma → Emerald Bay → Meyers / Luther Pass',
    baseRoutesByOrigin: {
      los_altos: { miles: 230, baseMinutes: 242 },
      san_francisco: { miles: 200, baseMinutes: 212 },
      oakland: { miles: 192, baseMinutes: 198 },
      sacramento: { miles: 114, baseMinutes: 118 },
    },
    polyline: [
      [39.328, -120.1833],
      [39.1969, -120.1965],
      [39.1677, -120.1452],
      [39.0674, -120.1325],
      [38.9955, -120.103],
      [38.9542, -120.1102],
      [38.918, -120.044],
      [38.856, -120.013],
      [38.7879, -119.9397],
    ],
  },
];

export const SR267_POLYLINE: [number, number][] = [
  [39.328, -120.155],
  [39.286, -120.121],
  [39.2618, -120.0716],
  [39.2378, -120.0243],
];

export interface GearChecklistItem {
  id: string;
  label: string;
  category: 'Traction' | 'Safety' | 'Visibility' | 'Provisions';
  essential: boolean;
}

export const WINTER_GEAR_CHECKLIST: GearChecklistItem[] = [
  {
    id: 'chains_fit_tested',
    label: 'SAE Class S cables or tire chains (test-fitted on dry pavement)',
    category: 'Traction',
    essential: true,
  },
  {
    id: 'waterproof_gloves_mat',
    label: 'Waterproof insulated gloves + kneeling tarp/pad for chain install',
    category: 'Traction',
    essential: true,
  },
  {
    id: 'headlamp_flashlight',
    label: 'Headlamp + spare batteries (hands-free chain install at night)',
    category: 'Safety',
    essential: true,
  },
  {
    id: 'ice_scraper_brush',
    label: 'Long-reach snow brush & ice scraper (clear roof snow before driving)',
    category: 'Visibility',
    essential: true,
  },
  {
    id: 'washer_fluid_0f',
    label: '0°F de-icer windshield washer fluid (standard Bay Area fluid freezes!)',
    category: 'Visibility',
    essential: true,
  },
  {
    id: 'compact_shovel',
    label: 'Collapsible metal snow shovel (for snow berms & clearing exhaust pipe)',
    category: 'Safety',
    essential: true,
  },
  {
    id: 'full_tank_ev_buffer',
    label: 'Full tank of gas / 80%+ EV charge at Auburn, Placerville, or Jackson',
    category: 'Provisions',
    essential: true,
  },
  {
    id: 'water_food_blankets',
    label: 'Drinking water, high-calorie snacks & thermal blankets for 4+ hr holds',
    category: 'Provisions',
    essential: true,
  },
  {
    id: 'offline_maps_battery',
    label: 'Charged phone power bank + 12V cable + downloaded offline Tahoe maps',
    category: 'Safety',
    essential: false,
  },
  {
    id: 'tow_strap_traction_boards',
    label: 'Recovery traction boards or kitty litter + high-vis vest',
    category: 'Traction',
    essential: false,
  },
];
