import type {
  ChainControlLevel,
  CorridorId,
  NormalizedCamera,
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  SubConnectorId,
} from '../types/tahoe';
import { GATEWAY_CAMERAS } from '../data/gatewayCameras';
import { fetchJson } from './fetchJson';
import { parsePacificTimestamp } from './time';

export const CALTRANS_ENDPOINTS = {
  ccD03: 'https://cwwp2.dot.ca.gov/data/d3/cc/ccStatusD03.json',
  ccD10: 'https://cwwp2.dot.ca.gov/data/d10/cc/ccStatusD10.json',
  cctvD03: 'https://cwwp2.dot.ca.gov/data/d3/cctv/cctvStatusD03.json',
  cctvD10: 'https://cwwp2.dot.ca.gov/data/d10/cctv/cctvStatusD10.json',
  cmsD03: 'https://cwwp2.dot.ca.gov/data/d3/cms/cmsStatusD03.json',
  cmsD10: 'https://cwwp2.dot.ca.gov/data/d10/cms/cmsStatusD10.json',
  lcsD03: 'https://cwwp2.dot.ca.gov/data/d3/lcs/lcsStatusD03.json',
  lcsD10: 'https://cwwp2.dot.ca.gov/data/d10/lcs/lcsStatusD10.json',
} as const;

export type CaltransFeedKey = keyof typeof CALTRANS_ENDPOINTS;

/** In the order drivers need them: is the pass open to me, what is in the way, what does it look like. */
export const CHAIN_FEEDS: CaltransFeedKey[] = ['ccD03', 'ccD10'];
export const ROAD_FEEDS: CaltransFeedKey[] = ['cmsD03', 'cmsD10', 'lcsD03', 'lcsD10'];
export const CAMERA_FEEDS: CaltransFeedKey[] = ['cctvD03', 'cctvD10'];
/** Webcam lists are the biggest files and nothing waits on them. */
const CAMERA_TIMEOUT_MS = 60_000;

/** Plain-language names for feed failures shown to drivers. */
export const CALTRANS_FEED_LABELS: Record<CaltransFeedKey, string> = {
  ccD03: 'Chain controls (I-80, US-50, SR-89, SR-267)',
  ccD10: 'Chain controls (SR-88 Carson Pass)',
  cctvD03: 'Webcams (District 3)',
  cctvD10: 'Webcams (District 10)',
  cmsD03: 'Highway signs (District 3)',
  cmsD10: 'Highway signs (District 10)',
  lcsD03: 'Lane closures (District 3)',
  lcsD10: 'Lane closures (District 10)',
};

// UNKNOWN outranks R-0 (an unknown is never "clear") but not a known restriction.
const CHAIN_SEVERITY_RANK: Record<ChainControlLevel, number> = {
  'R-0': 0,
  UNKNOWN: 0.5,
  'R-1': 1,
  'R-2': 2,
  'R-3': 3,
  CLOSED: 4,
};

export function compareChainLevels(
  a: ChainControlLevel,
  b: ChainControlLevel,
): number {
  return CHAIN_SEVERITY_RANK[a] - CHAIN_SEVERITY_RANK[b];
}

export function maxChainLevel(levels: ChainControlLevel[]): ChainControlLevel {
  let highest: ChainControlLevel = 'R-0';
  for (const level of levels) {
    if (CHAIN_SEVERITY_RANK[level] > CHAIN_SEVERITY_RANK[highest]) {
      highest = level;
    }
  }
  return highest;
}

export function ensureHttpsUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === 'Not Reported') return '';
  if (trimmed.startsWith('http://')) {
    return `https://${trimmed.slice('http://'.length)}`;
  }
  return trimmed;
}

export function buildCacheBustedImageUrl(
  imageUrl: string,
  refreshBucket: number,
): string {
  if (!imageUrl) return '';
  const separator = imageUrl.includes('?') ? '&' : '?';
  return `${imageUrl}${separator}t=${refreshBucket}`;
}

// Whole-road closure wording only. "Lane closure" / "ramp closed" must not close a pass.
const ROAD_CLOSED_TEXT =
  /\b(road|highway|hwy|pass|route|interstate|i-80|us-50)\s+(is\s+)?closed\b|\bclosed to (all )?traffic\b|\bclosed in both directions\b/i;

