import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  CAMERA_LIST_KEY,
  CAMERA_LIST_MAX_AGE_MS,
  isCameraListFresh,
  loadCameraList,
} from '../src/lib/cameraList';
import { fetchJson } from '../src/lib/fetchJson';
import { loadSnapshot, SNAPSHOT_STORAGE_KEY } from '../src/lib/snapshot';
import { createFeedFetch, type FeedOptions } from './helpers/feeds';

const pill = () => screen.getByTestId('feed-health-pill');
const i80 = () => screen.getByTestId('corridor-card-i80');
const refresh = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Refresh live road and weather feeds' }));

function start(options: FeedOptions = {}) {
  const fetchMock = createFeedFetch(options);
  vi.stubGlobal('fetch', fetchMock);
  const view = render(<App />);
  const requested = (part: string) =>
    fetchMock.mock.calls.filter(([url]) => String(url).includes(part)).length;
  return { ...view, requested };
}

/** A gate that holds every matching URL until opened. */
function gateFor(pattern: RegExp) {
  let open = () => {};
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, gate: (url: string) => (pattern.test(url) ? held : undefined) };
}

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Chain controls load first', () => {
  it('asks for nothing else from Caltrans until chain levels are in, webcams last', async () => {
    const chains = gateFor(/ccStatus/);
    const roads = gateFor(/lcsStatus/);
    const { requested } = start({ gate: (url) => chains.gate(url) ?? roads.gate(url) });
    await waitFor(() => expect(requested('ccStatus')).toBe(2));
    expect(requested('lcsStatus') + requested('cmsStatus') + requested('cctvStatus')).toBe(0);

    chains.open();
    await waitFor(() => expect(requested('lcsStatus')).toBe(2));
    expect(requested('cctvStatus')).toBe(0);

    roads.open();
    await waitFor(() => expect(requested('cctvStatus')).toBe(2));
    expect(requested('cctvStatusD04')).toBe(0);
  });

  it('shows chain levels while the rest is stuck, but no GO until closures are in', async () => {
    const rest = gateFor(/lcsStatus|cmsStatus|weather\.gov/);
    start({ gate: rest.gate });
    await waitFor(() => expect(i80()).toHaveTextContent('R-0 CLEAR'));
    expect(within(i80()).getByText('CHECKING')).toBeInTheDocument();
    expect(within(i80()).queryByText('GO')).not.toBeInTheDocument();
    expect(screen.getByTestId('pass-overview-card')).not.toHaveTextContent(/no current chain-control data/);
    expect(screen.getByTestId('departure-planner')).toHaveTextContent('Loading the snow forecast');
    expect(pill()).toHaveTextContent('SYNCING');

    rest.open();
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(within(i80()).getByText('GO')).toBeInTheDocument();
  });

  it('shows a restriction right away, on the resort route too', async () => {
    window.localStorage.setItem('r2t_vehicle_v1', '{"drivetrain":"2wd","carryingChains":true}');
    window.localStorage.setItem('r2t_resort_v1', '"boreal"');
    start({ donnerLevel: 'R-2', gate: gateFor(/lcsStatus|cmsStatus|weather\.gov/).gate });
    await waitFor(() => expect(i80()).toHaveTextContent('INSTALL CHAINS'));
    expect(screen.getByTestId('resort-route-recommended')).toHaveTextContent('INSTALL CHAINS');
  });

  it('keeps GO during a refresh while the closures on screen are minutes old', async () => {
    const options: FeedOptions = {};
    const { requested } = start(options);
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    options.gate = gateFor(/lcsStatus/).gate;
    refresh();
    await waitFor(() => expect(requested('lcsStatus')).toBe(4));
    expect(within(i80()).getByText('GO')).toBeInTheDocument();
  });
});

