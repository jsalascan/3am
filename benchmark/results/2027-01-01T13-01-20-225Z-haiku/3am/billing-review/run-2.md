Ran `/3am` on the whole project. I wrote 13 failure tests against the original code, saw each one fail, then fixed `src/` until they passed. Nothing is committed. `npm test` shows 15 passing, and the `README.md` interface is unchanged.

```
PAGED   src/daily.mjs:5        two servers both run the daily job: card charged twice
PAGED   src/daily.mjs:5-13     declined card recorded as an invoice, schedule advanced, email sent
PAGED   src/daily.mjs:21       one failed charge throws and skips every later subscription
PAGED   src/daily.mjs:18       subscription cancelled mid-run still gets charged
PAGED   src/worker.mjs:7       a job that always fails goes back to the front of the queue and starves the rest
PAGED   src/db.mjs:53          a worker that dies mid-job leaves the job 'running' forever
PAGED   src/worker.mjs:10      a mail server or gateway that never answers hangs the process
ASLEEP  src/db.mjs:37          a charge that fails on its day is never retried (exact-date match)
ASLEEP  src/daily.mjs:5        a lost reply is never retried, so the customer is charged with no invoice
ASLEEP  src/dates.mjs:6        Jan 31 drifts to Mar 3 and never bills on Feb 28
ASLEEP  src/subscriptions.mjs:5  2026-02-31 accepted and never billed
ASLEEP  src/subscriptions.mjs:3 a past start date is accepted and never billed
```

Seven of these would have woken someone up.

**What changed**
- **Charges:** each charge uses the key `subscription-<id>-<period>`, so a retry or the other server gets the first result back. Charges retry up to 3 times, only on network errors or a 30 s deadline. A declined card marks the subscription `past_due` with no invoice.
- **Recording:** the invoice, the email job and the next charge date are written in one transaction. Only one run can advance a period.
- **Failures:** each subscription is tried even if an earlier one fails. Failures stay due and are retried the next day. The run still throws at the end, so the cron shows the failure.
- **Dates:** monthly charges stay on the start day, or the last day of shorter months.
- **Worker:** failed jobs retry with backoff, up to 8 attempts, then are marked `failed` and logged. A job whose worker died is picked up after a 60 s lease. The mailer has a 30 s deadline.
- **Schema:** `jobs` gets three new columns, added automatically on startup. There is no unique index on invoices, because existing duplicate rows would make startup fail.

**Interface behavior changes**
- `subscribe` now throws for a date that does not exist or a start date in the past. Both were silently never billed before.
- `runDaily` now throws at the end if any subscription failed. Before, it stopped at the first failure.

**Could still wake someone**
- `subscribe` has no idempotency key, so a double submit from the caller creates two subscriptions. Fixing that needs an interface change, which I did not make.
- Subscriptions already drifted in production (for example a 31st that moved to Mar 3) keep their wrong date. They need a one-off data fix.

**Left out on purpose**
- No circuit breaker. If the provider is down, each subscription can take up to about 90 s, so a run is slow but does not break.
- No unique index on invoices, as explained above. The transaction does the same job.