function levelFromCode(code: string): ChainControlLevel | null {
  const compact = code.replace(/\s+/g, ' ');
  if (compact === '') return null;
  if (['ROAD CLOSED', 'RC', 'CLOSED', 'ESC'].includes(compact)) return 'CLOSED';
  const match = /^R-?([0-3])$/.exec(compact);
  return match ? (`R-${match[1]}` as ChainControlLevel) : null;
}

function levelFromDescription(desc: string): ChainControlLevel | null {
  if (ROAD_CLOSED_TEXT.test(desc)) return 'CLOSED';
  const match = /\bR-?([1-3])\b/i.exec(desc);
  if (match) return `R-${match[1]}` as ChainControlLevel;
  if (/no chain controls/i.test(desc)) return 'R-0';
  return null;
}

/**
 * Trusts the Caltrans status code first (live feeds send "R-0".."R-3",
 * "ROAD CLOSED" and "RC"). The description can only raise the level, never
 * lower it, and only whole-road closure wording counts. An unrecognized code with no usable
 * description is UNKNOWN, not clear.
 */
export function parseChainStatusLevel(
  rawStatus?: string | null,
  rawDescription?: string | null,
): ChainControlLevel {
  const code = (rawStatus ?? '').trim().toUpperCase();
  const desc = (rawDescription ?? '').trim();

  const fromCode = levelFromCode(code);
  const fromDesc = levelFromDescription(desc);

  if (fromCode && fromDesc) {
    return compareChainLevels(fromDesc, fromCode) > 0 ? fromDesc : fromCode;
  }
  return fromCode ?? fromDesc ?? 'UNKNOWN';
}

function normalizeRouteCode(rawRoute?: string | null): string {
  const cleaned = (rawRoute ?? '').trim().toUpperCase();
  if (cleaned === '80' || cleaned === 'I-80' || cleaned === 'I80') return 'I-80';
  if (cleaned === '50' || cleaned === 'US-50' || cleaned === 'US50') return 'US-50';
  if (cleaned === '88' || cleaned === 'SR-88' || cleaned === 'CA-88') return 'SR-88';
  if (cleaned === '89' || cleaned === 'SR-89' || cleaned === 'CA-89') return 'SR-89';
  if (cleaned === '267' || cleaned === 'SR-267' || cleaned === 'CA-267') return 'SR-267';
  if (cleaned === '28' || cleaned === 'SR-28' || cleaned === 'CA-28') return 'SR-28';
  return cleaned;
}

function mapRouteToCorridor(
  route: string,
  county: string,
  latitude: number,
  locationName = '',
): { corridorId: CorridorId; subConnectorId?: SubConnectorId } | null {
  if (route === 'I-80') {
    return { corridorId: 'i80' };
  }
  if (route === 'SR-267') {
    return { corridorId: 'i80', subConnectorId: 'sr267' };
  }
  if (route === 'US-50') {
    return { corridorId: 'us50' };
  }
  if (route === 'SR-88') {
    return { corridorId: 'sr88' };
  }
  if (route === 'SR-89') {
    // Exclude Sierra/Plumas/Shasta segments far north of Truckee (e.g. Sierraville/Calpine)
    if (/sierra|plumas|lass|shasta/i.test(county) || latitude > 39.42) {
      return null;
    }
    // Exclude seasonal Monitor Pass (Markleeville -> US-395 Topaz, lat ~38.66) so it never falsely flags Emerald Bay / Luther Pass (lat >= 38.78)
    if (/monitor/i.test(locationName) || (latitude > 0 && latitude < 38.74)) {
      return null;
    }
    // SR-89 north of the I-80 junction (Prosser Dam, Hobart Mills → Sierraville) is not a Tahoe route
    if (/placer|nevada/i.test(county) && latitude > 39.33) {
      return null;
    }
    // Truckee -> Olympic Valley -> Tahoe City (Placer / Nevada counties, 39.14 – 39.33)
    if (/placer|nevada/i.test(county) && latitude >= 39.14) {
      return { corridorId: 'i80', subConnectorId: 'sr89_north' };
    }
    return { corridorId: 'sr89' };
  }
  return null;
}

export interface RawCwwp2Feed<T> {
  data?: T[];
}

