import { describe, expect, it } from 'vitest';
import {
  buildCacheBustedImageUrl,
  ensureHttpsUrl,
  maxChainLevel,
  normalizeCameras,
  normalizeChainControls,
  normalizeCmsSigns,
  normalizeLaneClosures,
  parseChainStatusLevel,
  pickSummitCamera,
} from '../src/lib/caltrans';

describe('Caltrans CWWP2 normalizers', () => {
  it('parses chain status codes and descriptions accurately', () => {
    expect(parseChainStatusLevel('R-0', 'No chain controls')).toBe('R-0');
    expect(parseChainStatusLevel('R-1', '')).toBe('R-1');
    expect(parseChainStatusLevel('R2', 'Chains required')).toBe('R-2');
    expect(parseChainStatusLevel('R-3', 'All vehicles')).toBe('R-3');
    expect(parseChainStatusLevel('RC', 'Road closed')).toBe('CLOSED');
    expect(parseChainStatusLevel('ESC', 'Snow closure')).toBe('CLOSED');
    expect(
      parseChainStatusLevel('R-0', 'Highway CLOSED due to avalanche control'),
    ).toBe('CLOSED');
  });

  it('computes maximum chain severity across checkpoints', () => {
    expect(maxChainLevel([])).toBe('R-0');
    expect(maxChainLevel(['R-0', 'R-1'])).toBe('R-1');
    expect(maxChainLevel(['R-1', 'R-2', 'R-0'])).toBe('R-2');
    expect(maxChainLevel(['R-2', 'R-3'])).toBe('R-3');
    expect(maxChainLevel(['R-1', 'CLOSED', 'R-3'])).toBe('CLOSED');
  });

  it('normalizes chain controls and separates SR-89 North, SR-89 Emerald Bay, and non-Tahoe Sierra county', () => {
    const raw = [
      {
        cc: {
          index: '80-kingvale',
          inService: 'true',
          location: {
            route: 'I-80',
            locationName: 'Kingvale',
            nearbyPlace: 'Soda Springs',
            county: 'Placer',
            direction: 'East',
            elevation: '6100',
            milepost: '170.4',
            latitude: '39.3168',
            longitude: '-120.4270',
          },
          statusData: {
            status: 'R-2',
            statusDescription: 'Chains or 4WD w/ snow tires',
            statusTimestamp: { statusDate: '2026-12-02', statusTime: '14:00:00' },
          },
        },
      },
      {
        cc: {
          index: '89-olympic',
          inService: 'true',
          location: {
            route: 'SR-89',
            locationName: 'Olympic Valley',
            nearbyPlace: 'Tahoe City',
            county: 'Placer',
            direction: 'South',
            elevation: '6171',
            milepost: '13.52',
            latitude: '39.1969',
            longitude: '-120.1965',
          },
          statusData: { status: 'R-1', statusDescription: 'R-1 active' },
        },
      },
      {
        cc: {
          index: '89-emerald',
          inService: 'true',
          location: {
            route: 'SR-89',
            locationName: 'Emerald Bay',
            nearbyPlace: 'South Lake Tahoe',
            county: 'El Dorado',
            direction: 'North',
            elevation: '6624',
            milepost: '15.3',
            latitude: '38.9542',
            longitude: '-120.1102',
          },
          statusData: { status: 'RC', statusDescription: 'Closed for snow slide' },
        },
      },
      {
        cc: {
          index: '89-sierraville',
          inService: 'true',
          location: {
            route: 'SR-89',
            locationName: 'Sierraville',
            county: 'Sierra',
            elevation: '5026',
            latitude: '39.58',
            longitude: '-120.36',
          },
          statusData: { status: 'R-2', statusDescription: 'Northern Sierra' },
        },
      },
      {
        cc: {
          index: '89-monitor',
          inService: 'true',
          location: {
            route: 'SR-89',
            locationName: 'MONITOR PASS',
            county: 'Alpine',
            elevation: '5731',
            latitude: '38.66055',
            longitude: '-119.72635',
          },
          statusData: { status: 'ROAD CLOSED', statusDescription: 'Closed to traffic.' },
        },
      },
    ];

    const normalized = normalizeChainControls(raw);
    expect(normalized).toHaveLength(3);

    const kingvale = normalized.find((c) => c.id === '80-kingvale')!;
    expect(kingvale.corridorId).toBe('i80');
    expect(kingvale.level).toBe('R-2');

    const olympic = normalized.find((c) => c.id === '89-olympic')!;
    expect(olympic.corridorId).toBe('i80');
    expect(olympic.subConnectorId).toBe('sr89_north');
    expect(olympic.level).toBe('R-1');

    const emerald = normalized.find((c) => c.id === '89-emerald')!;
    expect(emerald.corridorId).toBe('sr89');
    expect(emerald.subConnectorId).toBeUndefined();
    expect(emerald.level).toBe('CLOSED');
  });

  it('upgrades insecure http camera URLs to https, filters out-of-service cams, and appends 60s cache-busting token', () => {
    expect(
      ensureHttpsUrl('http://cwwp2.dot.ca.gov/data/d3/cctv/image/test/test.jpg'),
    ).toBe('https://cwwp2.dot.ca.gov/data/d3/cctv/image/test/test.jpg');

    expect(
      buildCacheBustedImageUrl(
        'https://cwwp2.dot.ca.gov/data/d3/cctv/image/donner/donner.jpg',
        29940123,
      ),
    ).toBe(
      'https://cwwp2.dot.ca.gov/data/d3/cctv/image/donner/donner.jpg?t=29940123',
    );

    const rawCams = [
      {
        cctv: {
          index: '10',
          inService: 'true',
          location: {
            district: '3',
            route: 'I-80',
            locationName: 'Hwy 80 at Donner Summit',
            nearbyPlace: 'Soda Springs',
            county: 'Nevada',
            elevation: '7221',
            milepost: '176.29',
            latitude: '39.3399',
            longitude: '-120.3440',
          },
          imageData: {
            static: {
              currentImageURL:
                'http://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atdonnersummit/hwy80atdonnersummit.jpg',
              referenceImage1UpdateAgoURL:
                'http://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atdonnersummit/previous/hwy80atdonnersummit-1.jpg',
            },
          },
        },
      },
      {
        cctv: {
          index: '11',
          inService: 'false',
          location: {
            district: '3',
            route: 'US-50',
            locationName: 'Hwy 50 at Echo Summit',
            elevation: '7427',
          },
          imageData: {
            static: {
              currentImageURL:
                'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy50atechosummit/hwy50atechosummit.jpg',
            },
          },
        },
      },
    ];

    const cams = normalizeCameras(rawCams);
    expect(cams).toHaveLength(1);
    expect(cams[0].imageUrl).toBe(
      'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atdonnersummit/hwy80atdonnersummit.jpg',
    );
    expect(cams[0].previousImageUrl).toBe(
      'https://cwwp2.dot.ca.gov/data/d3/cctv/image/hwy80atdonnersummit/previous/hwy80atdonnersummit-1.jpg',
    );
    expect(pickSummitCamera('i80', cams)?.name).toBe('Hwy 80 at Donner Summit');
  });

  it('normalizes active CMS signs and ignores Blank signs', () => {
    const rawCms = [
      {
        cms: {
          index: '1',
          inService: 'True',
          location: {
            route: 'I-80',
            locationName: '038 - Cisco Grove',
            direction: 'East',
            county: 'Placer',
            elevation: '5650',
            latitude: '39.31',
          },
          message: {
            display: '1 Page (Normal)',
            phase1: {
              phase1Line1: 'CHAINS REQUIRED',
              phase1Line2: 'AT NYACK',
              phase1Line3: '',
            },
            phase2: { phase2Line1: '', phase2Line2: '', phase2Line3: '' },
          },
        },
      },
      {
        cms: {
          index: '2',
          inService: 'True',
          location: {
            route: 'US-50',
            locationName: '001 - Placerville',
            county: 'El Dorado',
            latitude: '38.73',
          },
          message: {
            display: 'Blank',
            phase1: { phase1Line1: '', phase1Line2: '', phase1Line3: '' },
          },
        },
      },
    ];

    const signs = normalizeCmsSigns(rawCms);
    expect(signs).toHaveLength(1);
    expect(signs[0].locationName).toBe('Cisco Grove');
    expect(signs[0].phase1Lines).toEqual(['CHAINS REQUIRED', 'AT NYACK']);
  });

  it('decodes the HTML-encoded sign text District 10 sends', () => {
    const [sign] = normalizeCmsSigns([
      {
        cms: {
          index: 'V1',
          inService: 'true',
          location: { route: 'SR-88', locationName: 'Pine Grove', county: 'Amador', latitude: '38.4' },
          message: {
            display: '2 Pages (Extended)',
            phase1: { phase1Line1: 'DON&apos;T DUI', phase1Line2: '', phase1Line3: '' },
            phase2: { phase2Line1: 'ICE &amp; SNOW', phase2Line2: '&amp;lt;', phase2Line3: '' },
          },
        },
      },
    ]);
    expect(sign.phase1Lines).toEqual(["DON'T DUI"]);
    // Decoded once only
    expect(sign.phase2Lines).toEqual(['ICE & SNOW', '&lt;']);
  });

  it('distinguishes full mainline closures from off-ramp closures in LCS feed', () => {
    const rawLcs = [
      {
        lcs: {
          index: 'ramp-1',
          location: {
            travelFlowDirection: 'East',
            begin: {
              beginRoute: 'I-80',
              beginCounty: 'Nevada',
              beginLatitude: '39.4',
              beginLocationName: 'Route 80',
            },
            end: { endLocationName: 'Farad' },
          },
          closure: {
            facility: 'Off Ramp',
            typeOfClosure: 'Full',
            typeOfWork: 'Emergency Work',
            lanesClosed: 'All',
            code1097: { isCode1097: 'true' },
            code1098: { isCode1098: 'false' },
            code1022: { isCode1022: 'false' },
          },
        },
      },
      {
        lcs: {
          index: 'mainline-closed',
          location: {
            travelFlowDirection: 'East / West',
            begin: {
              beginRoute: 'US-50',
              beginCounty: 'El Dorado',
              beginLatitude: '38.81',
              beginLocationName: 'Meyers',
            },
            end: { endLocationName: 'Strawberry' },
          },
          closure: {
            facility: 'Mainline',
            typeOfClosure: 'Full',
            typeOfWork: 'Snow Removal',
            lanesClosed: 'All',
            code1097: { isCode1097: 'true' },
            code1098: { isCode1098: 'false' },
            code1022: { isCode1022: 'false' },
          },
        },
      },
    ];

    const closures = normalizeLaneClosures(rawLcs);
    expect(closures).toHaveLength(2);
    const ramp = closures.find((c) => c.id === 'ramp-1')!;
    const mainline = closures.find((c) => c.id === 'mainline-closed')!;
    expect(ramp.isFullMainlineClosure).toBe(false);
    expect(mainline.isFullMainlineClosure).toBe(true);
  });
});
