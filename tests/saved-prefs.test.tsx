import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

/** Minimal healthy feeds: one clear Donner checkpoint, empty everything else. */
function okFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('ccStatus')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              cc: {
                index: '80-donner',
                inService: 'true',
                location: {
                  route: 'I-80',
                  locationName: 'Donner Summit',
                  county: 'Nevada',
                  direction: 'East',
                  elevation: '7221',
                  latitude: '39.3399',
                  longitude: '-120.3440',
                },
                statusData: { status: 'R-0', statusDescription: 'No chain controls are in effect.' },
              },
            },
          ],
        }),
      );
    }
    if (url.includes('/alerts/active')) return new Response(JSON.stringify({ features: [] }));
    if (url.includes('weather.gov')) return new Response(JSON.stringify({ properties: { periods: [] } }));
    return new Response(JSON.stringify({ data: [] }));
  });
}

const BAD_VALUES: Array<[string, string]> = [
  ['r2t_trip_direction_v1', '"sideways"'],
  ['r2t_trip_direction_v1', '42'],
  ['r2t_origin_v1', '"reno"'],
  ['r2t_vehicle_v1', '{"drivetrain":"tank","carryingChains":"yes"}'],
  ['r2t_vehicle_v1', 'null'],
  ['r2t_resort_v1', '"mt_rose"'],
  ['r2t_resort_v1', '{"id":"palisades"}'],
  ['r2t_winter_gear_v1', '"not-an-array"'],
  ['r2t_trip_direction_v1', '{not json'],
  ['r2t_text_size_v1', '"huge"'],
  ['r2t_text_size_v1', '1.5'],
];

describe('Bad saved preferences never crash the app', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', okFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(BAD_VALUES)('falls back to defaults when %s = %s', async (key, raw) => {
    window.localStorage.setItem(key, raw);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE');
    });
    expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument();
    expect(screen.getByTestId('trip-direction-to_tahoe')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByTestId('resort-picker')).toHaveValue('');
    expect(document.documentElement.style.fontSize).toBe('');

    // Every tab still renders with the bad value in place
    for (const tab of ['cams', 'map', 'prep', 'routes']) {
      fireEvent.click(screen.getByTestId(`mobile-tab-${tab}`));
    }
    expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument();
  });

  it('keeps valid saved values', async () => {
    window.localStorage.setItem('r2t_trip_direction_v1', '"home"');
    window.localStorage.setItem('r2t_resort_v1', '"kirkwood"');
    window.localStorage.setItem('r2t_origin_v1', '"oakland"');
    window.localStorage.setItem(
      'r2t_vehicle_v1',
      '{"drivetrain":"2wd","carryingChains":false}',
    );
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('resort-route-card')).toBeInTheDocument();
    });
    expect(screen.getByTestId('trip-direction-home')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Departure origin')).toHaveValue('oakland');
    expect(screen.getByLabelText('Vehicle drivetrain and tires')).toHaveValue('2wd');
    expect(screen.getByText('No Chains')).toBeInTheDocument();
  });
});

describe('Trip direction toggle keyboard behavior (ARIA radio group)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', okFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('moves the selection with arrow keys and keeps only the selected option tabbable', async () => {
    render(<App />);
    const toTahoe = screen.getByTestId('trip-direction-to_tahoe');
    const home = screen.getByTestId('trip-direction-home');

    expect(toTahoe).toHaveAttribute('tabindex', '0');
    expect(home).toHaveAttribute('tabindex', '-1');

    toTahoe.focus();
    fireEvent.keyDown(toTahoe, { key: 'ArrowRight' });
    expect(home).toHaveAttribute('aria-checked', 'true');
    expect(home).toHaveFocus();
    expect(home).toHaveAttribute('tabindex', '0');
    expect(toTahoe).toHaveAttribute('tabindex', '-1');

    // Wraps around, and Up/Left go the other way
    fireEvent.keyDown(home, { key: 'ArrowDown' });
    expect(toTahoe).toHaveAttribute('aria-checked', 'true');
    expect(toTahoe).toHaveFocus();
    fireEvent.keyDown(toTahoe, { key: 'ArrowLeft' });
    expect(home).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(home, { key: 'ArrowUp' });
    expect(toTahoe).toHaveAttribute('aria-checked', 'true');

    // Other keys do nothing
    fireEvent.keyDown(toTahoe, { key: 'a' });
    expect(toTahoe).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Text size control', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', okFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('steps through larger sizes, saves the choice, and wraps back to normal', () => {
    const { unmount } = render(<App />);
    const button = screen.getByTestId('text-size-button');
    const root = document.documentElement;

    expect(root.style.fontSize).toBe('');
    expect(button).toHaveAccessibleName('Text size: Normal. Change to Large');

    fireEvent.click(button);
    expect(root.style.fontSize).toBe('112.5%');
    expect(window.localStorage.getItem('r2t_text_size_v1')).toBe('"large"');

    fireEvent.click(button);
    expect(root.style.fontSize).toBe('125%');
    fireEvent.click(button);
    expect(root.style.fontSize).toBe('150%');
    expect(button).toHaveAccessibleName('Text size: Largest. Change to Normal');

    fireEvent.click(button);
    expect(root.style.fontSize).toBe('');
    expect(window.localStorage.getItem('r2t_text_size_v1')).toBe('"normal"');

    fireEvent.click(button);
    unmount();
    // Unmounting removes the override so it can't leak.
    expect(root.style.fontSize).toBe('');
  });

  it('restores a saved size on load', () => {
    window.localStorage.setItem('r2t_text_size_v1', '"larger"');
    render(<App />);
    expect(document.documentElement.style.fontSize).toBe('125%');
    expect(screen.getByTestId('text-size-button')).toHaveAccessibleName(
      'Text size: Larger. Change to Largest',
    );
  });

  it('uses no fixed-pixel font sizes, which the control could not scale', () => {
    const sources = import.meta.glob('../src/**/*.{ts,tsx,css}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    const offenders = Object.entries(sources).flatMap(([file, src]) =>
      (src.match(/text-\[\d+(\.\d+)?px\]|font-size:\s*\d+(\.\d+)?px/g) ?? []).map(
        (hit) => `${file}: ${hit}`,
      ),
    );
    expect(offenders).toEqual([]);
  });
});
