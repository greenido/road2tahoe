import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

function createMockFetch(failing: (url: string) => boolean = () => false) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (failing(url)) {
      return new Response('upstream error', { status: 503 });
    }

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
                  elevation: '7221',
                  latitude: '39.3399',
                  longitude: '-120.3440',
                },
                statusData: {
                  status: 'R-0',
                  statusDescription: 'No chain controls are in effect.',
                },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.includes('cctvStatusD03')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              cctv: {
                index: '99',
                inService: 'true',
                location: {
                  district: '3',
                  route: 'I-80',
                  locationName: 'Hwy 80 at Donner Summit',
                  nearbyPlace: 'Truckee',
                  county: 'Nevada',
                  elevation: '7221',
                  milepost: '176.3',
                  latitude: '39.3399',
                  longitude: '-120.3440',
                },
                imageData: {
                  static: {
                    currentImageURL:
                      'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atdonnersummit/hwy80atdonnersummit.jpg',
                  },
                },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.includes('cctvStatus') || url.includes('cmsStatus') || url.includes('lcsStatus')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }

    if (url.includes('/points/')) {
      return new Response(
        JSON.stringify({
          properties: {
            forecast: 'https://api.weather.gov/gridpoints/STO/87,94/forecast',
          },
        }),
        { status: 200 },
      );
    }

    if (url.includes('/forecast')) {
      return new Response(
        JSON.stringify({
          properties: {
            periods: [
              {
                name: 'Today',
                temperature: 39,
                temperatureUnit: 'F',
                windSpeed: '5 mph',
                windDirection: 'NE',
                shortForecast: 'Sunny',
                probabilityOfPrecipitation: { value: 0 },
                isDaytime: true,
              },
            ],
          },
        }),
        { status: 200 },
      );
    }

    if (url.includes('/alerts/active')) {
      return new Response(JSON.stringify({ features: [] }), { status: 200 });
    }

    return new Response(JSON.stringify({}), { status: 200 });
  });
}

describe('<App /> integration across Routes, Cams, Map, and Prep tabs', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', createMockFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders all 4 Tahoe corridors, Mormon Emigrant Trail warning, and live weather', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument();
    });

    expect(screen.getByTestId('corridor-card-us50')).toBeInTheDocument();
    expect(screen.getByTestId('corridor-card-sr88')).toBeInTheDocument();
    expect(screen.getByTestId('corridor-card-sr89')).toBeInTheDocument();

    // SR-88 winter GPS trap warning
    expect(screen.getByTestId('winter-warning-sr88')).toHaveTextContent(
      /Mormon Emigrant Trail/i,
    );

    // Live summit temperature rendered
    await waitFor(() => {
      expect(screen.getAllByText('39°F').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('switches to Cams, Map, and Prep tabs, activates Storm Simulator banner, and persists gear checklist', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument();
    });

    // Switch to Cams tab
    fireEvent.click(screen.getByTestId('mobile-tab-cams'));
    expect(screen.getByTestId('cam-refresh-countdown')).toHaveTextContent(
      /Auto-refresh in/i,
    );
    expect(screen.getByText('Hwy 80 at Donner Summit')).toBeInTheDocument();

    // Switch to Map tab (loaded on demand) & verify Pass Elevation benchmarks
    fireEvent.click(screen.getByTestId('mobile-tab-map'));
    const chart = await screen.findByTestId('pass-elevation-chart');
    expect(chart).toHaveTextContent('7,259 ft');
    expect(chart).toHaveTextContent('7,199 ft');
    expect(chart).toHaveTextContent('7,382 ft');
    expect(chart).toHaveTextContent('8,574 ft');
    expect(chart).toHaveTextContent('6,800 ft');

    // Switch to Prep tab, toggle winter gear item, and activate R-2 Storm Simulator
    fireEvent.click(screen.getByTestId('mobile-tab-prep'));
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThanOrEqual(8);
    fireEvent.click(checkboxes[0]);
    expect(window.localStorage.getItem('r2t_winter_gear_v1')).toContain(
      'chains_fit_tested',
    );

    // Activate R-2 Storm Simulator and verify global high-contrast warning banner appears across tabs
    fireEvent.click(screen.getByTestId('sim-option-r2_sierra_storm'));
    expect(screen.getByTestId('simulator-banner')).toHaveTextContent(
      /STORM SIMULATOR ACTIVE/i,
    );

    // Return to Routes tab and confirm Simulator banner stays visible & SR-89 shows CLOSED
    fireEvent.click(screen.getByTestId('mobile-tab-routes'));
    expect(screen.getByTestId('simulator-banner')).toBeInTheDocument();
    expect(screen.getByTestId('corridor-card-sr89')).toHaveTextContent(
      'ROAD CLOSED',
    );
  });
});

