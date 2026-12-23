import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { DepartureSuggestionLine } from '../src/components/DepartureSuggestionLine';
import { RESORTS } from '../src/data/resorts';
import { suggestDeparture, type DepartureSuggestion } from '../src/lib/bestDeparture';
import type { OutlookBlock, PassOutlook } from '../src/lib/outlook';
import { evaluateResort } from '../src/lib/resortRoutes';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import { pacificParts } from '../src/lib/traffic';
import type {
  ChainControlLevel,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  TripDirection,
} from '../src/types/tahoe';
import { createFeedFetch } from './helpers/feeds';

const HOUR = 3600_000;
const FRI_4PM = Date.parse('2026-12-12T00:00:00Z'); // Fri Dec 11, 4 PM PST
const FRI_10AM = FRI_4PM - 6 * HOUR;
const SAT_10AM = FRI_4PM + 18 * HOUR;

type Weather = Partial<Record<'snowfallIn' | 'gustMph' | 'precipChance', number>>;

/** A dry week from `now`, with weather by hours from now. */
function outlook(
  passId: string,
  now: number,
  weatherAt: (hoursAhead: number) => Weather | null = () => ({}),
): PassOutlook {
  const start = Math.floor(now / (3 * HOUR)) * 3 * HOUR;
  return {
    passId,
    updatedAt: new Date(now).toISOString(),
    blocks: Array.from({ length: 56 }, (_, i): OutlookBlock => {
      const weather = weatherAt((start + i * 3 * HOUR - now) / HOUR);
      return {
        start: new Date(start + i * 3 * HOUR).toISOString(),
        snowLevelFt: weather ? 5000 : null,
        snowfallIn: weather ? 0 : null,
        precipChance: 0,
        gustMph: 10,
        ...weather,
      };
    }),
  };
}

function checkpoint(level: ChainControlLevel, id: string): NormalizedChainCheckpoint {
  return {
    id,
    route: 'I-80',
    corridorId: 'i80',
    ...(id === 'sr89_north' ? { subConnectorId: 'sr89_north' as const } : {}),
    locationName: 'Summit',
    nearbyPlace: '',
    county: '',
    direction: '',
    elevationFt: 7000,
    milepost: 1,
    latitude: 39,
    longitude: -120,
    level,
    description: '',
    updatedAt: '',
    statusSince: null,
  };
}

const crash: NormalizedCmsSign = {
  id: 'crash',
  route: 'I-80',
  corridorId: 'i80',
  locationName: 'Applegate',
  nearbyPlace: '',
  direction: 'East',
  elevationFt: 2000,
  phase1Lines: ['CRASH AHEAD'],
  phase2Lines: [],
  updatedAt: '',
};

interface Trip {
  now: number;
  departAt?: number | null;
  weatherAt?: (hoursAhead: number) => Weather | null;
  outlookByPassId?: Record<string, PassOutlook>;
  level?: ChainControlLevel;
  signs?: NormalizedCmsSign[];
  tripDirection?: TripDirection;
}

/** The Palisades main route (I-80), as the app shows it for that departure. */
function palisades(trip: Trip) {
  const { now, departAt = null, level = 'R-0', signs = [], tripDirection = 'to_tahoe' } = trip;
  const outlookByPassId = trip.outlookByPassId ?? {
    donner: outlook('donner', now, trip.weatherAt),
  };
  const shared = { originId: 'san_francisco' as const, gpsCoords: null, tripDirection };
  const vehicle = { drivetrain: 'awd_snow' as const, carryingChains: true };
  const { corridors } = synthesizeDashboard({
    ...shared,
    simulatorMode: 'live',
    vehicle,
    chainCheckpoints: [checkpoint(level, 'main'), checkpoint('R-0', 'sr89_north')],
    cameras: [],
    cmsSigns: signs,
    closures: [],
    weatherByPassId: {},
    alerts: [],
    departAt: departAt ?? now,
    planned: departAt === null ? null : { departAt, now, outlookByPassId },
  });
  const resort = RESORTS.find((r) => r.id === 'palisades')!;
  const route = evaluateResort(resort, { ...shared, corridors, vehicle }).primary;
  return {
    route,
    suggestion: suggestDeparture({ ...shared, route, departAt, now, outlookByPassId }),
  };
}

