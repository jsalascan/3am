export function createWebhooks({ db, logger }) {
  const handlers = {
    'charge.succeeded'(order, event) {
      db.updateOrder(order.id, { status: 'paid', chargeId: event.chargeId });
    },
    'charge.refunded'(order) {
      db.updateOrder(order.id, { status: 'refunded' });
      db.setStock(order.sku, db.getProduct(order.sku).stock + order.qty);
    },
  };

  return async function handleWebhook(event) {
    const handler = handlers[event.type];
    if (!handler) return;
    const order = db.getOrder(event.orderId);
    if (!order) {
      logger.warn(`Webhook ${event.id} is for unknown order ${event.orderId}`);
      return;
    }
    handler(order, event);
    logger.info(`Webhook ${event.id}: ${event.type} for order ${order.id}`);
  };
}
