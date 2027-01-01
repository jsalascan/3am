I fixed the problems I found in `src/`, and the `README.md` interface is unchanged. All 9 tests pass: your 2, plus 7 new ones in `test/failures.test.mjs`. Nothing is committed.

**What was wrong**
- **Overselling:** stock was read before the charge and written after it, so concurrent orders could sell the same unit. Units are now reserved when the order is created.
- **Double charges:** submitting a cart twice made two orders. A `cartId` now maps to one order, and charges and refunds use idempotency keys.
- **Paid orders marked `failed`:** a mail outage or a lost gateway response did this. Mail errors are now only logged, and an unclear charge result leaves the order `pending`.
- **Sweep:** it cancelled orders without checking whether they had been charged. One mail error also stopped the whole run.
- **Webhooks and refunds:** repeats could restock twice, and a late `charge.succeeded` could turn a refunded order back into `paid`.
- **Customer data in logs:** raw error objects went to the shared log platform. Only error codes are logged now.

**Behaviour to know about**
- `checkout` can now return `status: 'pending'`. Check that the web page handles it and keeps the same `cartId` on retry.
- If a charge turns up for a cancelled or failed order, it is **refunded automatically**.
- Reusing a `cartId` with a different product, quantity or email is rejected.
- A confirmation or cancellation email that fails to send is not retried.

**Check before deploying**
1. **Where the SQLite file lives.** If the two servers reach it over a network filesystem such as NFS or SMB, SQLite's locking may not work, and these fixes depend on it. The tests ran in one process with an in-memory database, so two servers were not tested.
2. **Webhook signatures.** `handleWebhook` trusts whatever it receives, so the code calling it must verify that events come from the payment provider.
3. **Existing data.** If the old code has already run against this database:
   - Its `pending` orders never reserved stock, so cancelling or refunding them would add units that were never taken.
   - Its `failed` orders may include ones that were actually charged.

   Reconcile both before switching over. A fresh database has neither problem.
