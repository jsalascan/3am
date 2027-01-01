export function createCheckout({ db, gateway, mailer, logger, now }) {
  return async function checkout({ cartId, sku, qty, email }) {
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`Invalid quantity: ${qty}`);

    const product = db.getProduct(sku);
    if (product.stock < qty) throw new Error(`Not enough stock of ${sku}`);

    const amount = product.price * qty;
    const orderId = db.createOrder({ cartId, sku, qty, amount, email, createdAt: now() });

    try {
      const { chargeId } = await gateway.charge({ orderId, amount });
      db.setStock(sku, product.stock - qty);
      db.updateOrder(orderId, { status: 'paid', chargeId });
      await mailer.send({ to: email, subject: `Order ${orderId} confirmed` });
    } catch (error) {
      logger.error(`Checkout of order ${orderId} failed`, error);
      db.updateOrder(orderId, { status: 'failed' });
      throw error;
    }

    logger.info(`Order ${orderId} paid`);
    return { orderId, status: 'paid' };
  };
}
