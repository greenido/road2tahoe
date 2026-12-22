import { PASS_ELEVATION_BENCHMARKS } from '../data/corridors';
import type { PassMetadata } from '../types/tahoe';

/**
 * "When to leave": the NWS raw gridpoint forecast for each summit, cut into
 * 3-hour blocks for the next 7 days. Unlike the text forecast it carries the
 * snow level, so we can tell when snow reaches the pass itself.
 */

export const OUTLOOK_BLOCK_HOURS = 3;
export const OUTLOOK_BLOCKS = 56; // 7 days, about as far as NWS forecasts
/** Light snow and wind only change today's advice when they're this close (48 h). */
const NEAR_BLOCKS = 16;
/** NWS updates gridpoints about hourly; no need to pull ~200 KB per pass more often. */
export const OUTLOOK_REFRESH_MS = 30 * 60 * 1000;
/**
 * A forecast older than this is not used to tell anyone when to leave. NWS
 * can go 9+ hours between gridpoint updates in quiet weather.
 */
export const OUTLOOK_MAX_AGE_MS = 18 * 60 * 60 * 1000;

/** 'likely' = real accumulation at the summit; 'possible' = light or uncertain. */
export type SnowRisk = 'none' | 'possible' | 'likely';

export interface OutlookBlock {
  /** Block start (ISO). */
  start: string;
  snowLevelFt: number | null;
  snowfallIn: number | null;
  precipChance: number | null;
  gustMph: number | null;
}

export interface PassOutlook {
  passId: string;
  /** When NWS issued this forecast (ISO). */
  updatedAt: string;
  blocks: OutlookBlock[];
}

interface Interval {
  start: number;
  end: number;
  value: number;
}

const HOUR_MS = 60 * 60 * 1000;
const BLOCK_MS = OUTLOOK_BLOCK_HOURS * HOUR_MS;

/** ISO-8601 duration as NWS uses it ("PT3H", "P1DT6H", "PT30M") → ms. */
export function parseIsoDurationMs(duration: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(duration);
  if (!m || duration === 'P' || duration === 'PT') return null;
  const [, d, h, min] = m;
  return (
    (Number(d ?? 0) * 24 + Number(h ?? 0)) * HOUR_MS + Number(min ?? 0) * 60000
  );
}

/** NWS layer values in our units, or [] when missing or in a unit we don't expect. */
function readLayer(
  props: Record<string, any>,
  key: string,
  convert: Record<string, (v: number) => number>,
): Interval[] {
  const layer = props?.[key];
  const toUnit = convert[String(layer?.uom ?? '')];
  if (!toUnit || !Array.isArray(layer?.values)) return [];
  const out: Interval[] = [];
  for (const entry of layer.values) {
    const [startIso, durationIso] = String(entry?.validTime ?? '').split('/');
    const start = Date.parse(startIso);
    const length = parseIsoDurationMs(durationIso ?? '');
    const raw = entry?.value;
    if (!Number.isFinite(start) || !length || typeof raw !== 'number' || !Number.isFinite(raw)) {
      continue;
    }
    out.push({ start, end: start + length, value: toUnit(raw) });
  }
  return out;
}

function overlapping(intervals: Interval[], from: number, to: number) {
  return intervals.filter((i) => i.start < to && i.end > from);
}

/** Amount layers (snowfall) are totals over their interval: take this block's share. */
function sumShare(intervals: Interval[], from: number, to: number): number | null {
  const hits = overlapping(intervals, from, to);
  if (hits.length === 0) return null;
  return hits.reduce((sum, i) => {
    const share = (Math.min(i.end, to) - Math.max(i.start, from)) / (i.end - i.start);
    return sum + i.value * share;
  }, 0);
}

function extreme(
  intervals: Interval[],
  from: number,
  to: number,
  pick: (...v: number[]) => number,
): number | null {
  const hits = overlapping(intervals, from, to);
  return hits.length === 0 ? null : pick(...hits.map((i) => i.value));
}

const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
const round0 = (v: number | null) => (v === null ? null : Math.round(v));

