/** For the owner: records a withdrawal that came by email or post, or ends an order when there is nothing left to refund. */
import './load-env';
import { eq } from 'drizzle-orm';
import { orderNumber } from '@/lib/orders';
import { databaseHandle, getDb } from '@/server/db';
import { payments } from '@/server/db/schema';
import { settleRefund } from '@/server/payments';
import { withdraw, withdrawWithoutAccount } from '@/server/payments/orders';

const USAGE = `Usage:
  npm run order -- withdraw VC-1A2B3C4D "Nora Benali" nora@example.com
  npm run order -- close VC-1A2B3C4D`;

async function main([command, number, name, email]: string[]): Promise<string> {
  if (!number || (command !== 'withdraw' && command !== 'close') || (command === 'withdraw' && (!name || !email?.includes('@')))) throw new Error(USAGE);
  const db = await getDb();
  const paid = await db.select().from(payments).where(eq(payments.status, 'paid'));
  const order = paid.find((payment) => orderNumber(payment.id) === number.toUpperCase());
  if (!order) throw new Error(`There is no paid order ${number}. It may have been refunded already.`);

  if (command === 'close') {
    if (!order.withdrawnAt) throw new Error('The buyer has not withdrawn from this order. Record that first.');
    await settleRefund({ orderId: order.id });
    return `Order ${number} has ended, and its pass with it. No money was moved.`;
  }
  const statement = { name: name!, email: email! };
  if (!(await (order.hostId ? withdraw(order.id, order.hostId, statement) : withdrawWithoutAccount(order.id, statement)))) throw new Error('This order cannot be withdrawn from: it was already, or the time is over.');
  // With the account and the event gone, nothing links an upgrade to the pass it was built on.
  const others = order.hostId ? [] : paid.filter((other) => other.id !== order.id && !other.withdrawnAt && !other.hostId && other.buyerEmail === order.buyerEmail && other.eventTitle === order.eventTitle);
  const hint = others.length > 0 ? ` The account is gone, so record these for the same event too, if they meant them: ${others.map((other) => orderNumber(other.id)).join(', ')}.` : '';
  return `Recorded. ${email} gets the proof, and you get an email that says what is left to do.${hint}`;
}

try {
  console.log(await main(process.argv.slice(2)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await (await databaseHandle().catch(() => null))?.close();
}
