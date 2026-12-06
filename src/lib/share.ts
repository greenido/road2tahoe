import { isResortIdOrNull, isTripDirection } from './prefs';
import type { ResortId, TripDirection } from '../types/tahoe';

/**
 * Share links carry only where you're going and which way — never your car,
 * your start point or your location. The person opening the link keeps
 * their own origin and vehicle.
 */
export interface SharedTrip {
  resort?: ResortId;
  dir?: TripDirection;
}

/** Same localStorage keys App reads its saved preferences from. */
const RESORT_KEY = 'r2t_resort_v1';
const DIRECTION_KEY = 'r2t_trip_direction_v1';

export function buildShareUrl(trip: SharedTrip, base: string = window.location.href): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  if (trip.resort) url.searchParams.set('resort', trip.resort);
  if (trip.dir === 'home') url.searchParams.set('dir', 'home');
  return url.toString();
}

export function parseSharedTrip(search: string): SharedTrip {
  const params = new URLSearchParams(search);
  const trip: SharedTrip = {};
  const resort = params.get('resort');
  if (resort && isResortIdOrNull(resort)) trip.resort = resort;
  const dir = params.get('dir');
  if (isTripDirection(dir)) trip.dir = dir;
  return trip;
}

/**
 * Applies a shared link before the app reads its saved preferences, then
 * drops the query so a reload uses whatever the reader picks next.
 */
export function applySharedTripFromUrl(
  win: Pick<Window, 'location' | 'history' | 'localStorage'> = window,
): SharedTrip {
  const trip = parseSharedTrip(win.location.search);
  try {
    if (trip.resort) win.localStorage.setItem(RESORT_KEY, JSON.stringify(trip.resort));
    if (trip.dir) win.localStorage.setItem(DIRECTION_KEY, JSON.stringify(trip.dir));
  } catch {
    // Private mode: the link still opened the app.
  }
  if (win.location.search) {
    const clean = win.location.pathname + win.location.hash;
    win.history.replaceState(win.history.state, '', clean);
  }
  return trip;
}

/** Native share sheet on phones; copies the link elsewhere. */
export async function shareTrip(
  url: string,
  title: string,
): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch (err) {
    // The reader closing the share sheet is not a failure worth showing.
    if ((err as Error)?.name === 'AbortError') return 'shared';
    return 'failed';
  }
}
