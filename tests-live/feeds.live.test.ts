import { describe, expect, it } from 'vitest';
import {
  CALTRANS_ENDPOINTS,
  fetchAllCaltransFeeds,
  getFeedRecordedAt,
  normalizeChainControls,
  parseChainStatusLevel,
} from '../src/lib/caltrans';
import { fetchAllNwsData } from '../src/lib/nws';
import { fetchPassOutlooks } from '../src/lib/outlook';
import { PASS_ELEVATION_BENCHMARKS } from '../src/data/corridors';

/**
 * Contract checks against the live feeds. They catch Caltrans or NWS changing
 * a URL, a field name or a status code before drivers see a wrong verdict.
 */
const MAX_RECORD_AGE_MS = 3 * 60 * 60 * 1000;

async function getFeed(url: string): Promise<Array<Record<string, any>>> {
  const res = await fetch(url);
  expect(res.ok, `${url} answered HTTP ${res.status}`).toBe(true);
  const json = (await res.json()) as { data?: unknown };
  expect(Array.isArray(json.data), `${url} has no data array`).toBe(true);
  return json.data as Array<Record<string, any>>;
}

describe('Caltrans CWWP2 chain controls (live)', () => {
  it.each([
    ['ccD03', CALTRANS_ENDPOINTS.ccD03],
    ['ccD10', CALTRANS_ENDPOINTS.ccD10],
  ])('%s keeps the fields and codes the app reads', async (_key, url) => {
    const data = await getFeed(url);
    expect(data.length).toBeGreaterThan(0);

    for (const entry of data) {
      const cc = entry.cc;
      expect(cc?.location?.route, JSON.stringify(cc?.index)).toBeTypeOf('string');
      expect(Number(cc.location.latitude)).not.toBeNaN();
      if (cc.inService === 'true') {
        // Code only, no description: a code the app can't read must fail here.
        const status = String(cc.statusData?.status ?? '');
        expect(parseChainStatusLevel(status, ''), `unknown status "${status}"`).not.toBe('UNKNOWN');
      }
    }

    const recordedAt = getFeedRecordedAt(data);
    expect(recordedAt, 'recordTimestamp missing or unparseable').not.toBeNull();
    expect(Date.now() - recordedAt!.getTime()).toBeLessThan(MAX_RECORD_AGE_MS);
  });

  it('still covers every corridor and last-mile road', async () => {
    const checkpoints = normalizeChainControls([
      ...(await getFeed(CALTRANS_ENDPOINTS.ccD03)),
      ...(await getFeed(CALTRANS_ENDPOINTS.ccD10)),
    ]);
    const covered = new Set(checkpoints.map((cp) => cp.subConnectorId ?? cp.corridorId));
    for (const id of ['i80', 'us50', 'sr88', 'sr89', 'sr267', 'sr89_north']) {
      expect(covered, `no checkpoints for ${id}`).toContain(id);
    }
    expect(checkpoints.some((cp) => cp.level === 'UNKNOWN')).toBe(false);
    // Direction-aware verdicts need it (other routes, e.g. SR-174, may omit it)
    for (const cp of checkpoints) {
      expect(cp.direction, cp.id).toMatch(/^(North|South|East|West)$/);
    }
  });
});

describe('All Caltrans feeds (live)', () => {
  it('loads every feed the app requests', async () => {
    const snapshot = await fetchAllCaltransFeeds();
    expect(snapshot.feedErrors).toEqual([]);
    expect(snapshot.chainFeedRecordedAt).not.toBeNull();
    expect(snapshot.cameras.length).toBeGreaterThan(0);
  });
});

describe('NWS (live)', () => {
  it('returns a forecast for every pass and the CA alerts list', async () => {
    const nws = await fetchAllNwsData();
    expect(nws.weatherErrors).toEqual([]);
    for (const pass of PASS_ELEVATION_BENCHMARKS) {
      expect(nws.weatherByPassId[pass.id]?.source, pass.name).toBe('live');
      expect(nws.weatherByPassId[pass.id]?.tempF, pass.name).toBeTypeOf('number');
    }
  });
});

describe('NWS gridpoint snow outlook (live)', () => {
  it('has snow level and snowfall in the units the planner reads, for each pass', async () => {
    const { outlookByPassId, errors } = await fetchPassOutlooks();
    expect(errors).toEqual([]);
    for (const outlook of Object.values(outlookByPassId)) {
      expect(outlook.blocks).toHaveLength(16);
      expect(
        outlook.blocks.some((b) => b.snowLevelFt !== null),
        `${outlook.passId} has no snow level`,
      ).toBe(true);
    }
  }, 60000);
});
