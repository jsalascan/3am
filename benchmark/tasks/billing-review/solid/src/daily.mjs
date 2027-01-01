import { addMonth, toDate } from './dates.mjs';

export function createDaily({ db, gateway, logger, now }) {
  async function chargeOne({ id }, today) {
    const { status: state, nextDate: period, price, email, anchorDay } = db.getSubscription(id);
    // It may have been cancelled or charged since the list was read.
    if (state !== 'active' || period > today) return;

    const { chargeId, status } = await gateway.charge({ subscriptionId: id, amount: price, idempotencyKey: `sub-${id}-${period}` });
    if (status === 'declined') {
      db.markPastDue(id, period);
      logger.warn(`Subscription ${id}: card declined for ${period}`);
      return;
    }
    if (status !== 'succeeded' || !chargeId) throw new Error(`unexpected answer, status ${status}`);

    db.transaction(() => {
      if (!db.advance(id, period, addMonth(period, anchorDay))) return;
      const invoiceId = db.insertInvoice({ subscriptionId: id, period, amount: price, chargeId });
      db.enqueue('invoice-email', { to: email, invoiceId });
    });
  }

  return async function runDaily() {
    const today = toDate(now());
    // Also the overdue ones: the cron may have missed a day.
    const due = db.dueBy(today);
    let failed = 0;
    for (const subscription of due) {
      try { await chargeOne(subscription, today); }
      catch (error) {
        failed++;
        logger.error(`Subscription ${subscription.id} was not charged: ${error.code ?? ''} ${error.message}`);
      }
    }
    logger.info(`Billing finished: ${due.length} due, ${failed} failed`);
  };
}
