import { describe, expect, it } from 'vitest';
import {
  buildNavigationUrls,
  computeTravelEstimate,
  getCorridorById,
} from '../src/lib/routing';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';

describe('Origin travel-time math, navigation links, and Simulator coherence', () => {
  it('computes realistic drive times and storm chain delays across origins', () => {
    const i80 = getCorridorById('i80');

    const clearSouthBay = computeTravelEstimate(i80, 'los_altos', null, 'R-0');
    expect(clearSouthBay.miles).toBe(222);
    expect(clearSouthBay.totalMinutes).toBe(225);
    expect(clearSouthBay.formattedDuration).toBe('3h 45m');

    const stormSac = computeTravelEstimate(i80, 'sacramento', null, 'R-2');
    expect(stormSac.miles).toBe(102);
    expect(stormSac.delayMinutes).toBe(55);
    expect(stormSac.totalMinutes).toBe(155);
    expect(stormSac.formattedDuration).toBe('2h 35m');
  });

  it('computes dynamic GPS origin travel estimates via haversine + mountain road factor', () => {
    const us50 = getCorridorById('us50');
    // Folsom/El Dorado Hills area (~38.67, -121.15)
    const gpsEst = computeTravelEstimate(
      us50,
      'gps',
      { lat: 38.67, lon: -121.15 },
      'R-1',
    );
    expect(gpsEst.originLabel).toBe('My GPS Location');
    expect(gpsEst.miles).toBeGreaterThan(75);
    expect(gpsEst.miles).toBeLessThan(115);
    expect(gpsEst.delayMinutes).toBe(25);
  });

  it('builds Google Maps & Apple Maps URLs and routes SR-88 via Jackson/Pine Grove to avoid Mormon Emigrant Trail', () => {
    const sr88 = getCorridorById('sr88');
    const urls = buildNavigationUrls(sr88, 'san_francisco', null);

    expect(urls.googleMapsUrl).toContain('https://www.google.com/maps/dir/?');
    expect(urls.googleMapsUrl).toContain('San+Francisco');
    expect(urls.googleMapsUrl).toContain('Jackson');
    expect(urls.googleMapsUrl).toContain('Pine+Grove');
    expect(urls.appleMapsUrl).toContain('https://maps.apple.com/?');
  });

  it('keeps weather strictly coherent when switching between Live and Storm Simulator modes', () => {
    const sunnyLiveWeather = {
      donner: {
        passId: 'donner',
        tempF: 44,
        windSpeed: '3 mph',
        windDirection: 'NE',
        shortForecast: 'Sunny',
        detailedForecast: 'Sunny and clear.',
        precipChance: 0,
        periods: [],
        source: 'live' as const,
      },
    };

    const liveDash = synthesizeDashboard({
      simulatorMode: 'live',
      originId: 'oakland',
      gpsCoords: null,
      vehicle: { drivetrain: '2wd', carryingChains: false },
      chainCheckpoints: [
        {
          id: 'donner-eb',
          route: 'I-80',
          corridorId: 'i80',
          locationName: 'Donner Summit',
          nearbyPlace: 'Soda Springs',
          county: 'Nevada',
          direction: 'East',
          elevationFt: 7221,
          milepost: 176,
          latitude: 39.34,
          longitude: -120.34,
          level: 'R-0',
          description: 'No chain controls are in effect at this time.',
          updatedAt: '',
          statusSince: null,
        },
      ],
      cameras: [],
      cmsSigns: [],
      closures: [],
      weatherByPassId: sunnyLiveWeather,
      alerts: [],
    });

    const liveI80 = liveDash.corridors.find((c) => c.config.id === 'i80')!;
    expect(liveI80.chainLevel).toBe('R-0');
    expect(liveI80.verdict.code).toBe('GO');
    expect(liveI80.weather.tempF).toBe(44);
    expect(liveI80.weather.shortForecast).toBe('Sunny');

    const simR2Dash = synthesizeDashboard({
      simulatorMode: 'r2_sierra_storm',
      originId: 'oakland',
      gpsCoords: null,
      vehicle: { drivetrain: '2wd', carryingChains: false },
      chainCheckpoints: [],
      cameras: [],
      cmsSigns: [],
      closures: [],
      weatherByPassId: sunnyLiveWeather,
      alerts: [],
    });

    const simI80 = simR2Dash.corridors.find((c) => c.config.id === 'i80')!;
    expect(simI80.chainLevel).toBe('R-2');
    expect(simI80.verdict.code).toBe('TURN BACK');
    // Crucial lesson from Prototype #2: never leave 44°F Sunny when R-2 storm is simulated!
    expect(simI80.weather.source).toBe('simulated');
    expect(simI80.weather.tempF).toBeLessThanOrEqual(32);
    expect(simI80.weather.shortForecast).toContain('Heavy Snow');

    const simSr89 = simR2Dash.corridors.find((c) => c.config.id === 'sr89')!;
    expect(simSr89.chainLevel).toBe('CLOSED');
    expect(simSr89.verdict.code).toBe('ROAD CLOSED');
  });
});
