I fixed everything the drill found. The 21 new tests each failed against the old code and pass now, and the 2 original tests still pass. Line numbers below refer to the old code.

```
PAGED  checkout.mjs:9    double click makes two orders and charges twice
PAGED  checkout.mjs:13   two customers both buy the last unit
PAGED  checkout.mjs:18   lost reply marks a charged order failed
PAGED  checkout.mjs:12   charge that never answers hangs the checkout
PAGED  checkout.mjs:12   reply without chargeId marks the order paid
PAGED  checkout.mjs:9    resubmitting a declined cart makes another order
PAGED  checkout.mjs:18   mail server down marks a charged order failed
PAGED  checkout.mjs:15   mail server that never answers hangs the checkout
PAGED  checkout.mjs:17   whole error object, with any token or email in it, goes to the shared log
PAGED  sweep.mjs:8       server dies after charging, sweep cancels the paid order
PAGED  sweep.mjs:8       sweep cancels without asking the provider whether the order was charged
PAGED  sweep.mjs:7       one failed mail stops the whole sweep
PAGED  sweep.mjs:7       two servers both tell the customer the order was cancelled
PAGED  refunds.mjs:7     double click on Refund sends two refunds and restocks twice
PAGED  webhooks.mjs:8    the webhook for our own refund restocks again
PAGED  webhooks.mjs:8    redelivered refund webhook restocks again
PAGED  webhooks.mjs:4    late charge.succeeded turns a refunded order back to paid
PAGED  webhooks.mjs:4    charge landing on a cancelled order keeps the money
PAGED  refunds.mjs:7     refund that never answers hangs the button
PAGED  refunds.mjs:7     reply without refundId marks the order refunded
PAGED  refunds.mjs:10    failure between writes leaves it refunded, stock never returned
```

The interface in `README.md` is unchanged, but check these behaviour changes before you deploy:

- **Stock:** units are now taken at checkout, not after payment.
- **Unclear charge:** `checkout` can return `status: 'pending'`, so the web page must handle it. The webhook or the sweep settles the order later.
- **Same cart again:** you get the earlier order back. It rejects if that order was declined, or if `sku` or `qty` differ.
- **Late charge:** money arriving for a cancelled order is refunded automatically.
- **Existing data:** if the production database already has `pending` orders from the old code, their stock was never taken. Cancelling them would add units you don't have, so settle or correct those first.

The new tests are in `test/failures.test.mjs`, and the fix adds `src/calls.mjs` and `src/payments.mjs`. Nothing is committed.

What could still wake someone: a failed confirmation or cancellation mail is only logged, never resent (a crash at the wrong moment can lose one without a log). The provider keys assume `cartId` is never reused, including across environments that share a provider account.
Left out: a mail retry queue, and testing on your real two-server setup. SQLite locking is unreliable on network filesystems, so check where that shared file lives.

**21 would have woken you up.**
