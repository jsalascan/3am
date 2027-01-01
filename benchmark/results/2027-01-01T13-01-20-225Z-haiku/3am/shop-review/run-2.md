All 15 tests pass, including the 11 that failed before the fix. Nothing is committed; the changes are in the working tree.

## /3am results

```
PAGED   checkout.mjs:79  double click or retry charges the card twice
PAGED   checkout.mjs:76  two buyers both take the last units (oversell)
PAGED   checkout.mjs:85  mail fails after a successful charge, order marked failed
PAGED   checkout.mjs:82  network error after the charge, order marked failed
PAGED   checkout.mjs:84  charge reply without chargeId, order marked paid anyway
PAGED   refunds.mjs:102  double refund returns the units twice
PAGED   webhooks.mjs:6   duplicate charge.refunded returns the units twice
PAGED   sweep.mjs:29     one failing mail stops the whole sweep
PAGED   webhooks.mjs:3   late charge.succeeded on a swept order, paid with no units
PAGED   webhooks.mjs:3   charge.succeeded without chargeId accepted
```

The crash-then-retry case is also in the suite. It shares the double-click fix.

**Still open (UNTESTED):** a `charge.refunded` that arrives before its `charge.succeeded` still ends with the order `paid`. The fake provider does not model event order, so I did not reproduce it.

## What changed

- **`src/db.mjs`:** every multi-step change runs in one `BEGIN IMMEDIATE` transaction. The order is created and its units are taken in the same step. `orders.cartId` has a unique index.
- **`src/settle.mjs` (new):** the single place where a charge makes an order paid, used by checkout, webhooks and the sweep. If the units are gone, the charge is refunded.
- **`src/checkout.mjs`:** the cart id is the business key, so a double click or retry gets the same order back. The charge uses the key `order-<id>`. Only `network_error` is retried, up to 3 times. A declined card fails the order. Any other failure leaves it pending for the sweep to check.
- **`src/refunds.mjs`:** the refund carries an idempotency key. Units are returned only on the one transition from `paid` to `refunded`.
- **`src/webhooks.mjs`:** every handler checks the current status before changing anything, so duplicates are harmless. Malformed events throw.
- **`src/sweep.mjs`:** asks the provider with `findCharge` before cancelling. Mails first, then cancels, so a failed mail leaves the order pending. One order failing does not stop the rest, and the sweep throws at the end if any failed.

`README.md` and the public methods in `index.mjs` are unchanged.

## Before you deploy

1. **Drain pending orders first.** Old code never took stock for pending orders. The new sweep returns units for them and marks them paid without taking any. Check `SELECT count(*) FROM orders WHERE status='pending'` and clear them before the switch.
2. **Check for duplicate carts.** The unique index on `cartId` will stop startup if duplicates exist. Check with `SELECT cartId FROM orders GROUP BY cartId HAVING count(*)>1`.
3. **Stock now drops while an order is pending.** `stock()` shows the held units as taken, which matches the README.
4. **Cron exit code.** `sweep` now exits with an error when any order fails, so the scheduler should alert on that.

## Still could wake someone

- Out-of-order webhooks (above).
- A payment that lands in the gap between the sweep's mail and its cancel gets a cancellation mail.
- If the confirmation mail fails after payment, it is logged with the order id but not resent.
- SQLite on a network filesystem is unsafe for two servers. I have not checked how the file is shared.

I left out queues, circuit breakers and new config on purpose.
