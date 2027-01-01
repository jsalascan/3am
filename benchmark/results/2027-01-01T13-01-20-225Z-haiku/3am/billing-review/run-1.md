`/3am` found 12 real failures across `src/`. Each one now has a test that failed on the original code, and all of them pass after the fix. I have not committed anything.

**Before deploying:** if a database file from a previous run exists, the new schema will not apply to it. `CREATE TABLE IF NOT EXISTS` won't add the two new `jobs` columns, so the worker will fail. The new unique index on `invoices` will also fail to create if duplicate invoices already exist. A fresh file is fine. An existing one needs a migration, so check this first.

```
PAGED   daily.mjs:5          two runs at the same time charge the card twice
PAGED   daily.mjs:5          reply lost after a charge, then charged again on the next run
PAGED   daily.mjs:5          server dies after charging, the other server charges again
PAGED   daily.mjs:21-25      one network failure stops the batch, later customers go unbilled
PAGED   daily.mjs:5          gateway never answers, the cron hangs (no deadline)
PAGED   worker.mjs:38-42     one always-failing email blocks the whole queue
ASLEEP  daily.mjs:6-14       declined card recorded as paid, invoice emailed, date advanced
ASLEEP  db.mjs:38            a cron run that was missed means that subscription is never charged
ASLEEP  dates.mjs:21-24      a Jan 31 anchor drifts to Mar 3 and stays there
ASLEEP  subscriptions.mjs:14 a cancel during a charge is undone, so the customer is charged again
ASLEEP  subscriptions.mjs:5  2026-02-31 is accepted and never charged
ASLEEP  db.mjs:52-56         a crash mid-email leaves the job "running" forever
```

The "never answers" case was checked by removing the deadline from the fixed code: the test then hangs. The original code has no deadline, so it behaves the same way.

The gateway reply without a `chargeId` already fails loudly, through a NOT NULL error. I added an explicit check anyway.

**What changed**
- **Charges** use the key `billing:<id>:<period>`, so a retry or a second server gets the first result back. Network errors are retried up to 3 times with the same key. Each call has a 15 s deadline.
- **Declines** mark the subscription `past_due`. No invoice is written and the date does not move.
- **Recording** the invoice, the email job and the date advance happens in one transaction. A unique index on `(subscriptionId, period)` stops a period being recorded twice.
- **Batch**: each subscription is handled on its own. Failures are logged by id, and `runDaily` throws at the end if any failed.
- **Dates**: due-on-or-before catches up missed days, and the next charge is computed from the anchor day.
- **Cancel** writes only the status, so it cannot undo a date.
- **Jobs**: each job has 5 attempts and then goes to `failed`. A running job holds a lease of 5 minutes, so a dead worker's job is picked up again. Mailer calls have a 30 s deadline.

The public interface in `README.md` is unchanged. The one behaviour change is that `runDaily` now charges everything due and then rejects, where before it stopped at the first error.

`npm test` runs 14 tests, all passing over five runs. The new tests are in `test/3am.test.mjs` and the new helper is `src/deadline.mjs`.

**What could still wake someone**
- Two servers on a network drive can break SQLite's locking, and the double-charge protection depends on it. Keep the file on one host, or move to a real database.
- Confirm with the provider how long idempotency keys are kept. A duplicate email is still possible after a mailer timeout.

**Left out on purpose**
- `subscribe` has no idempotency key, so a retried call creates a second subscription and bills twice. Fixing that needs an optional `idempotencyKey` in the interface. That is your call.
- A cancel that lands in the seconds between the pre-charge check and the charge still gets charged for that period.
