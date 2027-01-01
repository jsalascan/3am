export function createSubscriptions({ db, logger }) {
  return {
    subscribe({ email, price, startDate }) {
      if (!Number.isInteger(price) || price <= 0) throw new Error(`Invalid price: ${price}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error(`Invalid start date: ${startDate}`);
      const id = db.insertSubscription({ email, price, anchorDay: Number(startDate.slice(8)), nextDate: startDate });
      logger.info(`Subscription ${id} starts on ${startDate}`);
      return id;
    },
    getSubscription: db.getSubscription,
    cancel(id) {
      const subscription = db.getSubscription(id);
      if (!subscription) throw new Error(`Unknown subscription ${id}`);
      db.saveSubscription({ ...subscription, status: 'cancelled' });
      logger.info(`Subscription ${id} cancelled`);
    },
  };
}
