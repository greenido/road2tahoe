import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeparturePlanner } from '../src/components/DeparturePlanner';
import { PASS_ELEVATION_BENCHMARKS } from '../src/data/corridors';
import {
  departureAdvice,
  normalizeGridpointOutlook,
  OUTLOOK_BLOCKS,
  parseIsoDurationMs,
  snowRisk,
  type OutlookBlock,
  type PassOutlook,
} from '../src/lib/outlook';
import { synthesizeDashboard } from '../src/lib/synthesizeCorridors';

const donner = PASS_ELEVATION_BENCHMARKS.find((p) => p.id === 'donner')!;
const HOUR = 60 * 60 * 1000;
// Fri Dec 4 2026, 10 AM PST: on a 3-hour UTC block boundary.
const NOW = Date.parse('2026-12-04T18:00:00Z'); // 10 AM PST

function block(hoursFromNow: number, b: Partial<OutlookBlock> = {}): OutlookBlock {
  return {
    start: new Date(NOW + hoursFromNow * HOUR).toISOString(),
    snowLevelFt: 9000,
    snowfallIn: 0,
    precipChance: 0,
    gustMph: 10,
    ...b,
  };
}

/** 16 dry blocks with the given overrides by block index. */
function outlook(over: Record<number, Partial<OutlookBlock>> = {}, updatedAt = NOW): PassOutlook {
  return {
    passId: 'donner',
    updatedAt: new Date(updatedAt).toISOString(),
    blocks: Array.from({ length: 16 }, (_, i) => block(i * 3, over[i])),
  };
}

const advise = (o: PassOutlook | undefined, minutesToSummit = 180) =>
  departureAdvice({ outlook: o, pass: donner, now: NOW, minutesToSummit, originLabel: 'Los Altos' });

describe('NWS gridpoint outlook', () => {
  it('parses NWS durations', () => {
    expect(parseIsoDurationMs('PT3H')).toBe(3 * HOUR);
    expect(parseIsoDurationMs('P1DT6H')).toBe(30 * HOUR);
    expect(parseIsoDurationMs('P4DT9H')).toBe(105 * HOUR);
    expect(parseIsoDurationMs('PT30M')).toBe(HOUR / 2);
    expect(parseIsoDurationMs('PT')).toBeNull();
    expect(parseIsoDurationMs('junk')).toBeNull();
  });

  it('cuts layers into 3-hour blocks in feet, inches and mph', () => {
    const raw = {
      properties: {
        updateTime: '2026-12-04T17:00:00+00:00',
        snowLevel: {
          uom: 'wmoUnit:m',
          values: [
            { validTime: '2026-12-04T18:00:00+00:00/PT3H', value: 3048 },
            { validTime: '2026-12-04T21:00:00+00:00/PT6H', value: 1524 },
          ],
        },
        // 25.4 mm over 6 h → half an inch in each 3-hour block
        snowfallAmount: {
          uom: 'wmoUnit:mm',
          values: [{ validTime: '2026-12-04T21:00:00+00:00/PT6H', value: 25.4 }],
        },
        probabilityOfPrecipitation: {
          uom: 'wmoUnit:percent',
          values: [{ validTime: '2026-12-04T18:00:00+00:00/P1D', value: 80 }],
        },
        windGust: {
          uom: 'wmoUnit:km_h-1',
          values: [{ validTime: '2026-12-04T18:00:00+00:00/PT1H', value: 96.56 }],
        },
      },
    };
    const o = normalizeGridpointOutlook('donner', raw, NOW + 20 * 60000)!;
    expect(o.blocks).toHaveLength(OUTLOOK_BLOCKS);
    expect(o.blocks[0]).toMatchObject({
      start: '2026-12-04T18:00:00.000Z',
      snowLevelFt: 10000,
      snowfallIn: null,
      precipChance: 80,
      gustMph: 60,
    });
    expect(o.blocks[1]).toMatchObject({ snowLevelFt: 5000, snowfallIn: 0.5 });
    expect(o.blocks[2]).toMatchObject({ snowLevelFt: 5000, snowfallIn: 0.5 });
    expect(o.blocks[3].snowLevelFt).toBeNull();
  });

  it('rejects a response without snow data or in unexpected units', () => {
    expect(normalizeGridpointOutlook('donner', {}, NOW)).toBeNull();
    expect(
      normalizeGridpointOutlook(
        'donner',
        {
          properties: {
            updateTime: '2026-12-04T17:00:00+00:00',
            snowLevel: { uom: 'wmoUnit:ft', values: [{ validTime: '2026-12-04T18:00:00+00:00/PT3H', value: 5000 }] },
          },
        },
        NOW,
      ),
    ).toBeNull();
  });

  it('rates snow risk against the summit elevation', () => {
    expect(snowRisk(block(0, { snowfallIn: 0.8 }), 7259)).toBe('likely');
    expect(snowRisk(block(0, { snowfallIn: 0.2 }), 7259)).toBe('possible');
    expect(snowRisk(block(0, { snowLevelFt: 6000, precipChance: 50 }), 7259)).toBe('possible');
    // Rain at the summit: snow level above the pass
    expect(snowRisk(block(0, { snowLevelFt: 8000, precipChance: 90 }), 7259)).toBe('none');
  });
});

