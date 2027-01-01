The fixes are in `src/`, and the interface in `README.md` is unchanged. All 15 tests pass (`npm test`). I did not commit anything.

**What was wrong and what I changed**

- **Overselling across the two servers.** Stock was read, then written back as `stock - qty`, and only after the charge. Stock is now reserved in the same transaction that creates the order, using a conditional `UPDATE ... WHERE stock >= qty`. Transactions use `BEGIN IMMEDIATE` so the two servers can't interleave.
- **Units returned twice on refund.** `refund()` returned the units, and then the `charge.refunded` webhook returned them again. Every status change now goes through a conditional transition, and only the caller that actually makes the change touches stock. Duplicate and out-of-order webhooks are harmless.
- **Paid customers shown as failed.** A confirmation mail that threw after a successful charge sent the order to `failed` and returned an error to the customer. A mail failure is now only logged.
- **Sweep cancelling paid orders.** It now asks the provider with `findCharge` first and marks the order paid if a charge exists. Cancelling returns the units, as the README says. A mail failure no longer stops the sweep.
- **Refunds.** Provider calls carry idempotency keys (`order-<id>`, `refund-<id>`), so retries and double clicks are safe.
- **Declines and network errors.** A `card_declined` marks the order `failed` and releases the stock. Any other error leaves the order `pending` for the sweep to reconcile, because the charge may have gone through. Success events for cancelled orders trigger a refund.

I added tests for each of these. The oversell test is the one I could not confirm fails on the original code. I reasoned that it does, but did not run it.

**Before tomorrow**

- **Stock semantics changed.** Stock now drops when an order is created, not when it is paid. Pending orders hold units for up to 30 minutes.
- **Orders already pending under the old code.** They never held stock, so the new sweep will add their units back. Drain or check those orders before deploying, or the stock counts will be inflated.
- **Stock already returned twice.** Refunds made before this fix, where the webhook also returned the units, may have inflated stock. Reconcile those counts.
- **Webhook signatures are not verified.** `handleWebhook` trusts any payload it receives. I found nothing in `docs/provider.md` about signing, so I did not add verification. Check the provider's documentation before going live.
- **Not tested here:** the real provider and mail server. The two-server test is two connections to one SQLite file in one process.

I also could not remove the scratch directory `/tmp/orig-check` because the sandbox blocked it. It is outside the repo and harmless.
