export function createRefunds({ db, gateway, logger }) {
  return async function refund(orderId) {
    const order = db.getOrder(orderId);
    if (!order) throw new Error(`Unknown order ${orderId}`);
    if (order.status !== 'paid') throw new Error(`Order ${orderId} is ${order.status}, it cannot be refunded`);

    await gateway.refund({ chargeId: order.chargeId });

    db.updateOrder(orderId, { status: 'refunded' });
    db.setStock(order.sku, db.getProduct(order.sku).stock + order.qty);
    logger.info(`Order ${orderId} refunded`);
  };
}
