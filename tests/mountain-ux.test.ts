import { describe, expect, it } from 'vitest';
import { buildNavigationUrls, getCorridorById } from '../src/lib/routing';
import {
  SNAPSHOT_MAX_AGE_MS,
  SNAPSHOT_STORAGE_KEY,
  loadSnapshot,
  saveSnapshot,
} from '../src/lib/snapshot';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

const EMPTY_SNAPSHOT = {
  chainRecordedAt: null,
  chainCheckpoints: [],
  cameras: [],
  cmsSigns: [],
  closures: [],
  weatherByPassId: {},
  alerts: [],
  failedFeeds: [],
};

describe('Offline snapshot (#5)', () => {
  it('round-trips the last good sync', () => {
    const storage = memoryStorage();
    const savedAt = new Date('2026-12-02T15:00:00Z');
    saveSnapshot({ ...EMPTY_SNAPSHOT, savedAt: savedAt.toISOString() }, storage);
    const loaded = loadSnapshot(savedAt.getTime() + 60_000, storage);
    expect(loaded?.savedAt).toBe(savedAt.toISOString());
    expect(loaded?.version).toBe(1);
  });

  it('drops snapshots older than the max age', () => {
    const storage = memoryStorage();
    const savedAt = Date.parse('2026-12-02T03:00:00Z');
    saveSnapshot(
      { ...EMPTY_SNAPSHOT, savedAt: new Date(savedAt).toISOString() },
      storage,
    );
    expect(loadSnapshot(savedAt + SNAPSHOT_MAX_AGE_MS + 1, storage)).toBeNull();
  });

  it('ignores corrupt or unknown-version snapshots', () => {
    const storage = memoryStorage();
    storage.setItem(SNAPSHOT_STORAGE_KEY, '{not json');
    expect(loadSnapshot(Date.now(), storage)).toBeNull();
    storage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ ...EMPTY_SNAPSHOT, version: 2, savedAt: new Date().toISOString() }),
    );
    expect(loadSnapshot(Date.now(), storage)).toBeNull();
    storage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ version: 1, savedAt: new Date().toISOString() }),
    );
    expect(loadSnapshot(Date.now(), storage)).toBeNull();
  });
});

describe('Waze links (e)', () => {
  it('navigates to the corridor destination when heading to Tahoe', () => {
    const { wazeUrl } = buildNavigationUrls(getCorridorById('us50'), 'oakland', null);
    const url = new URL(wazeUrl);
    expect(url.origin + url.pathname).toBe('https://www.waze.com/ul');
    expect(url.searchParams.get('ll')).toBe('38.9399,-119.9772');
    expect(url.searchParams.get('navigate')).toBe('yes');
  });

  it('navigates to the home preset when heading home', () => {
    const { wazeUrl } = buildNavigationUrls(
      getCorridorById('i80'),
      'oakland',
      null,
      'home',
    );
    expect(new URL(wazeUrl).searchParams.get('ll')).toBe('37.8044,-122.2712');
  });
});
