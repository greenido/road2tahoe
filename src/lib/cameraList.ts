import type { NormalizedCamera } from '../types/tahoe';

/**
 * The list of webcams (names, places, image addresses), kept on the device.
 * It is over 1 MB to download and changes every week or two, while the images
 * themselves are always fetched live, so once a day is plenty.
 */
export const CAMERA_LIST_KEY = 'r2t_camera_list_v1';
export const CAMERA_LIST_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface CameraList {
  /** When it was downloaded (ms). */
  savedAt: number;
  cameras: NormalizedCamera[];
}

export function saveCameraList(list: CameraList, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(CAMERA_LIST_KEY, JSON.stringify(list));
  } catch {
    // Quota exceeded or private mode: it is downloaded again next visit.
  }
}

/** The saved list whatever its age: an old list still beats none offline. */
export function loadCameraList(storage: Storage = window.localStorage): CameraList | null {
  try {
    const parsed = JSON.parse(storage.getItem(CAMERA_LIST_KEY) ?? 'null') as Partial<CameraList> | null;
    if (
      typeof parsed?.savedAt !== 'number' ||
      !Array.isArray(parsed.cameras) ||
      !parsed.cameras.every(
        (c) => typeof c?.id === 'string' && typeof c.name === 'string' && typeof c.imageUrl === 'string',
      )
    ) {
      return null;
    }
    return parsed as CameraList;
  } catch {
    return null;
  }
}

export function isCameraListFresh(savedAt: number | null, now: number = Date.now()): boolean {
  return savedAt !== null && savedAt <= now && now - savedAt < CAMERA_LIST_MAX_AGE_MS;
}
