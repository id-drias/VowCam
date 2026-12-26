import { describe, expect, it } from 'vitest';
import { allowedKinds, isAllowed, isRevealed, shotsLeft, usesShot } from '@/lib/event-rules';
import { normalizeCode, readableCode } from '@/lib/ids';
import { baseMimeType, extensionFor, kindOf, matchesSignature } from '@/lib/media-rules';
import { formatPrice, isUpgrade, upgradePriceCents } from '@/lib/plans';
import { slugify, slugProblem } from '@/lib/slug';

describe('reveal', () => {
  it('is open when no time is set', () => expect(isRevealed({ revealAt: null })).toBe(true));
  it('opens exactly at the reveal time', () => {
    const revealAt = new Date('2026-06-14T10:00:00Z');
    expect(isRevealed({ revealAt }, new Date('2026-06-14T09:59:59Z'))).toBe(false);
    expect(isRevealed({ revealAt }, revealAt)).toBe(true);
  });
  it('accepts ISO strings from the API', () => {
    expect(isRevealed({ revealAt: '2020-01-01T00:00:00.000Z' })).toBe(true);
  });
});

describe('what guests may add', () => {
  it('limits disposable events to live photos, whatever the pass', () => {
    expect(allowedKinds({ mode: 'disposable', tier: 'pro' })).toEqual(['PHOTO']);
    expect(isAllowed({ mode: 'disposable', tier: 'pro' }, 'PHOTO', 'upload')).toBe(false);
    expect(isAllowed({ mode: 'disposable', tier: 'free' }, 'PHOTO', 'camera')).toBe(true);
  });
  it('opens video and audio with the pass on hybrid events', () => {
    expect(isAllowed({ mode: 'hybrid', tier: 'free' }, 'VIDEO', 'upload')).toBe(false);
    expect(isAllowed({ mode: 'hybrid', tier: 'standard' }, 'VIDEO', 'upload')).toBe(true);
    expect(isAllowed({ mode: 'hybrid', tier: 'standard' }, 'AUDIO', 'camera')).toBe(false);
    expect(isAllowed({ mode: 'hybrid', tier: 'pro' }, 'AUDIO', 'camera')).toBe(true);
  });
  it('never charges a shot for a voice note', () => {
    expect(usesShot('AUDIO')).toBe(false);
    expect(usesShot('VIDEO')).toBe(true);
  });
  it('counts shots down to zero and no further', () => {
    expect(shotsLeft(25, 11)).toBe(14);
    expect(shotsLeft(25, 30)).toBe(0);
    expect(shotsLeft(null, 900)).toBeNull();
  });
});

describe('passes', () => {
  it('charges only the difference between passes', () => {
    expect(upgradePriceCents('free', 'standard')).toBe(3900);
    expect(upgradePriceCents('standard', 'pro')).toBe(3000);
    expect(upgradePriceCents('pro', 'standard')).toBe(0);
  });
  it('only treats a higher pass as an upgrade', () => {
    expect(isUpgrade('standard', 'pro')).toBe(true);
    expect(isUpgrade('pro', 'standard')).toBe(false);
    expect(isUpgrade('pro', 'pro')).toBe(false);
  });
  it('prints whole prices without cents', () => expect(formatPrice(3900)).toBe('€39'));
});

describe('slugs', () => {
  it.each([
    ["Sarah & Leo's Wedding", 'sarah-and-leos-wedding'],
    ['  Zoë + Åsmund  ', 'zoe-asmund'],
    ['Chloé & François 2027', 'chloe-and-francois-2027'],
    ['حفل زفاف', ''],
  ])('turns %j into %j', (title, slug) => expect(slugify(title)).toBe(slug));

  it('explains what is wrong with a bad link', () => {
    expect(slugProblem('ab')).toMatch(/at least/);
    expect(slugProblem('Sarah')).toMatch(/lowercase/);
    expect(slugProblem('a--b')).toMatch(/hyphens/);
    expect(slugProblem('dashboard')).toMatch(/reserved/);
    expect(slugProblem('sarah-and-leo')).toBeNull();
  });
});

describe('join codes', () => {
  it('never contain characters people misread', () => {
    for (let i = 0; i < 500; i++) expect(readableCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
  it('forgive spaces, dashes and lowercase', () => expect(normalizeCode(' k7m-2pq ')).toBe('K7M2PQ'));
});

describe('media types', () => {
  it('ignores codec parameters', () => {
    expect(baseMimeType('video/webm;codecs=vp9,opus')).toBe('video/webm');
    expect(extensionFor('VIDEO', 'video/webm; codecs="vp9"')).toBe('webm');
    expect(extensionFor('PHOTO', 'image/svg+xml')).toBeNull();
    expect(kindOf('audio/webm;codecs=opus')).toBe('AUDIO');
  });
  it('spots files that are not what they claim', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const html = new TextEncoder().encode('<!doctype html>');
    const mp4 = Uint8Array.from([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypisom')]);
    expect(matchesSignature(jpeg, 'image/jpeg')).toBe(true);
    expect(matchesSignature(html, 'image/jpeg')).toBe(false);
    expect(matchesSignature(mp4, 'video/mp4')).toBe(true);
    expect(matchesSignature(jpeg, 'video/mp4')).toBe(false);
  });
});