/** Turns a raw `/gridpoints/{wfo}/{x},{y}` response into 3-hour blocks from `now`. */
export function normalizeGridpointOutlook(
  passId: string,
  rawJson: Record<string, any>,
  now: number = Date.now(),
): PassOutlook | null {
  const props = rawJson?.properties;
  const updatedAt = Date.parse(String(props?.updateTime ?? ''));
  if (!props || !Number.isFinite(updatedAt)) return null;

  const snowLevel = readLayer(props, 'snowLevel', { 'wmoUnit:m': (m) => m * 3.28084 });
  const snowfall = readLayer(props, 'snowfallAmount', { 'wmoUnit:mm': (mm) => mm / 25.4 });
  const pop = readLayer(props, 'probabilityOfPrecipitation', { 'wmoUnit:percent': (p) => p });
  const gust = readLayer(props, 'windGust', { 'wmoUnit:km_h-1': (k) => k / 1.609344 });
  if (snowLevel.length === 0 && snowfall.length === 0) return null;

  const firstStart = Math.floor(now / BLOCK_MS) * BLOCK_MS;
  const blocks: OutlookBlock[] = [];
  for (let i = 0; i < OUTLOOK_BLOCKS; i += 1) {
    const from = firstStart + i * BLOCK_MS;
    const to = from + BLOCK_MS;
    blocks.push({
      start: new Date(from).toISOString(),
      // Lowest snow level in the block: the worst case for the pass.
      snowLevelFt: round0(extreme(snowLevel, from, to, Math.min)),
      snowfallIn: round1(sumShare(snowfall, from, to)),
      precipChance: round0(extreme(pop, from, to, Math.max)),
      gustMph: round0(extreme(gust, from, to, Math.max)),
    });
  }
  return { passId, updatedAt: new Date(updatedAt).toISOString(), blocks };
}

export function snowRisk(block: OutlookBlock, summitFt: number): SnowRisk {
  const snow = block.snowfallIn ?? 0;
  if (snow >= 0.5) return 'likely';
  const snowReachesSummit =
    block.snowLevelFt !== null && block.snowLevelFt <= summitFt;
  if (snow >= 0.1) return 'possible';
  if (snowReachesSummit && (block.precipChance ?? 0) >= 40) return 'possible';
  return 'none';
}

/** Gusts that bring wind holds and whiteouts on the high passes. */
export const HIGH_WIND_MPH = 50;

export type OutlookTone = 'ok' | 'caution' | 'warning' | 'unknown';

export interface DepartureAdvice {
  tone: OutlookTone;
  headline: string;
  detail: string;
}

const PACIFIC = 'America/Los_Angeles';

/** "Fri 2 PM" in Pacific time. */
export function formatBlockTime(iso: string | number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC,
    weekday: 'short',
    hour: 'numeric',
  }).format(new Date(iso));
}

/**
 * Blocks still ahead of us (the one we're in counts). Blocks NWS has no snow
 * data for are dropped, so they can never read as "no snow".
 */
export function upcomingBlocks(outlook: PassOutlook, now: number): OutlookBlock[] {
  return outlook.blocks.filter(
    (b) =>
      Date.parse(b.start) + BLOCK_MS > now &&
      (b.snowfallIn !== null || b.snowLevelFt !== null),
  );
}

/**
 * Plain-language "when to leave" for one pass.
 * `minutesToSummit`: how long the driver needs to reach the pass from where
 * they start (conservative is fine: it only makes "leave by" earlier).
 */
