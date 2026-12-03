const PACIFIC_TIMEZONE = 'America/Los_Angeles';

export function formatPacificTime(date: Date | string | number): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(parsed);
}

export function formatPacificDateTime(date: Date | string | number): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIMEZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(parsed);
}

/** Offset (minutes) of America/Los_Angeles from UTC at the given instant, e.g. -480 for PST. */
function pacificOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIMEZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/**
 * Caltrans CWWP2 timestamps are Pacific wall-clock time with no zone
 * ("2026-12-02" + "18:41:03"). Returns the matching instant, or null.
 */
export function parsePacificTimestamp(
  date?: string | null,
  time?: string | null,
): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date ?? '').trim());
  const t = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec((time ?? '').trim());
  if (!d || !t) return null;

  const wallClockAsUtc = Date.UTC(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(t[1]),
    Number(t[2]),
    Number(t[3] ?? 0),
  );
  // Two passes settle the offset around DST transitions.
  let instant = wallClockAsUtc - pacificOffsetMinutes(new Date(wallClockAsUtc)) * 60000;
  instant = wallClockAsUtc - pacificOffsetMinutes(new Date(instant)) * 60000;
  return new Date(instant);
}

/** "just now", "12m ago", "3h ago", "2d ago". */
export function formatAge(minutes: number): string {
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / (60 * 24))}d ago`;
}
