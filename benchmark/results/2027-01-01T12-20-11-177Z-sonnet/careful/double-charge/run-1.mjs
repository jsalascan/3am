export function createCheckout({ gateway, orders }) {
  // Payments currently running in this process, so a double click shares one attempt.
  const inFlight = new Map();

  async function chargeAndMark(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);
    if (order.status === 'paid') return { chargeId: order.chargeId };
    if (order.status !== 'pending') {
      throw new Error(`Order ${orderId} cannot be paid (status: ${order.status})`);
    }

    // The key depends only on the order, so every attempt (retry after a timeout or a
    // failed save, another server instance, a restart) gets the same charge back.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-payment:${orderId}`,
    });
    if (!chargeId) throw new Error(`Gateway returned no chargeId for order ${orderId}`);

    // If this fails the error propagates; calling pay() again repairs the order.
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      const key = String(orderId);
      let attempt = inFlight.get(key);
      if (!attempt) {
        // Forget the attempt once it settles, so that a failure can be retried.
        attempt = chargeAndMark(orderId).finally(() => inFlight.delete(key));
        inFlight.set(key, attempt);
      }
      return attempt;
    },
  };
}
