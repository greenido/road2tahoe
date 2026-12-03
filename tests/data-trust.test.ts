import { describe, expect, it } from 'vitest';
import {
  maxChainLevel,
  normalizeChainControls,
  parseChainStatusLevel,
} from '../src/lib/caltrans';
import { buildNavigationUrls, getCorridorById } from '../src/lib/routing';
import {
  STALE_AFTER_MINUTES,
  synthesizeDashboard,
  type SynthesizeInput,
} from '../src/lib/synthesizeCorridors';
import { parsePacificTimestamp } from '../src/lib/time';
import type {
  ChainControlLevel,
  CorridorId,
  NormalizedChainCheckpoint,
} from '../src/types/tahoe';

function checkpoint(
  corridorId: CorridorId,
  direction: string,
  level: ChainControlLevel,
  extra: Partial<NormalizedChainCheckpoint> = {},
): NormalizedChainCheckpoint {
  return {
    id: `${corridorId}-${direction}-${level}-${Math.random()}`,
    route: corridorId,
    corridorId,
    locationName: `${corridorId} checkpoint`,
    nearbyPlace: '',
    county: '',
    direction,
    elevationFt: 6000,
    milepost: 0,
    latitude: 0,
    longitude: 0,
    level,
    description: '',
    updatedAt: '',
    statusSince: null,
    ...extra,
  };
}

/** One clear checkpoint per road in each direction: a healthy, all-clear feed. */
const ALL_CLEAR: NormalizedChainCheckpoint[] = (
  ['i80', 'us50', 'sr88', 'sr89'] as CorridorId[]
).flatMap((id) => [checkpoint(id, 'East', 'R-0'), checkpoint(id, 'West', 'R-0')]);

function dashboard(overrides: Partial<SynthesizeInput> = {}) {
  return synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle: { drivetrain: 'awd_snow', carryingChains: true },
    chainCheckpoints: ALL_CLEAR,
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
    ...overrides,
  });
}

const corridor = (d: ReturnType<typeof dashboard>, id: CorridorId) =>
  d.corridors.find((c) => c.config.id === id)!;

describe('Missing data is never shown as clear (#1)', () => {
  it('marks every road fed by a failed chain feed as NO DATA instead of GO', () => {
    const d = dashboard({ failedFeeds: ['ccD03'] });

    for (const id of ['i80', 'us50', 'sr89'] as CorridorId[]) {
      expect(corridor(d, id).chainLevel).toBe('UNKNOWN');
      expect(corridor(d, id).verdict.code).toBe('NO DATA');
      expect(corridor(d, id).statusSummary).toMatch(/did not load/);
    }
    // SR-88 comes from District 10, which loaded fine
    expect(corridor(d, 'sr88').chainLevel).toBe('R-0');
    expect(corridor(d, 'sr88').verdict.code).toBe('GO');
    // I-80 sub-connectors come from District 3 too
    for (const sub of corridor(d, 'i80').subConnectors) {
      expect(sub.chainLevel).toBe('UNKNOWN');
    }
  });

  it('treats a road with zero reported checkpoints as NO DATA', () => {
    const d = dashboard({ chainCheckpoints: [] });
    for (const status of d.corridors) {
      expect(status.chainLevel).toBe('UNKNOWN');
      expect(status.verdict.code).not.toBe('GO');
      expect(status.travel.delayReason).toMatch(/unavailable/);
    }
  });

  it('still reports a full mainline closure when the chain feed failed', () => {
    const d = dashboard({
      failedFeeds: ['ccD03'],
      closures: [
        {
          id: 'c1',
          route: 'I-80',
          corridorId: 'i80',
          beginLocation: 'Colfax',
          endLocation: 'Truckee',
          direction: 'East',
          typeOfClosure: 'Full',
          typeOfWork: 'Snow',
          facility: 'Mainline',
          lanesClosed: 'All',
          estimatedDelay: '',
          isFullMainlineClosure: true,
        },
      ],
    });
    expect(corridor(d, 'i80').chainLevel).toBe('CLOSED');
  });

  it('ranks UNKNOWN above clear but below any real restriction', () => {
    expect(maxChainLevel(['R-0', 'UNKNOWN'])).toBe('UNKNOWN');
    expect(maxChainLevel(['UNKNOWN', 'R-2'])).toBe('R-2');
  });
});

describe('Old data stops producing verdicts (#2)', () => {
  it('replaces verdicts with NO DATA once data passes the stale threshold, keeping the last known level', () => {
    const d = dashboard({ dataAgeMinutes: STALE_AFTER_MINUTES + 25 });
    const i80 = corridor(d, 'i80');
    expect(i80.chainLevel).toBe('R-0');
    expect(i80.verdict.code).toBe('NO DATA');
    expect(i80.verdict.headline).toContain('45 min old');
    expect(i80.verdict.headline).toContain('clear (R-0)');
  });

  it('keeps normal verdicts while data is fresh', () => {
    const d = dashboard({ dataAgeMinutes: STALE_AFTER_MINUTES - 1 });
    expect(corridor(d, 'i80').verdict.code).toBe('GO');
  });

  it('never applies staleness to the Storm Simulator', () => {
    const d = dashboard({
      simulatorMode: 'r2_sierra_storm',
      dataAgeMinutes: 600,
      vehicle: { drivetrain: '2wd', carryingChains: false },
    });
    expect(corridor(d, 'i80').verdict.code).toBe('TURN BACK');
  });

  it('parses Caltrans Pacific wall-clock timestamps across PST and PDT', () => {
    expect(parsePacificTimestamp('2026-12-02', '14:00:00')?.toISOString()).toBe(
      '2026-12-02T22:00:00.000Z',
    );
    expect(parsePacificTimestamp('2026-07-01', '12:00:00')?.toISOString()).toBe(
      '2026-07-01T19:00:00.000Z',
    );
    expect(parsePacificTimestamp('', '12:00:00')).toBeNull();
    expect(parsePacificTimestamp('not a date', 'x')).toBeNull();
  });
});