describe('Webcam list', () => {
  it('is downloaded once a day, not on every refresh or visit', async () => {
    const { requested, unmount } = start();
    await waitFor(() => expect(window.localStorage.getItem(CAMERA_LIST_KEY)).not.toBeNull());
    expect(screen.getByTestId('mobile-tab-cams')).toHaveTextContent('5'); // Donner + 4 Bay Bridge
    refresh();
    await waitFor(() => expect(requested('ccStatus')).toBe(4));
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(requested('cctvStatus')).toBe(2);
    unmount();

    // Next visit: on screen at once, from the device
    const next = start({ gate: gateFor(/./).gate });
    expect(screen.getByTestId('mobile-tab-cams')).toHaveTextContent('5');
    next.unmount();

    // A day later it is downloaded again
    const saved = JSON.parse(window.localStorage.getItem(CAMERA_LIST_KEY)!);
    window.localStorage.setItem(
      CAMERA_LIST_KEY,
      JSON.stringify({ ...saved, savedAt: Date.now() - CAMERA_LIST_MAX_AGE_MS - 1 }),
    );
    const later = start();
    await waitFor(() => expect(later.requested('cctvStatus')).toBe(2));
  });

  it('keeps the saved list when an update of it fails', async () => {
    const camera = { id: 'a', name: 'Saved cam', imageUrl: 'https://example.com/a.jpg', filterGroup: 'i80' };
    window.localStorage.setItem(CAMERA_LIST_KEY, JSON.stringify({ savedAt: 1, cameras: [camera] }));
    start({ failWhen: (url) => url.includes('cctvStatus') });
    await waitFor(() => expect(pill()).toHaveTextContent('PARTIAL'));
    expect(screen.getByTestId('mobile-tab-cams')).toHaveTextContent('5');
    expect(loadCameraList()?.savedAt).toBe(1);
  });

  it('ignores a corrupt list and a timestamp from the future', () => {
    for (const bad of ['{not json', 'null', '{"savedAt":1}', '{"savedAt":1,"cameras":[{"id":5}]}']) {
      window.localStorage.setItem(CAMERA_LIST_KEY, bad);
      expect(loadCameraList(), bad).toBeNull();
    }
    expect(isCameraListFresh(Date.now() + 60_000)).toBe(false);
    expect(isCameraListFresh(null)).toBe(false);
  });
});

describe('When requests fail or hang', () => {
  it('keeps a storm warning on screen when alerts or the whole connection fail', async () => {
    const options: FeedOptions = { alert: 'Heavy snow above 6,000 ft' };
    start(options);
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(screen.getByTestId('sierra-alerts-banner')).toHaveTextContent('Heavy snow');

    options.failWhen = (url) => url.includes('/alerts/');
    refresh();
    await waitFor(() => expect(pill()).toHaveTextContent('PARTIAL'));
    expect(screen.getByTestId('sierra-alerts-banner')).toHaveTextContent('Heavy snow');

    options.offline = true;
    refresh();
    await waitFor(() => expect(pill()).toHaveTextContent('OFFLINE'));
    expect(screen.getByTestId('sierra-alerts-banner')).toHaveTextContent('Heavy snow');
  });

  it('gives up on a request, or a response body, that never finishes', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    await expect(fetchJson('https://example.com', { timeoutMs: 10 })).rejects.toThrow(/timed out/);

    vi.stubGlobal('fetch', async () => ({ ok: true, json: () => new Promise(() => {}) }));
    await expect(fetchJson('https://example.com', { timeoutMs: 10 })).rejects.toThrow(/timed out/);
  });

  it('passes on a cancelled refresh to the request', async () => {
    let seen: AbortSignal | undefined;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      seen = init.signal!;
      return new Promise((_, reject) =>
        seen!.addEventListener('abort', () => reject(new DOMException('stop', 'AbortError'))),
      );
    });
    const controller = new AbortController();
    const request = fetchJson('https://example.com', { signal: controller.signal });
    act(() => controller.abort());
    await expect(request).rejects.toThrow('stop');
    expect(seen!.aborted).toBe(true);
  });

  it('still reads a snapshot saved by the previous version', () => {
    window.localStorage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        savedAt: new Date().toISOString(),
        chainRecordedAt: null,
        chainCheckpoints: [],
        cameras: [],
        cmsSigns: [],
        closures: [],
        weatherByPassId: {},
        alerts: [],
        failedFeeds: ['cctvD04', 'lcsD03'],
      }),
    );
    expect(loadSnapshot()?.failedFeeds).toEqual(['lcsD03']);
  });
});
