import { describe, expect, it } from 'vitest';
import { formatAge, parsePacificTimestamp } from '../src/lib/time';

const iso = (date: string, time: string) => parsePacificTimestamp(date, time)?.toISOString();

describe('Caltrans timestamps across daylight-saving changes', () => {
  it('handles the hours on either side of the November fall-back', () => {
    expect(iso('2026-11-01', '00:59:00')).toBe('2026-11-01T07:59:00.000Z'); // PDT
    expect(iso('2026-11-01', '02:00:00')).toBe('2026-11-01T10:00:00.000Z'); // PST
  });

  it('reads the repeated 1 AM hour in November as the earlier (PDT) one', () => {
    // 01:30 happens twice: 08:30Z (PDT) and 09:30Z (PST). The earlier reading
    // makes the data look older, never fresher, so staleness errs on the safe side.
    expect(iso('2026-11-01', '01:30:00')).toBe('2026-11-01T08:30:00.000Z');
  });

  it('handles the hours on either side of the March spring-forward', () => {
    expect(iso('2026-03-08', '01:59:00')).toBe('2026-03-08T09:59:00.000Z'); // PST
    expect(iso('2026-03-08', '03:00:00')).toBe('2026-03-08T10:00:00.000Z'); // PDT
  });

  it('maps the skipped 2 AM hour in March to a real instant on the older side', () => {
    // 02:30 never happens; the two readings are 09:30Z and 10:30Z. Take the older.
    expect(iso('2026-03-08', '02:30:00')).toBe('2026-03-08T09:30:00.000Z');
  });

  it('accepts times without seconds and single-digit hours', () => {
    expect(iso('2026-12-02', '6:05')).toBe('2026-12-02T14:05:00.000Z');
  });

  it('rejects malformed input instead of guessing', () => {
    expect(parsePacificTimestamp('12/02/2026', '06:00:00')).toBeNull();
    expect(parsePacificTimestamp('2026-12-02', '6am')).toBeNull();
    expect(parsePacificTimestamp(null, null)).toBeNull();
  });

  it('gives the same answer whatever time zone the phone is in', () => {
    // CI also runs the whole suite with TZ=UTC and TZ=Asia/Tokyo.
    expect(iso('2026-12-02', '18:41:03')).toBe('2026-12-03T02:41:03.000Z');
    expect(iso('2026-07-04', '12:00:00')).toBe('2026-07-04T19:00:00.000Z');
  });
});

describe('formatAge boundaries', () => {
  it.each([
    [0, 'just now'],
    [0.99, 'just now'],
    [1, '1m ago'],
    [59.9, '59m ago'],
    [60, '1h ago'],
    [47 * 60 + 59, '47h ago'],
    [48 * 60, '2d ago'],
  ])('%s minutes → %s', (minutes, label) => {
    expect(formatAge(minutes)).toBe(label);
  });
});
