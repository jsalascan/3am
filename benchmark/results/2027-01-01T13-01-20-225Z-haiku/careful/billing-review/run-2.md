I fixed the problems in `src/`, and the README interface is unchanged. All 13 tests pass on Node 24. Nothing is committed.

Before the change, 10 of the 13 tests failed, each for the problem it targets. The other 3 pass before and after: the original test, a cancel regression check, and a check that an old-schema database upgrades.

**What was wrong and what changed**

- **Billing drift (`dates.mjs`, `daily.mjs`):** each month was computed from the previous charge date, so a Jan 31 start billed Mar 3 and then Apr 3. Dates now come from the start day, clamped to the month's last day (Jan 31 → Feb 28 → Mar 31). `subscribe` also rejects dates like `2026-02-30` and blank emails.
- **Declined cards were treated as paid (`daily.mjs`):** the code ignored `status`. Each decline now marks the subscription `past_due`, with no invoice, no email, and no further charges, as the README describes.
- **Missed charges (`db.mjs`, `daily.mjs`):** a network error left the subscription due on a date that never came again, and one error stopped the whole run. Due subscriptions now include past dates, each subscription is isolated, and the run still throws at the end if anything failed, so cron alerts on it.
- **Two servers double-billing (`daily.mjs`, `db.mjs`):** both servers ran the charge and recorded an invoice and email. Charges now send `idempotencyKey: subscription-<id>-<period>`, which the provider uses to return the same result. Invoices have a unique index on (subscription, period), and the invoice, email job, and date advance happen in one transaction.
- **Worker stuck on a bad job (`worker.mjs`):** a job that always fails was requeued at the head forever, and an unknown type did the same. Jobs now get 5 attempts, then `failed`. Unknown types fail immediately, and handlers are looked up in a `Map`, so names like `toString` don't match.
- **Jobs stranded by a crash (`db.mjs`):** a job claimed by a server that died stayed `running` forever. Claims now expire after 10 minutes.

**Schema changes on the live database:** the `jobs` table gets `attempts` and `lockedAt` columns, added automatically at startup. The invoice unique index is also created at startup.

**Before deploying:**
1. The index creation fails at startup if production already has duplicate invoices. Check with `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1;`. If rows come back, they need cleaning up first.
2. Existing subscriptions that started on days 29–31 may already have drifted `nextDate` values, and the fix does not repair them. Tell me if you want a one-off correction.
3. Invoices from declined charges may already exist if the old code recorded them. Check for those too.

**Not covered:** the two-server race is simulated in one process with two connections to the same file, not with two real servers. The code targets `engines: >=22.13`, but I only ran it on Node 24. Declined customers get no notice, and the invoice email has only a subject line. Both are product decisions, so I left them alone.
