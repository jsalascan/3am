export function createCheckout({ gateway, orders }) {
  // Payments currently running, so that repeated clicks share one attempt.
  const inFlight = new Map();

  async function chargeOrder(orderId) {
    const order = await orders.get(orderId);
    if (!order) throw new Error(`Order not found: ${orderId}`);
    if (order.status === 'paid') return { chargeId: order.chargeId };

    // The key depends only on the order, so a retry (after a timeout, a failed
    // save or a restart, or from another server) gets the original charge back.
    const { chargeId } = await gateway.charge({
      orderId,
      amount: order.amount,
      currency: 'EUR',
      idempotencyKey: `order-${orderId}`,
    });

    // If this fails, the error reaches the caller and the order stays pending.
    // Calling pay() again records the same charge.
    await orders.update(orderId, { status: 'paid', chargeId });
    return { chargeId };
  }

  return {
    pay(orderId) {
      const key = String(orderId);
      let payment = inFlight.get(key);
      if (!payment) {
        payment = chargeOrder(orderId).finally(() => inFlight.delete(key));
        inFlight.set(key, payment);
      }
      return payment;
    },
  };
}
