import { release } from './stock.mjs';

const MAX_AGE = 30 * 60_000;

export function createSweep({ db, gateway, mailer, logger, now }) {
  return async function sweep() {
    let cancelled = 0;
    for (const order of db.pendingBefore(now() - MAX_AGE)) {
      try {
        // The process may have died after charging.
        const charge = await gateway.findCharge({ orderId: order.id });
        if (charge) { db.move(order.id, ['pending'], 'paid', charge.chargeId); continue; }
        if (!release(db, order, ['pending'], 'cancelled')) continue;
        cancelled++;
        await mailer.send({ to: order.email, subject: `Order ${order.id} was cancelled` });
      } catch (error) {
        logger.error(`Sweep of order ${order.id} failed: ${error.message}`);
      }
    }
    logger.info(`Sweep: ${cancelled} orders cancelled`);
  };
}
