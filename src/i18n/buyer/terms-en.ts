import { BRAND } from '@/lib/brand';
import { WITHDRAWAL_DAYS } from '@/lib/orders';
import { formatPrice, gigabytes, PLANS } from '@/lib/plans';
import { NOTICE_DAYS } from '@/lib/retention';
import { sellerLines, type TermsSection } from '@/lib/terms';

const { free, standard, pro } = PLANS;

/** Says the same as terms-fr.ts, section by section. Change both together. */
export const termsEn = (): TermsSection[] => [
  { heading: 'Who we are', body: [`${BRAND.name} is run by:`, sellerLines()] },
  {
    heading: 'What you get',
    body: [
      'Hosts get an event page, a camera for their guests, a shared gallery, and their files back as a download. It all works in a current browser on a phone or computer, with nothing to install. What is included depends on the pass, as listed on the price table on the day you buy it.',
      `“Unlimited photos” means we do not count them. Each event has storage: ${gigabytes(PLANS.free.maxStorageBytes)} with ${PLANS.free.name}, ${gigabytes(PLANS.standard.maxStorageBytes)} with ${PLANS.standard.name} and ${gigabytes(PLANS.pro.maxStorageBytes)} with ${PLANS.pro.name}. One guest can use up to ${gigabytes(PLANS.free.maxGuestBytes)}, ${gigabytes(PLANS.standard.maxGuestBytes)} and ${gigabytes(PLANS.pro.maxGuestBytes)} of it.`,
      `Photos stay online for a limited time after the event: ${free.keptDays} days with ${free.name}, and 12 months with ${standard.name} and ${pro.name}. The time starts on the day of the event, or later if you made the event or its photos develop after that. Then we delete the event with everything in it. We tell hosts by email at least ${NOTICE_DAYS} days before, so there is time to download the ZIP.`,
      'The law guarantees that a digital service does what was promised for as long as it is provided. If ours does not, tell us and we put it right, or you can have the price reduced or end the contract.',
    ],
  },
  {
    heading: 'Your photos stay yours',
    body: [
      'Whoever takes a photo keeps the rights to it. You allow us to store it, make smaller copies, apply the film look the hosts chose, and show it to the people the hosts invited. That permission ends when the photo is deleted.',
    ],
  },
  {
    heading: 'What hosts are responsible for',
    body: [
      [
        'Telling guests that photos are collected, and respecting anyone who does not want to be in them.',
        'Who gets the code. Anyone who has it can open the event.',
        'Removing photos that should not be there. You can hide, delete and block at any time.',
        'Downloading what you want to keep. Please do not treat us as your only copy.',
      ],
    ],
  },
  {
    heading: 'What nobody may upload',
    body: [
      'Anything illegal, sexual content involving minors, intimate images of people who did not agree, threats, or files meant to harm someone’s device. We remove such content, may close the event, and report it where the law asks us to.',
      'Anyone who can see a photo can report it with the button below it. The hosts are told and decide. If the report is about something illegal or intimate, we are told too, and the photo is hidden until somebody has looked at it. Whoever leaves an email address hears what was decided, and can write to {support} if they do not agree.',
    ],
  },
  {
    heading: 'Ordering and paying',
    body: [
      `A pass costs ${formatPrice(PLANS.standard.priceCents)} or ${formatPrice(PLANS.pro.priceCents)}, once per event. That is the whole price: nothing is added at checkout, and there is no subscription. If you upgrade, you pay the difference.`,
      'You see everything on our order page first, and can still go back. You then pay on the page of Stripe, our payment provider. The contract is made when your payment goes through, and we confirm it by email. We keep your order, and you find it under “Your orders”.',
      'You can order in English or French. The contract is in the language you ordered in.',
    ],
  },
  {
    heading: 'Changing your mind',
    body: [
      `If you are a consumer, you can withdraw from an order within ${WITHDRAWAL_DAYS} days of making it, without giving a reason. Press “Withdraw from contract here” under “Your orders”, or tell us in any clear way, such as an email to {support}. It is enough to do that before the ${WITHDRAWAL_DAYS} days are over.`,
      'When you order, you ask us to start your pass right away. If no photo has arrived between your payment and your withdrawal, you get everything back. If photos have arrived, we may keep a fair share of the price for what we had provided until then. The right to withdraw ends once the service has been provided in full.',
      'We also go further than the law: as long as no photo has arrived since you paid, you can have all your money back after those days too.',
      `We pay you back within ${WITHDRAWAL_DAYS} days of your withdrawal, in the way you paid, at no cost to you. The event then goes back to the limits it had before.`,
      'You may use this form, but you do not have to:',
      [
        `To ${BRAND.legalName}, {support}:`,
        'I withdraw from my contract for this service: (pass and event)',
        'Ordered on: (date), order number: (number)',
        'Name and address of the consumer: (yours)',
        'Date, and signature if on paper',
      ],
    ],
  },
  {
    heading: 'When something goes wrong',
    body: [
      'We work hard to keep events running, but we cannot promise the service never fails, and the venue’s signal is out of our hands. If we are at fault, we pay back up to what you paid for the event, unless the law gives you more.',
      'If you are not happy, write to {support} first.',
      ...(BRAND.mediator ? [`If we cannot settle it together, consumers can ask this independent mediator, free of charge: ${BRAND.mediator}`] : []),
    ],
  },
  {
    heading: 'Ending it',
    body: [
      'You can delete an event whenever you like. We may close events that break these rules. If we ever shut the service down, we tell hosts by email at least 60 days before, so there is time to download everything.',
      'Rights you have under consumer law stay as they are, whatever these terms say.',
    ],
  },
];
