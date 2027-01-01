I fixed the problems in `src/`. All 16 tests pass (the 2 originals plus 14 new ones). The interface in `README.md` is unchanged. I haven't committed anything.

**Before you deploy, check these:**

1. **Pending orders from the old code.** The old code never reserved stock for pending orders, but the new sweep returns it when it cancels one. Any order still pending at deploy time would add units to stock that were never taken. Drain or cancel the pending orders before you switch over.
2. **Shared SQLite over a network filesystem.** Locking is unreliable over NFS or SMB, and the fix depends on it. If the two servers reach the file over a network share, move it to a shared database, or confirm the setup is safe. I haven't verified your setup.
3. **Outside `src/`.** Webhook signature verification and the HTTP layer are not in this repo. `handleWebhook` must only receive verified events, and it should return an error status when it throws so the provider redelivers.

**What was wrong and what I changed:**

- **Overselling.** Checkout read stock, awaited the charge, then wrote back a stale value. Stock is now reserved atomically when the order is created, inside a transaction. The transaction takes the write lock up front, so the two servers serialize their writes. Two concurrent checkouts can't both take the last unit.
- **Paid orders marked failed.** A failing confirmation email used to turn a paid order into `failed`. Email failures are now logged and the order stays paid.
- **Network errors.** A `network_error` during charge now asks the provider with `findCharge` whether the charge went through. If it did, the order is paid. If the lookup itself fails, the order stays pending for the sweep. Charges and refunds now send `idempotencyKey`s.
- **Double stock returns.** A refund through the API and the `charge.refunded` webhook both returned the units. Every status change is now a compare-and-set, so units come back exactly once. A late `charge.succeeded` can no longer revive a refunded order, and a charge that lands after cancellation is refunded.
- **Sweep.** It could run twice across the two servers and email twice, and one failed email stopped the whole run. It now checks the provider before cancelling, so it won't cancel an order that was actually paid. It cancels each order only once and keeps going past mail errors.
- **Smaller fixes.** Async webhook handlers are now awaited, so their errors surface. Event types are looked up in a `Map`, so names like `constructor` can't match. A repeated checkout with the same `cartId` returns the existing paid order instead of charging again. Product price and stock are validated on insert.

**Decisions to confirm:**

- A cart with a pending order gets "already has an order in progress" until the sweep resolves it, up to 30 minutes.
- I didn't enable WAL mode, because it doesn't work over network filesystems.
- Mail that fails to send is not retried and not queued, so a customer can miss a confirmation.

**Verification:** Beyond the unit tests, I ran 2 processes against one SQLite file. Stock went from 50 to 0, and there were exactly 50 paid orders. The two runs were sequential, not simultaneous, so true cross-process contention is not fully tested.
