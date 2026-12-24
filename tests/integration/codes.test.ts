import { describe, expect, it } from 'vitest';
import { POST as checkCode } from '@/app/api/e/[slug]/check-code/route';
import { POST as join } from '@/app/api/e/[slug]/join/route';
import { GET as live } from '@/app/api/e/[slug]/live/route';
import { GET as state } from '@/app/api/e/[slug]/state/route';
import { GET as manifest } from '@/app/e/[slug]/manifest.webmanifest/route';
import type { EventRow } from '@/server/db/schema';
import { WRONG_CODES } from '@/server/guest/access';
import { clientNetwork } from '@/server/http/responses';
import { seedEvent, withTestApp } from '../helpers/app';

withTestApp();

const VENUE = '203.0.113.7';

/** Every way in from outside, as a visitor without an account would use it. */
function doors(event: EventRow) {
  const context = { params: Promise.resolve({ slug: event.slug }) };
  const url = `http://localhost:3000/api/e/${event.slug}`;
  const post = (body: object, ip: string) =>
    new Request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip } });
  return {
    join: (key: string, ip = VENUE) => join(post({ key }, ip), context),
    checkCode: (code: string, ip = VENUE) => checkCode(post({ code }, ip), context),
    state: (key: string, ip = VENUE) => state(new Request(url, { headers: { 'X-Event-Key': key, 'X-Forwarded-For': ip } }), context),
    live: (key: string, ip = VENUE) => live(new Request(url, { headers: { 'X-Event-Key': key, 'X-Forwarded-For': ip } }), context),
    manifest: (key: string, ip = VENUE) => manifest(new Request(`${url}?k=${key}`, { headers: { 'X-Forwarded-For': ip } }), context),
  };
}

const newEvent = () => seedEvent({ requireJoinCode: true });

describe('the event code', () => {
  it('is never counted when it is right, however many guests share the Wi-Fi', async () => {
    const event = await newEvent();
    const door = doors(event);
    for (let guest = 0; guest < WRONG_CODES.limit + 20; guest++) expect((await door.checkCode(event.joinCode)).status).toBe(200);
  });

  it('cannot be guessed by trying one door after another', async () => {
    const event = await newEvent();
    const door = doors(event);
    const [token] = (await door.join(event.joinCode)).headers.get('set-cookie')!.split(';');
    const tries = [door.join, door.checkCode, door.state, door.live, door.manifest];
    for (let guess = 0; guess < WRONG_CODES.limit; guess++) {
      expect((await tries[guess % tries.length]!('WRONG2')).status).toBeGreaterThanOrEqual(400);
    }

    // From here the right code has to wait as well, at every door.
    const refused = await door.state('WRONG2');
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    for (const open of [door.join, door.checkCode, door.state, door.live]) expect((await open(event.joinCode)).status).toBe(429);
    expect((await door.manifest(event.joinCode)).status).toBe(404);

    // Somebody on another network gets in, and so does a phone that had already joined.
    expect((await door.state(event.joinCode, '198.51.100.4')).status).toBe(200);
    const known = new Request('http://localhost:3000/', { headers: { Cookie: token!, 'X-Forwarded-For': VENUE } });
    expect((await live(known, { params: Promise.resolve({ slug: event.slug }) })).status).toBe(200);
  });

  it('is not counted when the link has none', async () => {
    const event = await newEvent();
    for (let visit = 0; visit < WRONG_CODES.limit + 5; visit++) expect((await doors(event).state('')).status).toBe(403);
    expect((await doors(event).state(event.joinCode)).status).toBe(200);
  });
});

describe('networks', () => {
  const from = (address: string) => clientNetwork(new Headers({ 'X-Forwarded-For': address }));

  it('are one address for IPv4 and one block for IPv6', () => {
    expect(from('203.0.113.7, 10.0.0.1')).toBe('203.0.113.7');
    expect(from('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2');
    expect(from('2001:db8:1:2:bbbb:cccc:dddd:eeee')).toBe('2001:db8:1:2');
    expect(from('2001:db8::1')).toBe('2001:db8:0:0');
    expect(from('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7');
    expect(clientNetwork(new Headers())).toBe('local');
  });
});
