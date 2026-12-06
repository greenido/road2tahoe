import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFeedFetch, type FeedOptions } from './helpers/feeds';

const CORRIDORS = ['i80', 'us50', 'sr88', 'sr89'];
const pill = () => screen.getByTestId('feed-health-pill');
const card = (id: string) => screen.getByTestId(`corridor-card-${id}`);
const refreshButton = () =>
  screen.getByRole('button', { name: 'Refresh live road and weather feeds' });

async function renderLive(options: FeedOptions = {}) {
  const fetchMock = createFeedFetch(options);
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
  return fetchMock;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Data that ages out while the app is open', () => {
  it('turns every verdict to NO DATA and stops recommending once data passes 20 minutes', async () => {
    // Fake only the clock and intervals; RTL's waitFor still needs real setTimeout.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await renderLive();
    expect(within(card('i80')).getByText('GO')).toBeInTheDocument();
    expect(screen.getByTestId('pick-resort-prompt')).toBeInTheDocument();

    // 21 minutes pass with no successful sync (e.g. the phone slept)
    vi.setSystemTime(Date.now() + 21 * 60 * 1000);
    act(() => {
      vi.advanceTimersByTime(30 * 1000); // the 30 s age tick
    });

    expect(pill()).toHaveTextContent('STALE');
    expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(/Live data is 21m ago/);
    for (const id of CORRIDORS) {
      expect(within(card(id)).queryByText('GO')).not.toBeInTheDocument();
      expect(within(card(id)).getAllByText('NO DATA').length).toBeGreaterThan(0);
    }
    expect(within(card('i80')).getByText(/last known clear \(R-0\)/)).toBeInTheDocument();
    expect(screen.getByTestId('pass-overview-card')).toHaveTextContent('There is no current chain-control data');
  });

  it('is STALE right away when Caltrans itself says its file is old, even on a fresh sync', async () => {
    const fetchMock = createFeedFetch({ recordedAt: new Date(Date.now() - 30 * 60 * 1000) });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    await waitFor(() => expect(pill()).toHaveTextContent('STALE'));
    expect(screen.getByTestId('sync-timestamp')).toHaveTextContent('30m ago');
    expect(within(card('i80')).queryByText('GO')).not.toBeInTheDocument();
  });
});

describe('Losing signal after a good sync', () => {
  it('keeps the last good data on screen, shows OFFLINE, and does not overwrite the snapshot', async () => {
    const options: FeedOptions = { donnerLevel: 'R-1' };
    const fetchMock = createFeedFetch(options);
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(card('i80')).toHaveTextContent('R-1');
    const snapshotBefore = window.localStorage.getItem('r2t_live_snapshot_v1');

    options.offline = true;
    fireEvent.click(refreshButton());

    await waitFor(() => expect(pill()).toHaveTextContent('OFFLINE'));
    expect(screen.getByTestId('feed-status-banner')).toHaveTextContent(/showing data from/);
    expect(card('i80')).toHaveTextContent('R-1');
    expect(window.localStorage.getItem('r2t_live_snapshot_v1')).toBe(snapshotBefore);
  });

  it('keeps a pass forecast from the last sync when only that forecast fails', async () => {
    const options: FeedOptions = { tempF: 39 };
    vi.stubGlobal('fetch', createFeedFetch(options));
    render(<App />);
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(within(card('i80')).getByText('39°F')).toBeInTheDocument();

    options.tempF = 12;
    // Donner's forecast grid fails; the other passes answer with 12°F
    options.failWhen = (url) => url.includes('/gridpoints/STO/87,94/forecast');
    fireEvent.click(refreshButton());

    await waitFor(() => expect(within(card('us50')).getByText('12°F')).toBeInTheDocument());
    expect(within(card('i80')).getByText('39°F')).toBeInTheDocument();
    expect(within(card('i80')).queryByText('Weather unavailable')).not.toBeInTheDocument();
    expect(pill()).toHaveTextContent('PARTIAL');
  });
});

describe('Overlapping refreshes', () => {
  it('ignores a slow, superseded sync that finishes after a newer one', async () => {
    let openGate = () => {};
    const options: FeedOptions = {
      donnerLevel: 'R-2',
      chainGate: new Promise<void>((resolve) => {
        openGate = resolve;
      }),
    };
    vi.stubGlobal('fetch', createFeedFetch(options));
    render(<App />); // first sync is stuck behind the gate

    options.donnerLevel = 'R-0';
    options.chainGate = undefined;
    fireEvent.click(refreshButton()); // second sync finishes first
    await waitFor(() => expect(pill()).toHaveTextContent('LIVE'));
    expect(card('i80')).toHaveTextContent('R-0 CLEAR');

    // Now the stale first sync completes with its R-2 answer
    await act(async () => {
      openGate();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(card('i80')).toHaveTextContent('R-0 CLEAR');
    // \b keeps "SR-267" (a last-mile road on the card) from matching
    expect(card('i80')).not.toHaveTextContent(/\bR-2\b/);
  });
});

describe('Refresh triggers', () => {
  it('refreshes when the browser comes back online', async () => {
    const fetchMock = await renderLive();
    const before = fetchMock.mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });

  it('does not refetch when returning within two minutes', async () => {
    const fetchMock = await renderLive();
    const before = fetchMock.mock.calls.length;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('refreshes every 5 minutes while open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const fetchMock = await renderLive();
    const before = fetchMock.mock.calls.length;
    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000);
    });
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });
});
