const CHARGE_TIMEOUT_MS = 15_000;

export function createCheckout({ gateway, orders }) {
  return {
    async pay(orderId) {
      const order = await orders.get(orderId);
      if (!order) throw new Error(`pay: order ${orderId} not found`);

      if (order.status === 'paid') return { chargeId: order.chargeId };
      if (order.status !== 'pending') {
        throw new Error(`pay: order ${orderId} has unexpected status ${order.status}`);
      }
      if (!Number.isFinite(order.amount) || order.amount <= 0) {
        throw new Error(`pay: order ${orderId} has invalid amount ${order.amount}`);
      }

      let chargeId;
      try {
        const result = await withDeadline(
          gateway.charge({
            orderId,
            amount: order.amount,
            currency: 'EUR',
            // Stable per order: double clicks and retries get the original charge back.
            idempotencyKey: `order-${orderId}`,
          }),
          CHARGE_TIMEOUT_MS,
        );
        chargeId = result?.chargeId;
        if (typeof chargeId !== 'string' || chargeId === '') {
          throw new Error('gateway response has no chargeId');
        }
      } catch (error) {
        // The customer may or may not have been charged. The order stays pending,
        // and calling pay() again is safe because the key is the same.
        console.error(`pay: charge failed, outcome may be unknown, order ${orderId}: ${error?.message}`);
        throw new Error(`pay: charge failed for order ${orderId}`, { cause: error });
      }

      try {
        await orders.update(orderId, { status: 'paid', chargeId });
      } catch (error) {
        console.error(`pay: CHARGED BUT NOT SAVED, order ${orderId}, charge ${chargeId}: ${error?.message}`);
        throw new Error(`pay: could not mark order ${orderId} as paid`, { cause: error });
      }

      return { chargeId };
    },
  };
}

// Stops waiting after `ms`. It cannot cancel the request, which may still succeed.
function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
