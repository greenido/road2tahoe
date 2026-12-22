import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { evaluateVehicleVerdict } from '../src/lib/verdict';
import { createFeedFetch } from './helpers/feeds';

describe('Verdicts before the car is known', () => {
  it('never says GO under chain controls', () => {
    for (const level of ['R-1', 'R-2', 'R-3'] as const) {
      expect(evaluateVehicleVerdict(level, null), level).toMatchObject({
        code: 'PICK CAR',
        tone: 'caution',
      });
    }
  });

  it('still reports what is true for every car', () => {
    expect(evaluateVehicleVerdict('R-0', null).code).toBe('GO');
    expect(evaluateVehicleVerdict('CLOSED', null).code).toBe('ROAD CLOSED');
    expect(evaluateVehicleVerdict('UNKNOWN', null).code).toBe('NO DATA');
  });
});

describe('<App /> asks for the car on the first visit', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', createFeedFetch({ donnerLevel: 'R-2' }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const live = () =>
    waitFor(() => expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE'));

  it('shows no GO on an R-2 shared link until the car is answered, then remembers it', async () => {
    window.localStorage.setItem('r2t_resort_v1', '"boreal"'); // as a shared link does
    const { unmount } = render(<App />);
    await live();
    const card = screen.getByTestId('resort-route-card');
    expect(card).toHaveTextContent('PICK CAR');
    expect(card).not.toHaveTextContent('GO');

    // One answer is not enough
    fireEvent.click(screen.getByRole('button', { name: '2WD (All-Season / Summer)' }));
    expect(screen.getByTestId('vehicle-prompt')).toBeInTheDocument();
    expect(window.localStorage.getItem('r2t_vehicle_v1')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'No chains' }));
    expect(screen.queryByTestId('vehicle-prompt')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('TURN BACK');
    unmount();

    render(<App />);
    expect(screen.queryByTestId('vehicle-prompt')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Vehicle drivetrain and tires')).toHaveValue('2wd');
  });

  it('assumes no chains when the car is picked in the header instead', async () => {
    render(<App />);
    await live();
    expect(screen.getByRole('button', { name: 'Chains?' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Vehicle drivetrain and tires'), {
      target: { value: 'awd_snow' },
    });
    expect(screen.getByRole('button', { name: 'No Chains' })).toBeEnabled();
    expect(screen.getByTestId('pass-overview-i80')).toHaveTextContent('CARRY CHAINS');
  });

  it('does not send anyone on a detour before the car is known', async () => {
    window.localStorage.setItem('r2t_resort_v1', '"palisades"');
    render(<App />);
    await live();
    expect(screen.queryByTestId('resort-recommendation-reason')).not.toBeInTheDocument();
  });
});