const better = (s: DepartureSuggestion | null) => {
  if (s?.kind !== 'better') throw new Error(`Expected a better time, got ${s?.kind}`);
  return s;
};

describe('Suggesting a better time to leave', () => {
  it('moves a Friday-afternoon departure out of the getaway traffic', () => {
    const s = better(palisades({ now: FRI_10AM, departAt: FRI_4PM }).suggestion);
    expect(s.departAt).toBe(FRI_4PM + 4 * HOUR); // 8 PM, the nearest quiet hour
    expect(s.avoids).toEqual(['Fri afternoon getaway traffic']);
    expect(s.caution).toBeNull();
  });

  it('promises exactly what the route shows once that time is picked', () => {
    // Snow until 4 PM Friday, so the saving is traffic plus the snow allowance
    const picked = {
      now: FRI_10AM - 24 * HOUR,
      weatherAt: (h: number) => ({ snowfallIn: h < 30 ? 1 : 0 }),
    };
    const from = palisades({ ...picked, departAt: FRI_4PM - 2 * HOUR });
    const s = better(from.suggestion);
    const to = palisades({ ...picked, departAt: s.departAt });
    expect(from.route.verdict.code).toBe('SNOW LIKELY');
    expect(to.route.verdict.code).toBe('NO SNOW DUE');
    expect(from.route.totalMinutes - to.route.totalMinutes).toBe(s.minutesSaved);
  });

  it('avoids likely snow even when the drive gets longer', () => {
    // Snow until 1 PM Friday and again from 1 AM: the only clear crossing is in the getaway traffic
    const now = FRI_10AM - 24 * HOUR;
    const weatherAt = (h: number) => ({ snowfallIn: h < 27 || h >= 39 ? 1 : 0 });
    const s = better(palisades({ now, departAt: FRI_10AM - 5 * HOUR, weatherAt }).suggestion);
    expect(s.avoids).toEqual(['likely snow at Donner Summit']);
    expect(pacificParts(s.departAt).hour).toBe(15);
    expect(s.minutesSaved).toBeLessThan(0);
  });

  it('does not call less traffic a better time when it snows all day', () => {
    const weatherAt = () => ({ snowfallIn: 1 });
    expect(palisades({ now: FRI_10AM, departAt: FRI_4PM, weatherAt }).suggestion).toEqual({
      kind: 'snow_all_day',
    });
  });

  it('says so when the better time still has some weather', () => {
    const weatherAt = () => ({ snowfallIn: 0.2 }); // light snow at every hour
    const s = better(palisades({ now: FRI_10AM, departAt: FRI_4PM, weatherAt }).suggestion);
    expect(s.caution).toBe('Light snow possible at Donner Summit');
    expect(s.avoids).toEqual(['Fri afternoon getaway traffic']);
  });

  it('only offers daytime departures: the next 24 hours, or the day picked', () => {
    for (let h = 0; h < 24; h += 1) {
      const now = FRI_10AM + h * HOUR;
      const s = palisades({ now }).suggestion;
      if (s?.kind !== 'better') continue;
      const { hour } = pacificParts(s.departAt);
      expect(hour).toBeGreaterThanOrEqual(5);
      expect(hour).toBeLessThanOrEqual(21);
      expect(s.departAt - now).toBeGreaterThan(HOUR);
      expect(s.departAt - now).toBeLessThanOrEqual(24 * HOUR);
    }
    const friday = better(palisades({ now: FRI_10AM - 48 * HOUR, departAt: FRI_4PM }).suggestion);
    expect(pacificParts(friday.departAt).day).toBe(11);
  });

  it('leaves a good time alone', () => {
    expect(palisades({ now: SAT_10AM }).suggestion).toEqual({ kind: 'no_better' });
  });

  it('never calls now the best time when the road says otherwise', () => {
    expect(palisades({ now: SAT_10AM, level: 'R-2' }).suggestion).toBeNull();
    expect(palisades({ now: SAT_10AM, level: 'UNKNOWN' }).suggestion).toBeNull();
    expect(palisades({ now: SAT_10AM, signs: [crash] }).suggestion).toBeNull();
  });

  it('suggests nothing without a forecast, or while the road is closed', () => {
    expect(palisades({ now: FRI_4PM, outlookByPassId: {} }).suggestion).toBeNull();
    expect(palisades({ now: FRI_4PM, level: 'CLOSED' }).suggestion).toBeNull();
    const old = outlook('donner', FRI_4PM - 19 * HOUR);
    expect(palisades({ now: FRI_4PM, outlookByPassId: { donner: old } }).suggestion).toBeNull();
    // Forecast runs out partway through the day: no claim about the rest of it
    const partial = (h: number) => (h < 9 ? {} : null);
    expect(palisades({ now: SAT_10AM, weatherAt: partial }).suggestion).toBeNull();
  });
});

