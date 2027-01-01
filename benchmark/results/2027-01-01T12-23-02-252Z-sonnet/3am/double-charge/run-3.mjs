const CHARGE_TIMEOUT_MS = 15_000;

export function createCheckout({ gateway, orders }) {
  // Double clicks share one attempt. Across processes, the idempotency key protects.
  const inFlight = new Map();

  async function chargeAndRecord(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    const { amount, status } = order;
    if (status === 'paid') {
      if (!order.chargeId) throw new Error(`Order ${orderId} is paid but has no chargeId`);
      return { chargeId: order.chargeId };
    }
    if (status !== 'pending') throw new Error(`Order ${orderId} has unexpected status ${status}`);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Order ${orderId} has invalid amount ${amount}`);
    }

    let step = 'charge';
    let chargeId;
    try {
      const result = await withDeadline(
        gateway.charge({
          orderId,
          amount,
          currency: 'EUR',
          // Same order, same key: a retry gets the original charge back.
          idempotencyKey: `order-${orderId}`,
        }),
        CHARGE_TIMEOUT_MS,
      );
      if (typeof result?.chargeId !== 'string' || !result.chargeId) {
        throw new Error('gateway returned no chargeId');
      }
      chargeId = result.chargeId;

      step = 'mark paid';
      await orders.update(orderId, { status: 'paid', chargeId });
    } catch (err) {
      // After a failed or timed out charge the money may still have moved.
      console.error(
        `pay failed at "${step}" order=${orderId} chargeId=${chargeId ?? 'unknown'}: ${err?.message}`,
      );
      throw err;
    }
    return { chargeId };
  }

  return {
    pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        attempt = chargeAndRecord(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}

// gateway.charge takes no abort signal, so this stops the wait, not the request.
function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
