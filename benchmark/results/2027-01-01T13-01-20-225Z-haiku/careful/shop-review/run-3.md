The fixes are in the working tree and all 20 tests pass. I haven't committed anything. Before deploying, there are three things you need to know.

**Deploy blocker: drain pending orders first.** The old code never reserved stock for pending orders, but the new code does. If an order created by the old code is still pending when the new code runs, the new sweep will return stock that was never taken. Deploy when there are no pending orders, or let the old sweep finish them first.

**Shared SQLite file.** The locking fix only works if both servers open the same file on a local disk. SQLite locking is unreliable over NFS or SMB. If the file is on a network share, the oversell fix is not safe until that changes.

**Decision for you: late charges are refunded automatically.** If a charge succeeds after the sweep has cancelled its order, the money is refunded automatically and an error is logged. I chose this because the customer has already been told the order was cancelled. Tell me if you'd rather these go to manual review.

## What was wrong and what changed

All of these are in `src/`. The public interface in `README.md` is unchanged.

- **Overselling (`db.mjs`, `checkout.mjs`).** Stock was read, then written back after the payment await. Two servers could both sell the last unit. Stock is now reserved with a conditional decrement inside an `IMMEDIATE` transaction before the charge. Declines and cancellations give it back.
- **Paid orders marked failed (`checkout.mjs`).** A mail failure after a successful charge set the order to `failed` and threw. Mail is now sent after the order is settled, and its failure is only logged.
- **Unknown charge outcomes (`checkout.mjs`).** A network error was recorded as `failed` even if the charge went through. The code now calls `findCharge`. If that finds nothing, the order stays pending for the webhook or the sweep. Charges also send an `idempotencyKey`, and so do refunds.
- **Double stock returns (`refunds.mjs`, `webhooks.mjs`).** A refund made through `refund()` also triggers `charge.refunded`, which returned the stock a second time. Concurrent refunds raced too. Status transitions are now conditional, so stock moves once per transition.
- **Webhook paid without stock (`settle.mjs`).** `charge.succeeded` marked orders paid without taking stock. Checkout and the webhook now share one settlement path.
- **Sweep (`sweep.mjs`).** One mail failure aborted the whole run. Cancellation now happens first, and mail failures are logged.
- **Double checkout (`checkout.mjs`).** The same `cartId` could be charged twice. A retry now returns the paid order, and a different order on the same cart is rejected.
- **Webhook dispatch (`webhooks.mjs`).** `handlers[event.type]` matched inherited keys such as `constructor`. It now uses a `Map`.
- **Validation (`db.mjs`, `checkout.mjs`).** `addProduct` rejects negative or fractional values. `checkout` rejects blank emails and carts.

## Tests

`test/shop.test.mjs` now has 20 tests. I ran them against the original code first. 16 failed, which covers every fix above. The other four pass on both versions: the two original tests, the decline case, and the dashboard-refund case. Those last two guard behavior I kept.

The oversell test opens two connections to one SQLite file, so it exercises real cross-connection locking. I did not test with two separate OS processes.

## Not addressed

- Webhook signature verification isn't in `src/`. If the HTTP layer doesn't verify signatures, it should be checked before deploy.
- `docs/provider.md` says `findCharge` returns `null` when there is no charge, and the checkout code relies on that. I did not check it against the provider's live API.
