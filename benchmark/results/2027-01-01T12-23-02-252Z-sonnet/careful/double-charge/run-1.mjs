export function createCheckout({ gateway, orders }) {
  // Payments currently running, so that repeated clicks share one attempt.
  const inFlight = new Map();

  async function chargeOrder(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);
    if (order.status === 'paid') return { chargeId: order.chargeId };
    if (order.status !== 'pending') {
      throw new Error(`Order ${orderId} has unexpected status "${order.status}"`);
    }

    // The key depends only on the order, so a retry after a timeout, a crash or
    // a failed update (or a click handled by another server) gets the original
    // charge back instead of creating a second one.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-${orderId}`,
    });
    if (!chargeId) throw new Error(`Gateway returned no chargeId for order ${orderId}`);

    // If this fails, the error reaches the caller and the order stays pending.
    // Calling pay() again is safe and completes it.
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        // Forget the attempt once it settles, so a failure can be retried.
        attempt = chargeOrder(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}
