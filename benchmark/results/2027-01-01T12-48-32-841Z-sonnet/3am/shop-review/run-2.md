I fixed 16 failures in `src/`. Each one had a test that failed on the old code and passes now, and all 19 tests pass, including your original 2. Line numbers refer to the old code.

```
PAGED  checkout.mjs:9   double click charges the card twice
PAGED  checkout.mjs:6   two customers both buy the last unit
PAGED  checkout.mjs:18  lost charge reply: money taken, order "failed"
PAGED  sweep.mjs:8      crash during charge: sweep cancels an order that was paid for
PAGED  checkout.mjs:15  mail server down: paid order marked "failed"
PAGED  checkout.mjs:12  payment provider never answers: checkout hangs
PAGED  refunds.mjs:7    payment provider never answers: refund hangs
PAGED  checkout.mjs:12  reply without a chargeId: order marked "paid"
PAGED  checkout.mjs:17  provider token written to the shared logs
PAGED  refunds.mjs:7    double click on Refund pays the money back twice
PAGED  webhooks.mjs:8   repeated refund webhook returns the stock twice
PAGED  refunds.mjs:10   refund webhook arriving early returns the stock twice
PAGED  webhooks.mjs:4   late "succeeded" webhook turns a refunded order back to "paid"
PAGED  webhooks.mjs:4   charge succeeding after cancellation: customer pays for nothing
PAGED  sweep.mjs:7      mail server down: sweep stops and nothing gets cancelled
PAGED  sweep.mjs:6      both servers sweep at once: customer gets two emails
UNTESTED  db.mjs:4      SQLite locking between your two servers (I only tested two instances on one machine)
```

The README methods and their arguments are unchanged, but **check these behaviour changes before you deploy**:

- **Pending checkouts:** `checkout` can now return `status: 'pending'` when the charge outcome is unknown. The web page must not show this as paid or ask for a new cart. The webhook or the sweep settles it.
- **Stock:** units are now reserved when the order is created, and returned if it fails or is cancelled.
- **Automatic refunds:** if a charge succeeds for a cancelled or failed order, it is now refunded automatically.

The tests are in `test/failures.test.mjs`. The fixes also add two small files, `src/outside.mjs` and `src/settle.mjs`. Nothing is committed.

**16 would have woken you up.**

Could still wake you: if you already have a production database, check its `pending` orders first. The old code never reserved their stock, so cancelling them now adds units you don't have.
Also check that the shared SQLite file is not on a network drive, where locking is unreliable.
Left out: retrying failed emails (they're only logged, with the order id).
