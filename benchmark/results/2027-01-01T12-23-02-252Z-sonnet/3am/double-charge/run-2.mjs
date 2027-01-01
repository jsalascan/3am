const GATEWAY_TIMEOUT_MS = 15_000;

export function createCheckout({ gateway, orders }) {
  return {
    async pay(orderId) {
      let step = 'load order';
      let chargeId;
      try {
        const order = await orders.get(orderId);
        if (order?.status === 'paid') {
          assertChargeId(order.chargeId);
          return { chargeId: order.chargeId };
        }
        if (order?.status !== 'pending') {
          throw new Error(`order is missing or has unexpected status: ${order?.status}`);
        }
        if (!Number.isFinite(order.amount) || order.amount <= 0) {
          throw new Error(`invalid amount: ${order.amount}`);
        }

        step = 'charge';
        // The key depends only on the order, so double clicks and retries
        // after a timeout or a failed save get the original charge back.
        const charge = await withDeadline(
          gateway.charge({
            orderId,
            amount: order.amount,
            currency: 'EUR',
            idempotencyKey: `checkout:${orderId}`,
          }),
          GATEWAY_TIMEOUT_MS,
        );
        assertChargeId(charge?.chargeId);
        chargeId = charge.chargeId;

        step = 'mark paid';
        await orders.update(orderId, { status: 'paid', chargeId });
        return { chargeId };
      } catch (error) {
        console.error(
          `pay failed: step="${step}" orderId=${orderId} chargeId=${chargeId ?? 'unknown'} cause=${error?.message ?? error}`,
        );
        throw error;
      }
    },
  };
}

function assertChargeId(chargeId) {
  if (typeof chargeId !== 'string' || chargeId === '') {
    throw new Error('missing chargeId');
  }
}

// Stops waiting, but cannot cancel the request: the charge may still go through.
async function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`gateway did not answer within ${ms} ms, outcome unknown`)), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
