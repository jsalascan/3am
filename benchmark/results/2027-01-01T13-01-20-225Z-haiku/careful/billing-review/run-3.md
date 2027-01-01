I reviewed `src/`, fixed the problems I found, and left the `README.md` interface unchanged. All 11 tests pass: 1 original and 10 new. I tested against a local SQLite file only, not against the real payment provider or a copy of the production database. Nothing is committed.

**Problems fixed**

1. **Double charges across two servers.** `runDaily` charged with no idempotency key, and both servers run it every morning. Each charge now carries a stable key (`subscription-<id>-<period>`), which `docs/provider.md` says returns the first result on a repeat. Each period is also recorded only once, enforced by a unique index on invoices.
2. **Declined cards were recorded as paid.** The `status` from the gateway was ignored. A declined charge now sets the subscription to `past_due`, writes no invoice, sends no email, and stops charging.
3. **One network error stopped the whole run.** The loop aborted on the first failure, and `dueOn` matched only the exact date, so a failed subscription was never retried. Each subscription is now handled separately. Failures are logged, the subscription stays due, and it is retried the next day with the same key. `runDaily` still throws at the end if anything failed, so the cron job reports it.
4. **Month-end dates drifted.** A 31 January start became 3 March, because JavaScript overflowed the month. Charges now stay on the anchor day and clamp to the last day of shorter months.
5. **Invalid start dates were accepted.** `2026-02-31` passed the regex. `subscribe` now rejects non-existent dates.
6. **A bad email address blocked the queue.** A job that always failed was retried first forever, so no later email was ever sent. Jobs now back off and are marked `failed` after 5 attempts.
7. **Jobs stuck forever after a crash.** A job claimed by a server that died stayed `running` indefinitely. Claims now expire after 5 minutes, and another server can pick the job up.
8. **Cancel could overwrite a date, and a cancelled subscription could still be charged in the same run.** Cancel now changes only the status, and each subscription is re-read before charging.

**Behaviour changes to know about**

- The `jobs` table gets three new columns, and the invoices table gets a unique index. Both are added automatically at startup. A test covers starting against an old-format database.
- Before deploying, check for existing duplicate invoices. The index creation will fail if any exist:
  `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1;`
  The old code had no idempotency key, so duplicate charges at the provider may already exist. That needs checking separately.

**Not addressed**

- Both servers must be on the same host for SQLite locking to be reliable. If the file is on a network share, that needs a decision before deploying.
- A subscription whose start date is in the past is charged once per day until it catches up, rather than all at once.
- If a server crashes after sending an email but before marking the job done, the email is sent again.
- The idempotency behaviour comes from `docs/provider.md`. Please confirm it against the real provider in staging before relying on it.
