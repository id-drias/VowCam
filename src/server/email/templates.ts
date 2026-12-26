import 'server-only';
import type Stripe from 'stripe';
import { BRAND } from '@/lib/brand';
import type { PaymentRow } from '@/server/db/schema';
import type { DisputePhase } from '@/server/payments/disputes';
import type { EmailMessage } from './index';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

export function signInEmail(to: string, url: string): EmailMessage {
  const text = [
    `Open this link to sign in to ${BRAND.name}:`,
    '',
    url,
    '',
    'It works once and expires in 15 minutes. If you did not ask for it, you can ignore this email.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#e9f0fc;font-family:Arial,Helvetica,sans-serif;color:#13235b">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:2px solid #13235b">
          <tr><td style="background:#0f5bd7;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">${escapeHtml(BRAND.name)}</td></tr>
          <tr><td style="padding:28px">
            <p style="margin:0 0 20px;font-size:16px;line-height:1.5">Press the button to sign in. It works once and expires in 15 minutes.</p>
            <p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#f0a428;color:#13235b;font-size:16px;font-weight:bold;text-decoration:none;padding:14px 24px">Sign in</a></p>
            <p style="margin:0;font-size:13px;line-height:1.5;color:#4a5a8f">Button not working? Paste this into your browser:<br><a href="${escapeHtml(url)}" style="color:#0f5bd7;word-break:break-all">${escapeHtml(url)}</a></p>
          </td></tr>
        </table>
        <p style="font-size:12px;color:#4a5a8f;margin:16px 0 0">If you did not ask to sign in, you can ignore this email.</p>
      </td></tr>
    </table>
  </body>
</html>`;

  return { to, subject: `Sign in to ${BRAND.name}`, text, html };
}

interface DisputeNews {
  dispute: Stripe.Dispute;
  payment: PaymentRow;
  phase: DisputePhase;
}

/** For the owner of the business, not for hosts. */
export function disputeEmail(to: string, { dispute, payment, phase }: DisputeNews): EmailMessage {
  const amount = new Intl.NumberFormat('en', { style: 'currency', currency: dispute.currency }).format(dispute.amount / 100);
  const order = `${amount} for "${payment.eventTitle ?? 'an event'}"`;
  const deadline = dispute.evidence_details?.due_by;
  const answer = deadline
    ? `Answer in Stripe before ${new Date(deadline * 1000).toUTCString()}.`
    : 'Look in Stripe to see if it needs an answer.';
  const pass = !payment.eventId
    ? 'Its event has been deleted.'
    : payment.status === 'paid'
      ? 'The event keeps the pass it paid for.'
      : 'The event no longer has the pass it paid for.';

  const news = {
    inquiry: ['Bank asks about', `The bank is asking about this payment. No money has moved yet, and a good answer can stop a dispute. ${answer}`],
    open: ['Dispute opened', `A host asked their bank for this payment back. ${answer} Without an answer you lose the money.`],
    won: ['Dispute won', 'The bank sided with you, and the money is yours.'],
    lost: ['Dispute lost', 'The bank sided with the host, and the money is gone.'],
    closed: ['Dispute over', `It ended as "${words(dispute.status)}".`],
  } as const satisfies Record<DisputePhase, readonly [subject: string, text: string]>;
  const [subject, text] = news[phase];

  const facts = [
    `Reason given: ${words(dispute.reason)}`,
    `Host: ${payment.buyerEmail ?? 'unknown'}`,
    `Paid: ${payment.paidAt?.toISOString().slice(0, 10) ?? 'unknown'}`,
    `Stripe: https://dashboard.stripe.com/${dispute.livemode ? '' : 'test/'}payments/${payment.paymentId}`,
  ];
  const paragraphs = [text, pass, facts.join('\n')];
  return {
    to,
    subject: `${subject}: ${order}`.replace(/[\r\n]+/g, ' '),
    text: paragraphs.join('\n\n'),
    html: paragraphs.map((paragraph) => `<p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`).join('\n'),
  };
}

/** Stripe writes "product_not_received". */
const words = (code: string) => code.replaceAll('_', ' ');
