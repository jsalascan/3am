I fixed the problems in `src/`, and the interface in `README.md` is unchanged. All 18 tests pass (the 2 original tests plus 16 new ones), and they were stable across repeated runs. The changes are uncommitted in the working tree.

## What was wrong and what changed

**Overselling and lost stock**
- Stock was read, then written back, with no transaction, so two servers could both sell the last unit. Stock is now reserved atomically in the same transaction that creates the order, and all writes run in `BEGIN IMMEDIATE` transactions.
- The README says the sweep returns units to stock, but it never did. Units now return on decline, cancellation and refund.

**Money and order state**
- A mailer failure after a successful charge marked the order `failed` while it was paid. Email is now sent after the order is settled, and a failure is only logged.
- A network error marked the order `failed` even when the charge had gone through, and the charge had no idempotency key. Charges now use `order-<id>` as the key. An unknown error leaves the order `pending`, and retrying the same cart resumes it without a second charge.
- Submitting the same cart twice could charge twice. A cart now has at most one open order, enforced by a partial unique index.

**Sweep**
- The sweep cancelled orders without checking the provider, so a paid order could be cancelled. It now calls `findCharge` first and settles the order if the charge exists.
- One failing order stopped the whole run. Each order is now handled separately.

**Webhooks and refunds**
- Webhooks overwrote any status. Every transition is now conditional on the order's current state, so duplicate or out-of-order events are harmless.
- A back-office refund also triggered a second stock restoration through `charge.refunded`. Units now come back only in the transition that leaves `paid`.
- Concurrent refunds could both succeed. The refund call now uses an idempotency key, and only one caller changes the order.

**Smaller items**
- `getOrder` returns exactly the documented fields.
- Inputs are validated (quantity, email, price, stock).
- The database runs in WAL mode, which suits two processes sharing one file.

## Decisions to confirm

- **Automatic refunds.** If a charge arrives for an order that was already cancelled or failed, the shop refunds it automatically and logs an error. The alternative is to keep the money for an order that won't ship.
- **Network errors hold stock for up to 30 minutes.** The order stays pending until a retry or the sweep resolves it.
- **A cart whose order failed can't be reused.** It is rejected with "start a new cart", which prevents a silent second charge.

## Before deploying

- **Check for duplicate open carts.** The new unique index will fail at startup if production already has two open orders for one cart. Run this first:
  `SELECT cartId, COUNT(*) FROM orders WHERE status IN ('pending','paid') GROUP BY cartId HAVING COUNT(*) > 1;`
- **Test on the engine version you deploy.** I ran the tests on Node 24.14. `package.json` allows `>=22.13`, and I did not test on 22.13.
- **Not covered:** failed confirmation and cancellation emails are logged but not retried.
- **Not committed:** the changes are in the working tree, and `src/settle.mjs` is a new file. Say if you want a commit.
