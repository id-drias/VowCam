import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import { BRAND } from '@/lib/brand';
import { getDb, schema } from '@/server/db';
import type { PaymentRow } from '@/server/db/schema';
import { sendEmail } from '@/server/email';
import { disputeEmail } from '@/server/email/templates';
import { stripeClient } from './index';
import { markRefunded } from './ledger';

const { payments } = schema;

/** What the owner hears about. Steps within one of these, such as sending an answer, are not news. */
export type DisputePhase = 'inquiry' | 'open' | 'won' | 'lost' | 'closed';

function phaseOf(status: string): DisputePhase {
  if (status === 'won' || status === 'lost') return status;
  // An appeal comes after a loss, and the money stays gone until it is won.
  if (status.startsWith('appeal_')) return 'lost';
  if (status === 'warning_closed' || status === 'prevented') return 'closed';
  return status.startsWith('warning_') ? 'inquiry' : 'open';
}

/**
 * A host asked their bank for the money back. The pass stays while that is
 * undecided, because the party may be tonight, and goes when the money is lost.
 * The owner hears about it at once: Stripe gives only a few days to answer.
 *
 * Stripe's messages can repeat and overtake each other, so they only say that
 * there is something to look at. What to do follows from how things stand now.
 */
export async function handleDispute(disputeId: string): Promise<void> {
  const dispute = await stripeClient().disputes.retrieve(disputeId);
  const paymentId = typeof dispute.payment_intent === 'string' ? dispute.payment_intent : (dispute.payment_intent?.id ?? null);
  if (paymentId && dispute.status === 'lost') await markRefunded(paymentId);

  const payment = paymentId ? await findPayment(paymentId) : null;
  if (!payment) {
    console.error(`[payments] Dispute ${dispute.id} is about a payment that is not in the books. Look at it in Stripe.`);
    return;
  }

  const phase = phaseOf(dispute.status);
  if (payment.disputeId === dispute.id && payment.disputeStatus && phaseOf(payment.disputeStatus) === phase) return;
  // Noted before the email goes out, so of two messages handled at once only one sends it.
  const told = { disputeId: dispute.id, disputeStatus: dispute.status };
  if (!(await note(payment.id, payment, told))) return handleDispute(disputeId);
  try {
    await tellOwner(dispute, payment, phase);
  } catch (error) {
    // Stripe hears of the failure and tries again, and then this is news once more.
    await note(payment.id, told, payment);
    throw error;
  }
}

async function findPayment(paymentId: string): Promise<PaymentRow | null> {
  const db = await getDb();
  const [payment] = await db.select().from(payments).where(eq(payments.paymentId, paymentId)).orderBy(desc(payments.createdAt)).limit(1);
  return payment ?? null;
}

type Told = Pick<PaymentRow, 'disputeId' | 'disputeStatus'>;

/** Changes what the owner was told, unless someone else did so first. */
async function note(id: string, from: Told, to: Told): Promise<boolean> {
  const db = await getDb();
  const changed = await db
    .update(payments)
    .set({ disputeId: to.disputeId, disputeStatus: to.disputeStatus })
    .where(
      and(
        eq(payments.id, id),
        sql`${payments.disputeId} is not distinct from ${from.disputeId}`,
        sql`${payments.disputeStatus} is not distinct from ${from.disputeStatus}`,
      ),
    )
    .returning({ id: payments.id });
  return changed.length > 0;
}

async function tellOwner(dispute: Stripe.Dispute, payment: PaymentRow, phase: DisputePhase): Promise<void> {
  if (BRAND.hasSupportEmail) await sendEmail(disputeEmail(BRAND.supportEmail, { dispute, payment, phase }));
  else console.error(`[payments] Dispute ${dispute.id} is ${dispute.status}. Set NEXT_PUBLIC_SUPPORT_EMAIL to get this by email.`);
}
