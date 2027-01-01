Done. The `/3am` run found 11 real failures in `src/`. I reproduced each one with a test before changing code, fixed them, and the suite passes: 15 of 15 (the 2 originals plus 13 new ones). The README interface is unchanged. Nothing is committed.

```
PAGED   checkout.mjs   double click creates two orders and charges the card twice
PAGED   checkout.mjs   two servers both pass the stock check and oversell the last units
PAGED   checkout.mjs   lost charge reply, then retry, charges the customer a second time
PAGED   checkout.mjs   mail failure after payment marks a paid order "failed" and rejects
PAGED   checkout.mjs   gateway that never answers hangs the checkout forever
PAGED   refunds.mjs    two refund clicks call the gateway twice and return stock twice
PAGED   webhooks.mjs   charge.refunded after refund() returns the stock a second time
PAGED   sweep.mjs      one failed cancellation mail aborts the sweep for all later orders
PAGED   sweep.mjs      a pending order whose charge went through is cancelled anyway
PAGED   sweep.mjs      two servers sweeping at once send two cancellation mails
PAGED   webhooks.mjs   charge.succeeded after a cancel flips the order back to paid
```

Every one of these was reproduced as a failing test before the fix. Eleven would have woken someone up.

**What changed**
- `db.mjs`: stock is reserved in a `BEGIN IMMEDIATE` transaction when the order is created. Every status change is a conditional update, so only the call that makes the change gives back units or sends mail.
- `net.mjs` (new): an 8 s deadline on every gateway and mail call. Network errors are retried up to 3 times, only for calls that carry an idempotency key.
- `orders.mjs` (new): `markPaid` and `notify`. A mail failure is logged, never thrown.
- `checkout.mjs`, `refunds.mjs`, `webhooks.mjs`, `sweep.mjs`: rewired on the above. Charges use key `order-<id>`, refunds use `refund-<id>`. The sweep asks the gateway `findCharge` before it cancels anything.
- `test/3am.test.mjs` (new): runs under `npm test`.

**Found in my own first draft:** orders already pending in the database at deploy hold no stock, so the new sweep would have given back units it never took. A `holdsStock` column, added by a one-time migration, fixes this. There is a test for it.

**Decisions to confirm**
- A timeout is not retried. The order stays `pending` with its stock held, and the sweep settles it after 30 minutes.
- Whichever call marks an order paid sends the confirmation mail. That now includes the webhook path.
- A charge that succeeds on an already cancelled order is logged for a human to refund. I did not refund it automatically.
- `getOrder` now also returns `holdsStock` (and `createdAt`, which was already there). Extra fields only.

**Could still wake someone**
- Deploy both servers together. During a rolling deploy, an old server's sweep cancels without the gateway check, and its paid orders lack the `holdsStock` flag. The result is undersold stock, not oversold.
- A customer can see an error while their card was charged, until the sweep reconciles that order.

**Left out on purpose:** no unique index on `cartId`, because the transaction already covers it and an index could fail on existing duplicate rows. No WAL mode. No retry for mail. No webhook signature check, which is outside this code.

**UNTESTED:** refund retry on a network error, garbage in webhook `orderId`, the real provider honouring the idempotency keys (the fake follows `docs/provider.md`), and load behaviour on the shared SQLite file.
