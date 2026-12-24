import { describe, expect, it } from 'vitest';
import { contrast, SLEEVE_COLORS, textOn } from '@/lib/color';
import { addDays, formatEventDate, formatReveal, instantToZoned, isTimeZone, zonedToInstant } from '@/lib/time';

describe('event clocks', () => {
  it.each([
    ['2027-06-13T10:00', 'Europe/Paris', '2027-06-13T08:00:00.000Z'],
    ['2027-01-10T10:00', 'Europe/Paris', '2027-01-10T09:00:00.000Z'],
    ['2027-06-13T10:00', 'Africa/Algiers', '2027-06-13T09:00:00.000Z'],
    ['2027-06-13T10:00', 'Asia/Kolkata', '2027-06-13T04:30:00.000Z'],
    ['2027-03-14T08:00', 'America/New_York', '2027-03-14T12:00:00.000Z'],
    ['2027-11-07T00:30', 'America/New_York', '2027-11-07T04:30:00.000Z'],
  ])('%s in %s is %s', (local, zone, instant) => {
    expect(zonedToInstant(local, zone)?.toISOString()).toBe(instant);
    expect(instantToZoned(instant, zone)).toBe(local);
  });

  it('rejects nonsense', () => {
    expect(zonedToInstant('', 'UTC')).toBeNull();
    expect(isTimeZone('Mars/Olympus')).toBe(false);
    expect(isTimeZone('')).toBe(false);
  });

  it('prints the reveal on the event clock and dates without slipping a day', () => {
    expect(formatReveal('2027-06-13T08:00:00Z', 'Europe/Paris')).toMatch(/^Sunday, June 13 at 10:00\sAM$/);
    expect(formatEventDate('2027-06-12')).toBe('June 12, 2027');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('sleeve colours', () => {
  it('always get readable text', () => {
    const greys = Array.from({ length: 16 }, (_, i) => `#${(i * 17).toString(16).padStart(2, '0').repeat(3)}`);
    for (const value of [...SLEEVE_COLORS.map((color) => color.value), ...greys, '#e4432d', '#0e8f9c']) {
      expect(contrast(value, textOn(value)), value).toBeGreaterThanOrEqual(4.5);
    }
    expect(textOn('#000000')).toBe('#ffffff');
    expect(textOn('#ffffff')).toBe('#13235b');
  });
});
