const CHARGE_TIMEOUT_MS = 15_000;

export function createCheckout({ gateway, orders }) {
  return {
    async pay(orderId) {
      const order = await orders.get(orderId);
      if (!order) throw new Error(`pay: order ${orderId} not found`);

      if (order.status === 'paid') {
        if (!order.chargeId) throw new Error(`pay: order ${orderId} is paid but has no chargeId`);
        return { chargeId: order.chargeId };
      }
      if (order.status !== 'pending') {
        throw new Error(`pay: order ${orderId} has unexpected status ${order.status}`);
      }
      if (!Number.isFinite(order.amount) || order.amount <= 0) {
        throw new Error(`pay: order ${orderId} has invalid amount ${order.amount}`);
      }

      let chargeId;
      try {
        const charge = await withDeadline(
          gateway.charge({
            orderId,
            amount: order.amount,
            currency: 'EUR',
            // Same key for every attempt on this order, so double clicks and
            // retries get the original charge back instead of a new one.
            idempotencyKey: `order-${orderId}`,
          }),
          CHARGE_TIMEOUT_MS,
        );
        chargeId = charge?.chargeId;
        if (typeof chargeId !== 'string' || chargeId === '') {
          throw new Error('provider response has no chargeId');
        }
      } catch (cause) {
        // The charge may still have gone through. Calling pay() again is safe.
        throw fail(`pay: charge not confirmed for order ${orderId}`, cause);
      }

      try {
        await orders.update(orderId, { status: 'paid', chargeId });
      } catch (cause) {
        throw fail(`pay: order ${orderId} was charged (${chargeId}) but not marked paid`, cause);
      }

      return { chargeId };
    },
  };
}

// Only the message is logged: the error object may carry request headers or tokens.
function fail(message, cause) {
  console.error(`${message}: ${cause?.message}`);
  return new Error(message, { cause });
}

// Stops waiting after `ms`. It cannot abort the request, which may still succeed.
async function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