describe('Chain levels follow the direction of travel (#3)', () => {
  const eastClearWestR2 = [
    ...ALL_CLEAR.filter((cp) => cp.corridorId !== 'i80'),
    checkpoint('i80', 'East', 'R-0'),
    checkpoint('i80', 'West', 'R-2'),
  ];

  it('uses eastbound checkpoints to Tahoe and shows the return trip separately', () => {
    const i80 = corridor(dashboard({ chainCheckpoints: eastClearWestR2 }), 'i80');
    expect(i80.chainLevel).toBe('R-0');
    expect(i80.oppositeChainLevel).toBe('R-2');
    expect(i80.verdict.code).toBe('GO');
  });

  it('uses westbound checkpoints when heading home', () => {
    const i80 = corridor(
      dashboard({ chainCheckpoints: eastClearWestR2, tripDirection: 'home' }),
      'i80',
    );
    expect(i80.chainLevel).toBe('R-2');
    expect(i80.oppositeChainLevel).toBe('R-0');
    expect(i80.travel.tripDirection).toBe('home');
  });

  it('keeps SR-89 West Shore non-directional (worst of both ways)', () => {
    const sr89 = corridor(
      dashboard({
        chainCheckpoints: [
          ...ALL_CLEAR.filter((cp) => cp.corridorId !== 'sr89'),
          checkpoint('sr89', 'North', 'R-0'),
          checkpoint('sr89', 'South', 'R-1'),
        ],
      }),
      'sr89',
    );
    expect(sr89.chainLevel).toBe('R-1');
    expect(sr89.oppositeChainLevel).toBeNull();
  });

  it('falls back to all checkpoints when none carry the wanted direction', () => {
    const i80 = corridor(
      dashboard({
        chainCheckpoints: [
          ...ALL_CLEAR.filter((cp) => cp.corridorId !== 'i80'),
          checkpoint('i80', 'West', 'R-2'),
        ],
      }),
      'i80',
    );
    expect(i80.chainLevel).toBe('R-2');
  });

  it('reverses navigation links and SR-88 waypoints for the trip home', () => {
    const sr88 = getCorridorById('sr88');
    const urls = buildNavigationUrls(sr88, 'san_francisco', null, 'home');
    const google = new URL(urls.googleMapsUrl);
    expect(google.searchParams.get('origin')).toBe('38.6848,-120.0652');
    expect(google.searchParams.get('destination')).toBe('San Francisco, CA');
    expect(google.searchParams.get('waypoints')).toBe('Pine Grove,CA|Jackson,CA');

    const apple = new URL(urls.appleMapsUrl);
    expect(apple.searchParams.get('saddr')).toBe('38.6848,-120.0652');
    expect(apple.searchParams.get('daddr')).toBe('San Francisco, CA');
  });
});

describe('Closure and status parsing is strict (#4)', () => {
  it('reads the live "ROAD CLOSED" status code', () => {
    expect(parseChainStatusLevel('ROAD CLOSED', 'Closed to traffic.')).toBe(
      'CLOSED',
    );
    expect(parseChainStatusLevel('ROAD CLOSED', '')).toBe('CLOSED');
  });

  it('does not close a pass because of lane or ramp closure wording', () => {
    expect(
      parseChainStatusLevel(
        'R-0',
        'No chain controls. Expect a lane closure near Kingvale.',
      ),
    ).toBe('R-0');
    expect(parseChainStatusLevel('R-1', 'R-1 in effect; ramp closed at Truckee')).toBe(
      'R-1',
    );
  });

  it('lets the description raise but never lower the coded level', () => {
    expect(parseChainStatusLevel('R-1', 'Highway closed for avalanche control')).toBe(
      'CLOSED',
    );
    expect(parseChainStatusLevel('R-2', 'No chain controls are in effect.')).toBe(
      'R-2',
    );
  });

  it('returns UNKNOWN for an unrecognized code with no usable description', () => {
    expect(parseChainStatusLevel('HOLD', '')).toBe('UNKNOWN');
    expect(parseChainStatusLevel('', '')).toBe('UNKNOWN');
    expect(parseChainStatusLevel('HOLD', 'R-2 chains required')).toBe('R-2');
  });

  it('keeps SR-89 north of Truckee (Prosser Dam, Hobart Mills) off the Palisades connector', () => {
    const sr89 = (name: string, lat: string, county: string) => ({
      cc: {
        index: name,
        inService: 'true',
        location: {
          route: 'SR-89',
          locationName: name,
          county,
          direction: 'South',
          latitude: lat,
          longitude: '-120.2',
        },
        statusData: {
          status: 'R-2',
          statusDescription: '',
          statusTimestamp: { statusDate: '2026-12-02', statusTime: '06:10:00' },
        },
      },
    });
    const normalized = normalizeChainControls([
      sr89('Prosser Dam Road - Truckee', '39.341420', 'Nevada'),
      sr89('Hobart Mills', '39.397970', 'Nevada'),
      sr89('Truckee - West River St', '39.315220', 'Placer'),
    ]);
    expect(normalized.map((cp) => cp.locationName)).toEqual([
      'Truckee - West River St',
    ]);
    expect(normalized[0].subConnectorId).toBe('sr89_north');
    expect(normalized[0].statusSince).toBe('2026-12-02T14:10:00.000Z');
  });
});
