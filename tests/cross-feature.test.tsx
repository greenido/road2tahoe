import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { CORRIDOR_CONFIGS, ORIGIN_PRESETS } from '../src/data/corridors';
import { RESORTS, getResortById } from '../src/data/resorts';
import { evaluateResort, type ResortContext } from '../src/lib/resortRoutes';
import { buildDirectionsUrls, haversineMiles } from '../src/lib/routing';
import { SNAPSHOT_STORAGE_KEY, saveSnapshot } from '../src/lib/snapshot';
import {
  synthesizeDashboard,
  type SynthesizeInput,
} from '../src/lib/synthesizeCorridors';
import type {
  CorridorId,
  NormalizedChainCheckpoint,
  ResortId,
  SimulatorMode,
  SubConnectorId,
} from '../src/types/tahoe';
import { createFeedFetch } from './helpers/feeds';

type Road = CorridorId | SubConnectorId;

/** All-clear live checkpoints in both directions on every road. */
const LIVE_ALL_CLEAR: NormalizedChainCheckpoint[] = (
  ['i80', 'us50', 'sr88', 'sr89', 'sr267', 'sr89_north'] as Road[]
).flatMap((road) => {
  const isSub = road === 'sr267' || road === 'sr89_north';
  return (isSub ? ['North', 'South'] : ['East', 'West']).map((direction) => ({
    id: `${road}-${direction}`,
    route: road,
    corridorId: isSub ? 'i80' : (road as CorridorId),
    subConnectorId: isSub ? (road as SubConnectorId) : undefined,
    locationName: road,
    nearbyPlace: '',
    county: '',
    direction,
    elevationFt: 6000,
    milepost: 0,
    latitude: 0,
    longitude: 0,
    level: 'R-0' as const,
    description: '',
    updatedAt: '',
    statusSince: null,
  }));
});

function resortStatus(
  id: ResortId,
  simulatorMode: SimulatorMode,
  overrides: Partial<SynthesizeInput> = {},
) {
  const vehicle = { drivetrain: 'awd_snow' as const, carryingChains: true };
  const { corridors } = synthesizeDashboard({
    simulatorMode,
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle,
    chainCheckpoints: LIVE_ALL_CLEAR,
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
    ...overrides,
  });
  const ctx: ResortContext = {
    corridors,
    vehicle,
    originId: 'san_francisco',
    gpsCoords: null,
    tripDirection: 'to_tahoe',
  };
  return evaluateResort(getResortById(id)!, ctx);
}

describe('Storm Simulator drives the resort routes too', () => {
  it('uses simulated last-mile levels, not the live all-clear', () => {
    const palisades = resortStatus('palisades', 'r1_light_snow');
    expect(palisades.primary.lastMile).toEqual([
      expect.objectContaining({ road: 'sr89_north', level: 'R-1' }),
    ]);
    expect(palisades.primary.chainLevel).toBe('R-1');

    const northstar = resortStatus('northstar', 'r2_sierra_storm');
    expect(northstar.primary.lastMile.map((l) => l.level)).toEqual(['R-2']);
  });

  it('closes every route that crosses a simulated closure', () => {
    const palisades = resortStatus('palisades', 'r3_pass_closures');
    expect(palisades.primary.chainLevel).toBe('CLOSED');
    expect(palisades.primary.verdict.tone).toBe('danger');

    const kirkwood = resortStatus('kirkwood', 'r3_pass_closures');
    expect(kirkwood.primary.chainLevel).toBe('R-3');
  });

  it('ignores failed live feeds while simulating', () => {
    const live = resortStatus('palisades', 'live', { failedFeeds: ['ccD03', 'ccD10'] });
    expect(live.primary.chainLevel).toBe('UNKNOWN');

    const sim = resortStatus('palisades', 'r2_sierra_storm', {
      failedFeeds: ['ccD03', 'ccD10'],
      dataAgeMinutes: 600,
    });
    expect(sim.primary.chainLevel).toBe('R-2');
    expect(sim.primary.verdict.code).not.toBe('NO DATA');
  });
});

describe('Storm Simulator with a failed live feed (full app)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows simulated levels and hides the live-feed warning', async () => {
    vi.stubGlobal('fetch', createFeedFetch({ failWhen: (url) => url.includes('ccStatusD03') }));
    render(<App />);
    await waitFor(() =>
      expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(/Chain controls/),
    );
    expect(within(screen.getByTestId('corridor-card-i80')).getAllByText('NO DATA').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('mobile-tab-prep'));
    fireEvent.click(screen.getByTestId('sim-option-r2_sierra_storm'));
    fireEvent.click(screen.getByTestId('mobile-tab-routes'));

    expect(screen.queryByTestId('feed-status-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('simulator-banner')).toBeInTheDocument();
    const i80 = screen.getByTestId('corridor-card-i80');
    expect(i80).toHaveTextContent('R-2');
    expect(within(i80).queryByText('NO DATA')).not.toBeInTheDocument();
  });
});

