import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CorridorCard } from '../src/components/CorridorCard';
import { sortByUrgency } from '../src/lib/signUrgency';
import { splitSignsByDirection, synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import type { NormalizedCmsSign } from '../src/types/tahoe';

/** Pages are split by "//" and lines by "/", as in the messages below. */
function sign(message: string, route = 'I-80', direction = 'West'): NormalizedCmsSign {
  const [phase1Lines, phase2Lines = []] = message
    .split(' // ')
    .map((page) => page.split(' / '));
  return {
    id: message + direction,
    route,
    corridorId: route === 'US-50' ? 'us50' : 'i80',
    locationName: `At ${message}`,
    nearbyPlace: '',
    direction,
    elevationFt: 6000,
    phase1Lines,
    phase2Lines,
    updatedAt: '',
  };
}

const text = (s: NormalizedCmsSign) =>
  [s.phase1Lines, s.phase2Lines].filter((p) => p.length).map((p) => p.join(' / ')).join(' // ');
const order = (messages: string[], route?: string) =>
  sortByUrgency(messages.map((m) => sign(m, route))).map(text);

// Wording taken from live Caltrans signs, most urgent first
const RANKED = [
  'I-80 EASTBOUND / CLOSED AT COLFAX',
  'HEAVY TRAFFIC / PREPARE TO STOP',
  'CHAIN CONTROL / 25 MPH MAX / ALL VEHICLES',
  'ICE AND SNOW / TAKE IT SLOW',
  'BIG RIGS / STOP AND CHECK / YOUR BRAKES',
  "DON'T DUI // 4 DUI DEATHS / EVERY DAY IN CA",
];

describe('Sign urgency', () => {
  it('ranks closures, delays, chains, ice, everything else, then campaigns', () => {
    expect(order([...RANKED].reverse())).toEqual(RANKED);
  });

  it.each([
    ['traffic holds', 'TRAFFIC HELD / AT KINGVALE', 'CRASH AHEAD / EXPECT DELAYS'],
    ['a crash', 'CRASH AHEAD', 'CHAINS REQUIRED'],
    ['slow traffic', 'SLOW / TRAFFIC / AHEAD', 'CHAINS REQUIRED'],
    ['a blocked lane', 'RIGHT LANE / CLOSED AHEAD', 'ICE AND SNOW'],
    ['an urgent second page', 'NARROW LANES / AHEAD // HEAVY TRAFFIC / EXPECT DELAYS', 'ICE AND SNOW'],
    ['a delay given in minutes', '20 MIN DELAY / AT SUMMIT', 'ICE AND SNOW'],
    ['wording we have not seen', 'SOMETHING / UNUSUAL', 'MINUTES TO: / TRUCKEE 36'],
  ])('puts %s first', (_, urgent, lesser) => {
    expect(order([lesser, urgent])).toEqual([urgent, lesser]);
  });

  it.each([
    ['a closed rest area', 'REST AREA / CLOSED / 7 MILES AHEAD'],
    ['a closed ramp', 'EXIT 188 / CLOSED'],
    ['brake checks', 'BIG RIGS / STOP AND CHECK / YOUR BRAKES'],
    ['a keep-right reminder', 'SLOW TRAFFIC / KEEP RIGHT'],
    ['travel times', 'DOUGLAS 6 MIN / BUS 80 16 MIN / I-5 26 MIN'],
  ])('does not mistake %s for something urgent', (_, message) => {
    expect(order([message, 'ICE AND SNOW'])).toEqual(['ICE AND SNOW', message]);
  });

  it("does not let another road's chain controls outrank this road's ice", () => {
    const other = '89N / 89S / CHAIN CONTROL';
    const ice = 'CAUTION / ICE AND SNOW';
    expect(order([ice, other], 'US-50')).toEqual([ice, other]);
    expect(order([ice, other], 'SR-89')).toEqual([other, ice]);
    // Still about this road when only the second page names another one
    const both = 'CHAIN CONTROL / 25 MPH MAX // SR28 / CHAINS REQUIRED';
    expect(order([ice, both], 'SR-89')).toEqual([both, ice]);
  });

  it('keeps the highest sign first when equally urgent', () => {
    const same = ['ICE AND SNOW / HIGH', 'ICE AND SNOW / LOW'];
    expect(order(same)).toEqual(same);
  });
});

describe('Urgent signs with direction of travel', () => {
  it('never moves a sign for the other direction ahead of yours', () => {
    const mine = sign("DON'T DUI", 'I-80', 'East');
    const crash = sign('CRASH AHEAD', 'I-80', 'West');
    expect(splitSignsByDirection([crash, mine], 'to_tahoe')).toEqual({
      yours: [mine],
      opposite: [crash],
    });
  });

  it('prefers a sign sure to face you when equally urgent, but not over urgency', () => {
    const unsure = sign('ICE AND SNOW', 'SR-267', 'West'); // not a direction SR-267 has
    const sure = sign('ICE AND SNOW', 'I-80', 'West');
    const campaign = sign("DON'T DUI", 'I-80', 'West');
    expect(splitSignsByDirection([unsure, campaign, sure], 'home').yours).toEqual([
      sure,
      unsure,
      campaign,
    ]);
  });

  it('leads the pass card, and the details show both pages of a message', () => {
    const status = synthesizeDashboard({
      simulatorMode: 'live',
      originId: 'sacramento',
      gpsCoords: null,
      vehicle: { drivetrain: 'awd', carryingChains: true },
      chainCheckpoints: [],
      cameras: [],
      cmsSigns: [
        sign("DON'T DUI // 4 DUI DEATHS / EVERY DAY IN CA"),
        sign('ICE AND SNOW'),
        sign('HEAVY TRAFFIC / PREPARE TO STOP'),
      ],
      closures: [],
      weatherByPassId: {},
      alerts: [],
      tripDirection: 'home',
    }).corridors.find((c) => c.config.id === 'i80')!;
    render(
      <CorridorCard
        status={status}
        cameraRefreshBucket={0}
        onZoomCamera={() => {}}
        onOpenCorridorCams={() => {}}
        onFocusCorridorMap={() => {}}
      />,
    );
    const card = within(screen.getByTestId('corridor-card-i80'));
    expect(card.getByText(/CMS Sign •/)).toHaveTextContent('HEAVY TRAFFIC');

    fireEvent.click(card.getByRole('button', { name: /Forecast & closures/ }));
    expect(card.getByText("DON'T DUI — 4 DUI DEATHS / EVERY DAY IN CA")).toBeInTheDocument();
  });
});
