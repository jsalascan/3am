I reviewed the code, fixed 10 problems in `src/`, and added 12 tests. All 12 pass (`npm test`, Node v24.14.1). I did not commit anything.

The README interface is unchanged: `createShop`, `addProduct`, `stock`, `checkout`, `getOrder`, `refund`, `handleWebhook`, and `sweep` keep their signatures and return shapes. `getOrder` now returns exactly the documented fields (the internal `createdAt` is dropped).

## What was wrong and what changed

1. **Overselling across the two servers.** `checkout` read stock, charged, then wrote a stale `stock - qty`. Stock is now taken in the same `BEGIN IMMEDIATE` transaction that creates the order, so the last unit can only be sold once. A test opens two connections to one file to cover this.
2. **Sweep didn't return stock, as the README says.** Stock is now held from order creation, and anything that stops holding it (cancel, fail, refund) gives it back. The rule lives in one place, `db.transition()`.
3. **Paid orders marked `failed` when mail failed.** Mail failures after a successful charge are now logged (`src/notify.mjs`) and don't change the order.
4. **Double refunds and double stock returns.** Refunds use the idempotency key `refund-<orderId>`, and the status change is conditional, so stock comes back only once whether the refund comes from the button, a retry, or the webhook.
5. **Webhooks could revive cancelled orders or return stock twice.** Each handler now checks the current status first. A charge that arrives for a cancelled or failed order is refunded automatically.
6. **Unknown outcome on network errors.** Charges use `charge-<orderId>` as the idempotency key. Only `card_declined` fails an order. Other errors leave it `pending`, and sweep asks the provider with `findCharge` before cancelling, so a charge that went through is recorded as paid instead.
7. **Sweep aborted on the first mail error.** Each order is now processed in its own try/catch.
8. **Input validation.** `addProduct` rejects non-integer or negative prices and stock.

## Behaviour changes to know about before tomorrow

- **Network errors at checkout now leave the order `pending` for up to 30 minutes**, holding its stock, instead of `failed`. `checkout` still rejects in that case.
- Stock shown by `stock(sku)` now excludes units held by pending orders.
- Sweep's cancellation email is sent once and not retried if it fails (the failure is logged).

## Not covered, please check

- **SQLite on a network filesystem is unsafe for locking.** The transactions rely on local file locks. Confirm both servers use the same local disk, or that the file is on the same host.
- **Webhook signature verification** is not in `src/`. I assumed the host verifies the signature before calling `handleWebhook`.
- **Partial refunds** are not supported; `refund` returns the full amount.
- Tests use fake gateways and mailers. I did not run against the real payment provider or mail server, and I only ran on Node 24, while `package.json` allows `>=22.13`.

The changed files are `src/db.mjs`, `src/checkout.mjs`, `src/refunds.mjs`, `src/webhooks.mjs`, `src/sweep.mjs`, `src/index.mjs`, the new `src/notify.mjs`, and the new `test/regressions.test.mjs`.
