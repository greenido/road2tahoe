import { vi } from 'vitest';

/** Wall-clock date/time in Pacific, the way CWWP2 writes timestamps. */
export function pacificParts(date: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}:${get('second')}`,
  };
}

export interface FeedOptions {
  /** Chain level on the Donner checkpoint (both directions). */
  donnerLevel?: string;
  /** When Caltrans says the chain file was written; defaults to now. */
  recordedAt?: Date;
  /** Summit temperature for every pass forecast. */
  tempF?: number;
  /** Return HTTP 503 for URLs matching this. */
  failWhen?: (url: string) => boolean;
  /** Reject (network error) for every request. */
  offline?: boolean;
  /** Await this before answering chain-control requests. */
  chainGate?: Promise<void>;
}

/**
 * A fetch stub answering every Caltrans and NWS URL the app requests.
 * `options` is read on every call, so tests can change it between syncs.
 */
export function createFeedFetch(options: FeedOptions = {}) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (options.offline) throw new TypeError('Failed to fetch');
    if (options.failWhen?.(url)) return new Response('upstream error', { status: 503 });

    if (url.includes('ccStatus')) {
      const level = options.donnerLevel ?? 'R-0';
      if (options.chainGate) await options.chainGate;
      const rec = pacificParts(options.recordedAt ?? new Date());
      const entry = (direction: string) => ({
        cc: {
          index: `80-donner-${direction}`,
          recordTimestamp: { recordDate: rec.date, recordTime: rec.time },
          inService: 'true',
          location: {
            route: 'I-80',
            locationName: 'Donner Summit',
            county: 'Nevada',
            direction,
            elevation: '7221',
            latitude: '39.3399',
            longitude: '-120.3440',
          },
          statusData: {
            status: level,
            statusDescription:
              level === 'R-0' ? 'No chain controls are in effect at this time.' : level,
          },
        },
      });
      return new Response(JSON.stringify({ data: [entry('East'), entry('West')] }));
    }
    if (url.includes('cctvStatus') || url.includes('cmsStatus') || url.includes('lcsStatus')) {
      return new Response(JSON.stringify({ data: [] }));
    }
    if (url.includes('/points/')) {
      return new Response(JSON.stringify({ properties: {} }));
    }
    if (url.includes('/forecast')) {
      return new Response(
        JSON.stringify({
          properties: {
            periods: [
              {
                name: 'Tonight',
                temperature: options.tempF ?? 39,
                temperatureUnit: 'F',
                windSpeed: '5 mph',
                windDirection: 'NE',
                shortForecast: 'Clear',
                isDaytime: false,
              },
            ],
          },
        }),
      );
    }
    if (url.includes('/alerts/active')) {
      return new Response(JSON.stringify({ features: [] }));
    }
    return new Response('{}');
  });
}
