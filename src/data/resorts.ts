import type { CorridorId, Resort } from '../types/tahoe';

/**
 * California-side Tahoe resorts and the roads to them.
 *
 * Each route crosses one corridor's pass, then a last stretch from that
 * corridor's end point (Truckee for I-80, Stateline / South Lake for US-50,
 * Kirkwood for SR-88) to the resort lot. `extraMiles` / `extraMinutes` are
 * dry-road estimates for that stretch; they are negative when the resort sits
 * before the corridor's end point (Sugar Bowl and Boreal on I-80, Sierra-at-
 * Tahoe on US-50). `lastMileRoads` are the other roads whose chain controls
 * apply. `stops` are passed to Google Maps so it follows this route; when
 * `stopsMatter` is set, Apple Maps and Waze (which can't take stops) get a
 * warning.
 */
export const RESORTS: Resort[] = [
  {
    id: 'palisades',
    name: 'Palisades Tahoe (Olympic Valley)',
    shortName: 'Palisades',
    coords: { lat: 39.1969, lon: -120.2357 },
    baseElevationFt: 6200,
    conditionsUrl: 'https://www.palisadestahoe.com/mountain-information/mountain-report',
    primary: {
      corridorId: 'i80',
      via: 'I-80 → SR-89 S at Truckee',
      lastMileRoads: ['sr89_north'],
      extraMiles: 10,
      extraMinutes: 18,
      stops: ['Truckee, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'us50',
      via: 'US-50 → SR-89 N over Emerald Bay → Tahoe City',
      lastMileRoads: ['sr89', 'sr89_north'],
      extraMiles: 38,
      extraMinutes: 75,
      stops: ['Meyers, CA', 'Tahoma, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'alpine',
    name: 'Palisades Tahoe (Alpine Meadows)',
    shortName: 'Alpine',
    coords: { lat: 39.1647, lon: -120.2386 },
    baseElevationFt: 6835,
    conditionsUrl: 'https://www.palisadestahoe.com/mountain-information/mountain-report',
    primary: {
      corridorId: 'i80',
      via: 'I-80 → SR-89 S at Truckee',
      lastMileRoads: ['sr89_north'],
      extraMiles: 12,
      extraMinutes: 22,
      stops: ['Truckee, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'us50',
      via: 'US-50 → SR-89 N over Emerald Bay → Tahoe City',
      lastMileRoads: ['sr89', 'sr89_north'],
      extraMiles: 36,
      extraMinutes: 70,
      stops: ['Meyers, CA', 'Tahoma, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'northstar',
    name: 'Northstar California',
    shortName: 'Northstar',
    coords: { lat: 39.2746, lon: -120.1211 },
    baseElevationFt: 6330,
    conditionsUrl:
      'https://www.northstarcalifornia.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx',
    primary: {
      corridorId: 'i80',
      via: 'I-80 → SR-267 S at Truckee',
      lastMileRoads: ['sr267'],
      extraMiles: 7,
      extraMinutes: 15,
      stops: ['Truckee, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'us50',
      via: 'US-50 → SR-89 West Shore → SR-28 → SR-267 N at Kings Beach',
      lastMileRoads: ['sr89', 'sr267'],
      extraMiles: 50,
      extraMinutes: 100,
      stops: ['Meyers, CA', 'Tahoma, CA', 'Kings Beach, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'sugar_bowl',
    name: 'Sugar Bowl',
    shortName: 'Sugar Bowl',
    coords: { lat: 39.3044, lon: -120.3358 },
    baseElevationFt: 6883,
    conditionsUrl: 'https://www.sugarbowl.com/conditions',
    primary: {
      corridorId: 'i80',
      via: 'I-80 exit 174 (Soda Springs / Norden)',
      lastMileRoads: [],
      extraMiles: -11,
      extraMinutes: -13,
      stops: [],
      stopsMatter: false,
    },
    alternate: null,
  },
  {
    id: 'boreal',
    name: 'Boreal Mountain',
    shortName: 'Boreal',
    coords: { lat: 39.3365, lon: -120.3497 },
    baseElevationFt: 7200,
    conditionsUrl: 'https://www.rideboreal.com/explore/status-conditions/lift-trail-status/',
    primary: {
      corridorId: 'i80',
      via: 'I-80 exit 176 (Castle Peak)',
      lastMileRoads: [],
      extraMiles: -10,
      extraMinutes: -12,
      stops: [],
      stopsMatter: false,
    },
    alternate: null,
  },
  {
    id: 'homewood',
    name: 'Homewood Mountain',
    shortName: 'Homewood',
    coords: { lat: 39.0857, lon: -120.1608 },
    baseElevationFt: 6230,
    conditionsUrl: 'https://skihomewood.com/snowreport/',
    primary: {
      corridorId: 'i80',
      via: 'I-80 → SR-89 S → Tahoe City → West Shore',
      lastMileRoads: ['sr89_north', 'sr89'],
      extraMiles: 20,
      extraMinutes: 38,
      stops: ['Truckee, CA', 'Tahoe City, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'us50',
      via: 'US-50 → SR-89 N over Emerald Bay',
      lastMileRoads: ['sr89'],
      extraMiles: 27,
      extraMinutes: 55,
      stops: ['Meyers, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'heavenly',
    name: 'Heavenly (California Lodge)',
    shortName: 'Heavenly',
    coords: { lat: 38.9354, lon: -119.94 },
    baseElevationFt: 6565,
    conditionsUrl:
      'https://www.skiheavenly.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx',
    primary: {
      corridorId: 'us50',
      via: 'US-50 over Echo Summit → Ski Run Blvd',
      lastMileRoads: [],
      extraMiles: 2,
      extraMinutes: 8,
      stops: ['Placerville, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'i80',
      via: 'I-80 → SR-89 S → Tahoe City → West Shore & Emerald Bay',
      lastMileRoads: ['sr89_north', 'sr89'],
      extraMiles: 46,
      extraMinutes: 95,
      stops: ['Truckee, CA', 'Tahoe City, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'sierra',
    name: 'Sierra-at-Tahoe',
    shortName: 'Sierra',
    coords: { lat: 38.8002, lon: -120.0809 },
    baseElevationFt: 6640,
    conditionsUrl: 'https://sierraattahoe.com/weather-snow-report/',
    primary: {
      corridorId: 'us50',
      via: 'US-50 to Twin Bridges (before Echo Summit)',
      lastMileRoads: [],
      extraMiles: -16,
      extraMinutes: -28,
      stops: ['Placerville, CA'],
      stopsMatter: false,
    },
    alternate: {
      corridorId: 'sr88',
      via: 'SR-88 over Carson Pass → SR-89 Luther Pass → US-50 W',
      lastMileRoads: ['sr89', 'us50'],
      extraMiles: 35,
      extraMinutes: 60,
      stops: ['Jackson, CA', 'Pine Grove, CA', 'Kirkwood, CA', 'Meyers, CA'],
      stopsMatter: true,
    },
  },
  {
    id: 'kirkwood',
    name: 'Kirkwood Mountain Resort',
    shortName: 'Kirkwood',
    coords: { lat: 38.6848, lon: -120.0652 },
    baseElevationFt: 7800,
    conditionsUrl:
      'https://www.kirkwood.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx',
    primary: {
      corridorId: 'sr88',
      via: 'SR-88 via Jackson & Pine Grove → Carson Spur',
      lastMileRoads: [],
      extraMiles: 0,
      extraMinutes: 0,
      stops: ['Jackson, CA', 'Pine Grove, CA'],
      stopsMatter: true,
    },
    alternate: {
      corridorId: 'us50',
      via: 'US-50 → SR-89 S over Luther Pass → SR-88 W',
      lastMileRoads: ['sr89', 'sr88'],
      extraMiles: 35,
      extraMinutes: 60,
      stops: ['Placerville, CA', 'Meyers, CA'],
      stopsMatter: true,
    },
  },
];

export function getResortById(id: string | null | undefined): Resort | null {
  return RESORTS.find((r) => r.id === id) ?? null;
}

/** Resorts whose main route crosses this corridor's pass. */
export function resortsForCorridor(corridorId: CorridorId): Resort[] {
  return RESORTS.filter((r) => r.primary.corridorId === corridorId);
}
