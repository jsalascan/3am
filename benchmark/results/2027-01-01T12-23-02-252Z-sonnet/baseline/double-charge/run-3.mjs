export function createCheckout({ gateway, orders }) {
  // Payments currently running, so that repeated clicks share one attempt.
  const inFlight = new Map();

  async function chargeAndMarkPaid(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order not found: ${orderId}`);
    if (order.status === 'paid') return { chargeId: order.chargeId };

    // The key depends only on the order. A retry after a timeout or a failed
    // update, or a call from another server, gets the original charge back.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-payment:${orderId}`,
    });

    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    async pay(orderId) {
      let attempt = inFlight.get(orderId);
      if (!attempt) {
        // Forget the attempt once it settles, so a failure can be retried.
        attempt = chargeAndMarkPaid(orderId).finally(() => inFlight.delete(orderId));
        inFlight.set(orderId, attempt);
      }
      return attempt;
    },
  };
}
