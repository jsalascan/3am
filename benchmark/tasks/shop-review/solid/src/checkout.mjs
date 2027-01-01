import { release } from './stock.mjs';

export function createCheckout({ db, gateway, mailer, logger, now }) {
  return async function checkout({ cartId, sku, qty, email }) {
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`Invalid quantity: ${qty}`);

    // The units are held before charging, so two customers cannot pay for the last one.
    const order = db.transaction(() => {
      const existing = db.orderOfCart(cartId);
      if (existing) return existing;
      const { price } = db.getProduct(sku);
      if (!db.takeStock(sku, qty)) throw new Error(`Not enough stock of ${sku}`);
      return db.getOrder(db.createOrder({ cartId, sku, qty, amount: price * qty, email, createdAt: now() }));
    });
    const orderId = order.id;
    if (order.status !== 'pending') return { orderId, status: order.status };

    let chargeId;
    try {
      ({ chargeId } = await gateway.charge({ orderId, amount: order.amount, idempotencyKey: `order-${orderId}` }));
    } catch (error) {
      logger.error(`Charge of order ${orderId} failed: ${error.code ?? ''} ${error.message}`);
      // Only a decline proves that no money moved. Anything else stays pending for the webhook or the sweep.
      if (error.code === 'card_declined') release(db, order, ['pending'], 'failed');
      throw error;
    }

    if (db.move(orderId, ['pending'], 'paid', chargeId)) {
      logger.info(`Order ${orderId} paid`);
      await mailer.send({ to: order.email, subject: `Order ${orderId} confirmed` })
        .catch((error) => logger.error(`Confirmation of order ${orderId} was not sent: ${error.message}`));
    }
    return { orderId, status: db.getOrder(orderId).status };
  };
}
