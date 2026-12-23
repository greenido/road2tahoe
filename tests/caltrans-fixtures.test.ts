import { afterEach, describe, expect, it, vi } from 'vitest';
import ccD03 from './fixtures/cc-d03.json';
import ccD10 from './fixtures/cc-d10.json';
import lcsD03 from './fixtures/lcs-d03.json';
import {
  CALTRANS_ENDPOINTS,
  fetchCaltransFeeds,
  type CaltransFeedKey,
  getFeedRecordedAt,
  normalizeChainControls,
  normalizeLaneClosures,
  parseChainStatusLevel,
} from '../src/lib/caltrans';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';

/**
 * Trimmed records copied verbatim from live CWWP2 feeds (Dec 2026). If Caltrans
 * changes the feed shape, refresh these from the live URLs and see what breaks.
 */
type Raw = Array<Record<string, unknown>>;
const D03 = ccD03.data as Raw;
const D10 = ccD10.data as Raw;
const ALL_CC = [...D03, ...D10];

const byName = (name: string) =>
  normalizeChainControls(ALL_CC).filter((cp) => cp.locationName === name);

describe('Real CWWP2 chain-control records', () => {
  const checkpoints = normalizeChainControls(ALL_CC);

  it('maps each real checkpoint to the right corridor and drops the rest', () => {
    const summary = checkpoints
      .map((cp) => `${cp.route}|${cp.locationName}|${cp.corridorId}|${cp.subConnectorId ?? ''}`)
      .sort();
    expect(summary).toEqual(
      [
        'I-80|Colfax|i80|',
        'I-80|DLI (Donner Lake Interchange)|i80|',
        'I-80|DLI (Donner Lake Interchange)|i80|',
        'I-80|DLI (Donner Lake Interchange)|i80|',
        'I-80|Kingvale|i80|',
        'I-80|Kingvale|i80|',
        'SR-267|Kings Beach - (Jct. 267/28 - Stewart Way)|i80|sr267',
        'SR-88|EAST OF CAPLES LAKE - CARSON PASS|sr88|',
        'SR-88|KIRKWOOD|sr88|',
        'SR-88|KIRKWOOD|sr88|',
        'SR-89|ALP/ELD CNTY LINE LUTHER PASS|sr89|',
        'SR-89|Emerald Bay|sr89|',
        'SR-89|Luther Pass|sr89|',
        'SR-89|PICKETTS JUNCTION|sr89|',
        'SR-89|Tahoe City|i80|sr89_north',
        'SR-89|Truckee - West River St|i80|sr89_north',
        'US-50|Echo Summit (Holding only)|us50|',
        'US-50|Meyers|us50|',
      ].sort(),
    );
  });

  it('drops Monitor Pass, Ebbetts Pass, SR-89 north of Truckee and unrelated routes', () => {
    const names = checkpoints.map((cp) => cp.locationName);
    for (const dropped of [
      'MONITOR PASS',
      'MOUNT REBA ROAD - EBBETTS PASS',
      'Prosser Dam Road - Truckee',
      'Hobart Mills',
      'Tahoe City (SR28/89 Jct)',
      'Auburn St. On-Ramp',
    ]) {
      expect(names).not.toContain(dropped);
    }
  });

  it('reads the live "ROAD CLOSED" code on the closed seasonal passes', () => {
    const raw = (name: string) =>
      (D10.find((e) => (e.cc as any).location.locationName === name)!.cc as any).statusData;
    const monitor = raw('MONITOR PASS');
    expect(monitor.status).toBe('ROAD CLOSED');
    expect(parseChainStatusLevel(monitor.status, monitor.statusDescription)).toBe('CLOSED');
    const ebbetts = raw('MOUNT REBA ROAD - EBBETTS PASS');
    expect(parseChainStatusLevel(ebbetts.status, ebbetts.statusDescription)).toBe('CLOSED');
  });

  it('reads the real R-0 wording as clear, never UNKNOWN', () => {
    expect(new Set(checkpoints.map((cp) => cp.level))).toEqual(new Set(['R-0']));
  });

  it('keeps the direction on every checkpoint', () => {
    for (const cp of checkpoints) {
      expect(['East', 'West', 'North', 'South']).toContain(cp.direction);
    }
    expect(byName('Kingvale').map((cp) => cp.direction).sort()).toEqual(['East', 'West']);
  });

  it('parses statusTimestamp (Pacific wall clock) into statusSince', () => {
    // 2026-11-20 19:25:34 PST
    expect(byName('Luther Pass')[0].statusSince).toBe('2026-11-21T03:25:34.000Z');
  });

  it('reads recordTimestamp as when Caltrans wrote the file', () => {
    // 2026-12-02 18:41:03 PST
    expect(getFeedRecordedAt(D03)?.toISOString()).toBe('2026-12-03T02:41:03.000Z');
    expect(getFeedRecordedAt(D10)?.toISOString()).toBe('2026-12-03T02:41:03.000Z');
  });
});

describe('Real CWWP2 lane-closure records', () => {
  it('keeps only active (10-97, not 10-98/10-22) closures on Tahoe routes', () => {
    const closures = normalizeLaneClosures(lcsD03.data as Raw);
    expect(closures).toHaveLength(1);
    expect(closures[0]).toMatchObject({
      route: 'I-80',
      corridorId: 'i80',
      beginLocation: 'Farad',
      facility: 'On Ramp',
      typeOfClosure: 'Full',
      // A fully closed on-ramp is not a closed interstate
      isFullMainlineClosure: false,
    });
  });
});

describe('Real feeds end to end', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns the captured all-clear morning into GO on every corridor', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('ccStatusD03.json')) return new Response(JSON.stringify(ccD03));
        if (url.endsWith('ccStatusD10.json')) return new Response(JSON.stringify(ccD10));
        if (url.endsWith('lcsStatusD03.json')) return new Response(JSON.stringify(lcsD03));
        return new Response(JSON.stringify({ data: [] }));
      }),
    );
    const caltrans = await fetchCaltransFeeds(
      Object.keys(CALTRANS_ENDPOINTS) as CaltransFeedKey[],
    );
    expect(caltrans.failedFeeds).toEqual([]);
    expect(caltrans.chainFeedRecordedAt?.toISOString()).toBe('2026-12-03T02:41:03.000Z');

    const dashboard = synthesizeDashboard({
      simulatorMode: 'live',
      originId: 'san_francisco',
      gpsCoords: null,
      vehicle: { drivetrain: '2wd', carryingChains: false },
      chainCheckpoints: caltrans.chainCheckpoints,
      cameras: [],
      cmsSigns: [],
      closures: caltrans.closures,
      weatherByPassId: {},
      alerts: [],
      failedFeeds: caltrans.failedFeeds,
      dataAgeMinutes: 4,
    });
    for (const corridor of dashboard.corridors) {
      expect({ id: corridor.config.id, level: corridor.chainLevel }).toEqual({
        id: corridor.config.id,
        level: 'R-0',
      });
      expect(corridor.verdict.code).toBe('GO');
    }
  });
});
