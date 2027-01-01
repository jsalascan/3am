I fixed the problems in `src/` and kept the interface from `README.md` unchanged. All 14 tests pass (the 2 originals plus 12 new ones). I did not commit anything. The changes are in the working tree.

## What was wrong and what I changed

1. **Overselling.** Checkout read the stock count, charged the card, then wrote back `stock - qty` from the stale read. Two checkouts for the last unit could both succeed. Checkout now reserves stock and creates the pending order in one `BEGIN IMMEDIATE` transaction, using a conditional `UPDATE ... WHERE stock >= qty`. That transaction takes SQLite's write lock, so it also holds across the two servers.
2. **Stock was never returned by sweep.** The README says sweep returns units, but the code didn't. Sweep now does, in the same transaction that cancels the order.
3. **Paid orders marked `failed` if the confirmation email failed.** The customer was charged and stock was decremented, but the order said `failed`. Mail failures are now logged and don't affect the order.
4. **No idempotency keys.** Charge and refund now send `charge-<orderId>` and `refund-<orderId>`, so retries and double clicks can't charge or refund twice.
5. **Stock returned twice on refund.** The Refund button and the `charge.refunded` webhook both added units back. Status changes are now conditional, so whichever runs first does the stock return and the other is a no-op.
6. **Webhooks ignored current state.** A duplicate or late event could revive a cancelled order or move stock again. Each handler now checks the current status first.
7. **Sweep stopped on the first email error** and cancelled orders before checking they were still pending. Each order is now handled on its own, and the cancellation only happens if the order is still pending.
8. **Network errors treated as declines.** Only `card_declined` now marks an order failed. For any other error, checkout calls `findCharge` to see whether the charge went through.

The tests cover each of these, plus the concurrent last-unit case.

## Choices I made that you should check

- **Late charge on a cancelled or failed order is refunded automatically**, both when checkout finds it after the sweep and when a `charge.succeeded` webhook arrives. I chose this over re-reserving stock, since the customer shouldn't keep money for an order that can't be fulfilled.
- **Reusing a `cartId`:** if that cart already has a paid order, checkout returns that order without charging again. If it has a pending order, checkout throws. A failed cart can still be retried, which matches the README's "new `cartId` after a decline".
- **Stock is reserved at checkout, not at payment.** A pending order holds its units, which matches the README's description of sweep.

## Not fixed, and worth knowing before tomorrow

- **The biggest risk is the shared SQLite file.** The locking in the fix only works when both servers see the same local disk. If the file is on NFS or another network share, SQLite locking is unreliable and the fix won't hold. I didn't change the journal mode. Please confirm the deployment setup.
- **If the sweep's cancellation email fails, the customer is never told.** The order is still cancelled. Nothing retries the email.
- **I didn't check that the new tests fail against the original code.** I tried, but the sandbox blocked the commands I needed for that comparison.