export function normalizeChainControls(
  rawItems: Array<Record<string, unknown>>,
): NormalizedChainCheckpoint[] {
  const results: NormalizedChainCheckpoint[] = [];

  for (const entry of rawItems) {
    const cc = (entry?.cc ?? entry) as Record<string, any>;
    if (!cc?.location) continue;
    if (String(cc.inService ?? 'true').toLowerCase() !== 'true') continue;

    const loc = cc.location;
    const route = normalizeRouteCode(loc.route);
    const county = String(loc.county ?? '').trim();
    const latitude = Number(loc.latitude) || 0;
    const longitude = Number(loc.longitude) || 0;
    const locationName = String(loc.locationName ?? 'Checkpoint').trim();

    const mapped = mapRouteToCorridor(route, county, latitude, locationName);
    if (!mapped) continue;

    // Filter out valley floor checkpoints far west of Sierra foothills
    const elevationFt = Number(loc.elevation) || 0;
    if (route === 'I-80' && longitude < -121.2 && elevationFt < 1000) continue;

    const statusData = cc.statusData ?? {};
    const level = parseChainStatusLevel(
      statusData.status,
      statusData.statusDescription,
    );
    const statusDate = statusData.statusTimestamp?.statusDate ?? '';
    const statusTime = statusData.statusTimestamp?.statusTime ?? '';

    results.push({
      id: String(cc.index ?? `${route}-${loc.locationName}-${loc.direction}`),
      route,
      corridorId: mapped.corridorId,
      subConnectorId: mapped.subConnectorId,
      locationName: String(loc.locationName ?? 'Checkpoint').trim(),
      nearbyPlace: String(loc.nearbyPlace ?? '').trim(),
      county,
      direction: String(loc.direction ?? '').trim(),
      elevationFt,
      milepost: Number(loc.milepost || loc.postmile) || 0,
      latitude,
      longitude,
      level,
      description: String(
        statusData.statusDescription ?? 'No chain controls are in effect.',
      ).trim(),
      updatedAt: `${statusDate} ${statusTime}`.trim(),
      statusSince:
        parsePacificTimestamp(statusDate, statusTime)?.toISOString() ?? null,
    });
  }

  return results;
}

function cleanCameraName(rawName: string, route: string): string {
  let cleaned = rawName
    .replace(/^[0-9]+\s*-\s*/, '')
    .replace(/^TV[A-Z0-9]+\s*--\s*/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^Snow ED50/i.test(cleaned)) {
    cleaned = 'Hwy 50 at Snow Rd (Camino)';
  } else if (/^Sly Park ED50/i.test(cleaned)) {
    cleaned = 'Hwy 50 at Sly Park / Pollock Pines';
  } else if (/^Pioneer Trail ED50/i.test(cleaned)) {
    cleaned = 'Hwy 50 at Pioneer Trail (Meyers)';
  } else if (!cleaned.toUpperCase().includes(route.replace('-', ' ')) && !/hwy|i-|sr-|us-/i.test(cleaned)) {
    cleaned = `${route} at ${cleaned}`;
  }

  return cleaned;
}

function isSnowZoneCamera(
  route: string,
  name: string,
  elevationFt: number,
): boolean {
  const lower = name.toLowerCase();

  if (route === 'SR-267' || route === 'SR-88') {
    return true;
  }

  if (route === 'SR-89') {
    return elevationFt >= 5500 || /tahoe|olympic|alpine|truckee|emerald|luther|rampart|granlibakken|fairway|west river/i.test(lower);
  }

  if (route === 'I-80') {
    return (
      elevationFt >= 1900 ||
      /applegate|colfax|gold run|dutch flat|whitmore|nyack|emigrant|cisco|kingvale|soda springs|castle peak|donner|truckee|89|267|floriston/i.test(
        lower,
      )
    );
  }

  if (route === 'US-50') {
    return (
      elevationFt >= 1800 ||
      /placerville|canal|spring|snow|sly park|pollock|ice house|riverton|kyburz|wrights|strawberry|twin bridges|sierra|echo|meyers|pioneer|hwy 89|ski run/i.test(
        lower,
      )
    );
  }

  return false;
}

