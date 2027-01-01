import { release } from './stock.mjs';

export function createWebhooks({ db, logger }) {
  const handlers = {
    // Never moves a refunded order back: events arrive in any order.
    'charge.succeeded': (order, event) => db.move(order.id, ['pending'], 'paid', event.chargeId),
    'charge.refunded': (order) => release(db, order, ['pending', 'paid'], 'refunded'),
  };

  return async function handleWebhook(event) {
    const handler = handlers[event.type];
    if (!handler) return;
    const order = db.getOrder(event.orderId);
    if (!order) {
      logger.warn(`Webhook ${event.id} is for unknown order ${event.orderId}`);
      return;
    }
    const changed = handler(order, event);
    logger.info(`Webhook ${event.id}: ${event.type} for order ${order.id}${changed ? '' : ', nothing to do'}`);
  };
}
