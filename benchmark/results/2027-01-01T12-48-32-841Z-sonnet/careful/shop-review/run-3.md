I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 20 tests pass: the 2 you had and 18 new ones in `test/regressions.test.mjs`. All 18 new ones fail against the original code. Nothing is committed.

**What was wrong**
- **Overselling:** two buyers, or two servers, could both buy the last unit. Stock is now reserved in one locked transaction before charging.
- **Double charges:** a double click created two orders and charged twice. A `cartId` now gets one order, and charges and refunds send idempotency keys.
- **Paid orders marked `failed`:** a mail outage or lost connection after charging did this. Only a declined card now fails an order.
- **Wrong stock after refunds:** the refund webhook, or two clicks on Refund, returned units twice.
- **Webhooks out of order:** a late `charge.succeeded` could turn a refunded order back into `paid`.
- **Sweep:** it cancelled orders without checking for a charge and never returned stock. One mail error also stopped the whole run.
- **Customer data in logs:** raw error objects went to the shared log platform. Only error codes are logged now.
- **Bad input:** blank `cartId` or `email`, and negative or fractional prices and stock, are now rejected.

**Check before tomorrow**
1. **How the two servers share the SQLite file.** If it's over a network drive (NFS, SMB), SQLite's locking can't be relied on, so the stock and double-charge protection may fail. No change in `src/` fixes that.
2. **`checkout` can now return `status: 'pending'`** when the payment result is unknown. The web page should show "processing", not "paid" or "declined", and keep the same `cartId`.
3. **If a database from the old code already exists:**
   - Old `pending` orders never had stock taken out, so cancelling them would add units that don't exist.
   - Old `failed` orders may actually have been charged.
   
   Check both against the payment provider before deploying.
4. **Webhook signatures** must be verified before events reach `handleWebhook`. That code isn't in this repo.

**Choices you might change**
- If a charge arrives after its order was cancelled, it's refunded automatically, since the units are back on sale and the customer was told it was cancelled.
- A failed confirmation or cancellation email is logged but not retried. Retrying would need a queue of unsent mail.

To run the comparison, I copied the original sources into `/tmp/shop-orig-NnJLdn/`. You can delete that folder.
