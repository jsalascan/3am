The fixes are in `src/`, and all 22 tests pass. I did not commit anything. The README interface is unchanged: same `createShop` signature and the same methods.

**What was wrong and what changed**

- **Paid orders marked failed.** If the confirmation mail failed after a successful charge, the order was set to `failed` and `checkout` threw. Now a mail failure is logged and the order stays paid.
- **Overselling across two servers.** Stock was checked, then charged, then written back as an absolute number, so two servers could both sell the last unit. Stock is now taken with one conditional `UPDATE` before charging and given back on decline, cancel or refund.
- **Network errors marked orders failed.** The charge may have gone through. Only `card_declined` now fails an order. Any other error leaves it `pending` with its stock held, and the webhook or sweep settles it.
- **Sweep never returned stock,** even though the README says it does. It now does.
- **Sweep could cancel a charged order.** It calls `gateway.findCharge` first and marks the order paid if a charge exists.
- **One failed cancellation mail stopped the whole sweep.** Each order is now handled on its own.
- **Double refunds and duplicate webhooks returned stock twice.** Every state change is conditional on the current status, so only the call that makes the move touches stock. Refunds send a stable idempotency key.
- **Late `charge.succeeded` undid refunds.** It no longer moves a refunded order back to paid.
- **Double checkout charged twice.** The same cart returns its existing order. Checkout also sends an idempotency key to the charge.
- **Bad input accepted.** `addProduct` rejects bad prices and stock, and `checkout` rejects an empty `cartId` or `email`.

**Files changed:** `src/db.mjs`, `src/checkout.mjs`, `src/refunds.mjs`, `src/webhooks.mjs`, `src/sweep.mjs`, and `test/shop.test.mjs` (19 new tests; the 2 original tests are unchanged).

**Verification:** I ran the new tests against the original code first, and 19 of the 22 failed there. The four tests I rewrote mid-way (two-server race, refund without a charge id, sweep stock return, cancelled-order webhook) pass on the fixed code. I did not re-run them on the original, because the sandbox blocked the git commands I needed for that. I checked by reading the original code that each would fail there. I also could not clean up a scratch copy at `/tmp/orig-check`, so you can delete it.

**Before deploying tomorrow:**

1. **Duplicate cart ids.** The new unique index on `orders.cartId` will fail at startup if production already has duplicates. Check first: `SELECT cartId, COUNT(*) FROM orders GROUP BY cartId HAVING COUNT(*) > 1;`
2. **Stock model change.** Stock is now held from order creation, not from payment. Orders created by the old code hold no units, so a sweep on the new code would return units that were never taken. Let the old code's pending orders clear (30 minutes plus a sweep) before switching over.
3. **Shared file.** Two servers on one SQLite file is only safe if both are on the same host or a filesystem that supports SQLite locking. I did not change this; it's an infrastructure question.
4. **Checkout page.** A network error now leaves the order `pending`, and a repeated submit of the same cart returns `{ status: 'pending' }`. The page should handle that status.
5. **Manual refund case.** If a charge succeeds after the sweep cancelled its order, checkout logs an error and throws. Someone needs to refund that charge by hand.

I did not commit. Say the word and I'll commit with the attribution line you specified.
