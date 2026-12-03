import { ORIGIN_PRESETS } from '../data/corridors';
import { RESORTS } from '../data/resorts';
import { VEHICLE_DRIVETRAIN_OPTIONS } from './verdict';
import type {
  OriginId,
  ResortId,
  TripDirection,
  VehicleProfile,
} from '../types/tahoe';

/**
 * Checks for values read back from localStorage. Saved values can be stale
 * (renamed options), hand-edited, or written by an older version, so each one
 * is checked before use; anything invalid falls back to the default.
 */
export function isOriginId(value: unknown): value is OriginId {
  return value === 'gps' || ORIGIN_PRESETS.some((p) => p.id === value);
}

export function isTripDirection(value: unknown): value is TripDirection {
  return value === 'to_tahoe' || value === 'home';
}

export function isVehicleProfile(value: unknown): value is VehicleProfile {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    VEHICLE_DRIVETRAIN_OPTIONS.some((o) => o.id === v.drivetrain) &&
    typeof v.carryingChains === 'boolean'
  );
}

export function isResortIdOrNull(value: unknown): value is ResortId | null {
  return value === null || RESORTS.some((r) => r.id === value);
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
