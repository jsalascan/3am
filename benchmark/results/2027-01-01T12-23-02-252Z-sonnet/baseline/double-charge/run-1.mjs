export function createCheckout({ gateway, orders }) {
  // Payments currently running, so that a double click shares one attempt.
  const inFlight = new Map();

  async function charge(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order not found: ${orderId}`);
    if (order.status === 'paid') return { chargeId: order.chargeId };

    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      // Same key on every attempt: a retry after a timeout or a failed save,
      // or a call from another server instance, gets the original charge.
      idempotencyKey: `order-${orderId}`,
    });
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    pay(orderId) {
      const key = String(orderId);
      let attempt = inFlight.get(key);
      if (!attempt) {
        // Forget the attempt once it settles, so a failure can be retried.
        attempt = charge(orderId).finally(() => inFlight.delete(key));
        inFlight.set(key, attempt);
      }
      return attempt;
    },
  };
}
