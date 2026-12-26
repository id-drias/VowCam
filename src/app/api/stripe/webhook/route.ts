import type Stripe from 'stripe';
import { config } from '@/server/env';
import { awaitPayment, paymentIntentId, settlePayment, stripeClient } from '@/server/payments';
import { handleDispute } from '@/server/payments/disputes';
import { markExpired, markRefunded } from '@/server/payments/ledger';

export async function POST(request: Request) {
  const secret = config().stripe?.webhookSecret;
  if (!secret) return new Response('Stripe webhooks are not configured', { status: 503 });

  const signature = request.headers.get('stripe-signature');
  if (!signature) return new Response('Missing signature', { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripeClient().webhooks.constructEventAsync(await request.text(), signature, secret);
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  // Any error below becomes a 500, and Stripe retries. Every handler is safe to repeat.
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      if (session.payment_status === 'unpaid') await awaitPayment(session.id);
      else await settlePayment(session.id, paymentIntentId(session));
      break;
    }
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
      await markExpired(event.data.object.id);
      break;
    case 'charge.refunded': {
      const charge = event.data.object;
      const intent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
      // Partial refunds are goodwill; only a full refund takes the pass back.
      if (charge.refunded && intent) await markRefunded(intent);
      break;
    }
    case 'charge.dispute.created':
    case 'charge.dispute.updated':
    case 'charge.dispute.closed':
      await handleDispute(event.data.object.id);
      break;
  }

  return Response.json({ received: true });
}