describe('Resort data is internally consistent', () => {
  const corridorEnd = (id: CorridorId) =>
    CORRIDOR_CONFIGS.find((c) => c.id === id)!.destinationCoords;
  const routes = RESORTS.flatMap((resort) =>
    [resort.primary, resort.alternate]
      .filter((route) => route !== null)
      .map((route, i) => ({ resort, route: route!, label: `${resort.id} ${i ? 'alternate' : 'primary'}` })),
  );

  it.each(routes.map((r) => [r.label, r] as const))(
    '%s: road miles are at least the straight-line distance',
    (_label, { resort, route }) => {
      const straight = haversineMiles(corridorEnd(route.corridorId), resort.coords);
      expect(Math.abs(route.extraMiles)).toBeGreaterThanOrEqual(straight - 0.5);
      // ...and not absurdly longer (a typo like 100 for 10). Mountain detours are
      // long: Sierra-at-Tahoe via Carson Pass is ~35 road miles for 8 straight.
      expect(Math.abs(route.extraMiles)).toBeLessThanOrEqual(straight * 5 + 10);
    },
  );

  it.each(routes.map((r) => [r.label, r] as const))(
    '%s: miles and minutes agree in sign, and negative means before the corridor end',
    (_label, { resort, route }) => {
      expect(Math.sign(route.extraMinutes)).toBe(Math.sign(route.extraMiles));
      if (route.extraMiles < 0) {
        const sf = ORIGIN_PRESETS.find((p) => p.id === 'san_francisco')!.coords;
        expect(haversineMiles(sf, resort.coords)).toBeLessThan(
          haversineMiles(sf, corridorEnd(route.corridorId)),
        );
      }
    },
  );

  it('never lists a route’s own corridor as its last mile, and alternates use another pass', () => {
    for (const resort of RESORTS) {
      for (const route of [resort.primary, resort.alternate]) {
        if (route) expect(route.lastMileRoads).not.toContain(route.corridorId);
      }
      if (resort.alternate) {
        expect(resort.alternate.corridorId).not.toBe(resort.primary.corridorId);
      }
    }
  });
});

describe('A full or blocked localStorage never breaks a sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('saveSnapshot swallows quota errors', () => {
    const storage = {
      setItem: vi.fn(() => {
        throw new DOMException('quota', 'QuotaExceededError');
      }),
    } as unknown as Storage;
    expect(() =>
      saveSnapshot(
        {
          savedAt: new Date().toISOString(),
          chainRecordedAt: null,
          chainCheckpoints: [],
          cameras: [],
          cmsSigns: [],
          closures: [],
          weatherByPassId: {},
          alerts: [],
          failedFeeds: [],
        },
        storage,
      ),
    ).not.toThrow();
    expect(storage.setItem).toHaveBeenCalled();
  });

  it('still shows LIVE data and saves preferences changes when every write fails', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    vi.stubGlobal('fetch', createFeedFetch({ donnerLevel: 'R-1' }));
    render(<App />);

    await waitFor(() =>
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE'),
    );
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent('R-1');
    expect(window.localStorage.getItem(SNAPSHOT_STORAGE_KEY)).toBeNull();

    // Preference changes still apply in memory
    fireEvent.click(screen.getByTestId('trip-direction-home'));
    expect(screen.getByTestId('trip-direction-home')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('GPS origin while heading home', () => {
  const gps = { lat: 39.198765, lon: -120.235432 };
  const palisades = getResortById('palisades')!;

  it('starts at the phone’s position and ends at the default home', () => {
    const urls = buildDirectionsUrls(palisades.coords, ['Meyers, CA', 'Tahoma, CA'], 'gps', gps, 'home');

    const google = new URL(urls.googleMapsUrl);
    expect(google.searchParams.get('origin')).toBe('39.19877,-120.23543');
    expect(google.searchParams.get('destination')).toBe('Los Altos, CA');
    expect(google.searchParams.get('waypoints')).toBe('Tahoma, CA|Meyers, CA');

    const apple = new URL(urls.appleMapsUrl);
    expect(apple.searchParams.get('saddr')).toBe('39.19877,-120.23543');
    expect(apple.searchParams.get('daddr')).toBe('Los Altos, CA');

    const losAltos = ORIGIN_PRESETS.find((p) => p.id === 'los_altos')!.coords;
    expect(new URL(urls.wazeUrl).searchParams.get('ll')).toBe(`${losAltos.lat},${losAltos.lon}`);
  });

  it('falls back to the default home when GPS was chosen but has no fix yet', () => {
    const toTahoe = new URL(
      buildDirectionsUrls(palisades.coords, [], 'gps', null, 'to_tahoe').googleMapsUrl,
    );
    expect(toTahoe.searchParams.get('origin')).toBe('Los Altos, CA');
    expect(toTahoe.searchParams.get('destination')).toBe('39.1969,-120.2357');

    const home = new URL(
      buildDirectionsUrls(palisades.coords, [], 'gps', null, 'home').googleMapsUrl,
    );
    expect(home.searchParams.get('origin')).toBe('39.1969,-120.2357');
    expect(home.searchParams.get('destination')).toBe('Los Altos, CA');
  });
});
