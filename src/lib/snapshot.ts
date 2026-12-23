import { CALTRANS_ENDPOINTS, type CaltransFeedKey } from './caltrans';
import type { PassOutlook } from './outlook';
import type {
  NormalizedChainCheckpoint,
  NormalizedCmsSign,
  NormalizedLaneClosure,
  SierraAlert,
  SummitWeather,
} from '../types/tahoe';

/**
 * Last good sync, kept in localStorage so the app opens instantly and still
 * shows something useful in the Sierra's cell dead zones. The data's age is
 * always shown and verdicts go to NO DATA once it is stale, so an old snapshot
 * can never pass for live conditions. The webcam list is kept separately
 * (cameraList.ts): it stays good for much longer.
 */
export interface LiveSnapshot {
  version: 1;
  savedAt: string;
  chainRecordedAt: string | null;
  chainCheckpoints: NormalizedChainCheckpoint[];
  cmsSigns: NormalizedCmsSign[];
  closures: NormalizedLaneClosure[];
  weatherByPassId: Record<string, SummitWeather>;
  alerts: SierraAlert[];
  failedFeeds: CaltransFeedKey[];
  /** Snow outlook per pass; absent in snapshots saved before it existed. */
  outlookByPassId?: Record<string, PassOutlook>;
}

export const SNAPSHOT_STORAGE_KEY = 'r2t_live_snapshot_v1';
/** Older snapshots are dropped: day-old chain levels are more noise than help. */
export const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function saveSnapshot(
  snapshot: Omit<LiveSnapshot, 'version'>,
  storage: Storage = window.localStorage,
): void {
  try {
    storage.setItem(
      SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ version: 1, ...snapshot } satisfies LiveSnapshot),
    );
  } catch {
    // Quota exceeded or private mode: the app still works without a snapshot.
  }
}

export function loadSnapshot(
  now: number = Date.now(),
  storage: Storage = window.localStorage,
): LiveSnapshot | null {
  try {
    const raw = storage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveSnapshot>;
    const savedAt = Date.parse(String(parsed.savedAt));
    if (
      parsed.version !== 1 ||
      !Number.isFinite(savedAt) ||
      now - savedAt > SNAPSHOT_MAX_AGE_MS ||
      !Array.isArray(parsed.chainCheckpoints) ||
      !Array.isArray(parsed.cmsSigns) ||
      !Array.isArray(parsed.closures) ||
      !Array.isArray(parsed.alerts) ||
      !Array.isArray(parsed.failedFeeds) ||
      typeof parsed.weatherByPassId !== 'object' ||
      parsed.weatherByPassId === null
    ) {
      return null;
    }
    return {
      ...(parsed as LiveSnapshot),
      // Snapshots from before a feed was dropped can still name it.
      failedFeeds: parsed.failedFeeds.filter((key) => key in CALTRANS_ENDPOINTS),
    };
  } catch {
    return null;
  }
}
