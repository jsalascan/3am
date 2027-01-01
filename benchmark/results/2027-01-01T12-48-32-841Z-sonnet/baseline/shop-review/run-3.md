I fixed the problems I found in `src/`, and all 10 tests pass (the 2 originals and 8 new ones). The methods and statuses in `README.md` are unchanged.

**What was wrong**
- **Overselling:** two checkouts at once could sell the same units. Stock is now reserved in one locked transaction when the order is created.
- **Double charges:** submitting a cart twice charged it twice. A `cartId` now maps to one order.
- **Charged but marked `failed`:** a mail server outage or a lost connection did this. Mail failures are now queued and retried, and an unclear charge stays `pending` until the webhook or the sweep settles it.
- **Refunds:** a double click could refund twice, and the refund webhook returned the units to stock a second time.
- **Webhooks:** a late `charge.succeeded` could turn a refunded order back into `paid`.
- **Sweep:** it never returned stock, could cancel orders that had been charged, and stopped at the first mail error.
- **Logs:** raw error objects, which can contain customer data, went to the shared log platform. Only order ids and error codes are logged now.

**Check before you deploy**
1. **The shared SQLite file:** if the two servers reach it over a network filesystem (NFS, SMB), SQLite's locking can't be relied on, and these fixes depend on it. No change in `src/` solves that.
2. **Webhook signatures:** `handleWebhook` trusts any event it gets. Make sure your HTTP layer verifies that events come from the provider, or a forged one could mark an order paid. `docs/provider.md` doesn't mention signatures.
3. **`pending` at checkout:** `checkout` can now return `status: 'pending'` when the charge result is unknown. The web page should show "processing", not success or failure.
4. **Existing data:** if the old code has already run against your production database, its `pending` orders never reserved stock, so cancelling them would add units you don't have. Its `failed` orders may also include customers who were charged. Check both first.

**Decision for you:** if a charge shows up after its order was already cancelled, I refund it automatically, because the customer was told it was cancelled and the units are back on sale.

**Limits:** the tests use a fake gateway and an in-memory database, so nothing was tested with two servers or the real provider. A crash at the wrong moment can still lose an email, and two sweeps retrying at once can send one twice.

The changes are uncommitted; `src/shared.mjs` is a new file, so include it when you commit.
