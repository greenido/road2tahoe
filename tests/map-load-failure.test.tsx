import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFeedFetch } from './helpers/feeds';

const map = vi.hoisted(() => ({ fails: true }));

// What a missing chunk does: the lazy component throws as soon as it is used.
vi.mock('../src/components/MapTab', () => ({
  get MapTab() {
    if (map.fails) throw new TypeError('Failed to fetch dynamically imported module');
    return () => <div data-testid="map-ok" />;
  },
}));

const quiet = (e: ErrorEvent) => e.preventDefault();

describe('When the Map tab cannot be downloaded', () => {
  beforeEach(() => {
    map.fails = true;
    window.localStorage.clear();
    vi.stubGlobal('fetch', createFeedFetch());
    // React and jsdom log errors even when a boundary catches them
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.addEventListener('error', quiet);
  });
  afterEach(() => {
    window.removeEventListener('error', quiet);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the rest of the app on screen', async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mobile-tab-map'));
    expect(await screen.findByTestId('map-error')).toHaveTextContent("The map couldn't load");
    expect(screen.getByTestId('sticky-header')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mobile-tab-routes'));
    expect(await screen.findByTestId('corridor-card-i80')).toBeInTheDocument();
  });

  it('loads the map on "Try again" once it can be reached', async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('mobile-tab-map'));
    await screen.findByTestId('map-error');

    map.fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('map-ok')).toBeInTheDocument();
    expect(screen.queryByTestId('map-error')).not.toBeInTheDocument();
  });
});