describe('<App /> never shows missing or old data as live', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows NO DATA and a PARTIAL badge when the District 3 chain feed fails', async () => {
    vi.stubGlobal(
      'fetch',
      createMockFetch((url) => url.includes('ccStatusD03')),
    );
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('PARTIAL');
    });
    expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(
      /Chain controls \(I-80/,
    );
    const i80 = screen.getByTestId('corridor-card-i80');
    expect(within(i80).getAllByText('NO DATA').length).toBeGreaterThanOrEqual(1);
    expect(within(i80).queryByText('GO')).not.toBeInTheDocument();
  });

  it('shows OFFLINE and no verdicts when nothing can be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('OFFLINE');
    });
    expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(
      /Can't reach Caltrans/,
    );
    for (const id of ['i80', 'us50', 'sr88', 'sr89']) {
      expect(
        within(screen.getByTestId(`corridor-card-${id}`)).queryByText('GO'),
      ).not.toBeInTheDocument();
    }
  });

  it('refreshes when the app returns to the foreground after a few minutes', async () => {
    const fetchMock = createMockFetch();
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE');
    });
    const callsAfterFirstSync = fetchMock.mock.calls.length;

    const realNow = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(realNow + 3 * 60 * 1000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirstSync);
    });
  });

  it('switches to the trip home and remembers it', async () => {
    vi.stubGlobal('fetch', createMockFetch());
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('corridor-card-i80')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('trip-direction-home'));
    expect(screen.getByTestId('trip-direction-home')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(window.localStorage.getItem('r2t_trip_direction_v1')).toBe('"home"');
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent(
      /To Los Altos/,
    );
  });
});

describe('<App /> mountain-ready UX', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens with the saved snapshot when there is no signal', async () => {
    const savedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    window.localStorage.setItem(
      'r2t_live_snapshot_v1',
      JSON.stringify({
        version: 1,
        savedAt,
        chainRecordedAt: null,
        chainCheckpoints: [
          {
            id: 'donner-eb',
            route: 'I-80',
            corridorId: 'i80',
            locationName: 'Donner Summit',
            nearbyPlace: '',
            county: 'Nevada',
            direction: 'East',
            elevationFt: 7221,
            milepost: 176,
            latitude: 39.34,
            longitude: -120.34,
            level: 'R-1',
            description: 'R-1',
            updatedAt: '',
            statusSince: null,
          },
        ],
        cameras: [],
        cmsSigns: [],
        closures: [],
        weatherByPassId: {},
        alerts: [],
        failedFeeds: [],
      }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    render(<App />);

    // Snapshot data is on screen before (and after) the failed fetch
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent('R-1');
    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('OFFLINE');
    });
    expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(
      /showing data from 5m ago/,
    );
    expect(screen.getByTestId('corridor-card-i80')).toHaveTextContent('R-1');
  });

  it('saves a snapshot after a successful sync', async () => {
    vi.stubGlobal('fetch', createMockFetch());
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE');
    });
    const saved = JSON.parse(
      window.localStorage.getItem('r2t_live_snapshot_v1') ?? '{}',
    );
    expect(saved.version).toBe(1);
    // The mock answers both chain feeds with the same Donner checkpoint
    expect(saved.chainCheckpoints.length).toBeGreaterThan(0);
    expect(saved.chainCheckpoints[0].locationName).toBe('Donner Summit');
  });

  it('shows the pass overview and Waze links, with the SR-88 Waze warning', async () => {
    vi.stubGlobal('fetch', createMockFetch());
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE');
    });

    // Only I-80 has data in the mock feed; nothing is ranked before a resort is picked
    expect(screen.getByTestId('pass-overview-i80')).toHaveTextContent('GO');
    expect(screen.getByTestId('pass-overview-card')).not.toHaveTextContent(/Easiest/);
    expect(screen.getByTestId('waze-link-i80')).toHaveAttribute(
      'href',
      expect.stringContaining('https://www.waze.com/ul?ll=39.328%2C-120.1833'),
    );
    expect(screen.getByTestId('waze-note-sr88')).toHaveTextContent(/Mormon Emigrant/);
    expect(screen.queryByTestId('waze-note-i80')).not.toBeInTheDocument();
  });
});

describe('<App /> resort picker', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('fetch', createMockFetch());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the route to the picked resort, remembers it, and clears back to all passes', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('feed-health-pill')).toHaveTextContent('LIVE');
    });
    expect(screen.getByTestId('pass-overview-card')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('resort-picker'), {
      target: { value: 'northstar' },
    });
    const card = screen.getByTestId('resort-route-card');
    expect(card).toHaveTextContent('Northstar California');
    expect(card).toHaveTextContent('I-80 → SR-267 S at Truckee');
    expect(card).toHaveTextContent('Base 6,330 ft');
    expect(screen.getByTestId('resort-conditions-link')).toHaveAttribute(
      'href',
      expect.stringContaining('northstarcalifornia.com'),
    );
    expect(window.localStorage.getItem('r2t_resort_v1')).toBe('"northstar"');
    expect(screen.queryByTestId('pass-overview-card')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Clear resort and compare all passes'));
    expect(screen.getByTestId('pass-overview-card')).toBeInTheDocument();
    expect(window.localStorage.getItem('r2t_resort_v1')).toBe('null');
  });

  it('picks a resort from the chips on a corridor card', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('corridor-card-sr88')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('resort-chip-kirkwood'));
    expect(screen.getByTestId('resort-route-card')).toHaveTextContent(
      'Kirkwood Mountain Resort',
    );
    expect(screen.getByTestId('resort-picker')).toHaveValue('kirkwood');
  });
});
