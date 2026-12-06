import { ORIGIN_PRESETS } from '../data/corridors';
import { RESORTS } from '../data/resorts';
import { VEHICLE_DRIVETRAIN_OPTIONS } from './verdict';
import type {
  Coordinates,
  OriginId,
  ResortId,
  TextSize,
  TripDirection,
  VehicleProfile,
} from '../types/tahoe';

/**
 * Text sizes in the order the header button steps through them. `scale` is
 * applied as a percentage of the root font size, so it stacks on top of the
 * reader's own browser setting instead of replacing it.
 */
export const TEXT_SIZES: { id: TextSize; label: string; scale: number }[] = [
  { id: 'normal', label: 'Normal', scale: 1 },
  { id: 'large', label: 'Large', scale: 1.125 },
  { id: 'larger', label: 'Larger', scale: 1.25 },
  { id: 'largest', label: 'Largest', scale: 1.5 },
];

export function isTextSize(value: unknown): value is TextSize {
  return TEXT_SIZES.some((s) => s.id === value);
}

/** The next size up, wrapping from the largest back to normal. */
export function nextTextSize(current: TextSize): TextSize {
  const index = TEXT_SIZES.findIndex((s) => s.id === current);
  return TEXT_SIZES[(index + 1) % TEXT_SIZES.length].id;
}

/**
 * Checks for values read back from localStorage. Saved values can be stale
 * (renamed options), hand-edited, or written by an older version, so each one
 * is checked before use; anything invalid falls back to the default.
 */
export function isOriginId(value: unknown): value is OriginId {
  return (
    value === 'gps' ||
    value === 'home' ||
    ORIGIN_PRESETS.some((p) => p.id === value)
  );
}

export function isCoordinatesOrNull(value: unknown): value is Coordinates | null {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const { lat, lon } = value as Record<string, unknown>;
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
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
