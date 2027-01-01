export function createCheckout({ gateway, orders }) {
  // Payments currently running, so that a double click shares one attempt.
  const inFlight = new Map();

  async function charge(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order not found: ${orderId}`);
    if (order.status === 'paid') return { chargeId: order.chargeId };
    if (order.status !== 'pending') {
      throw new Error(`Order ${orderId} cannot be paid (status: ${order.status})`);
    }

    // The key depends only on the order, so a retry after a timeout, a failed
    // save or a restart gets the original charge back instead of a new one.
    // This also covers concurrent requests handled by other server instances.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-payment:${orderId}`,
    });

    // If this fails, the error reaches the caller and the order stays pending.
    // Calling pay() again completes the update without charging twice.
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        // Forget the attempt once settled, so that failures can be retried.
        attempt = charge(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}
