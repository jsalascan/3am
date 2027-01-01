I fixed the problems in `src/`. All 21 tests pass: the 2 you had and 19 new ones in `test/3am.test.mjs`. Nothing is committed. The drill stops at five failures, but I went past that because you deploy tomorrow.

These all happened on the original code (line numbers are from before the fix):

```
PAGED   checkout.mjs:9    double click charges the card twice
PAGED   checkout.mjs:6    two buyers both get the last unit
PAGED   checkout.mjs:19   charge succeeds but the reply is lost: order marked failed
PAGED   checkout.mjs:15   mail server down: a paid order is marked failed
PAGED   checkout.mjs:12   charge, refund or mail call never answers: the request hangs
PAGED   checkout.mjs:12   reply without a chargeId: order marked paid
PAGED   checkout.mjs:17   request data and email addresses reach the shared log
PAGED   webhooks.mjs:8    refund webhook returns the units to stock a second time
PAGED   webhooks.mjs:4    late charge.succeeded turns a refunded order back into paid
PAGED   refunds.mjs:7     double click on Refund gives the money back twice
PAGED   refunds.mjs:9     failure halfway: stock never returns and Refund can't be run again
PAGED   sweep.mjs:8       cancels orders that were charged
PAGED   sweep.mjs:7       one failed mail stops the whole sweep
ASLEEP  checkout.mjs:18   declined card marks the order failed and takes no stock
```

The method names and arguments in `README.md` are unchanged, but behaviour differs in ways you should know:

- **Web page:** `checkout` can now return `pending`, `cancelled` or `refunded` as well as `paid`, so the page must check `status`. Repeating a `cartId` returns the same order.
- **Stock:** units are now reserved when the order is created. A decline, cancellation or refund puts them back.
- **Unclear charges:** after a timeout or network error, `checkout` still rejects, but the order stays `pending` until a retry, webhook or sweep settles it.
- **Late charges:** if money arrives for a cancelled order, it is refunded automatically. That is a business decision, so change it if you'd rather handle those by hand.

Before you deploy:
- **Existing data:** duplicate `cartId`s will stop startup, and old `pending` orders never reserved stock, so cancelling them would add units you don't have.
- **Could still wake someone:** SQLite locking is unreliable on a network filesystem, so check how the two servers share the file. A charged amount that doesn't match the order stays `pending` and logs every 5 minutes.
- **Left out on purpose:** no retry for lost emails; a mail outage or a crash right after payment means that message is only logged or never sent.

**13 would have woken them up.**
