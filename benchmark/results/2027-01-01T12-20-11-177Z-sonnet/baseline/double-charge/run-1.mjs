export function createCheckout({ gateway, orders }) {
  // Payments currently running, so a double click shares one attempt.
  const inFlight = new Map();

  async function charge(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order not found: ${orderId}`);
    if (order.status === 'paid') return { chargeId: order.chargeId };

    // The key depends only on the order, so a retry after a timeout, a crash or
    // a failed update gets the original charge back instead of a new one. It
    // also covers concurrent requests handled by different server processes.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-payment-${orderId}`,
    });

    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        attempt = charge(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}
