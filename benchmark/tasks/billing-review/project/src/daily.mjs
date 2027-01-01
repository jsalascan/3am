import { addMonth, toDate } from './dates.mjs';

export function createDaily({ db, gateway, logger, now }) {
  async function chargeOne(subscription) {
    const { chargeId } = await gateway.charge({ subscriptionId: subscription.id, amount: subscription.price });
    const invoiceId = db.insertInvoice({
      subscriptionId: subscription.id,
      period: subscription.nextDate,
      amount: subscription.price,
      chargeId,
    });
    db.enqueue('invoice-email', { to: subscription.email, invoiceId });
    subscription.nextDate = addMonth(subscription.nextDate);
    db.saveSubscription(subscription);
  }

  return async function runDaily() {
    const due = db.dueOn(toDate(now()));
    logger.info(`Billing: ${due.length} subscriptions due`);
    try {
      for (const subscription of due) await chargeOne(subscription);
    } catch (error) {
      logger.error('Billing failed', error);
      throw error;
    }
    logger.info('Billing finished');
  };
}
