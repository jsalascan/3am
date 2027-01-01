All five drill cases failed on the original code, so all five would have woken someone. I fixed them in `src/`, and the suite is green: 10 tests pass, 7 of them new. Nothing is committed.

```
PAGED   checkout.mjs   double click with the same cart charged the card twice
PAGED   sweep.mjs      sweep cancelled an order the provider had charged (reply lost)
PAGED   checkout.mjs   two servers sold the last unit to two customers (stock read before the charge, written after)
PAGED   checkout.mjs   a gateway that never answers froze checkout forever
PAGED   webhooks.mjs   refund + its charge.refunded webhook returned the units twice
```

**What changed**
- **Stock is reserved when the order is created**, in one `BEGIN IMMEDIATE` transaction. The README already says sweep returns units, so this is the intended design. Every status change is a conditional update that applies once, so retries, duplicate webhooks and two sweeps can't double-apply it.
- **Checkout is keyed on `cartId`.** The gateway gets `idempotencyKey: checkout-<cartId>`. A repeated cart resumes its pending order instead of making a new one.
- **Only `card_declined` marks an order `failed`.** Other errors, including timeouts, leave it `pending` and rethrow. The sweep then asks the provider with `findCharge` before it cancels anything.
- **Refunds use the key `refund-<orderId>`.** Stock comes back only when the order actually moves to `refunded`.
- **Every gateway and mailer call has a 10 s deadline.** A failed confirmation mail is logged and no longer turns a paid order into `failed`.
- **Bad gateway answers fail loudly.** A missing `chargeId` or `refundId` throws instead of being stored as `undefined`.
- **Sweep handles each order separately**, so one bad row doesn't stop the rest.
- **`getOrder`** now returns exactly the shape in the README. It used to also return `createdAt`.

The interface is unchanged.

**Before you deploy**
- **Drain pending orders first.** Orders created by the old code never reserved stock. If the new sweep cancels one, it returns units that were never taken, so stock would be overcounted. Deploy when nothing is pending, or correct those rows by hand.
- **Confirm with the provider** that a concurrent call with the same idempotency key returns the first result, and does not charge again. The docs only say "a second call", and my double-click protection relies on this.

**Left out on purpose**
- No retries. Network errors leave the order pending and the sweep or a retry settles it.
- No automatic refund when a charge lands on a cancelled or failed order. It is logged as `refund it by hand`.
- No WAL mode, and no unique index on `cartId`. Existing prod data may already have duplicate cart ids, so the index would fail on startup.
- The confirmation and cancellation mails are not retried.

Tests are in `test/3am.test.mjs`, and they use local fakes only. The sweep test uses 10 s of real deadline, so the suite takes about 10 s.
