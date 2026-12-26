import { BRAND } from '@/lib/brand';
import { formatDay, formatMoment, WITHDRAWAL_DAYS } from '@/lib/orders';
import { formatPrice, gigabytes, PLANS, type Tier } from '@/lib/plans';
import type { ReportReason } from '@/lib/reports';
import { NOTICE_DAYS } from '@/lib/retention';

/** A sentence with a link in it. */
interface Linked {
  before: string;
  link: string;
  after: string;
}
const linked = (before: string, link: string, after: string): Linked => ({ before, link, after });

export interface PlanWords {
  name: string;
  summary: string;
  features: readonly string[];
}

const plans: Record<Tier, PlanWords> = PLANS;
const pass = (tier: Tier) => `${plans[tier].name} pass`;
const quoted = (title: string) => `“${title}”`;

/** The words the law gives this button. Used wherever we say where to find it. */
const withdrawHere = 'Withdraw from contract here';

export const en = {
  price: (cents: number) => formatPrice(cents),
  day: (date: Date, timeZone?: string) => formatDay(date, 'en', timeZone),
  moment: (date: Date) => formatMoment(date, 'en'),

  plans,
  pass,
  withdrawHere,
  yourOrders: 'Your orders',
  /** What an order from one pass to another brings, for people who do not have the price table in front of them. */
  brings(from: Tier, to: Tier): string[] {
    const { free, standard } = plans;
    const included = {
      free: [],
      standard: [`Everything in ${free.name}: film looks, timed reveal, printable signs, live screen and the ZIP`],
      pro: from === 'standard' ? [`Everything in ${standard.name}`] : [`Everything in ${free.name} and ${standard.name}, such as film looks, printable signs and unlimited photos`],
    };
    return [...included[to], ...plans[to].features];
  },

  footer: { label: 'Footer', withdraw: 'Withdraw from a contract', account: 'Your account', terms: 'Terms', privacy: 'Privacy', help: 'Help' },

  table: {
    noCard: 'No card needed',
    once: 'Once, per event',
    everythingIn: (name: string) => `Everything in ${name}, plus:`,
  },

  passPage: {
    title: 'Event pass',
    paid: (name: string) => `Payment received. This event has the ${name} pass.`,
    confirmed: 'We have emailed you the confirmation.',
    confirmationFollows: 'The confirmation follows by email.',
    waiting: 'Your payment is still being confirmed. This page updates once it clears, and you can leave it safely.',
    endingTitle: 'You have withdrawn from this pass.',
    ending: linked('You can order again once your refund is settled. See', 'Your orders', '.'),
    readyTitle: 'Your event is ready.',
    ready: (name: string) => linked(`You chose the ${name} pass. Pay for it now, or`, 'try the camera first', ' and come back before the day.'),
    current: linked('This event has the', '', ' pass. One payment covers the whole event, and upgrading costs only the difference.'),
    currentPass: 'Your current pass',
    included: 'Included in your pass',
    upgradeFor: (price: string) => `Upgrade for ${price}`,
    orders: linked('Invoices and withdrawing from a contract are under', 'Your orders', '.'),
    photosOnly: `Your event is in Disposable Mode, which takes photos only. Video clips, and voice notes with ${plans.pro.name}, work once you have the pass and turn them on, on the Overview page.`,
    testMode: 'Stripe has no keys on this machine, so checkout is simulated and no money moves.',
    unavailable: 'Payments are not set up on this server yet.',
  },

  orderPage: {
    title: 'Your order',
    problems: {
      tick: 'Please tick both boxes to order.',
      changed: 'Our terms have changed since you opened this page. Please have another look, then order.',
    } as Record<string, string>,
    pass: 'Pass',
    upgradeFrom: (name: string) => `Upgrade from ${name}. You pay only the difference.`,
    event: 'Event',
    total: 'Total price',
    once: 'Once, for this event. No subscription, and nothing is added at checkout.',
    runs: 'Starts and ends',
    runsText: 'Starts as soon as your payment goes through. Photos then stay online until 12 months after the event, unless you delete it sooner.',
    paying: 'Paying',
    payingText: 'On the next page, which belongs to Stripe, our payment provider. You can still go back there.',
    mind: 'Changing your mind',
    mindText: linked(
      `You can withdraw within ${WITHDRAWAL_DAYS} days, without giving a reason. The button for it, “${withdrawHere}”, is under`,
      'Your orders',
      `. If no photo has arrived since you paid, you get everything back, even after those ${WITHDRAWAL_DAYS} days.`,
    ),
    soldBy: 'Sold by',
    closed: 'We cannot take payments yet. Please try again another day.',
    readTerms: 'Read the terms',
    submit: (price: string) => `Order and pay ${price}`,
    opening: 'Opening checkout',
    back: 'Back to the passes',
  },

  /** What a buyer ticks before paying. Neither is ticked for them. A change needs a new TERMS_VERSION. */
  consents: {
    terms: 'I have read and accept the terms, including how to withdraw from this order.',
    start: `Please start my pass right away, before the ${WITHDRAWAL_DAYS} days for withdrawing are over. If I withdraw after photos have arrived, I may have to pay for what I have used until then. My right to withdraw ends once the service has been provided in full.`,
  },

  ordersPage: {
    receivedTitle: 'We received your withdrawal.',
    received: (email: string) => `A confirmation is on its way to ${email}.`,
    none: 'You have not ordered anything. Passes show up here once they are paid, with their invoice and a way to withdraw.',
    forEvent: 'For',
    deletedEvent: (title: string | null) => `${title ?? 'an event'} (deleted)`,
    paidOn: (day: string) => `paid on ${day}`,
    withdrawLabel: (number: string) => `${withdrawHere}: order ${number}`,
    invoice: 'Invoice',
    withdrawnAndRefunded: (day: string) => `Withdrawn on ${day}, and refunded`,
    refunded: 'Refunded',
    refundComing: (day: string) => `Withdrawn on ${day}. Your refund is on its way.`,
    refundBeingWorkedOut: (day: string) => `Withdrawn on ${day}. We are working out your refund.`,
    boughtNothing: 'This payment bought nothing, so all of it goes back to you',
    until: (day: string) => `You can withdraw at least until ${day}`,
    paid: 'Paid',
    untilFirstPhoto: 'You can withdraw until the first photo arrives',
    noPhotoEver: 'You can still withdraw, because no photo ever arrived',
  },

  withdrawPage: {
    title: 'Withdraw from this order',
    already: 'You have already withdrawn from this order.',
    over: 'The time to withdraw from this order is over.',
    details: 'Please check your name and email address.',
    statement: 'I withdraw from my contract for:',
    order: (title: string | null, number: string, day: string, price: string) => ` for ${title ?? 'an event'}, order ${number}, paid on ${day}, ${price}`,
    together: 'The upgrade builds on this pass, so both end together.',
    nothingPaid: 'You did not pay anything for this, so there is nothing to pay back.',
    allBack: (price: string) => `You get all of it back, ${price}, in the way you paid.`,
    fairShare: `Photos have arrived since you paid, so we may keep a fair share for what you used until now. We write to you, and you have the rest back within ${WITHDRAWAL_DAYS} days, in the way you paid.`,
    eventStays: `The event then goes back to the limits it had before. Nothing in it is deleted right away. If its time online is over with the smaller pass, we warn you at least ${NOTICE_DAYS} days before.`,
    name: 'Your name',
    email: 'Email for the confirmation',
    emailHint: 'We send you proof of your withdrawal, with the date and time.',
    confirm: 'Confirm withdrawal',
    sending: 'Sending',
    back: 'Back',
  },

  accountPage: {
    title: 'Your account',
    signedInAs: (email: string) => `You are signed in as ${email}.`,
    deleteTitle: 'Delete your account',
    deletes: (events: number) =>
      `This deletes your account${events === 0 ? '' : events === 1 ? ' and your event, with every photo, clip and voice note in it' : ` and your ${events} events, with every photo, clip and voice note in them`}. QR codes stop working, and nobody can bring anything back.`,
    downloadFirst: 'Download your ZIPs first.',
    canWithdraw: linked('You can still withdraw from a contract and get money back. Do that first, under', 'Your orders', '.'),
    books: 'We keep past orders for our books, because tax law asks us to.',
    typeEmail: (email: string) => `Type ${email} to confirm`,
    confirm: 'Delete my account',
    deleting: 'Deleting',
    wrong: 'That is not your email address. Nothing was deleted.',
    done: 'Your account is deleted.',
  },

  invoiceProblems: {
    signIn: 'Sign in to see your invoice.',
    unknown: 'There is no such order.',
    notYet: 'This order has no invoice yet. Try again in a few minutes.',
  },

  privacyPage: {
    title: 'Privacy',
    description: `What ${BRAND.name} stores, who sees it, and how to have it removed.`,
    intro: 'Your party photos belong to the people at the party. We store them, show them to the people the hosts invited, and do nothing else with them.',
  },

  termsPage: {
    title: 'Terms',
    description: `The agreement between you and ${BRAND.name}.`,
    intro: `These are the rules for using ${BRAND.name}. They are short on purpose. By creating an event or sending a photo, you agree to them.`,
    lastChanged: (day: string) => `Last changed on ${day}.`,
    emailTitle: (version: string) => `Terms of ${BRAND.name}, version ${version}`,
  },

  /** On Stripe's page and on the invoice. */
  stripe: {
    product: (tier: Tier) => `${BRAND.name} ${pass(tier)}`,
    forEvent: (title: string) => `For "${title}"`,
    upgrade: (from: Tier, title: string) => `Upgrade from the ${pass(from)} for "${title}"`,
    invoice: (number: string) => `Order ${number}`,
  },

  emails: {
    product: (tier: Tier) => `${BRAND.name} ${pass(tier)}`,
    event: (title: string | null) => quoted(title ?? 'your event'),
    ordersPage: 'the page “Your orders”',
    questions: `Questions? Write to ${BRAND.supportEmail}.`,
    from: 'From:',

    confirmed: {
      subject: (number: string, product: string) => `Your order ${number}: ${product}`,
      thanks: (event: string, name: string) => `Thank you. Your payment went through, and ${event} has the ${name} pass from now on. Please keep this email: it is your contract.`,
      order: (number: string) => `Order: ${number}`,
      date: (moment: string) => `Date: ${moment}`,
      pass: (product: string, from: string | null) => `Pass: ${product}${from ? ` (upgrade from ${from})` : ''}`,
      event: (event: string) => `Event: ${event}`,
      paid: (price: string, taxNote: string | null) => `Paid: ${price}, once${taxNote ? `. ${taxNote}` : ''}`,
      runs: 'Runs: from now until 12 months after the event, or until you delete it',
      ordered: 'What you ordered:',
      soldBy: 'Sold by:',
      agreed: (moment: string) => `On ${moment} you agreed to this:`,
      mind: (day: string, page: string) =>
        `If you change your mind: you can withdraw at least until ${day}, without giving a reason. Open ${page} and press “${withdrawHere}”, or write to ${BRAND.supportEmail}. The terms below say what you get back, and hold a form you may use.`,
    },

    boughtNothing: {
      subject: (number: string) => `Your payment ${number} goes back to you`,
      what: (price: string, product: string, event: string) =>
        `We received ${price} from you for the ${product} for ${event}. But the event had been deleted in the meantime, or already had this pass, so your payment bought nothing.`,
      back: (page: string) => `We pay all of it back in the way you paid, within ${WITHDRAWAL_DAYS} days. If you do not want to wait for us, open ${page} and press “${withdrawHere}”: then it goes back at once.`,
    },

    withdrawal: {
      subject: (number: string) => `We received your withdrawal from order ${number}`,
      received: (moment: string) => `We received your withdrawal on ${moment}. This is what you sent us:`,
      statement: (name: string) => `I, ${name}, withdraw from my contract with ${BRAND.legalName} for:`,
      order: (product: string, event: string, number: string, day: string | null, price: string) => `${product} for ${event}, order ${number}, ${day ? `made on ${day}, ` : ''}${price}`,
      nothingPaid: 'You did not pay anything for this, so there is nothing to pay back.',
      allBack: (price: string) => `You get all of it back: ${price}, in the way you paid. Banks usually need 5 to 10 days to show it.`,
      fairShare: `Photos have arrived since you paid, so we work out the share for what you used until now. You hear from us, and have your money back in the way you paid, within ${WITHDRAWAL_DAYS} days.`,
      keep: 'Please keep this email.',
    },

    events: {
      help: `Questions? Write to ${BRAND.supportEmail}.`,
      created: {
        subject: (title: string) => `${title}: your guest link and signs`,
        intro: (title: string) => `Your event “${title}” is set up. Keep this email: everything you need for the day is in it.`,
        link: (url: string) => `Guest link: ${url}`,
        code: (code: string) => `Guest code: ${code}`,
        signs: (url: string) => `Signs to print: ${url}`,
        page: (url: string) => `Your event page: ${url}`,
        develops: (when: string) => `The photos develop ${when}. You get an email when they do.`,
        instant: 'Guests see the photos as they are taken.',
        pass: (name: string, guests: number | null, photos: number | null, day: string) =>
          `You have the ${name} pass: ${guests === null ? 'unlimited guests' : `${guests} guests`} and ${photos === null ? 'unlimited photos' : `${photos} photos`}, online until ${day}. We remind you before then.`,
        tryIt: 'Scan the code with your own phone and take a few shots before the day. You can delete them afterwards.',
      },
      developed: {
        subject: (title: string) => `Your film is ready: ${title}`,
        intro: (title: string, files: number) => `The photos of “${title}” have developed. Your guests sent ${files === 1 ? '1 file' : `${files} files`}, and everyone with the code can look at them now.`,
        toApprove: (count: number) => `${count === 1 ? '1 of them waits' : `${count} of them wait`} for you to approve. Guests do not see those yet.`,
        look: (url: string) => `Look at them, pick your favourites and download everything as a ZIP here: ${url}`,
        kept: (day: string) => `They stay online until ${day}. Please download the ZIP, so that you have a copy of your own.`,
      },
      full: {
        subject: (title: string) => `${title} is full: new photos are waiting`,
        intro: (title: string, name: string, reached: string) => `“${title}” has reached a limit of the ${name} pass: ${reached}.`,
        guests: (count: number) => `${count} guests`,
        photos: (count: number) => `${count} photos`,
        storage: (bytes: number) => `${gigabytes(bytes)} of storage`,
        waiting: 'Nothing is lost. New photos stay on your guests’ phones, and send themselves when there is room and the page is open.',
        upgrade: (url: string) => `A bigger pass makes room at once: ${url}`,
        freePlace: (url: string) => `You can also free a place, by deleting what a guest sent or blocking a phone that should not be there: ${url}`,
        makeRoom: (url: string) => `You can also make room by deleting what you do not need. Download the ZIP first: ${url}`,
      },
      expiring: {
        subject: (title: string, day: string) => `${title}: download your photos before ${day}`,
        intro: (title: string, day: string) => `The time your pass keeps “${title}” online is nearly over. On ${day} we delete the event, with every photo, clip and voice note in it.`,
        download: (url: string) => `Download everything as a ZIP before then: ${url}`,
        upgrade: (name: string, url: string) => `Want to keep it online for longer? With the ${name} pass, photos stay for 12 months after the event: ${url}`,
        final: 'After that day nobody can bring the photos back, and we cannot either.',
      },
      account: {
        subject: `Your ${BRAND.name} account is deleted`,
        done: 'We have deleted your account and all of your events, with every photo, clip and voice note in them.',
        books: 'If you ever bought a pass, we keep the order and your email address for our books, because tax law asks us to.',
        notYou: `Was this not you? Write to ${BRAND.supportEmail} at once.`,
      },
      reported: {
        subject: (title: string) => `Somebody reported a photo: ${title}`,
        intro: (title: string) => `Somebody asks you to look at a file in “${title}”.`,
        why: (reason: string) => `Why: ${reason}`,
        reasons: { me: 'they are in it and do not want to be', illegal: 'they say it is illegal or intimate', other: 'something else' } as Record<ReportReason, string>,
        message: (message: string) => `They wrote: ${message}`,
        hidden: 'We have hidden it from your guests until you decide.',
        stillThere: 'Your guests can still see it.',
        moreSubject: (title: string) => `More photos were reported: ${title}`,
        more: (title: string) => `“${title}” is getting a lot of reports, so we stop writing about each one today.`,
        decide: (url: string) => `Please look at it soon, and hide, delete or keep it: ${url}`,
      },
    },

    signIn: {
      subject: `Sign in to ${BRAND.name}`,
      open: `Open this link to sign in to ${BRAND.name}:`,
      once: 'It works once and expires in 15 minutes.',
      press: 'Press the button to sign in.',
      button: 'Sign in',
      notWorking: 'Button not working? Paste this into your browser:',
      ignore: 'If you did not ask to sign in, you can ignore this email.',
    },
  },
};

export type BuyerStrings = typeof en;
