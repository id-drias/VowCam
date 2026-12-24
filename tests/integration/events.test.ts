import { describe, expect, it } from 'vitest';
import { eventInputSchema, parseEventForm } from '@/server/events/input';
import { createEvent, deleteEvent, revealNow, updateEvent } from '@/server/events/mutations';
import { getHostEvent, listHostEvents } from '@/server/events/queries';
import { getStorage } from '@/server/storage';
import { createHost, readEvent, seedEvent, withTestApp } from '../helpers/app';

withTestApp();

const valid = {
  title: "Sarah & Leo's Wedding",
  eventDate: '2027-06-12',
  slug: 'sarah-and-leo',
  timezone: 'Europe/Paris',
  welcomeMessage: '',
  accentColor: '#e4432d',
  mode: 'disposable',
  filmLook: 'golden',
  dateStamp: 'on',
  requireJoinCode: 'on',
  shotLimit: '25',
  reveal: 'delayed',
  revealLocal: '2027-06-13T10:00',
  prompts: 'Someone laughing\n\n  The first dance ',
};
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const input = (overrides: Record<string, string> = {}) => eventInputSchema.parse({ ...valid, ...overrides });

describe('the order form', () => {
  it('turns the local reveal time into an instant on the event clock', () => {
    const parsed = input();
    expect(parsed.revealAt?.toISOString()).toBe('2027-06-13T08:00:00.000Z');
    expect(parsed).toMatchObject({
      shotLimitPerGuest: 25,
      requireModeration: false,
      welcomeMessage: null,
      prompts: ['Someone laughing', 'The first dance'],
    });
  });

  it('drops the reveal time when photos show straight away', () => {
    expect(input({ reveal: 'instant' }).revealAt).toBeNull();
    expect(input({ shotLimit: 'unlimited' }).shotLimitPerGuest).toBeNull();
  });

  it('reports every problem next to its field', () => {
    const result = parseEventForm(form({ ...valid, title: '', slug: 'No Spaces', revealLocal: '', eventDate: 'soon' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.state.errors).sort()).toEqual(['eventDate', 'slug', 'title']);

    const missingTime = parseEventForm(form({ ...valid, revealLocal: '' }));
    if (!missingTime.ok) expect(missingTime.state.errors.revealLocal).toMatch(/develop/);
  });
});

describe('events', () => {
  it('are created on the free pass with a join code', async () => {
    const host = await createHost();
    const result = await createEvent(host.id, input({ keepOriginals: 'on' }));
    expect(result).toMatchObject({ ok: true, event: { tier: 'free', keepOriginals: false } });
    if (result.ok) expect(result.event.joinCode).toMatch(/^[A-Z2-9]{6}$/);
  });

  it('suggest a free link when the first choice is taken', async () => {
    const host = await createHost();
    const result = await createEvent(host.id, input());
    expect(result).toEqual({ ok: false, field: 'slug', message: 'That link is taken. "sarah-and-leo-2027" is free.' });
  });

  it('are invisible to other hosts', async () => {
    const event = await seedEvent();
    const stranger = await createHost();
    expect(await getHostEvent(event.id, stranger.id)).toBeNull();
    expect(await getHostEvent('not-a-uuid', event.hostId)).toBeNull();
    expect((await getHostEvent(event.id, event.hostId))?.id).toBe(event.id);
    expect(await listHostEvents(stranger.id)).toEqual([]);
  });

  it('keep clean originals only on the Pro pass', async () => {
    const wants = input({ keepOriginals: 'on', slug: 'originals-test' });
    const standard = await updateEvent(await seedEvent({ tier: 'standard' }), wants);
    expect(standard).toMatchObject({ ok: true, event: { keepOriginals: false } });
    const pro = await updateEvent(await seedEvent({ tier: 'pro' }), { ...wants, slug: 'originals-pro' });
    expect(pro).toMatchObject({ ok: true, event: { keepOriginals: true } });
  });

  it('can develop early but never re-lock', async () => {
    const later = new Date(Date.now() + 60_000);
    const locked = await seedEvent({ revealAt: later });
    await revealNow(locked.id);
    expect((await readEvent(locked.id)).revealAt!.getTime()).toBeLessThanOrEqual(Date.now());

    const open = await seedEvent({ revealAt: null });
    await revealNow(open.id);
    expect((await readEvent(open.id)).revealAt).toBeNull();
  });

  it('take their files with them when deleted', async () => {
    const event = await seedEvent();
    const coverKey = `events/${event.id}/cover/a1.jpg`;
    await getStorage().write(coverKey, new Uint8Array(10), 'image/jpeg');
    await deleteEvent({ ...event, coverKey });
    expect(await getHostEvent(event.id, event.hostId)).toBeNull();
    expect(await getStorage().head(coverKey)).toBeNull();
  });
});
