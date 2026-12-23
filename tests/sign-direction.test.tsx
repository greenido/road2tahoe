import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CorridorCard } from '../src/components/CorridorCard';
import { splitSignsByDirection, synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import type { CorridorId, NormalizedCmsSign, TripDirection } from '../src/types/tahoe';

function sign(
  route: string,
  locationName: string,
  direction: string,
  text = 'ICE AND SNOW',
  corridorId: CorridorId = 'i80',
): NormalizedCmsSign {
  return {
    id: locationName,
    route,
    corridorId,
    locationName,
    nearbyPlace: '',
    direction,
    elevationFt: 6000,
    phase1Lines: [text],
    phase2Lines: [],
    updatedAt: '',
  };
}

// Directions as Caltrans reports them, highest sign first as in the app
const SIGNS = [
  sign('SR-267', 'National Ave', 'West'), // not a direction SR-267 has
  sign('I-80', 'Vista Point', 'West', 'HEAVY TRAFFIC'),
  sign('I-80', 'Rainbow', 'East', 'CHAINS REQUIRED'),
  sign('SR-267', 'Truckee Airport', 'South'),
  sign('I-80', 'Kingvale', 'West'),
];

const names = (signs: NormalizedCmsSign[]) => signs.map((s) => s.locationName);

describe('Signs by direction of travel', () => {
  it("matches each sign on its own road's directions", () => {
    const out = splitSignsByDirection(SIGNS, 'to_tahoe');
    expect(names(out.yours)).toEqual(['Rainbow', 'Truckee Airport', 'National Ave']);
    expect(names(out.opposite)).toEqual(['Vista Point', 'Kingvale']);

    const home = splitSignsByDirection(SIGNS, 'home');
    expect(names(home.yours)).toEqual(['Vista Point', 'Kingvale', 'National Ave']);
    expect(names(home.opposite)).toEqual(['Rainbow', 'Truckee Airport']);
  });

  it('keeps signs it cannot place: SR-89 is driven both ways, and some have no direction', () => {
    const signs = [
      sign('SR-89', 'Fairway Dr', 'South', 'CHAIN CONTROL', 'sr89'),
      sign('SR-89', 'Granlibakken', 'North', 'CHAIN CONTROL', 'sr89'),
      sign('US-50', 'Unknown', '', 'CAUTION', 'us50'),
    ];
    for (const trip of ['to_tahoe', 'home'] as TripDirection[]) {
      expect(splitSignsByDirection(signs, trip)).toEqual({ yours: signs, opposite: [] });
    }
  });
});

function renderI80(tripDirection: TripDirection, cmsSigns: NormalizedCmsSign[]) {
  const status = synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'sacramento',
    gpsCoords: null,
    vehicle: { drivetrain: 'awd', carryingChains: true },
    chainCheckpoints: [],
    cameras: [],
    cmsSigns,
    closures: [],
    weatherByPassId: {},
    alerts: [],
    tripDirection,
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
  return within(screen.getByTestId('corridor-card-i80'));
}

describe('Signs on a pass card', () => {
  it('leads with a sign for your direction', () => {
    const card = renderI80('to_tahoe', SIGNS);
    expect(card.getByText(/CMS Sign •/)).toHaveTextContent('Rainbow (East)');
  });

  it('leads with a westbound sign on the way home', () => {
    const card = renderI80('home', SIGNS);
    expect(card.getByText(/CMS Sign •/)).toHaveTextContent('Vista Point (West)');
  });

  it('shows signs for the other direction only in the details, labeled as such', () => {
    const card = renderI80('to_tahoe', [SIGNS[1]]);
    expect(card.queryByText(/CMS Sign •/)).not.toBeInTheDocument();
    expect(card.queryByText(/HEAVY TRAFFIC/)).not.toBeInTheDocument();

    fireEvent.click(card.getByRole('button', { name: /Forecast & closures/ }));
    expect(card.getByText('Signs in the other direction (1)')).toBeInTheDocument();
    expect(card.getByText(/HEAVY TRAFFIC/)).toBeInTheDocument();
  });
});