describe('The suggestion line', () => {
  const line = (over: Partial<DepartureSuggestion & { kind: 'better' }>) => {
    render(
      <DepartureSuggestionLine
        suggestion={{
          kind: 'better',
          departAt: FRI_4PM + 4 * HOUR,
          minutesSaved: 103,
          avoids: ['Fri afternoon getaway traffic'],
          caution: null,
          ...over,
        }}
        departAt={null}
        onChoose={() => {}}
      />,
    );
    return screen.getByTestId('departure-suggestion');
  };

  it('gives the time and the reason', () => {
    expect(line({})).toHaveTextContent(
      'Better: leave Fri 8 PMAbout 1h 45m shorter; avoids Fri afternoon getaway traffic.',
    );
  });

  it('admits a longer drive and remaining weather', () => {
    expect(
      line({
        minutesSaved: -22,
        avoids: ['likely snow at Donner Summit'],
        caution: 'Gusts to 55 mph at Donner Summit',
      }),
    ).toHaveTextContent(
      'About 20m longer; avoids likely snow at Donner Summit. Gusts to 55 mph at Donner Summit then.',
    );
  });
});

describe('<App /> best time to leave', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: FRI_4PM });
    window.localStorage.clear();
    window.localStorage.setItem('r2t_origin_v1', '"san_francisco"');
    window.localStorage.setItem(
      'r2t_vehicle_v1',
      JSON.stringify({ drivetrain: 'awd_snow', carryingChains: true }),
    );
    const feeds = createFeedFetch();
    const hours = (value: number, uom: string) => ({
      uom,
      values: [{ validTime: `${new Date(FRI_4PM).toISOString()}/P7D`, value }],
    });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      /\/gridpoints\/[^/]+\/[\d,]+$/.test(String(input))
        ? new Response(
            JSON.stringify({
              properties: {
                updateTime: new Date(FRI_4PM).toISOString(),
                snowLevel: hours(3000, 'wmoUnit:m'),
                snowfallAmount: hours(0, 'wmoUnit:mm'),
              },
            }),
          )
        : feeds(input),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('needs a resort, then sets the departure in one tap', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('planner-i80')).toHaveTextContent(/No snow expected/));
    expect(screen.queryByTestId('departure-suggestion')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('resort-picker'), { target: { value: 'palisades' } });
    const suggestion = await screen.findByTestId('departure-suggestion');
    expect(suggestion).toHaveTextContent('Better: leave Fri 8 PM');
    const before = screen.getByTestId('resort-glance-time').textContent;

    fireEvent.click(suggestion);
    expect(screen.getByLabelText('Departure date and time')).not.toHaveValue('');
    expect(screen.getByTestId('resort-glance-time').textContent).not.toBe(before);
    expect(screen.getByTestId('departure-suggestion')).toHaveTextContent(
      /No clearly better time to leave that day/,
    );
  });
});
