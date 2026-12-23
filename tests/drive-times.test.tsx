import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { CORRIDOR_CONFIGS, ORIGIN_PRESETS } from '../src/data/corridors';
import {
  buildDirectionsUrls,
  computeTravelEstimate,
  getCorridorById,
} from '../src/lib/routing';
import { applySharedTripFromUrl, buildShareUrl, parseSharedTrip } from '../src/lib/share';
import { parsePacificTimestamp } from '../src/lib/time';
import { signDelayFor, typicalTraffic } from '../src/lib/traffic';
import type { NormalizedCmsSign } from '../src/types/tahoe';
import { createFeedFetch } from './helpers/feeds';

/** Pacific wall time → instant (PST, UTC-8, for the winter dates used here). */
const pst = (iso: string) => Date.parse(`${iso}-08:00`);

describe('Typical traffic by departure time', () => {
  it('adds Friday getaway traffic outbound and Sunday traffic coming home', () => {
    expect(typicalTraffic(pst('2026-12-04T16:00'), 'to_tahoe')).toEqual({
      factor: 1.45,
      label: 'Fri afternoon getaway traffic',
    });
    expect(typicalTraffic(pst('2026-12-06T15:00'), 'home').label).toBe(
      'Sun afternoon return traffic',
    );
    expect(typicalTraffic(pst('2026-12-05T06:30'), 'to_tahoe').label).toBe(
      'Sat morning ski traffic',
    );
  });

  it('is free flow at quiet times, with weekday commutes in between', () => {
    expect(typicalTraffic(pst('2026-12-08T11:00'), 'to_tahoe')).toEqual({ factor: 1, label: null });
    expect(typicalTraffic(pst('2026-12-05T22:00'), 'home')).toEqual({ factor: 1, label: null });
    expect(typicalTraffic(pst('2026-12-08T17:00'), 'to_tahoe').label).toBe('Tue commute traffic');
  });

  it('knows the ski holiday weekends', () => {
    // MLK 2027 is Mon Jan 18: Friday Jan 15 is the getaway, Monday the return
    expect(typicalTraffic(pst('2027-01-15T13:00'), 'to_tahoe').factor).toBe(1.6);
    expect(typicalTraffic(pst('2027-01-18T15:00'), 'home').label).toBe(
      'holiday-weekend return traffic',
    );
    // Thanksgiving 2026 is Nov 26: Wednesday out, Sunday back
    expect(typicalTraffic(pst('2026-11-25T14:00'), 'to_tahoe').factor).toBe(1.6);
    expect(typicalTraffic(pst('2026-11-29T16:00'), 'home').factor).toBe(1.6);
    expect(typicalTraffic(pst('2026-12-28T12:00'), 'to_tahoe').label).toBe('holiday-week traffic');
  });

  it('adds traffic to the drive time and explains it', () => {
    const i80 = getCorridorById('i80');
    const quiet = computeTravelEstimate(i80, 'san_francisco', null, 'R-0', [], 'to_tahoe', {
      departAt: pst('2026-12-08T11:00'),
    });
    const friday = computeTravelEstimate(i80, 'san_francisco', null, 'R-0', [], 'to_tahoe', {
      departAt: pst('2026-12-04T16:00'),
    });
    expect(quiet.trafficMinutes).toBe(0);
    expect(friday.trafficMinutes).toBe(Math.round(195 * 0.45));
    expect(friday.totalMinutes).toBe(195 + 88);
    expect(friday.delayReason).toMatch(/\+1h 28m typical Fri afternoon getaway traffic/);
    // A closed pass is a hold, not traffic
    const closed = computeTravelEstimate(i80, 'san_francisco', null, 'CLOSED', [], 'to_tahoe', {
      departAt: pst('2026-12-04T16:00'),
    });
    expect(closed.trafficMinutes).toBe(0);
  });
});

function sign(direction: string, ...lines: string[]): NormalizedCmsSign {
  return {
    id: lines.join('-'),
    route: 'I-80',
    corridorId: 'i80',
    locationName: 'Applegate',
    nearbyPlace: '',
    direction,
    elevationFt: 2000,
    phase1Lines: lines,
    phase2Lines: [],
    updatedAt: '',
  };
}

describe('Delays reported on Caltrans signs', () => {
  it('finds holds, escorts and spinouts for your direction only', () => {
    const signs = [
      sign('East', 'TRAFFIC HOLDS', 'AT KINGVALE'),
      sign('West', 'ESCORTS IN EFFECT'),
      sign('East', 'MINUTES TO:', 'TRUCKEE 35'),
    ];
    expect(signDelayFor(signs, 'East')).toEqual({ minutes: 30, text: 'TRAFFIC HOLDS AT KINGVALE' });
    expect(signDelayFor([sign('East', 'SPINOUT AHEAD', 'EXPECT DELAYS')], 'East')?.minutes).toBe(15);
    expect(signDelayFor([signs[1]], 'East')).toBeNull();
    expect(signDelayFor([signs[1]], null)?.minutes).toBe(30);
  });

  it('ignores everyday messages', () => {
    for (const text of [
      ['ICE AND SNOW', 'TAKE IT SLOW'],
      ['BIG RIG DRIVERS', 'STOP AND CHECK', 'YOUR BRAKES'],
      ['MINUTES TO:', 'WEST SAC 5', 'DWTN SAC 8'],
      ['HOLD YOUR SPEED'],
    ]) {
      expect(signDelayFor([sign('East', ...text)], 'East'), text.join(' ')).toBeNull();
    }
  });

  it('adds the sign delay to the drive time', () => {
    const est = computeTravelEstimate(getCorridorById('i80'), 'oakland', null, 'R-1', [], 'to_tahoe', {
      signDelay: { minutes: 30, text: 'TRAFFIC HOLDS AT KINGVALE' },
    });
    expect(est.totalMinutes).toBe(182 + 25 + 30);
    expect(est.delayReason).toMatch(/\+30m reported on Caltrans signs/);
  });
});

