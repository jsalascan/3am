I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 9 tests pass: your 2 and 7 new ones in `test/failures.test.mjs`. With two processes sharing one database file, 400 checkout attempts on 250 units sold exactly 250. Nothing is committed yet.

**What was wrong**
- **Overselling:** simultaneous checkouts could sell the same units. Units are now reserved atomically before the charge.
- **Double charges:** submitting a cart twice created and charged two orders. It now returns the same order, and charges and refunds send idempotency keys.
- **Charged but marked `failed`:** a dropped connection or a mail server outage did this. Only a declined card now fails an order.
- **Paid orders cancelled:** the sweep never asked the provider whether the customer had been charged. It does now.
- **Wrong stock after refunds:** the Refund button plus its webhook returned the units twice.
- **Late or repeated webhooks:** they could turn a refunded order back into `paid`.
- **Sweep stopping:** one failed email stopped the whole run. Failed emails are now queued and retried.
- **Customer data in shared logs:** whole error objects were logged. Only error codes are now.

**Check before tomorrow**
1. **How the two servers share the SQLite file.** If it's over a network filesystem (NFS, SMB), SQLite's locking can't be relied on, and these fixes depend on it. My two-process test ran on one machine only.
2. **Webhook signatures.** `handleWebhook` trusts any event it's given, so the code that receives the HTTP request must verify it comes from the provider. That code isn't in this repo.
3. **`pending` at checkout.** If the outcome of a charge is unknown, `checkout` now returns `status: 'pending'`. The web page must not show that as a failure or start a new cart, or the customer could pay twice.
4. **Existing data.** If there's already a database written by the old code, its `pending` orders never reserved stock. Cancelling them would add units you don't have, so reconcile them first.

**A choice you might change:** if a charge turns up after its order was cancelled, the code refunds it automatically and marks the order `refunded`.

The payment provider and mail server were faked in all tests, so run one real purchase and refund in the provider's test mode before deploying.
