import { describe, expect, it } from 'vitest';
import { termsAsText } from '@/i18n/buyer/terms';
import { formatDay, formatMoment, isWithinWithdrawal, lastWithdrawalDay, orderNumber } from '@/lib/orders';

const last = (paid: string) => lastWithdrawalDay(new Date(paid)).toISOString().slice(0, 10);

describe('the time to withdraw', () => {
  it('is 14 days after the day of the order', () => {
    expect(last('2027-06-01T00:00:01Z')).toBe('2027-06-15');
    // In Paris it is already half past midnight on the 2nd.
    expect(last('2027-06-01T22:30:00Z')).toBe('2027-06-16');
    expect(last('2027-12-20T10:00:00Z')).toBe('2028-01-03');
  });

  it('never ends on a weekend', () => {
    expect(last('2027-06-05T10:00:00Z')).toBe('2027-06-21'); // 14 days later is a Saturday.
    expect(last('2027-06-06T10:00:00Z')).toBe('2027-06-21');
    expect(last('2027-06-07T10:00:00Z')).toBe('2027-06-21');
  });

  it('is never cut short by a time zone or a public holiday', () => {
    const paid = new Date('2026-12-11T10:00:00Z');
    expect(last('2026-12-11T10:00:00Z')).toBe('2026-12-25');
    expect(isWithinWithdrawal(paid, paid)).toBe(true);
    // Christmas is a Friday, so by law the time runs until the end of Monday.
    expect(isWithinWithdrawal(paid, new Date('2026-12-28T23:59:00Z'))).toBe(true);
    expect(isWithinWithdrawal(paid, new Date('2027-01-01T00:00:00Z'))).toBe(false);
  });
});

it('writes days, moments and order numbers people can read', () => {
  expect(formatDay(new Date('2027-06-01T10:00:00Z'))).toBe('1 June 2027');
  expect(formatMoment(new Date('2027-06-01T09:05:00Z'))).toBe('1 June 2027, 11:05 Paris time');
  expect(orderNumber('7d6fd9ef-f4c2-4d3f-97bf-a3753eba06f5')).toBe('VC-7D6FD9EF');
});

describe('the terms', () => {
  it('tell buyers how to withdraw', () => {
    const text = termsAsText('en');
    for (const part of ['within 14 days', 'Withdraw from contract here', 'fair share', 'You may use this form', '€39', '€69']) expect(text).toContain(part);
  });
});
