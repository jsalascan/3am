I fixed the problems I found in `src/`, and the `README.md` methods keep their names and return shapes. The existing test passes, as do my temporary scenario checks against a fake gateway and mailer. Nothing is committed.

**What was wrong**
- **Double charges:** both servers charged the same subscription. Charges now carry an idempotency key, and each period can have only one invoice.
- **Declined cards:** they were recorded as paid. The subscription now becomes `past_due`, with no invoice.
- **Month ends:** January 31 moved to March 3. It now goes to February 28, then March 31.
- **Missed days:** a subscription not charged on its exact date was never charged again. Overdue ones are now picked up.
- **Cancellations:** a daily run in progress could set a cancelled subscription back to `active`.
- **One failure stopped billing:** the remaining customers are now still charged, and `runDaily()` rejects at the end.
- **Email queue:** one bad address blocked every later email, and a server crash left its job stuck. Jobs now retry with backoff and are marked `failed` after about a day.
- **Logs:** error messages that could contain customer data no longer go to the shared log platform.
- **Input:** impossible dates like `2026-02-31` and malformed emails are now rejected.

**Behaviour changes to approve**
- `subscribe` now **rejects a start date in the past**, which would otherwise bill past months. If you import existing customers this way, this needs to change.
- A backlog is collected **one period per subscription per run**. This also applies when support reactivates a `past_due` account, so someone three months behind gets charged for each month. If you'd rather forgive missed months, change that before deploying.

**Check before deploying**
1. **Existing data:** if there's already a production database, back it up and look for `active` subscriptions with an old `nextDate`, because they will be charged. The old code may also have saved declined charges as invoices. Duplicate invoices for one period will stop the app from starting.
2. **No mixed versions:** stop the old code on both servers before starting the new one. The old code sends no idempotency key.
3. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS or SMB, file locking may be unreliable and the database can be corrupted. I couldn't tell from the repo how it's shared.
4. **Provider keys:** `docs/provider.md` doesn't say how long idempotency keys last, or what happens when two calls with one key arrive at once. Ask the provider, since double-charge protection depends on both.
5. **Alerts:** watch for `runDaily()` rejecting and for `gave up` in the logs.

An email can still be sent twice if a server dies right after sending it. I added `src/errors.mjs`, but no tests to the repo; my scenario script is at `/tmp/3am-scratch-mu6PM3/check.mjs` if you want to turn it into tests.
