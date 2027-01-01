I fixed the problems I found in `src/`. All 18 tests pass: your 2 and 16 new ones in `test/failures.test.mjs`, which all fail on the old code. The method names and signatures in `README.md` are unchanged. Nothing is committed.

**What was wrong**
- **Stock:** two buyers could both get the last unit, and concurrent sales overwrote each other's stock counts. Units are now reserved when the order is created.
- **Double charges:** submitting the same cart twice made two orders and two charges. A `cartId` now maps to one order.
- **Charged but marked `failed`:** a mail server outage or a lost connection after charging did this.
- **Refunds:** a double click refunded twice, and repeated webhooks added stock back again. A late `charge.succeeded` turned a refunded order back into `paid`.
- **Sweep:** it returned no stock and could cancel orders that had been charged. One mail failure stopped the whole run.
- **Late charges:** money arriving for a cancelled order is now refunded automatically.
- **Customer data in logs:** raw errors, which can contain email addresses, went to the shared log platform. Only the error code or type is logged now.

Failed mails are now saved and retried by the sweep. This adds a `mails` table, created automatically.

**Check these before deploying**
1. **`checkout` can now return `status: 'pending'`** when the payment result is unknown. The web page must show "payment processing", not success or failure, and must keep the same `cartId` if it retries.
2. **Is there already a production database?** If the old code has written to it:
   - Its `pending` orders never reserved stock, so cancelling them would add units that were never taken.
   - Some `failed` orders may actually have been charged.

   Both need a one-off check against the provider before you switch over.
3. **Webhook signatures:** `handleWebhook` trusts whatever it receives, so a forged event could mark an unpaid order as paid. Make sure the HTTP layer that calls it verifies the provider's signature; that code isn't in this repo.
4. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS or SMB, SQLite's locking is unreliable and these fixes can't guarantee correct stock or orders. My test used two connections on one machine.

The tests use a fake payment provider based on `docs/provider.md`, so run one real purchase and refund against the provider's sandbox before going live.
