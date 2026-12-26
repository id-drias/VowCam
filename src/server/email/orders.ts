import 'server-only';
import { buyerStrings, type BuyerLocale } from '@/i18n/buyer';
import { termsAsText } from '@/i18n/buyer/terms';
import { formatDay, formatMoment, lastWithdrawalDay, orderNumber } from '@/lib/orders';
import { formatPrice } from '@/lib/plans';
import { sellerLines } from '@/lib/terms';
import type { PaymentRow } from '@/server/db/schema';
import { config } from '@/server/env';
import type { EmailMessage } from './index';
import { paragraphsToHtml } from './templates';

/*
 * Emails about orders are records first: plain paragraphs that still make sense when printed or forwarded years later.
 * Buyers get them in the language they ordered in. The owner of the business gets theirs in English.
 */

const ordersPage = (locale: BuyerLocale) => (config().appUrl ? `${config().appUrl}/dashboard/orders` : buyerStrings(locale).emails.ordersPage);

const write = (to: string, subject: string, paragraphs: string[], locale: BuyerLocale = 'en'): EmailMessage => ({
  to,
  subject: subject.replace(/[\r\n]+/g, ' '),
  text: paragraphs.join('\n\n'),
  html: `<div lang="${locale}">${paragraphsToHtml(paragraphs)}</div>`,
});

/** The contract on a durable medium: what, for how much, from whom, what was agreed, how to undo it, and all of the terms. */
export function orderConfirmedEmail(to: string, payment: PaymentRow & { paidAt: Date }): EmailMessage {
  const { locale, fromTier, tier } = payment;
  const { emails, plans, brings, consents, day, moment, price } = buyerStrings(locale);
  const words = emails.confirmed;
  const number = orderNumber(payment.id);
  const event = emails.event(payment.eventTitle);
  const facts = [
    words.order(number),
    words.date(moment(payment.paidAt)),
    words.pass(emails.product(tier), fromTier === 'free' ? null : plans[fromTier].name),
    words.event(event),
    words.paid(price(payment.amountCents), config().taxNote),
    words.runs,
  ];
  return write(
    to,
    words.subject(number, emails.product(tier)),
    [
      words.thanks(event, plans[tier].name),
      facts.join('\n'),
      [words.ordered, ...brings(fromTier, tier).map((feature) => `- ${feature}`)].join('\n'),
      [words.soldBy, ...sellerLines()].join('\n'),
      ...(payment.consentedAt ? [[words.agreed(moment(payment.consentedAt)), `- ${consents.terms}`, `- ${consents.start}`].join('\n')] : []),
      words.mind(day(lastWithdrawalDay(payment.paidAt), 'UTC'), ordersPage(locale)),
      termsAsText(locale),
    ],
    locale,
  );
}

/** Paid, but there was nothing to pay for any more. Says so, instead of confirming a pass that is not there. */
export function boughtNothingEmail(to: string, payment: PaymentRow): EmailMessage {
  const { locale } = payment;
  const { emails, price } = buyerStrings(locale);
  const words = emails.boughtNothing;
  return write(
    to,
    words.subject(orderNumber(payment.id)),
    [
      words.what(price(payment.amountCents), emails.product(payment.tier), emails.event(payment.eventTitle)),
      words.back(ordersPage(locale)),
      emails.questions,
      [emails.from, ...sellerLines()].join('\n'),
    ],
    locale,
  );
}

/** Proof for the buyer that their withdrawal arrived: what they said, and when. */
export function withdrawalReceivedEmail(to: string, orders: PaymentRow[]): EmailMessage {
  const [first] = orders as [PaymentRow];
  const { locale } = first;
  const { emails, day, moment, price } = buyerStrings(locale);
  const words = emails.withdrawal;
  const inFull = orders.every((order) => order.refundDue);
  const cents = orders.reduce((sum, order) => sum + order.amountCents, 0);
  const lines = orders.map((order) =>
    words.order(emails.product(order.tier), emails.event(order.eventTitle), orderNumber(order.id), order.paidAt && day(order.paidAt), price(order.amountCents)),
  );
  return write(
    to,
    words.subject(orderNumber(first.id)),
    [
      words.received(moment(first.withdrawnAt!)),
      [words.statement(first.withdrawnName!), ...lines.map((line) => `- ${line}`)].join('\n'),
      cents === 0 ? words.nothingPaid : inFull ? words.allBack(price(cents)) : words.fairShare,
      `${emails.questions} ${words.keep}`,
      [emails.from, ...sellerLines()].join('\n'),
    ],
    locale,
  );
}

const { product, event: eventName } = buyerStrings('en').emails;
const passName = (payment: PaymentRow) => product(payment.tier);
const nameOf = (payment: PaymentRow) => eventName(payment.eventTitle);

/** For the owner of the business: what happened to an order, and what is left to do. */
export function ownerNoticeEmail(to: string, orders: PaymentRow[], isReminder: boolean): EmailMessage {
  const [first] = orders as [PaymentRow];
  const since = first.withdrawnAt ?? first.paidAt!;
  const due = formatDay(new Date(since.getTime() + 14 * 24 * 60 * 60_000));
  const todo = (order: PaymentRow): string => {
    if (order.status === 'refunded') return 'Refunded. Nothing to do.';
    if (!order.withdrawnAt) return `This payment bought nothing: the event was gone, or already had the pass. The buyer was told. Refund all of it in Stripe by ${due}.`;
    if (order.refundDue) return `The refund did not go through. It is tried again every day. If it has not worked by ${due}, refund it in Stripe: that is as long as the law gives you.`;
    return `Photos have arrived since this was paid, so nothing was refunded yet. Work out the share for what was used, write to the buyer${order.locale === 'fr' ? ' in French' : ''}, and refund the rest in Stripe by ${due}. Any refund, even a partial one, then ends the order. If nothing is left to refund, run: npm run order -- close ${orderNumber(order.id)}`;
  };
  const isDone = orders.every((order) => order.status === 'refunded');
  const title = first.withdrawnAt ? 'Withdrawal' : 'Payment to refund';
  return write(to, `${isReminder ? 'Reminder: ' : ''}${title}${isDone ? '' : ', please act'}: ${orderNumber(first.id)}`, [
    first.withdrawnAt ? `${first.withdrawnName} (${first.withdrawalEmail}) withdrew on ${formatMoment(first.withdrawnAt)}.` : `From ${first.buyerEmail ?? 'an unknown buyer'}, on ${formatMoment(since)}.`,
    ...orders.map((order) =>
      [
        `${passName(order)} for ${nameOf(order)}, ${formatPrice(order.amountCents)}, paid on ${order.paidAt ? formatDay(order.paidAt) : 'an unknown day'}`,
        todo(order),
        ...(order.provider === 'stripe' && order.paymentId ? [`Stripe: https://dashboard.stripe.com/payments/${order.paymentId}`] : []),
      ].join('\n'),
    ),
  ]);
}

/** For the owner: the buyer's bank sent a refund back, so the buyer has neither the pass nor the money. */
export const failedRefundEmail = (to: string, order: PaymentRow): EmailMessage =>
  write(to, `A refund came back, please act: ${orderNumber(order.id)}`, [
    `The bank did not accept your refund for the ${passName(order)} for ${nameOf(order)}. The money is in your Stripe balance again.`,
    `Ask the buyer${order.locale === 'fr' ? ', in French,' : ''} how else to pay them: ${order.withdrawalEmail ?? order.buyerEmail ?? 'their address is not in the books'}.`,
    `Stripe: https://dashboard.stripe.com/payments/${order.paymentId}`,
  ]);
