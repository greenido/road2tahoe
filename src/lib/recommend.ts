import { compareChainLevels } from './caltrans';
import type { CorridorStatus, VerdictTone } from '../types/tahoe';

/** Lower is better for the driver. NO DATA ranks last: we can't vouch for it. */
const TONE_RANK: Record<VerdictTone, number> = {
  ok: 0,
  caution: 1,
  warning: 2,
  danger: 3,
  unknown: 4,
};

/** Easiest first: your verdict, then chain level, then drive time. */
export function rankCorridors(corridors: CorridorStatus[]): CorridorStatus[] {
  return [...corridors].sort(
    (a, b) =>
      TONE_RANK[a.verdict.tone] - TONE_RANK[b.verdict.tone] ||
      compareChainLevels(a.chainLevel, b.chainLevel) ||
      a.travel.totalMinutes - b.travel.totalMinutes,
  );
}

export type BestRouteResult =
  | { kind: 'best'; best: CorridorStatus; others: CorridorStatus[] }
  /** Every road needs something you don't have, or is closed. */
  | { kind: 'all_blocked'; others: CorridorStatus[] }
  /** No road has usable data. */
  | { kind: 'no_data'; others: CorridorStatus[] };

export function pickBestRoute(corridors: CorridorStatus[]): BestRouteResult {
  const ranked = rankCorridors(corridors);
  const best = ranked[0];
  if (!best || best.verdict.tone === 'unknown') {
    return { kind: 'no_data', others: ranked };
  }
  if (best.verdict.tone === 'danger') {
    return { kind: 'all_blocked', others: ranked };
  }
  return { kind: 'best', best, others: ranked.slice(1) };
}
