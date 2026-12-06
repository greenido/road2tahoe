import { describe, expect, it } from 'vitest';
import { normalizeNwsAlerts, normalizeNwsForecast } from '../src/lib/nws';

describe('NOAA / NWS normalizers', () => {
  it('normalizes summit forecast periods and converts Celsius if encountered', () => {
    const raw = {
      properties: {
        periods: [
          {
            name: 'This Afternoon',
            temperature: 28,
            temperatureUnit: 'F',
            windSpeed: '25 to 35 mph',
            windDirection: 'WSW',
            shortForecast: 'Heavy Snow',
            detailedForecast: 'Heavy snow with accumulations of 8 to 12 inches.',
            probabilityOfPrecipitation: { value: 95 },
            isDaytime: true,
          },
          {
            name: 'Tonight',
            temperature: -5,
            temperatureUnit: 'C',
            windSpeed: '15 mph',
            windDirection: 'W',
            shortForecast: 'Snow Showers',
            probabilityOfPrecipitation: { value: 60 },
            isDaytime: false,
          },
        ],
      },
    };

    const parsed = normalizeNwsForecast('donner', raw);
    expect(parsed.source).toBe('live');
    expect(parsed.tempF).toBe(28);
    expect(parsed.windSpeed).toBe('25 to 35 mph');
    expect(parsed.shortForecast).toBe('Heavy Snow');
    expect(parsed.precipChance).toBe(95);
    expect(parsed.periods).toHaveLength(2);
    expect(parsed.periods[1].temperatureF).toBe(23);
  });

  it('returns graceful unavailable state when NWS periods are empty', () => {
    const empty = normalizeNwsForecast('echo', { properties: { periods: [] } });
    expect(empty.source).toBe('unavailable');
    expect(empty.tempF).toBeNull();
  });

  it('filters statewide CA alerts down to Sierra/Tahoe winter & wind hazards', () => {
    const rawAlerts = {
      features: [
        {
          properties: {
            id: 'sierra-1',
            event: 'Winter Storm Warning',
            severity: 'Severe',
            areaDesc: 'Greater Lake Tahoe Area; West Slope Northern Sierra Nevada',
            headline: 'Winter Storm Warning issued December 2',
            instruction: 'Carry chains.',
            onset: '2026-12-04T16:00:00-08:00',
            ends: '2026-12-05T10:00:00-08:00',
          },
        },
        {
          properties: {
            id: 'coastal-beach',
            event: 'Beach Hazards Statement',
            severity: 'Moderate',
            areaDesc: 'San Diego County Coastal Areas',
            headline: 'High surf along Southern California beaches',
          },
        },
        {
          properties: {
            id: 'sierra-smoke',
            event: 'Air Quality Alert',
            severity: 'Minor',
            areaDesc: 'Placer County',
            headline: 'Air quality',
          },
        },
      ],
    };

    const filtered = normalizeNwsAlerts(rawAlerts);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('sierra-1');
    expect(filtered[0].event).toBe('Winter Storm Warning');
    expect(filtered[0].onset).toBe('2026-12-04T16:00:00-08:00');
    expect(filtered[0].ends).toBe('2026-12-05T10:00:00-08:00');
  });
});
