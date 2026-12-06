import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PassOverviewCard } from '../src/components/PassOverviewCard';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import type {
  ChainControlLevel,
  CorridorId,
  NormalizedChainCheckpoint,
} from '../src/types/tahoe';

function cp(corridorId: CorridorId, level: ChainControlLevel): NormalizedChainCheckpoint {
  return {
    id: `${corridorId}-${level}`,
    route: corridorId,
    corridorId,
    locationName: 'x',
    nearbyPlace: '',
    county: '',
    direction: 'East',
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

function corridorsWith(
  levels: Partial<Record<CorridorId, ChainControlLevel>>,
  vehicle = { drivetrain: '2wd' as const, carryingChains: true },
) {
  return synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle,
    chainCheckpoints: Object.entries(levels).map(([id, level]) =>
      cp(id as CorridorId, level!),
    ),
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
  }).corridors;
}

const order = (container: HTMLElement) =>
  within(container)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('button')!.dataset.testid);

describe('Pass overview before a resort is picked', () => {
  it('lists every pass in a fixed order with your verdict, and no drive times', () => {
    // US-50 is the only pass this car can drive without chaining; it must
    // still not jump ahead, because each pass ends somewhere different.
    const corridors = corridorsWith({ i80: 'R-2', us50: 'R-0', sr88: 'R-1', sr89: 'R-1' });
    render(<PassOverviewCard corridors={corridors} />);
    const card = screen.getByTestId('pass-overview-card');

    expect(order(card)).toEqual([
      'pass-overview-i80',
      'pass-overview-us50',
      'pass-overview-sr88',
      'pass-overview-sr89',
    ]);
    expect(card).not.toHaveTextContent(/easiest|best pass/i);
    expect(card).not.toHaveTextContent(/\d+h( \d+m)?\b/);
    expect(screen.getByTestId('pass-overview-us50')).toHaveTextContent('GO');
    expect(screen.getByTestId('pass-overview-i80')).toHaveTextContent('INSTALL CHAINS');
    expect(screen.getByTestId('pick-resort-prompt')).toHaveTextContent(
      /Pick where you're skiing/,
    );
  });

  it('says there is no data instead of prompting, when no pass has data', () => {
    render(<PassOverviewCard corridors={corridorsWith({})} />);
    expect(screen.getByTestId('pass-overview-card')).toHaveTextContent(
      'There is no current chain-control data',
    );
    expect(screen.queryByTestId('pick-resort-prompt')).not.toBeInTheDocument();
  });
});
