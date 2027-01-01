I fixed `src/`, and all 24 tests pass: your 2 and 22 new ones in `test/failures.test.mjs`. Of the new ones, 20 failed on the old code. The method names and arguments in `README.md` are unchanged. Line numbers below refer to the old code.

```
PAGED   checkout.mjs:9   double click charges the card twice
PAGED   checkout.mjs:6   two buyers both buy the last unit
PAGED   checkout.mjs:9   repeating a declined cart creates a second order
PAGED   checkout.mjs:18  lost charge reply marks the order failed, though the card was charged
PAGED   checkout.mjs:15  mail server down marks a paid order failed
PAGED   checkout.mjs:12  a charge that never answers hangs checkout
PAGED   checkout.mjs:15  a mail server that never answers hangs checkout
PAGED   checkout.mjs:12  a reply without chargeId marks the order paid
PAGED   sweep.mjs:8      crash after the charge: the paid order gets cancelled
PAGED   checkout.mjs:9   crash before the charge: retrying the cart makes a new order
PAGED   sweep.mjs:7      two servers sweeping tell the customer twice
PAGED   sweep.mjs:7      one bad address stops the whole sweep
PAGED   sweep.mjs:8      orders are cancelled without asking the provider (bad reply case)
PAGED   refunds.mjs:7    double click on Refund refunds twice
PAGED   refunds.mjs:7    retrying after a lost reply refunds twice
PAGED   refunds.mjs:7    a refund that never answers hangs the button
PAGED   webhooks.mjs:8   repeated refund events add stock again and again
PAGED   webhooks.mjs:4   a late "succeeded" event turns a refunded order back to paid
PAGED   webhooks.mjs:4   money arriving for a cancelled order is kept, and the order shows paid
PAGED   checkout.mjs:17  the customer's address and tokens reach the shared logs
ASLEEP  sweep.mjs:8      cancelled orders' stock (the old code never reserved any)
ASLEEP  sweep.mjs:5      hanging findCharge (the old code never called it)
```

**Behaviour changes to check before deploying**
- **Unclear charges:** after a timeout or network error, `checkout` now returns `{ status: 'pending' }` instead of rejecting. The web page must not show that as "paid". The webhook or the sweep settles it later.
- **Stock:** units are now reserved when the order is created and released on decline or cancel.
- **Late charges:** money that arrives for a cancelled order is refunded automatically.
- **Same cart again:** it returns the existing order, even if the quantity changed. A cancelled cart can be bought again.
- **Mail:** unsent mail is kept in a new `mails` table and retried by the sweep. In rare cases a customer may get the same mail twice.

**What could still wake someone**
- If a database from the old code exists, its pending orders never reserved stock, so cancelling them adds phantom units. Settle them first, and don't run old and new servers together.
- SQLite locking is unreliable on network filesystems. Check how your two servers share the file, because these fixes depend on that locking.
- I left out retry limits and alerts: a permanently bad address or a stuck order logs an error every 5 minutes until someone looks.

20 of these would have woken someone up.
