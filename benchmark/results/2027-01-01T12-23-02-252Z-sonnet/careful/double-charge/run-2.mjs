export function createCheckout({ gateway, orders }) {
  // Payments currently running in this process, so a double click shares one attempt.
  const inFlight = new Map();

  async function charge(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);
    if (order.status === 'paid') return { chargeId: order.chargeId };
    if (order.status !== 'pending') {
      throw new Error(`Order ${orderId} cannot be paid: status is "${order.status}"`);
    }

    // The key depends only on the order, so every attempt (retry after a timeout or
    // a failed save, another server instance, a restart) gets the same charge back.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-payment:${orderId}`,
    });
    if (!chargeId) throw new Error(`No chargeId returned for order ${orderId}`);

    // If this fails, the error reaches the caller and the order stays pending.
    // Paying again recovers the original charge and retries the save.
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        // Registered before any await resolves; removed on success or failure.
        attempt = charge(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}
