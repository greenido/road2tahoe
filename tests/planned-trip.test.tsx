import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResortRouteCard } from '../src/components/ResortRouteCard';
import { DeparturePlanner } from '../src/components/DeparturePlanner';
import { PASS_ELEVATION_BENCHMARKS } from '../src/data/corridors';
import { RESORTS } from '../src/data/resorts';
import type { OutlookBlock, PassOutlook } from '../src/lib/outlook';
import { isPlannedTrip, planTrip, plannedVerdict } from '../src/lib/plan';
import { evaluateResort } from '../src/lib/resortRoutes';
import { synthesizeDashboard, type SynthesizeInput } from '../src/lib/synthesizeCorridors';
import type {
  ChainControlLevel,
  CorridorId,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  VehicleProfile,
} from '../src/types/tahoe';

const HOUR = 3600_000;
const NOW = Date.parse('2026-12-08T18:00:00Z'); // Tue 10 AM PST
const donner = PASS_ELEVATION_BENCHMARKS.find((p) => p.id === 'donner')!;
const AWD: VehicleProfile = { drivetrain: 'awd_snow', carryingChains: true };

/** 7 dry days with snowfall (inches) by block index; `known` = blocks with data. */
function outlook(passId: string, snow: Record<number, number> = {}, known = 56): PassOutlook {
  return {
    passId,
    updatedAt: new Date(NOW).toISOString(),
    blocks: Array.from({ length: 56 }, (_, i): OutlookBlock => ({
      start: new Date(NOW + i * 3 * HOUR).toISOString(),
      snowLevelFt: i < known ? 9000 : null,
      snowfallIn: i < known ? (snow[i] ?? 0) : null,
      precipChance: 0,
      gustMph: 10,
    })),
  };
}

const plan = (o: PassOutlook | undefined, departInHours: number, now = NOW) =>
  planTrip({
    outlook: o,
    pass: donner,
    now,
    departAt: NOW + departInHours * HOUR,
    minutesToPass: 240,
  });

describe('Judging a later trip by the forecast', () => {
  it('treats leaving within the hour as leaving now', () => {
    expect(isPlannedTrip(null, NOW)).toBe(false);
    expect(isPlannedTrip(NOW - HOUR, NOW)).toBe(false);
    expect(isPlannedTrip(NOW + HOUR / 2, NOW)).toBe(false);
    expect(isPlannedTrip(NOW + 2 * HOUR, NOW)).toBe(true);
  });

  it('looks at the crossing, not the departure', () => {
    // Snow 48-54 h out; leaving at 46 h crosses at 50 h, in the middle of it
    const storm = outlook('donner', { 16: 1.5, 17: 2 });
    expect(plan(storm, 46)).toMatchObject({ risk: 'likely', snowfallIn: 3.5 });
    expect(plan(storm, 30).risk).toBe('none');
    // Just after it stops, the road is still likely to be under controls
    expect(plan(storm, 54).risk).toBe('likely');
    expect(plan(storm, 72).risk).toBe('none');
  });

  it('says how early to leave to beat the storm, only when there is still time', () => {
    expect(plan(outlook('donner', { 16: 1, 17: 1 }), 48).leaveBy).toBe(NOW + 44 * HOUR);
    expect(plan(outlook('donner', { 0: 1, 1: 1, 2: 1 }), 3).leaveBy).toBeNull();
  });

  it('never calls a missing, old or too-short forecast snow-free', () => {
    expect(plan(undefined, 24).risk).toBe('unknown');
    expect(plan(outlook('donner'), 24, NOW + 19 * HOUR).risk).toBe('unknown');
    expect(plan(outlook('donner'), 200).risk).toBe('unknown');
    expect(plan(outlook('donner', {}, 10), 40).risk).toBe('unknown');
  });

  it('does not report a road closed or under controls now as simply fine', () => {
    const dry = plan(outlook('donner'), 24);
    expect(plannedVerdict(dry, 'R-0', AWD)).toMatchObject({ code: 'NO SNOW DUE', tone: 'ok' });
    expect(plannedVerdict(dry, 'R-2', AWD)).toMatchObject({ code: 'CHECK AGAIN', tone: 'caution' });
    expect(plannedVerdict(dry, 'CLOSED', AWD)).toMatchObject({ code: 'CLOSED NOW', tone: 'danger' });
  });

  it('says what the car would need if snow brings controls', () => {
    const snowy = plan(outlook('donner', { 9: 2 }), 24);
    expect(plannedVerdict(snowy, 'R-0', { drivetrain: '2wd', carryingChains: true }).detail).toMatch(
      /If R-2 goes up: Install chains/,
    );
    expect(plannedVerdict(snowy, 'R-0', null).detail).toMatch(/Pick your car/);
  });
});

