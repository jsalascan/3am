Fixed, and the suite passes: 16 of 16 (the 2 original tests and 14 new ones), stable over 4 runs. I haven't committed anything.

I ran `/3am` on all of `src/`. Before the fixes, 13 of the new tests failed. Each failure is one of these, and each now passes:

```
PAGED   checkout.ts:79      repeated cart or double click charges the card again
PAGED   checkout.mjs:76,83  two overlapping checkouts oversell the stock
PAGED   checkout.mjs:85-88  mail outage after payment marks the paid order failed
PAGED   checkout.mjs:82     lost charge reply marks a charged order failed
PAGED   checkout.mjs:84     charge answer without chargeId is stored as paid
PAGED   checkout.mjs:82     gateway that never answers hangs checkout forever
PAGED   sweep.mjs:139       sweep cancels an order the provider already charged
PAGED   sweep.mjs:138       one failed mail stops the sweep for every later order
PAGED   webhooks.mjs:99     repeated charge.succeeded revives a refunded order
PAGED   webhooks.mjs:103    repeated charge.refunded restores stock again
PAGED   refunds.mjs:125     overlapping or retried refunds refund the money twice
ASLEEP  none                declined card already marked failed with stock unchanged (test passes before and after)
```

That is 11 PAGED lines. The fixes:

- **Checkout:** the cart id is the dedupe key, and the stock is reserved in an immediate transaction before the charge. The charge uses the order id as its idempotency key. A decline releases the stock. An unknown outcome leaves the order pending for sweep to settle. A mail failure after payment is logged, and the sale stands.
- **Refunds and webhooks:** each status change is a conditional update, so stock moves once. Refunds carry an idempotency key.
- **Sweep:** it asks the provider before cancelling, and it keeps going past a bad row. It throws at the end if anything failed, so the cron run shows it.
- **Network:** every gateway and mail call has a 10 s deadline. Gateway calls retry only `network_error`, three times with backoff, which is safe because of the keys. The new helpers are in `src/net.mjs`.

The README interface is unchanged. The new tests are in `test/3am.test.mjs` and run with `npm test`.

One test changed. The "lost refund reply" test used to expect the refund to fail. Now the retry succeeds with the same key and the money moves once. That is the intended behavior, and the test checks it.

Before deploy:
- **Drain pending orders first, and deploy both servers together.** Orders created by the old code never reserved stock, but the new sweep releases it on cancel, so stock would be inflated. Check `SELECT count(*) FROM orders WHERE status='pending'` is 0.

Left out on purpose:
- A UNIQUE index on `cartId`. Duplicate rows in the existing DB would stop startup. The transaction already covers it.
- Automatic refunds for charges that land on an order already cancelled. That is a money decision. It is logged as an error for a person.

UNTESTED:
- Two processes racing on the same file. The tests overlap calls in one process. The cross-process lock is `BEGIN IMMEDIATE` and I didn't exercise it.
- The malformed-webhook throw and the unknown-order path.

What could still wake someone:
- If the provider is down, each pending order takes about 30 s in the sweep, so a long backlog makes a slow cron run.
- A late charge on a cancelled order needs a manual refund, as above.