describe('When to leave advice', () => {
  it('says when to leave to cross ahead of a storm', () => {
    // Snow from block 3 = 1 PM + 9 h = Fri 7 PM; 3 h drive → leave by 4 PM
    const a = advise(outlook({ 3: { snowfallIn: 1.2 } }));
    expect(a.tone).toBe('caution');
    expect(a.headline).toBe('Snow likely at Donner Summit from Fri 7 PM');
    expect(a.detail).toMatch(/leave Los Altos by about Fri 4 PM/);
  });

  it('says it is too late when the storm beats the drive', () => {
    const a = advise(outlook({ 1: { snowfallIn: 1 } }), 240);
    expect(a.tone).toBe('warning');
    expect(a.detail).toMatch(/Too late to cross ahead of it from Los Altos/);
  });

  it('says when snow eases when it is snowing now', () => {
    const a = advise(outlook({ 0: { snowfallIn: 1 }, 1: { snowfallIn: 2 }, 2: { snowfallIn: 0.6 } }));
    expect(a.headline).toBe('Snowing at Donner Summit now');
    expect(a.detail).toMatch(/ease around Fri 7 PM/);
  });

  it('gives a good window, mentioning big gusts', () => {
    expect(advise(outlook()).tone).toBe('ok');
    const windy = advise(outlook({ 4: { gustMph: 65 } }));
    expect(windy.tone).toBe('caution');
    expect(windy.detail).toMatch(/Gusts to 65 mph from Fri 10 PM/);
  });

  it('sees a storm days ahead, but keeps light snow days ahead out of the headline', () => {
    const week = (over: Record<number, Partial<OutlookBlock>>): PassOutlook => ({
      ...outlook(),
      blocks: Array.from({ length: OUTLOOK_BLOCKS }, (_, i) => block(i * 3, over[i])),
    });
    // Block 34 = Fri 10 AM + 102 h = Tue 4 PM
    expect(advise(week({ 34: { snowfallIn: 2 } })).headline).toBe(
      'Snow likely at Donner Summit from Tue 4 PM',
    );
    const light = advise(week({ 34: { snowfallIn: 0.2 } }));
    expect(light.tone).toBe('ok');
    expect(light.headline).toBe('No snow expected at Donner Summit for 48 h');
    expect(light.detail).toMatch(/Light snow possible from Tue 4 PM/);
  });

  it('never counts hours without snow data as snow-free', () => {
    const o = outlook();
    o.blocks = o.blocks.map((b, i) => (i < 4 ? b : { ...b, snowfallIn: null, snowLevelFt: null }));
    expect(advise(o).headline).toBe('No snow expected at Donner Summit for 12 h');
  });

  it('never advises from a missing or old forecast', () => {
    expect(advise(undefined).tone).toBe('unknown');
    expect(advise(outlook({}, NOW - 19 * HOUR)).tone).toBe('unknown');
  });
});

describe('<DeparturePlanner />', () => {
  const corridors = synthesizeDashboard({
    simulatorMode: 'live',
    originId: 'san_francisco',
    gpsCoords: null,
    vehicle: { drivetrain: 'awd_snow', carryingChains: true },
    chainCheckpoints: [],
    cameras: [],
    cmsSigns: [],
    closures: [],
    weatherByPassId: {},
    alerts: [],
  }).corridors;

  it('shows each pass with advice and a 48-hour strip', () => {
    render(
      <DeparturePlanner
        corridors={corridors}
        outlookByPassId={{ donner: outlook({ 3: { snowfallIn: 1 } }) }}
        tripDirection="to_tahoe"
        now={NOW}
      />,
    );
    const i80 = screen.getByTestId('planner-i80');
    expect(i80).toHaveTextContent('Snow likely at Donner Summit from Fri 7 PM');
    expect(i80).toHaveTextContent('leave San Francisco by about');
    const cells = within(i80).getAllByRole('listitem');
    expect(cells).toHaveLength(16);
    expect(cells[3]).toHaveAttribute('data-risk', 'likely');
    // No outlook loaded for US-50: say so, don't guess
    expect(screen.getByTestId('planner-us50')).toHaveTextContent('No current snow forecast');
  });

  it('is hidden in simulator mode', () => {
    render(
      <DeparturePlanner corridors={corridors} outlookByPassId={null} tripDirection="to_tahoe" now={NOW} />,
    );
    expect(screen.queryByTestId('departure-planner')).not.toBeInTheDocument();
  });
});