function checkpoint(corridorId: CorridorId, level: ChainControlLevel): NormalizedChainCheckpoint {
  return {
    id: corridorId,
    route: corridorId,
    corridorId,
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

const crashSign: NormalizedCmsSign = {
  id: 'crash',
  route: 'I-80',
  corridorId: 'i80',
  locationName: 'Applegate',
  nearbyPlace: '',
  direction: 'East',
  elevationFt: 2000,
  phase1Lines: ['CRASH AHEAD', 'EXPECT DELAYS'],
  phase2Lines: [],
  updatedAt: '',
};

function dashboard(over: Partial<SynthesizeInput> = {}) {
  return synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'sacramento',
    gpsCoords: null,
    vehicle: AWD,
    chainCheckpoints: [
      checkpoint('i80', 'R-0'),
      checkpoint('us50', 'R-0'),
      checkpoint('sr89', 'R-0'),
    ],
    cameras: [],
    cmsSigns: [crashSign],
    closures: [],
    weatherByPassId: {},
    alerts: [],
    departAt: NOW,
    ...over,
  }).corridors;
}

/** Leaving in 48 h (Thu 10 AM), with snow on I-80 all that day. */
const snowyThursday = {
  departAt: NOW + 48 * HOUR,
  now: NOW,
  outlookByPassId: {
    donner: outlook('donner', { 15: 1, 16: 2, 17: 2, 18: 1 }),
    echo: outlook('echo'),
    emerald_bay: outlook('emerald_bay'),
  },
};

describe('Corridors and resorts for a later departure', () => {
  it("drops today's GO and today's crash sign for the forecast", () => {
    const today = dashboard().find((c) => c.config.id === 'i80')!;
    expect(today.verdict.code).toBe('GO');
    expect(today.travel.signDelay?.minutes).toBe(15);

    const later = dashboard({ planned: snowyThursday });
    const i80 = later.find((c) => c.config.id === 'i80')!;
    expect(i80.verdict.code).toBe('SNOW LIKELY');
    expect(i80.travel.signDelay).toBeNull();
    expect(i80.travel.delayReason).toMatch(/\+55m allowance for likely snow/);
    expect(i80.chainLevel).toBe('R-0'); // still today's level, shown as "Now"
    expect(later.find((c) => c.config.id === 'us50')!.verdict.code).toBe('NO SNOW DUE');
    // No forecast loaded for SR-88
    expect(later.find((c) => c.config.id === 'sr88')!.verdict.code).toBe('NO FORECAST');
  });

  it('leaves the simulator on its simulated levels', () => {
    const sim = dashboard({ simulatorMode: 'r2_sierra_storm', planned: snowyThursday });
    expect(sim.every((c) => c.plan === null)).toBe(true);
  });

  it('judges a resort route by its riskiest pass', () => {
    const resort = RESORTS.find((r) => r.id === 'homewood')!;
    const status = evaluateResort(resort, {
      corridors: dashboard({
        planned: {
          ...snowyThursday,
          outlookByPassId: {
            donner: outlook('donner'),
            echo: outlook('echo'),
            emerald_bay: outlook('emerald_bay', { 15: 2, 16: 2, 17: 2, 18: 2 }),
          },
        },
      }),
      vehicle: AWD,
      originId: 'sacramento',
      gpsCoords: null,
      tripDirection: 'to_tahoe',
    });
    const viaEmeraldBay = [status.primary, status.alternate].find((r) =>
      r?.route.lastMileRoads.includes('sr89'),
    )!;
    expect(viaEmeraldBay.verdict.code).toBe('SNOW LIKELY');
    expect(viaEmeraldBay.verdict.headline).toMatch(/Emerald Bay/);
  });

  it('tells the driver what their car would need, and what the time allows for', () => {
    const vehicle: VehicleProfile = { drivetrain: '2wd', carryingChains: true };
    const status = evaluateResort(RESORTS.find((r) => r.id === 'boreal')!, {
      corridors: dashboard({ vehicle, planned: snowyThursday }),
      vehicle,
      originId: 'sacramento',
      gpsCoords: null,
      tripDirection: 'to_tahoe',
    });
    render(<ResortRouteCard status={status} onClear={() => {}} />);
    const card = screen.getByTestId('resort-route-card');
    expect(card).toHaveTextContent('SNOW LIKELY');
    expect(card).toHaveTextContent('If R-2 goes up: Install chains');
    expect(card).toHaveTextContent('+55m for likely snow');
  });

  it('shows the trip on the planner strip', () => {
    render(
      <DeparturePlanner
        corridors={dashboard({ planned: snowyThursday })}
        outlookByPassId={snowyThursday.outlookByPassId}
        tripDirection="to_tahoe"
        now={NOW}
      />,
    );
    const i80 = screen.getByTestId('planner-i80');
    expect(i80).toHaveTextContent(/Snow likely at Donner Summit when you cross, about Thu/);
    expect(i80).toHaveTextContent(/leave Sacramento by about/);
    expect(i80.querySelectorAll('[data-crossing]')).toHaveLength(1);
  });
});
