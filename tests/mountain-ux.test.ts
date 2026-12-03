import { describe, expect, it } from 'vitest';
import { pickBestRoute, rankCorridors } from '../src/lib/recommend';
import { buildNavigationUrls, getCorridorById } from '../src/lib/routing';
import {
  SNAPSHOT_MAX_AGE_MS,
  SNAPSHOT_STORAGE_KEY,
  loadSnapshot,
  saveSnapshot,
} from '../src/lib/snapshot';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';
import type {
  ChainControlLevel,
  CorridorId,
  NormalizedChainCheckpoint,
} from '../src/types/tahoe';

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

function cp(corridorId: CorridorId, level: ChainControlLevel): NormalizedChainCheckpoint {
  return {
    id: `${corridorId}-${level}`,
    route: corridorId,
    corridorId,
    locationName: 'x',
    nearbyPlace: '',
    county: '',
    direction: 'East',
    elevationFt: 6000,
    milepost: 0,
    latitude: 0,
    longitude: 0,
    level,
    description: '',
    updatedAt: '',
    statusSince: null,
  };
}

function corridorsWith(
  levels: Partial<Record<CorridorId, ChainControlLevel>>,
  vehicle = { drivetrain: '2wd' as const, carryingChains: true },
) {
  return synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle,
    chainCheckpoints: Object.entries(levels).map(([id, level]) =>
      cp(id as CorridorId, level!),
    ),
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
  }).corridors;
}

describe('Best route right now (#7)', () => {
  it('prefers the road your car can drive without chaining, then the faster one', () => {
    const corridors = corridorsWith({ i80: 'R-2', us50: 'R-0', sr88: 'R-0', sr89: 'R-1' });
    const ranked = rankCorridors(corridors).map((c) => c.config.id);
    // US-50 (202m) and SR-88 (205m) are both GO from SF; US-50 is faster.
    expect(ranked.slice(0, 2)).toEqual(['us50', 'sr88']);
    expect(ranked.at(-1)).toBe('i80');

    const result = pickBestRoute(corridors);
    expect(result.kind).toBe('best');
    if (result.kind === 'best') expect(result.best.config.id).toBe('us50');
  });

  it('never recommends a road with no data, and says so when nothing has data', () => {
    const someData = pickBestRoute(corridorsWith({ sr88: 'R-1' }));
    expect(someData.kind).toBe('best');
    if (someData.kind === 'best') expect(someData.best.config.id).toBe('sr88');

    expect(pickBestRoute(corridorsWith({})).kind).toBe('no_data');
  });

  it('reports when every road is blocked for this car', () => {
    const corridors = corridorsWith(
      { i80: 'CLOSED', us50: 'R-3', sr88: 'R-2', sr89: 'CLOSED' },
      { drivetrain: '2wd', carryingChains: false },
    );
    expect(pickBestRoute(corridors).kind).toBe('all_blocked');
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
