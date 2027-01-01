I fixed the problems in `src/`. All 10 tests pass (your 2 and 8 new ones in `test/failures.test.mjs`) against a fake payment provider and mailer. Nothing is committed, and the method names and signatures in the README are unchanged.

**What was wrong**
- **Overselling:** two checkouts could both buy the last unit. Stock is now reserved atomically before charging.
- **Double charges:** a double click created two orders. Each `cartId` now gets one order, and charges and refunds send idempotency keys.
- **Paid orders marked failed:** a mail outage or lost connection after charging did this. Unsent emails are now queued and retried.
- **Sweep:** it cancelled orders without checking for a charge, and one mail error stopped the whole run.
- **Webhooks and refunds:** repeated events returned stock twice, and a late event could turn a refunded order back into paid. A charge arriving for a cancelled order is now refunded automatically.
- **Customer data in logs:** raw error objects went to the shared log platform. Only error codes are logged now.

**Before you deploy**
1. **Check the web page.** `checkout` can now return `pending` when the charge result is unknown, and a repeated `cartId` can return `cancelled` or `refunded`. The page must not show these as paid.
2. **Stop both old servers before starting the new code.** The database upgrades itself on first start, but old and new code must not run together. Back up the file first.
3. **Reconcile old orders, if the old code has already taken real ones.** Compare these with the payment provider's records, because some customers may have been charged:
   ```sql
   SELECT id, status, chargeId, amount FROM orders WHERE status IN ('failed', 'cancelled');
   ```
   - A `failed` order with a `chargeId` was charged, typically because the email failed.
   - The upgrade doesn't correct these orders or their stock. A redelivered success event for one would refund it.
   - Recount stock too, since the old code could miscount it.

**Check outside this code**
- **Webhook signatures:** `handleWebhook` trusts what it receives, so whatever calls it must verify that the event came from the provider.
- **Shared SQLite file:** if the two servers reach it over a network filesystem (NFS, SMB), file locking may not work, and the oversell and duplicate-order protection depends on it. The test only covers two connections on one machine.
