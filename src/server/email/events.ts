import 'server-only';
import { buyerStrings, type BuyerLocale } from '@/i18n/buyer';
import { GUEST_STRINGS } from '@/i18n/guest';
import { BRAND } from '@/lib/brand';
import { guestUrl } from '@/lib/guest-url';
import { PLANS } from '@/lib/plans';
import { reportNumber } from '@/lib/reports';
import { keptUntil } from '@/lib/retention';
import { formatReveal } from '@/lib/time';
import type { EventRow, ReportRow, UserRow } from '@/server/db/schema';
import { config } from '@/server/env';
import type { EmailMessage } from './index';
import { paragraphsToHtml } from './templates';

/* Emails to hosts about their events, in the language they last chose, and to people who reported a photo. */

type Host = Pick<UserRow, 'email' | 'locale'>;

const appUrl = () => config().appUrl ?? 'http://localhost:3000';
const eventPage = (event: Pick<EventRow, 'id'>, page = '') => `${appUrl()}/dashboard/events/${event.id}${page}`;

/** Plain paragraphs. An address in one of them can be clicked, because mail programs see to that themselves. */
const write = (to: string, subject: string, paragraphs: (string | false | null)[], locale: string): EmailMessage => {
  const kept = paragraphs.filter((paragraph): paragraph is string => Boolean(paragraph));
  return {
    to,
    subject: subject.replace(/[\r\n]+/g, ' '),
    text: kept.join('\n\n'),
    html: `<div lang="${locale}">${paragraphsToHtml(kept)}</div>`,
  };
};
const wordsFor = (locale: BuyerLocale) => buyerStrings(locale).emails.events;
const TAGS: Record<BuyerLocale, string> = { en: 'en', fr: 'fr-FR' };

export function createdEmail({ email, locale }: Host, event: EventRow): EmailMessage {
  const words = wordsFor(locale).created;
  const { plans, day } = buyerStrings(locale);
  return write(
    email,
    words.subject(event.title),
    [
      words.intro(event.title),
      [
        words.link(guestUrl(appUrl(), event)),
        event.requireJoinCode && words.code(event.joinCode),
        words.signs(eventPage(event, '/qr')),
        words.page(eventPage(event)),
      ]
        .filter(Boolean)
        .join('\n'),
      event.revealAt ? words.develops(formatReveal(event.revealAt, event.timezone, TAGS[locale])) : words.instant,
      words.pass(plans[event.tier].name, PLANS[event.tier].maxGuests, PLANS[event.tier].maxMedia, day(keptUntil(event), 'UTC')),
      words.tryIt,
      wordsFor(locale).help,
    ],
    locale,
  );
}

export function developedEmail({ email, locale }: Host, event: EventRow, files: number, toApprove: number): EmailMessage {
  const words = wordsFor(locale).developed;
  const { day } = buyerStrings(locale);
  return write(
    email,
    words.subject(event.title),
    [
      words.intro(event.title, files),
      toApprove > 0 && words.toApprove(toApprove),
      words.look(eventPage(event, '/gallery')),
      words.kept(day(keptUntil(event), 'UTC')),
      wordsFor(locale).help,
    ],
    locale,
  );
}

export type EventFull = 'event_full' | 'roll_full' | 'storage_full';
export const isEventFull = (code: string): code is EventFull => code === 'event_full' || code === 'roll_full' || code === 'storage_full';

export function fullEmail({ email, locale }: Host, event: EventRow, code: EventFull): EmailMessage {
  const words = wordsFor(locale).full;
  const { plans } = buyerStrings(locale);
  const { maxGuests, maxMedia, maxStorageBytes } = PLANS[event.tier];
  const reached = { event_full: words.guests(maxGuests ?? 0), roll_full: words.photos(maxMedia ?? 0), storage_full: words.storage(maxStorageBytes) }[code];
  return write(
    email,
    words.subject(event.title),
    [
      words.intro(event.title, plans[event.tier].name, reached),
      words.waiting,
      event.tier !== 'pro' && words.upgrade(eventPage(event, '/pass')),
      code === 'event_full' ? words.freePlace(eventPage(event, '/gallery')) : words.makeRoom(eventPage(event, '/gallery')),
      wordsFor(locale).help,
    ],
    locale,
  );
}

