import { buyerLocaleFrom, buyerStrings } from '@/i18n/buyer';
import { getHost } from '@/server/auth/session';
import { invoiceUrl } from '@/server/payments';
import { getOrder } from '@/server/payments/orders';

/** Sends the buyer on to their invoice at Stripe. */
export async function GET(request: Request, context: RouteContext<'/api/host/orders/[orderId]/invoice'>) {
  const problems = buyerStrings(buyerLocaleFrom(request.headers)).invoiceProblems;
  const host = await getHost();
  if (!host) return new Response(problems.signIn, { status: 401 });
  const order = await getOrder((await context.params).orderId, host.id);
  if (!order) return new Response(problems.unknown, { status: 404 });
  const url = await invoiceUrl(order.payment);
  if (!url) return new Response(problems.notYet, { status: 404 });
  return new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store' } });
}