describe('Origins', () => {
  it('has a drive time from every preset to every pass', () => {
    for (const corridor of CORRIDOR_CONFIGS) {
      for (const preset of ORIGIN_PRESETS) {
        const base = corridor.baseRoutesByOrigin[preset.id];
        expect(base?.miles, `${corridor.id} from ${preset.id}`).toBeGreaterThan(50);
        expect(base?.baseMinutes, `${corridor.id} from ${preset.id}`).toBeGreaterThan(60);
      }
    }
  });

  it('routes from and back to a saved home', () => {
    const home = { lat: 37.44, lon: -122.16 };
    const tahoe = { lat: 39.2, lon: -120.2 };
    const est = computeTravelEstimate(getCorridorById('i80'), 'home', home, 'R-0');
    expect(est.originLabel).toBe('Home');
    const out = buildDirectionsUrls(tahoe, [], 'home', home);
    expect(out.googleMapsUrl).toContain('origin=37.44000%2C-122.16000');
    const back = buildDirectionsUrls(tahoe, [], 'home', home, 'home');
    expect(back.googleMapsUrl).toContain('destination=37.44000%2C-122.16000');
    expect(back.wazeUrl).toContain('ll=37.44%2C-122.16');
  });
});

describe('Share links', () => {
  it('carry only the resort and direction', () => {
    const url = buildShareUrl(
      { resort: 'palisades', dir: 'home' },
      'https://example.com/road2tahoe/?from=x#cams',
    );
    expect(url).toBe('https://example.com/road2tahoe/?resort=palisades&dir=home');
    expect(parseSharedTrip('?resort=palisades&dir=home')).toEqual({ resort: 'palisades', dir: 'home' });
    expect(parseSharedTrip('?resort=nowhere&dir=sideways')).toEqual({});
  });

  it('are applied to saved prefs on open, then dropped from the address bar', () => {
    const storage = new Map<string, string>();
    const replaceState = vi.fn();
    applySharedTripFromUrl({
      location: { search: '?resort=kirkwood&dir=home', pathname: '/road2tahoe/', hash: '' } as Location,
      history: { state: null, replaceState } as unknown as History,
      localStorage: { setItem: (k: string, v: string) => void storage.set(k, v) } as unknown as Storage,
    });
    expect(storage.get('r2t_resort_v1')).toBe('"kirkwood"');
    expect(storage.get('r2t_trip_direction_v1')).toBe('"home"');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/road2tahoe/');
  });
});

describe('<App /> first visit and departure time', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', createFeedFetch());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks where you start on the first visit, then remembers', async () => {
    const { unmount } = render(<App />);
    // The car comes first, then the start point: one question at a time
    expect(screen.queryByTestId('origin-prompt')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'AWD / 4WD (Standard Tires)' }));
    fireEvent.click(screen.getByRole('button', { name: 'No chains' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Walnut Creek' }));
    expect(screen.queryByTestId('origin-prompt')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('r2t_origin_v1')).toBe('"walnut_creek"');
    unmount();

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument());
    expect(screen.queryByTestId('origin-prompt')).not.toBeInTheDocument();
  });

  it('adds typical traffic for a later departure', async () => {
    window.localStorage.setItem('r2t_origin_v1', '"san_francisco"');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument());

    const input = screen.getByLabelText('Departure date and time');
    // A Friday 4 PM Pacific a week or more out, typed as the device's own
    // wall time (CI runs this in UTC and Asia/Tokyo too). Holiday Fridays
    // (Christmas week, MLK and Presidents' Day weekends) carry a holiday label
    // instead, so skip to the next ordinary one.
    let day = Date.now() + 8 * 24 * 3600 * 1000;
    const pacific = (ms: number, opts: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', ...opts }).format(ms);
    const fourPmPacific = (ms: number) =>
      parsePacificTimestamp(pacific(ms, { year: 'numeric', month: '2-digit', day: '2-digit' }), '16:00')!;
    while (
      pacific(day, { weekday: 'short' }) !== 'Fri' ||
      typicalTraffic(fourPmPacific(day).getTime(), 'to_tahoe').label !== 'Fri afternoon getaway traffic'
    ) {
      day += 24 * 3600 * 1000;
    }
    const d = fourPmPacific(day);
    const pad = (n: number) => String(n).padStart(2, '0');
    fireEvent.change(input, {
      target: {
        value: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
      },
    });
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent(
      /typical Fri afternoon getaway traffic/,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Now' }));
    expect(screen.getByLabelText('Departure date and time')).toHaveValue('');
  });

  it('saves the current location as home and uses it', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({ coords: { latitude: 37.44, longitude: -122.16 } } as GeolocationPosition),
    );
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
    window.localStorage.setItem('r2t_origin_v1', '"oakland"');
    render(<App />);
    await waitFor(() => expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Departure origin'), { target: { value: 'set_home' } });
    expect(getCurrentPosition).toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem('r2t_home_v1')!)).toEqual({ lat: 37.44, lon: -122.16 });
    expect(window.localStorage.getItem('r2t_origin_v1')).toBe('"home"');
    expect(screen.getByLabelText('Departure origin')).toHaveValue('home');
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent(/From Home/);
  });
});
