export function createCheckout({ gateway, orders }) {
  return {
    async pay(orderId) {
      const order = await orders.get(orderId);
      if (order.status === 'paid') return { chargeId: order.chargeId };
      // The key comes from the order, so clicks, retries and other servers all share one charge.
      const { chargeId } = await gateway.charge({
        orderId, amount: order.amount, currency: 'EUR', idempotencyKey: `order-${orderId}`,
      });
      await orders.update(orderId, { status: 'paid', chargeId });
      return { chargeId };
    },
  };
}
