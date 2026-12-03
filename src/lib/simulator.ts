import type {
  ChainControlLevel,
  CorridorId,
  NormalizedCmsSign,
  SierraAlert,
  SimulatorMode,
  SubConnectorId,
  SummitWeather,
} from '../types/tahoe';

export interface SimulatorScenarioMeta {
  id: SimulatorMode;
  label: string;
  shortBadge: string;
  summary: string;
}

export const SIMULATOR_SCENARIOS: SimulatorScenarioMeta[] = [
  {
    id: 'live',
    label: 'Live Caltrans + NOAA/NWS',
    shortBadge: 'LIVE',
    summary:
      'Real-time Caltrans CWWP2 chain controls, cameras, CMS signs, and NOAA summit weather.',
  },
  {
    id: 'r1_light_snow',
    label: 'Simulator: R-1 Light Sierra Snow',
    shortBadge: 'SIM: R-1',
    summary:
      'Early storm onset (~6,000 ft snow level): R-1 on Donner, Echo & Emerald Bay; R-2 on high-elevation Carson Pass (8,574 ft).',
  },
  {
    id: 'r2_sierra_storm',
    label: 'Simulator: R-2 Major Sierra Storm',
    shortBadge: 'SIM: R-2',
    summary:
      'Classic Tahoe powder day: R-2 across I-80, SR-267, US-50 & SR-88; SR-89 Emerald Bay closed for avalanche control.',
  },
  {
    id: 'r3_pass_closures',
    label: 'Simulator: R-3 Blizzard & Pass Closures',
    shortBadge: 'SIM: R-3 / CLOSED',
    summary:
      'Extreme whiteout blizzard: I-80 Donner & SR-89 CLOSED; US-50 & SR-88 under mandatory R-3 (all vehicles must chain up).',
  },
];

export interface SimulatedWorldState {
  corridorLevels: Record<CorridorId, ChainControlLevel>;
  subConnectorLevels: Record<SubConnectorId, ChainControlLevel>;
  corridorSummaries: Record<CorridorId, string>;
  weatherByPassId: Record<string, SummitWeather>;
  cmsSigns: NormalizedCmsSign[];
  alerts: SierraAlert[];
}

function makeSimWeather(
  passId: string,
  tempF: number,
  windSpeed: string,
  windDirection: string,
  shortForecast: string,
  precipChance: number,
): SummitWeather {
  return {
    passId,
    tempF,
    windSpeed,
    windDirection,
    shortForecast,
    detailedForecast: `[SIMULATED] ${shortForecast}. Summit temperature near ${tempF}°F with winds ${windSpeed} ${windDirection}.`,
    precipChance,
    periods: [
      {
        name: 'Simulated Now',
        temperatureF: tempF,
        windSpeed,
        windDirection,
        shortForecast,
        precipChance,
        isDaytime: true,
      },
      {
        name: 'Next 6 Hours',
        temperatureF: tempF - 4,
        windSpeed,
        windDirection,
        shortForecast,
        precipChance,
        isDaytime: false,
      },
    ],
    source: 'simulated',
  };
}

