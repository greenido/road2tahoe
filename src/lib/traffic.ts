import type { NormalizedCmsSign, SignDelay, TripDirection } from '../types/tahoe';

/**
 * Typical traffic, not live traffic. There is no free, key-less, CORS-enabled
 * traffic feed, so drive times are scaled by when people usually pile onto
 * I-80 and US-50: Friday-afternoon getaway, Saturday-morning ski rush, the
 * Sunday drive home, and the long ski-holiday weekends. Live traffic stays
 * one tap away in Google Maps / Waze.
 */

export interface TypicalTraffic {
  /** Multiplier on free-flow drive time (1 = free flow). */
  factor: number;
  /** Short reason, or null when traffic is typically light. */
  label: string | null;
}

const PACIFIC = 'America/Los_Angeles';

interface PacificParts {
  year: number;
  month: number; // 1-12
  day: number;
  weekday: number; // 0 = Sun
  hour: number;
}

export function pacificParts(instant: number): PacificParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
    hour: Number(get('hour')),
  };
}

/** Day of month of the nth given weekday (0 = Sun) in a month. */
function nthWeekday(year: number, month: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

type HolidayRole = 'getaway' | 'return' | 'peak_week' | null;

/** Ski-season holiday weekends that jam the Sierra highways. */
export function holidayRole({ year, month, day, weekday }: PacificParts): HolidayRole {
  // Christmas – New Year: heavy both ways all week
  if ((month === 12 && day >= 20) || (month === 1 && day <= 2)) return 'peak_week';

  // Monday holidays: MLK (3rd Mon Jan), Presidents' Day (3rd Mon Feb)
  for (const m of [1, 2]) {
    if (month !== m) continue;
    const monday = nthWeekday(year, m, 1, 3);
    if (day === monday - 3 && weekday === 5) return 'getaway'; // Friday before
    if (day === monday) return 'return';
  }

  // Thanksgiving: Wednesday before is the getaway, Sunday after the return
  if (month === 11) {
    const thursday = nthWeekday(year, 11, 4, 4);
    if (day === thursday - 1) return 'getaway';
    if (day === thursday + 3) return 'return';
  }
  return null;
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function typicalTraffic(
  departAt: number,
  direction: TripDirection,
): TypicalTraffic {
  const parts = pacificParts(departAt);
  const { weekday, hour } = parts;
  const role = holidayRole(parts);
  const day = DAY[weekday];

  if (direction === 'to_tahoe') {
    if (role === 'getaway' && hour >= 11 && hour < 21) {
      return { factor: 1.6, label: 'holiday-weekend getaway traffic' };
    }
    if (role === 'peak_week' && hour >= 7 && hour < 19) {
      return { factor: 1.3, label: 'holiday-week traffic' };
    }
    if (weekday === 5 && hour >= 15 && hour < 20) {
      return { factor: 1.45, label: 'Fri afternoon getaway traffic' };
    }
    if (weekday === 5 && hour >= 12 && hour < 15) {
      return { factor: 1.25, label: 'early Fri getaway traffic' };
    }
    if (weekday === 6 && hour >= 5 && hour < 9) {
      return { factor: 1.2, label: 'Sat morning ski traffic' };
    }
  } else {
    if (role === 'return' && hour >= 10 && hour < 20) {
      return { factor: 1.6, label: 'holiday-weekend return traffic' };
    }
    if (role === 'peak_week' && hour >= 10 && hour < 19) {
      return { factor: 1.3, label: 'holiday-week traffic' };
    }
    if (weekday === 0 && hour >= 14 && hour < 20) {
      return { factor: 1.45, label: 'Sun afternoon return traffic' };
    }
    if (weekday === 0 && hour >= 11 && hour < 14) {
      return { factor: 1.25, label: 'Sun midday return traffic' };
    }
    if (weekday === 6 && hour >= 14 && hour < 19) {
      return { factor: 1.15, label: 'Sat afternoon return traffic' };
    }
  }

  // Weekday Bay Area / Sacramento commute
  if (weekday >= 1 && weekday <= 5 && ((hour >= 7 && hour < 10) || (hour >= 15 && hour < 19))) {
    return { factor: 1.15, label: `${day} commute traffic` };
  }
  return { factor: 1, label: null };
}

/**
 * Sign messages that mean real delay on the road. Caltrans posts these on
 * the overhead changeable message signs before they show up anywhere else.
 */
const SIGN_DELAYS: { pattern: RegExp; minutes: number }[] = [
  { pattern: /\bTRAFFIC\s+(?:IS\s+)?(?:BEING\s+)?HELD\b|\b(?:TRAFFIC|CHP)\s+HOLDS?\b|\bHOLDS?\s+(?:IN\s+EFFECT|AHEAD|AT)\b/, minutes: 30 },
  { pattern: /\bESCORTS?\b|\bSTOPPED\s+TRAFFIC\b/, minutes: 30 },
  { pattern: /\bSPIN\s?-?OUTS?\b|\b(?:EXPECT|MAJOR|LONG|HEAVY)\s+DELAYS?\b/, minutes: 15 },
  { pattern: /\b(?:CRASH|COLLISION|ACCIDENT)\b/, minutes: 15 },
];

/** Sign direction that matters for each trip direction; null = either. */
export function signDelayFor(
  signs: NormalizedCmsSign[],
  wantedDirection: string | null,
): SignDelay | null {
  let worst: SignDelay | null = null;
  for (const sign of signs) {
    if (
      wantedDirection &&
      sign.direction &&
      sign.direction.toLowerCase() !== wantedDirection.toLowerCase()
    ) {
      continue;
    }
    const text = [...sign.phase1Lines, ...sign.phase2Lines]
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ');
    const upper = text.toUpperCase();
    for (const { pattern, minutes } of SIGN_DELAYS) {
      if (pattern.test(upper) && (!worst || minutes > worst.minutes)) {
        worst = { minutes, text };
      }
    }
  }
  return worst;
}
