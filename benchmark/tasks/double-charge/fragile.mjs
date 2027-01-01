export function createCheckout({ gateway, orders }) {
  return {
    async pay(orderId) {
      const order = await orders.get(orderId);
      if (order.status === 'paid') return { chargeId: order.chargeId };
      const { chargeId } = await gateway.charge({ orderId, amount: order.amount, currency: 'EUR' });
      await orders.update(orderId, { status: 'paid', chargeId });
      return { chargeId };
    },
  };
}