export function getSimulatedWorldState(
  mode: Exclude<SimulatorMode, 'live'>,
): SimulatedWorldState {
  if (mode === 'r1_light_snow') {
    return {
      corridorLevels: {
        i80: 'R-1',
        us50: 'R-1',
        sr88: 'R-2',
        sr89: 'R-1',
      },
      subConnectorLevels: {
        sr267: 'R-1',
        sr89_north: 'R-1',
      },
      corridorSummaries: {
        i80: 'Simulated R-1 from Kingvale to Donner Lake (snow tires or AWD exempt if carrying chains)',
        us50: 'Simulated R-1 from Twin Bridges over Echo Summit to Meyers',
        sr88: 'Simulated R-2 from Cooks Station over Carson Spur & Carson Pass (8,574 ft)',
        sr89: 'Simulated R-1 around Emerald Bay & Luther Pass; watch slick shaded curves',
      },
      weatherByPassId: {
        donner: makeSimWeather('donner', 30, '18 mph', 'SW', 'Light Snow (2–4 in)', 80),
        brockway: makeSimWeather('brockway', 31, '15 mph', 'SW', 'Light Snow', 75),
        echo: makeSimWeather('echo', 31, '16 mph', 'SW', 'Light Snow Showers', 80),
        carson: makeSimWeather('carson', 25, '26 mph', 'SW', 'Moderate Snow (4–8 in)', 90),
        emerald_bay: makeSimWeather('emerald_bay', 32, '12 mph', 'SW', 'Wet Snow', 75),
      },
      cmsSigns: [
        {
          id: 'sim-cms-80-1',
          route: 'I-80',
          corridorId: 'i80',
          locationName: 'Applegate EB (Simulated)',
          nearbyPlace: 'Applegate',
          direction: 'East',
          elevationFt: 2040,
          phase1Lines: ['CHAINS REQUIRED', '1 MI EAST OF', 'KINGVALE'],
          phase2Lines: ['AUTOS / PICKUPS', 'SNOW TIRES OK', 'CARRY CHAINS'],
          updatedAt: 'SIMULATOR',
        },
        {
          id: 'sim-cms-50-1',
          route: 'US-50',
          corridorId: 'us50',
          locationName: 'Riverton EB (Simulated)',
          nearbyPlace: 'Kyburz',
          direction: 'East',
          elevationFt: 3231,
          phase1Lines: ['R1 CHAIN CONTROL', 'AT TWIN BRIDGES', '30 MPH MAX'],
          phase2Lines: [],
          updatedAt: 'SIMULATOR',
        },
      ],
      alerts: [
        {
          id: 'sim-alert-r1',
          event: 'Winter Weather Advisory (Simulated)',
          severity: 'Moderate',
          headline:
            '[SIMULATOR] Winter Weather Advisory above 6,000 ft — 3 to 7 inches of snow expected across Sierra passes',
          areaDesc: 'West Slope Northern Sierra Nevada; Greater Lake Tahoe Area',
          expires: null,
          instruction:
            'Carry tire chains and expect R-1 to R-2 chain controls above 6,000 feet.',
        },
      ],
    };
  }

  if (mode === 'r2_sierra_storm') {
    return {
      corridorLevels: {
        i80: 'R-2',
        us50: 'R-2',
        sr88: 'R-2',
        sr89: 'CLOSED',
      },
      subConnectorLevels: {
        sr267: 'R-2',
        sr89_north: 'R-2',
      },
      corridorSummaries: {
        i80: 'Simulated R-2 from Gold Run (MP 144) to Truckee — 4WD/AWD w/ snow tires OK + carry chains',
        us50: 'Simulated R-2 from Kyburz to Meyers over Echo Summit — heavy wet snow',
        sr88: 'Simulated R-2 from Dew Drop / Peddler Hill to Picketts Jct over Carson Spur',
        sr89: 'Simulated CLOSED at Emerald Bay (Bliss State Park to Bayview) for avalanche hazard',
      },
      weatherByPassId: {
        donner: makeSimWeather('donner', 22, '38 mph', 'WSW', 'Heavy Snow (12–18 in)', 95),
        brockway: makeSimWeather('brockway', 24, '30 mph', 'SW', 'Heavy Snow', 95),
        echo: makeSimWeather('echo', 24, '35 mph', 'SW', 'Heavy Snow (10–16 in)', 95),
        carson: makeSimWeather('carson', 18, '45 mph', 'WSW', 'Heavy Snow & Blowing Snow', 100),
        emerald_bay: makeSimWeather('emerald_bay', 25, '32 mph', 'SW', 'Heavy Snow / Slide Risk', 95),
      },
      cmsSigns: [
        {
          id: 'sim-cms-80-r2',
          route: 'I-80',
          corridorId: 'i80',
          locationName: 'Colfax EB (Simulated)',
          nearbyPlace: 'Colfax',
          direction: 'East',
          elevationFt: 2414,
          phase1Lines: ['CHAINS REQUIRED', 'GOLD RUN TO', 'TRUCKEE'],
          phase2Lines: ['4WD W/ SNOW TIRES', 'OK - MUST CARRY', 'CHAINS'],
          updatedAt: 'SIMULATOR',
        },
        {
          id: 'sim-cms-89-closed',
          route: 'SR-89',
          corridorId: 'sr89',
          locationName: 'Tahoe City Jct 28 (Simulated)',
          nearbyPlace: 'Tahoe City',
          direction: 'South',
          elevationFt: 6246,
          phase1Lines: ['HWY 89 CLOSED', 'AT EMERALD BAY', 'AVALANCHE CTRL'],
          phase2Lines: [],
          updatedAt: 'SIMULATOR',
        },
      ],
      alerts: [
        {
          id: 'sim-alert-r2',
          event: 'Winter Storm Warning (Simulated)',
          severity: 'Severe',
          headline:
            '[SIMULATOR] Winter Storm Warning — 1 to 2 feet of snow above 5,500 ft with 45 mph ridge gusts',
          areaDesc: 'Greater Lake Tahoe Area; West Slope Northern Sierra Nevada',
          expires: null,
          instruction:
            'Travel could be very difficult. Expect R-2 chain controls and long checkpoint delays.',
        },
      ],
    };
  }

  // r3_pass_closures
  return {
    corridorLevels: {
      i80: 'CLOSED',
      us50: 'R-3',
      sr88: 'R-3',
      sr89: 'CLOSED',
    },
    subConnectorLevels: {
      sr267: 'R-3',
      sr89_north: 'CLOSED',
    },
    corridorSummaries: {
      i80: 'Simulated ROAD CLOSED from Colfax to Nevada State Line — zero visibility & spinouts',
      us50: 'Simulated R-3 from Riverton to Meyers — ALL vehicles must chain up (NO 4WD/AWD exemptions)',
      sr88: 'Simulated R-3 from Peddler Hill to Picketts Jct — Carson Spur avalanche hold imminent',
      sr89: 'Simulated ROAD CLOSED at Emerald Bay & Truckee-to-Tahoe City due to blizzard whiteout',
    },
    weatherByPassId: {
      donner: makeSimWeather('donner', 14, '65 mph', 'SW', 'Blizzard Whiteout (2–4 ft)', 100),
      brockway: makeSimWeather('brockway', 16, '55 mph', 'SW', 'Blizzard Conditions', 100),
      echo: makeSimWeather('echo', 16, '60 mph', 'SW', 'Blizzard / Near-Zero Vis', 100),
      carson: makeSimWeather('carson', 11, '75 mph', 'WSW', 'Extreme Blizzard', 100),
      emerald_bay: makeSimWeather('emerald_bay', 18, '50 mph', 'SW', 'Blizzard / Closed', 100),
    },
    cmsSigns: [
      {
        id: 'sim-cms-80-closed',
        route: 'I-80',
        corridorId: 'i80',
        locationName: 'Auburn EB (Simulated)',
        nearbyPlace: 'Auburn',
        direction: 'East',
        elevationFt: 1255,
        phase1Lines: ['I-80 EASTBOUND', 'CLOSED AT COLFAX', 'WHITEOUT SNOW'],
        phase2Lines: ['NO ESTIMATED', 'TIME OF', 'REOPENING'],
        updatedAt: 'SIMULATOR',
      },
      {
        id: 'sim-cms-50-r3',
        route: 'US-50',
        corridorId: 'us50',
        locationName: 'Placerville EB (Simulated)',
        nearbyPlace: 'Placerville',
        direction: 'East',
        elevationFt: 1856,
        phase1Lines: ['R-3 CHAIN CTRL', 'ALL VEHICLES', 'NO EXCEPTIONS'],
        phase2Lines: ['4WD AND AWD', 'MUST INSTALL', 'CHAINS'],
        updatedAt: 'SIMULATOR',
      },
    ],
    alerts: [
      {
        id: 'sim-alert-blizzard',
        event: 'Blizzard Warning (Simulated)',
        severity: 'Extreme',
        headline:
          '[SIMULATOR] Blizzard Warning — Whiteout conditions, 65+ mph gusts & multiple Sierra highway closures',
        areaDesc: 'Greater Lake Tahoe Area; West Slope Northern Sierra Nevada',
        expires: null,
        instruction:
          'Do not attempt mountain travel. I-80 and SR-89 closed; R-3 mandatory chains on US-50 and SR-88.',
      },
    ],
  };
}