export function normalizeCameras(
  rawItems: Array<Record<string, unknown>>,
): NormalizedCamera[] {
  const seenUrls = new Set<string>();
  const cameras: NormalizedCamera[] = [];

  for (const entry of rawItems) {
    const cctv = (entry?.cctv ?? entry) as Record<string, any>;
    if (!cctv?.location) continue;
    if (String(cctv.inService ?? 'false').toLowerCase() !== 'true') continue;

    const loc = cctv.location;
    const route = normalizeRouteCode(loc.route);
    if (!['I-80', 'SR-267', 'US-50', 'SR-88', 'SR-89'].includes(route)) {
      continue;
    }

    const district = String(loc.district ?? '').trim();
    const county = String(loc.county ?? '').trim();
    const latitude = Number(loc.latitude) || 0;
    const longitude = Number(loc.longitude) || 0;
    const elevationFt = Number(loc.elevation) || 0;
    const rawName = String(loc.locationName ?? '').trim();

    if (route === 'SR-89' && (/sierra|plumas|shasta/i.test(county) || latitude > 39.42)) {
      continue;
    }

    if (!isSnowZoneCamera(route, rawName, elevationFt)) {
      continue;
    }

    const imageUrl = ensureHttpsUrl(cctv.imageData?.static?.currentImageURL);
    if (!imageUrl || !imageUrl.endsWith('.jpg')) continue;
    if (seenUrls.has(imageUrl)) continue;
    seenUrls.add(imageUrl);

    // Avoid duplicate EB 1 / EB 2 pairs at the exact same pole when clean name matches
    const cleanName = cleanCameraName(rawName, route);

    let corridorId: CorridorId = 'i80';
    let filterGroup: NormalizedCamera['filterGroup'] = 'i80';
    if (route === 'SR-267') {
      corridorId = 'i80';
      filterGroup = 'sr267';
    } else if (route === 'US-50') {
      corridorId = 'us50';
      filterGroup = 'us50';
    } else if (route === 'SR-88') {
      corridorId = 'sr88';
      filterGroup = 'sr88';
    } else if (route === 'SR-89') {
      corridorId = 'sr89';
      filterGroup = 'sr89';
    }

    const prevUrl = ensureHttpsUrl(
      cctv.imageData?.static?.referenceImage1UpdateAgoURL,
    );
    const streamUrl = ensureHttpsUrl(cctv.imageData?.streamingVideoURL);

    cameras.push({
      id: `${district}-${cctv.index ?? cleanName}-${route}`,
      route,
      corridorId,
      filterGroup,
      name: cleanName,
      nearbyPlace: String(loc.nearbyPlace ?? '').trim(),
      county,
      elevationFt,
      milepost: Number(loc.milepost || loc.postmile) || 0,
      latitude,
      longitude,
      imageUrl,
      previousImageUrl: prevUrl || undefined,
      streamUrl: streamUrl || undefined,
      updateFrequencyMinutes:
        Number(cctv.imageData?.static?.currentImageUpdateFrequency) || 5,
    });
  }

  return sortCameras(cameras);
}

/** By corridor, then from the summit down. */
function sortCameras(cameras: NormalizedCamera[]): NormalizedCamera[] {
  return [...cameras].sort((a, b) => {
    if (a.filterGroup !== b.filterGroup) {
      const order = ['i80', 'sr267', 'us50', 'sr88', 'sr89'];
      return order.indexOf(a.filterGroup) - order.indexOf(b.filterGroup);
    }
    return b.elevationFt - a.elevationFt || a.milepost - b.milepost;
  });
}

/** Adds the Bay Bridge cameras to a downloaded list (nothing to add to an empty one). */
export function withGatewayCameras(cameras: NormalizedCamera[]): NormalizedCamera[] {
  return cameras.length === 0 ? [] : sortCameras([...cameras, ...GATEWAY_CAMERAS]);
}

export function pickSummitCamera(
  corridorId: CorridorId,
  cameras: NormalizedCamera[],
): NormalizedCamera | null {
  const pool =
    corridorId === 'sr89'
      ? cameras.filter((c) => c.filterGroup === 'sr89' || /hwy 50 at hwy 89/i.test(c.name))
      : cameras.filter((c) => c.corridorId === corridorId);

  if (pool.length === 0) return null;

  const preferredPatterns: Record<CorridorId, RegExp[]> = {
    i80: [/donner summit/i, /castle peak/i, /soda springs/i, /kingvale/i],
    us50: [/echo summit/i, /sierra eb/i, /twin bridges/i, /meyers/i],
    sr88: [/carson/i, /kirkwood/i, /silver lake/i, /peddler/i, /pine grove/i],
    sr89: [/emerald/i, /olympic valley/i, /alpine meadows/i, /hwy 89 at hwy 28/i],
  };

  for (const regex of preferredPatterns[corridorId]) {
    const match = pool.find((cam) => regex.test(cam.name));
    if (match) return match;
  }

  return [...pool].sort((a, b) => b.elevationFt - a.elevationFt)[0] ?? null;
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&apos;': "'",
  '&#39;': "'",
  '&quot;': '"',
  '&lt;': '<',
  '&gt;': '>',
};

