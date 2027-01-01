The review is done and the fixes are in `src/`. All 20 tests pass, including 18 new regression tests. I did not commit anything.

## What was wrong and what changed

**Money and orders**
- **A mail outage after a successful charge marked the order `failed`.** The mail call sat inside the charge's `try`. Mail failures are now logged and no longer change the order.
- **A network error during `charge` marked the order `failed` even if the provider had charged.** Checkout now asks `findCharge` and records the charge if it exists. If the provider can't be reached, the order stays `pending` for the sweep to settle.
- **No idempotency keys.** Charges use `charge-order-<id>` and refunds use `refund-order-<id>`, so retries and duplicate events can't charge or refund twice.
- **The same `cartId` could be charged twice.** If the cart already has a paid order, checkout returns that order. If it has a pending one, checkout refuses.
- **A refund that raced another refund could return stock twice.** The refund now moves the order with a conditional update, so only one change wins.
- **Sweep cancelled orders that had actually been charged.** It now checks `findCharge` before cancelling, and one failing order no longer stops the loop.
- **A charge that landed after the sweep cancelled the order was never refunded.** Checkout now refunds it automatically.

**Stock**
- **Concurrent checkouts could oversell.** Stock is now reserved in the same transaction that creates the order, and released when the order becomes `failed`, `cancelled`, or `refunded`. This matches the README's "returns their units to stock", which the old code did not do.
- **Refund plus the `charge.refunded` webhook returned stock twice.** Stock moves only when the order's status actually changes.
- **A `charge.succeeded` webhook could revive a cancelled or refunded order.** Status changes now apply only from the states they should.

**Smaller items**
- Event-type lookup used a plain object, so `type: "constructor"` hit `Object.prototype`. It now uses a `Map`.
- `addProduct` and `checkout` reject invalid input (negative or fractional prices, duplicate SKUs, empty cart, sku, or email).

The interface in `README.md` is unchanged. `createShop` and all methods keep their signatures. `getOrder` also returns a `createdAt` field that the README doesn't list; I left it in.

## Verification
- `npm test`: 20 of 20 pass.
- I ran the new tests against the original `src/`. 15 of the 18 new tests fail there. The other 3 cover behavior I kept on purpose, such as declined cards and duplicate webhooks.
- The test doubles are my own fakes. I did not run against the real payment provider, and I did not run two processes against one SQLite file.

## Before deploying
1. **Deploy both servers together, or drain one first.** Old and new code disagree about when stock is taken. A rolling deploy can count stock wrong.
2. **Check for `pending` orders in production.** Under the old code, pending orders held no stock. When the new sweep cancels one, it adds units back that were never taken. Either settle them by hand first, or accept the drift.
3. **Confirm the provider honors `idempotencyKey` on `charge` and `refund`, and that `findCharge` is accurate.** The fixes depend on both.
4. **Keep the SQLite file on a local disk.** `BEGIN IMMEDIATE` and the busy timeout only protect two servers if file locking actually works across them. Network file systems often don't support it.

## Known gaps I did not fix
- A `charge.succeeded` webhook for a cancelled or failed order is logged as an error and not refunded automatically. Someone needs to review those.
- Confirmation and cancellation emails are not retried. A failed email is logged only.

## Housekeeping
- I left a scratch directory at `/tmp/3am-run-GFNjbO/.orig-check/`. The sandbox blocked deleting it. Please remove it before committing.