export function departureAdvice({
  outlook,
  pass,
  now,
  minutesToSummit,
  originLabel,
}: {
  outlook: PassOutlook | undefined;
  pass: PassMetadata;
  now: number;
  minutesToSummit: number;
  originLabel: string;
}): DepartureAdvice {
  if (!outlook || now - Date.parse(outlook.updatedAt) > OUTLOOK_MAX_AGE_MS) {
    return {
      tone: 'unknown',
      headline: `No current snow forecast for ${pass.name}`,
      detail: 'Check weather.gov before you plan around the weather.',
    };
  }
  const blocks = upcomingBlocks(outlook, now);
  if (blocks.length === 0) {
    return {
      tone: 'unknown',
      headline: `No current snow forecast for ${pass.name}`,
      detail: 'The saved forecast has run out. Refresh when you have signal.',
    };
  }

  const risks = blocks.map((b) => snowRisk(b, pass.elevationFt));
  const windy = blocks.slice(0, NEAR_BLOCKS).find((b) => (b.gustMph ?? 0) >= HIGH_WIND_MPH);
  const windNote = windy
    ? ` Gusts to ${windy.gustMph} mph from ${formatBlockTime(windy.start)}.`
    : '';

  if (risks[0] === 'likely') {
    // Snowing now: when does it let up for at least 6 hours?
    const clearIdx = risks.findIndex(
      (r, i) => i > 0 && r !== 'likely' && risks[i + 1] !== undefined && risks[i + 1] !== 'likely',
    );
    return {
      tone: 'warning',
      headline: `Snowing at ${pass.name} now`,
      detail:
        clearIdx > 0
          ? `Expected to ease around ${formatBlockTime(blocks[clearIdx].start)}. Plows usually need a few hours after that.${windNote}`
          : `Snow continues for the next ${blocks.length * OUTLOOK_BLOCK_HOURS} hours. Expect chain controls.${windNote}`,
    };
  }

  const stormIdx = risks.indexOf('likely');
  if (stormIdx > 0) {
    const stormAt = Date.parse(blocks[stormIdx].start);
    const leaveBy = stormAt - minutesToSummit * 60000;
    const stormLabel = formatBlockTime(stormAt);
    if (leaveBy > now) {
      return {
        tone: 'caution',
        headline: `Snow likely at ${pass.name} from ${stormLabel}`,
        detail: `To cross ahead of it, leave ${originLabel} by about ${formatBlockTime(Math.floor(leaveBy / HOUR_MS) * HOUR_MS)}.${windNote}`,
      };
    }
    return {
      tone: 'warning',
      headline: `Snow likely at ${pass.name} from ${stormLabel}`,
      detail: `Too late to cross ahead of it from ${originLabel}. Plan on chains, or wait it out.${windNote}`,
    };
  }

  const lightIdx = risks.indexOf('possible');
  if (lightIdx >= 0 && lightIdx < NEAR_BLOCKS) {
    return {
      tone: 'caution',
      headline: `Light snow possible at ${pass.name} from ${formatBlockTime(blocks[lightIdx].start)}`,
      detail: `No major snow in the forecast, but carry chains.${windNote}`,
    };
  }

  return {
    tone: windy ? 'caution' : 'ok',
    headline: `No snow expected at ${pass.name} for ${Math.min(blocks.length, NEAR_BLOCKS) * OUTLOOK_BLOCK_HOURS} h`,
    detail: `${windy ? windNote.trim() : 'Good window to drive.'}${
      lightIdx >= 0
        ? ` Light snow possible from ${formatBlockTime(blocks[lightIdx].start)}.`
        : ''
    }`,
  };
}

/** The summit each corridor's planner talks about. */
export function mainPassFor(corridorId: string): PassMetadata | undefined {
  return PASS_ELEVATION_BENCHMARKS.find((p) => p.corridorId === corridorId);
}

/** Raw gridpoint URL from the verified `/forecast` URL we already keep per pass. */
export function gridpointUrl(pass: PassMetadata): string {
  return pass.nwsGridForecastUrl.replace(/\/forecast$/, '');
}

export interface OutlookFetchResult {
  outlookByPassId: Record<string, PassOutlook>;
  errors: string[];
}

/** One pass per corridor (Brockway shares Donner's storms; skip its extra ~200 KB). */
const OUTLOOK_PASSES = PASS_ELEVATION_BENCHMARKS.filter(
  (p, i, all) => all.findIndex((q) => q.corridorId === p.corridorId) === i,
);

export async function fetchPassOutlooks(
  signal?: AbortSignal,
  now: number = Date.now(),
): Promise<OutlookFetchResult> {
  const results = await Promise.allSettled(
    OUTLOOK_PASSES.map(async (pass) => {
      const res = await fetch(gridpointUrl(pass), {
        headers: { Accept: 'application/geo+json' },
        signal,
      });
      if (!res.ok) throw new Error(`NWS gridpoint HTTP ${res.status}`);
      const outlook = normalizeGridpointOutlook(
        pass.id,
        (await res.json()) as Record<string, any>,
        now,
      );
      if (!outlook) throw new Error('NWS gridpoint had no snow data');
      return outlook;
    }),
  );

  const outlookByPassId: Record<string, PassOutlook> = {};
  const errors: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') outlookByPassId[r.value.passId] = r.value;
    else errors.push(`${OUTLOOK_PASSES[i].name} outlook: ${r.reason?.message ?? 'failed'}`);
  });
  return { outlookByPassId, errors };
}
