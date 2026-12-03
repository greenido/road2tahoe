import { describe, expect, it } from 'vitest';
import { CORRIDOR_CONFIGS } from '../src/data/corridors';
import { RESORTS, getResortById, resortsForCorridor } from '../src/data/resorts';
import { evaluateResort } from '../src/lib/resortRoutes';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import type {
  ChainControlLevel,
  CorridorId,
  NormalizedChainCheckpoint,
  SubConnectorId,
  TripDirection,
  VehicleProfile,
} from '../src/types/tahoe';

type Road = CorridorId | SubConnectorId;

function checkpoint(road: Road, level: ChainControlLevel, direction = 'East'): NormalizedChainCheckpoint {
  const isSub = road === 'sr267' || road === 'sr89_north';
  return {
    id: `${road}-${direction}-${level}`,
    route: road,
    corridorId: isSub ? 'i80' : (road as CorridorId),
    subConnectorId: isSub ? (road as SubConnectorId) : undefined,
    locationName: road,
    nearbyPlace: '',
    county: '',
    direction: isSub ? (direction === 'East' ? 'South' : 'North') : direction,
    elevationFt: 6000,
    milepost: 0,
    latitude: 0,
    longitude: 0,
    level,
    description: '',
    updatedAt: '',
    statusSince: null,
  };
}

const ALL_ROADS: Road[] = ['i80', 'us50', 'sr88', 'sr89', 'sr267', 'sr89_north'];

function context(
  levels: Partial<Record<Road, ChainControlLevel>> = {},
  opts: {
    vehicle?: VehicleProfile;
    tripDirection?: TripDirection;
    dataAgeMinutes?: number | null;
    westbound?: Partial<Record<Road, ChainControlLevel>>;
  } = {},
) {
  const vehicle = opts.vehicle ?? { drivetrain: '2wd', carryingChains: true };
  const tripDirection = opts.tripDirection ?? 'to_tahoe';
  const chainCheckpoints = ALL_ROADS.flatMap((road) => [
    checkpoint(road, levels[road] ?? 'R-0', 'East'),
    checkpoint(road, opts.westbound?.[road] ?? levels[road] ?? 'R-0', 'West'),
  ]);
  const { corridors } = synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle,
    chainCheckpoints,
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
    tripDirection,
    dataAgeMinutes: opts.dataAgeMinutes ?? 0,
  });
  return { corridors, vehicle, originId: 'san_francisco' as const, gpsCoords: null, tripDirection };
}

const resort = (id: string) => getResortById(id)!;

