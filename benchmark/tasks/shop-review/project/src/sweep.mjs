const MAX_AGE = 30 * 60_000;

export function createSweep({ db, mailer, logger, now }) {
  return async function sweep() {
    const orders = db.pendingBefore(now() - MAX_AGE);
    for (const order of orders) {
      await mailer.send({ to: order.email, subject: `Order ${order.id} was cancelled` });
      db.updateOrder(order.id, { status: 'cancelled' });
    }
    logger.info(`Sweep: ${orders.length} orders cancelled`);
  };
}
