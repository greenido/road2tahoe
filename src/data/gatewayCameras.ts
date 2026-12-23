import type { NormalizedCamera } from '../types/tahoe';

/**
 * Bay Bridge cameras at the start of I-80. Listed here because the feed they
 * come from (Caltrans District 4) is 2.5 MB, almost all of it city ramps. The
 * nightly live check confirms their images still load.
 */
const GATEWAY: Array<
  Pick<NormalizedCamera, 'name' | 'nearbyPlace' | 'county' | 'elevationFt' | 'milepost' | 'latitude' | 'longitude'> & {
    index: number;
    slug: string;
    streamUrl?: string;
  }
> = [
  {
    index: 97,
    slug: 'tvd13i80tollplaza',
    name: 'I-80 : Toll Plaza',
    nearbyPlace: 'Oakland',
    county: 'Alameda',
    elevationFt: 6,
    milepost: 7.35,
    latitude: 37.824458,
    longitude: -122.313281,
  },
  {
    index: 50,
    slug: 'tvd32i80baybridgesastowereast',
    name: 'I-80 : Bay Bridge SAS Tower East',
    nearbyPlace: 'San Francisco',
    county: 'San Francisco',
    elevationFt: 0,
    milepost: 4.76,
    latitude: 37.81526,
    longitude: -122.35855,
    streamUrl: 'https://wzmedia.dot.ca.gov/D4/W80_at_SAS_Tower.stream/playlist.m3u8',
  },
  {
    index: 94,
    slug: 'tvd40i80beforetollplaza',
    name: 'I-80 : Before Toll Plaza',
    nearbyPlace: 'Oakland',
    county: 'Alameda',
    elevationFt: 0,
    milepost: 6.54,
    latitude: 37.821657,
    longitude: -122.32771,
  },
  {
    index: 98,
    slug: 'tvb25i80justeastoftollplazahorseshoe',
    name: 'I-80 : Just East Of Toll Plaza Horseshoe',
    nearbyPlace: 'Oakland',
    county: 'Alameda',
    elevationFt: -13,
    milepost: 7.57,
    latitude: 37.824515,
    longitude: -122.30943,
  },
];

const IMAGE_BASE = 'https://cwwp2.dot.ca.gov/data/d4/cctv/image';

export const GATEWAY_CAMERAS: NormalizedCamera[] = GATEWAY.map(
  ({ index, slug, ...camera }) => ({
    ...camera,
    id: `4-${index}-I-80`,
    route: 'I-80',
    corridorId: 'i80',
    filterGroup: 'i80',
    imageUrl: `${IMAGE_BASE}/${slug}/${slug}.jpg`,
    previousImageUrl: `${IMAGE_BASE}/${slug}/previous/${slug}-1.jpg`,
    updateFrequencyMinutes: 5,
  }),
);
