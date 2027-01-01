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
      if (!db.getSubscription(id)) throw new Error(`Unknown subscription ${id}`);
      db.cancel(id);
      logger.info(`Subscription ${id} cancelled`);
    },
  };
}