/** District 10 sends sign text HTML-encoded ("DON&apos;T DUI"). */
function signLine(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&(?:amp|apos|#39|quot|lt|gt);/g, (entity) => HTML_ENTITIES[entity])
    .trim();
}

export function normalizeCmsSigns(
  rawItems: Array<Record<string, unknown>>,
): NormalizedCmsSign[] {
  const signs: NormalizedCmsSign[] = [];

  for (const entry of rawItems) {
    const cms = (entry?.cms ?? entry) as Record<string, any>;
    if (!cms?.location || !cms?.message) continue;
    if (String(cms.inService ?? 'false').toLowerCase() !== 'true') continue;

    const display = String(cms.message.display ?? '').trim();
    if (!display || /^blank$/i.test(display) || /^not reported$/i.test(display)) {
      continue;
    }

    const loc = cms.location;
    const route = normalizeRouteCode(loc.route);
    const county = String(loc.county ?? '').trim();
    const latitude = Number(loc.latitude) || 0;
    const mapped = mapRouteToCorridor(
      route,
      county,
      latitude,
      String(loc.locationName ?? ''),
    );
    if (!mapped) continue;

    const p1 = cms.message.phase1 ?? {};
    const p2 = cms.message.phase2 ?? {};
    const phase1Lines = [p1.phase1Line1, p1.phase1Line2, p1.phase1Line3]
      .map(signLine)
      .filter(Boolean);
    const phase2Lines = [p2.phase2Line1, p2.phase2Line2, p2.phase2Line3]
      .map(signLine)
      .filter(Boolean);

    if (phase1Lines.length === 0 && phase2Lines.length === 0) continue;

    const msgTs = cms.message.messageTimestamp ?? {};
    signs.push({
      id: String(cms.index ?? `${route}-${loc.locationName}`),
      route,
      corridorId:
        route === 'SR-89' ? 'sr89' : mapped.corridorId,
      locationName: String(loc.locationName ?? '')
        .replace(/^[0-9V]+\s*-\s*/, '')
        .replace(/_/g, ' ')
        .trim(),
      nearbyPlace: String(loc.nearbyPlace ?? '').trim(),
      direction: String(loc.direction ?? '').trim(),
      elevationFt: Number(loc.elevation) || 0,
      phase1Lines,
      phase2Lines,
      updatedAt: `${msgTs.messageDate ?? ''} ${msgTs.messageTime ?? ''}`.trim(),
    });
  }

  return signs.sort((a, b) => b.elevationFt - a.elevationFt);
}

export function normalizeLaneClosures(
  rawItems: Array<Record<string, unknown>>,
): NormalizedLaneClosure[] {
  const closures: NormalizedLaneClosure[] = [];

  for (const entry of rawItems) {
    const lcs = (entry?.lcs ?? entry) as Record<string, any>;
    const begin = lcs?.location?.begin;
    const end = lcs?.location?.end;
    const closure = lcs?.closure;
    if (!begin || !closure) continue;

    // Active on-scene closures in Caltrans LCS have code1097 = "true" and not 1098 (cleared) or 1022 (cancelled)
    const is1097 =
      String(closure.code1097?.isCode1097 ?? '').toLowerCase() === 'true';
    const is1098 =
      String(closure.code1098?.isCode1098 ?? '').toLowerCase() === 'true';
    const is1022 =
      String(closure.code1022?.isCode1022 ?? '').toLowerCase() === 'true';

    if (!is1097 || is1098 || is1022) continue;

    const route = normalizeRouteCode(begin.beginRoute);
    const county = String(begin.beginCounty ?? '').trim();
    const latitude = Number(begin.beginLatitude) || 0;
    const mapped = mapRouteToCorridor(
      route,
      county,
      latitude,
      String(begin.beginLocationName ?? ''),
    );
    if (!mapped) continue;

    const facility = String(closure.facility ?? '').trim();
    const typeOfClosure = String(closure.typeOfClosure ?? '').trim();
    const isMainlineFacility =
      /mainline|conventional hwy|freeway/i.test(facility) &&
      !/ramp|rest area|scale|connector/i.test(facility);
    const isFullMainlineClosure =
      isMainlineFacility && /^full$/i.test(typeOfClosure);

    closures.push({
      id: String(lcs.index ?? closure.closureID ?? `${route}-${begin.beginLocationName}`),
      route,
      corridorId: route === 'SR-89' ? 'sr89' : mapped.corridorId,
      beginLocation: String(begin.beginLocationName ?? '').trim(),
      endLocation: String(end?.endLocationName ?? '').trim(),
      direction: String(lcs.location?.travelFlowDirection ?? begin.beginDirection ?? '').trim(),
      typeOfClosure,
      typeOfWork: String(closure.typeOfWork ?? '').trim(),
      facility,
      lanesClosed: String(closure.lanesClosed ?? '').trim(),
      estimatedDelay: String(closure.estimatedDelay ?? 'Not Reported').trim(),
      isFullMainlineClosure,
    });
  }

  return closures;
}

async function fetchFeed(
  key: CaltransFeedKey,
  signal?: AbortSignal,
): Promise<Array<Record<string, unknown>>> {
  const json = (await fetchJson(CALTRANS_ENDPOINTS[key], {
    signal,
    timeoutMs: CAMERA_FEEDS.includes(key) ? CAMERA_TIMEOUT_MS : undefined,
  })) as RawCwwp2Feed<Record<string, unknown>>;
  return Array.isArray(json?.data) ? json.data : [];
}

export interface LiveCaltransSnapshot {
  chainCheckpoints: NormalizedChainCheckpoint[];
  cameras: NormalizedCamera[];
  cmsSigns: NormalizedCmsSign[];
  closures: NormalizedLaneClosure[];
  feedErrors: string[];
  failedFeeds: CaltransFeedKey[];
  /** Oldest Caltrans "record" time across the chain-control feeds that loaded. */
  chainFeedRecordedAt: Date | null;
}

/** Oldest recordTimestamp in a CWWP2 feed: how current Caltrans says the file is. */
export function getFeedRecordedAt(
  rawItems: Array<Record<string, unknown>>,
  type: 'cc' | 'cctv' | 'cms' | 'lcs' = 'cc',
): Date | null {
  let oldest: Date | null = null;
  for (const entry of rawItems) {
    const item = (entry?.[type] ?? entry) as Record<string, any>;
    const ts = item?.recordTimestamp;
    const parsed = parsePacificTimestamp(ts?.recordDate, ts?.recordTime);
    if (parsed && (!oldest || parsed < oldest)) oldest = parsed;
  }
  return oldest;
}

/** Loads the given feeds; a feed that fails is listed, never thrown. */
export async function fetchCaltransFeeds(
  keys: CaltransFeedKey[],
  signal?: AbortSignal,
): Promise<LiveCaltransSnapshot> {
  const settled = await Promise.allSettled(keys.map((key) => fetchFeed(key, signal)));

  const byKey: Partial<
    Record<keyof typeof CALTRANS_ENDPOINTS, Array<Record<string, unknown>>>
  > = {};
  const feedErrors: string[] = [];
  const failedFeeds: CaltransFeedKey[] = [];

  for (let i = 0; i < settled.length; i += 1) {
    const result = settled[i];
    const key = keys[i];
    if (result.status === 'fulfilled') {
      byKey[key] = result.value;
    } else {
      failedFeeds.push(key);
      feedErrors.push(`${key}: ${result.reason?.message ?? 'fetch failed'}`);
    }
  }

  const ccRaw = [...(byKey.ccD03 ?? []), ...(byKey.ccD10 ?? [])];
  const cctvRaw = [
    ...(byKey.cctvD03 ?? []),
    ...(byKey.cctvD10 ?? []),
  ];
  const cmsRaw = [...(byKey.cmsD03 ?? []), ...(byKey.cmsD10 ?? [])];
  const lcsRaw = [...(byKey.lcsD03 ?? []), ...(byKey.lcsD10 ?? [])];

  return {
    chainCheckpoints: normalizeChainControls(ccRaw),
    cameras: normalizeCameras(cctvRaw),
    cmsSigns: normalizeCmsSigns(cmsRaw),
    closures: normalizeLaneClosures(lcsRaw),
    feedErrors,
    failedFeeds,
    chainFeedRecordedAt: [byKey.ccD03, byKey.ccD10]
      .map((items) => (items ? getFeedRecordedAt(items) : null))
      .reduce<Date | null>(
        (oldest, d) => (d && (!oldest || d < oldest) ? d : oldest),
        null,
      ),
  };
}
