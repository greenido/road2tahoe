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

    // Switch to Map tab & verify Pass Elevation benchmarks
    fireEvent.click(screen.getByTestId('mobile-tab-map'));
    const chart = screen.getByTestId('pass-elevation-chart');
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