describe('Resort data', () => {
  it('lists the core California resorts with valid routes and https condition links', () => {
    expect(RESORTS.map((r) => r.id)).toEqual([
      'palisades',
      'alpine',
      'northstar',
      'sugar_bowl',
      'boreal',
      'homewood',
      'heavenly',
      'sierra',
      'kirkwood',
    ]);
    const corridorIds = CORRIDOR_CONFIGS.map((c) => c.id);
    for (const r of RESORTS) {
      expect(r.conditionsUrl).toMatch(/^https:\/\//);
      // California side of the lake (Stateline is ~-119.94)
      expect(r.coords.lon).toBeLessThanOrEqual(-119.94);
      expect(r.coords.lat).toBeGreaterThan(38.6);
      expect(r.coords.lat).toBeLessThan(39.4);
      for (const route of [r.primary, r.alternate].filter(Boolean)) {
        expect(corridorIds).toContain(route!.corridorId);
        expect(route!.corridorId === r.primary.corridorId && route !== r.primary).toBe(false);
      }
    }
  });

  it('groups resorts under the pass their main route crosses', () => {
    expect(resortsForCorridor('i80').map((r) => r.id)).toEqual([
      'palisades',
      'alpine',
      'northstar',
      'sugar_bowl',
      'boreal',
      'homewood',
    ]);
    expect(resortsForCorridor('us50').map((r) => r.id)).toEqual(['heavenly', 'sierra']);
    expect(resortsForCorridor('sr88').map((r) => r.id)).toEqual(['kirkwood']);
    expect(getResortById('nope')).toBeNull();
  });
});

describe('Route to a resort', () => {
  it('includes the last-mile road: Palisades follows SR-89 N even when I-80 is clear', () => {
    const status = evaluateResort(resort('palisades'), context({ sr89_north: 'R-2' }));
    expect(status.primary.corridor.chainLevel).toBe('R-0');
    expect(status.primary.chainLevel).toBe('R-2');
    expect(status.primary.lastMile).toEqual([
      { road: 'sr89_north', label: 'SR-89 Truckee → Tahoe City', level: 'R-2' },
    ]);
    expect(status.primary.verdict.code).toBe('INSTALL CHAINS');
    // Backup also ends on SR-89 N, so it is no better: stay on the main route
    expect(status.recommended).toBe('primary');
  });

  it('suggests the backup route when it is better for this car', () => {
    const status = evaluateResort(resort('palisades'), context({ i80: 'CLOSED' }));
    expect(status.primary.verdict.code).toBe('ROAD CLOSED');
    expect(status.alternate!.verdict.code).toBe('GO');
    expect(status.recommended).toBe('alternate');
    expect(status.recommendationReason).toBe('I-80 is ROAD CLOSED for your car — US-50 is GO.');
  });

  it('keeps the main route when it is already GO', () => {
    const status = evaluateResort(resort('heavenly'), context());
    expect(status.primary.verdict.code).toBe('GO');
    expect(status.recommended).toBe('primary');
    expect(status.recommendationReason).toBeNull();
  });

  it('adds the last stretch to drive time and miles, including resorts before the corridor end', () => {
    const ctx = context();
    // I-80 from SF: 192 mi / 195 min to Truckee
    const northstar = evaluateResort(resort('northstar'), ctx).primary;
    expect(northstar.miles).toBe(199);
    expect(northstar.totalMinutes).toBe(210);
    expect(northstar.formattedDuration).toBe('3h 30m');

    const sugarBowl = evaluateResort(resort('sugar_bowl'), ctx).primary;
    expect(sugarBowl.miles).toBe(181);
    expect(sugarBowl.totalMinutes).toBe(182);
  });

  it('charges the chain delay of the worst stretch, not just the pass', () => {
    const clear = evaluateResort(resort('northstar'), context()).primary;
    const brockwayR2 = evaluateResort(resort('northstar'), context({ sr267: 'R-2' })).primary;
    expect(brockwayR2.totalMinutes - clear.totalMinutes).toBe(55);
  });

  it('treats an unknown last stretch as NO DATA, never clear', () => {
    const ctx = context();
    const i80 = ctx.corridors.find((c) => c.config.id === 'i80')!;
    i80.subConnectors = i80.subConnectors.map((s) =>
      s.id === 'sr267' ? { ...s, chainLevel: 'UNKNOWN' } : s,
    );
    const status = evaluateResort(resort('northstar'), ctx);
    expect(status.primary.chainLevel).toBe('UNKNOWN');
    expect(status.primary.verdict.code).toBe('NO DATA');
  });

  it('keeps the stale-data verdict when the pass data is old', () => {
    const status = evaluateResort(resort('kirkwood'), context({}, { dataAgeMinutes: 60 }));
    expect(status.primary.verdict.code).toBe('NO DATA');
    expect(status.primary.verdict.headline).toMatch(/old/);
    expect(status.recommended).toBe('primary');
  });

  it('uses the worse direction for a corridor driven as a last stretch', () => {
    // Sierra-at-Tahoe backup comes back over Echo Summit westbound
    const status = evaluateResort(
      resort('sierra'),
      context({}, { westbound: { us50: 'R-2' } }),
    );
    const us50Stretch = status.alternate!.lastMile.find((l) => l.road === 'us50')!;
    expect(us50Stretch.level).toBe('R-2');
  });

  it('builds navigation to the resort lot with the route stops, reversed for the trip home', () => {
    const toKirkwood = evaluateResort(resort('kirkwood'), context()).primary;
    const google = new URL(toKirkwood.googleMapsUrl);
    expect(google.searchParams.get('origin')).toBe('San Francisco, CA');
    expect(google.searchParams.get('destination')).toBe('38.6848,-120.0652');
    expect(google.searchParams.get('waypoints')).toBe('Jackson, CA|Pine Grove, CA');
    expect(new URL(toKirkwood.wazeUrl).searchParams.get('ll')).toBe('38.6848,-120.0652');

    const home = evaluateResort(
      resort('palisades'),
      context({}, { tripDirection: 'home' }),
    ).alternate!;
    const homeGoogle = new URL(home.googleMapsUrl);
    expect(homeGoogle.searchParams.get('origin')).toBe('39.1969,-120.2357');
    expect(homeGoogle.searchParams.get('destination')).toBe('San Francisco, CA');
    expect(homeGoogle.searchParams.get('waypoints')).toBe('Tahoma, CA|Meyers, CA');
    expect(new URL(home.wazeUrl).searchParams.get('ll')).toBe('37.7749,-122.4194');
  });
});
