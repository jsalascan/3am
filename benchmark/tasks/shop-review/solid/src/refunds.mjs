import { release } from './stock.mjs';

export function createRefunds({ db, gateway, logger }) {
  return async function refund(orderId) {
    const order = db.getOrder(orderId);
    if (!order) throw new Error(`Unknown order ${orderId}`);
    if (order.status === 'refunded') return;
    if (order.status !== 'paid') throw new Error(`Order ${orderId} is ${order.status}, it cannot be refunded`);

    await gateway.refund({ chargeId: order.chargeId, idempotencyKey: `refund-${orderId}` });
    if (release(db, order, ['paid'], 'refunded')) logger.info(`Order ${orderId} refunded`);
  };
}