export function expiringEmail({ email, locale }: Host, event: EventRow, goes: Date): EmailMessage {
  const words = wordsFor(locale).expiring;
  const { day, plans } = buyerStrings(locale);
  const when = day(goes, 'UTC');
  return write(
    email,
    words.subject(event.title, when),
    [
      words.intro(event.title, when),
      event.mediaCount > 0 && words.download(eventPage(event, '/gallery')),
      event.tier === 'free' && words.upgrade(plans.standard.name, eventPage(event, '/pass')),
      words.final,
      wordsFor(locale).help,
    ],
    locale,
  );
}

export function accountDeletedEmail({ email, locale }: Host): EmailMessage {
  const words = wordsFor(locale).account;
  return write(email, words.subject, [words.done, words.books, words.notYou], locale);
}

export function reportedEmail({ email, locale }: Host, event: EventRow, report: ReportRow): EmailMessage {
  const words = wordsFor(locale).reported;
  return write(
    email,
    words.subject(event.title),
    [
      words.intro(event.title),
      words.why(words.reasons[report.reason]),
      report.message && words.message(report.message),
      report.hidIt ? words.hidden : words.stillThere,
      words.decide(eventPage(event, '/gallery?filter=reported')),
      wordsFor(locale).help,
    ],
    locale,
  );
}

/** A lot of reports at once. One email an hour says so, and the dashboard shows them all. */
export function moreReportsEmail({ email, locale }: Host, event: EventRow): EmailMessage {
  const words = wordsFor(locale).reported;
  return write(email, words.moreSubject(event.title), [words.more(event.title), words.decide(eventPage(event, '/gallery?filter=reported')), wordsFor(locale).help], locale);
}

export function ownerMoreReportsEmail(to: string, event: EventRow): EmailMessage {
  return write(
    to,
    `More reports of illegal content in “${event.title}”, please act`,
    ['This event gets a lot of reports. Only a few photos are hidden without anybody looking, so some of these may still be visible.', 'npm run report -- list'],
    'en',
  );
}

/** For the owner of the business, in English. Illegal content is ours to act on too, once we know of it. */
export function ownerReportEmail(to: string, event: EventRow, report: ReportRow): EmailMessage {
  const number = reportNumber(report.id);
  return write(
    to,
    `Report of illegal content, please act: ${number}`,
    [
      `Somebody reported a file in “${event.title}” as illegal or intimate. ${report.hidIt ? 'It is hidden until somebody has looked at it.' : 'It is still visible.'}`,
      report.message && `They wrote: ${report.message}`,
      report.email ? `They want an answer, and get one by email when you decide.` : 'They left no address.',
      [
        'Look at it, then decide. The first command prints a link that works for a short time:',
        `npm run report -- show ${number}`,
        `npm run report -- remove ${number}`,
        `npm run report -- keep ${number}`,
      ].join('\n'),
      'The hosts were told as well, and may decide before you do.',
    ],
    'en',
  );
}

/** Never with the title of the event: hosts choose that, and nobody has checked whose address this is. */
const reporterWords = (report: ReportRow) => GUEST_STRINGS[report.locale].reportEmails;

export function reportReceivedEmail(to: string, report: ReportRow): EmailMessage {
  const words = reporterWords(report);
  return write(to, words.receivedSubject(reportNumber(report.id)), [words.received, report.hidIt && words.hidden, BRAND.name], report.locale);
}

export function reportOutcomeEmail(to: string, report: ReportRow): EmailMessage {
  const words = reporterWords(report);
  const removed = report.outcome === 'removed';
  return write(
    to,
    words.outcomeSubject(reportNumber(report.id)),
    [removed ? words.removed : words.kept, !removed && words.disagree(BRAND.supportEmail), BRAND.name],
    report.locale,
  );
}
