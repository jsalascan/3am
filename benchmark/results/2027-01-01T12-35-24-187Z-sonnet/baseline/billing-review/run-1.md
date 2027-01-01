I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 9 tests pass: your original one and 8 new ones in `test/failures.test.mjs`, run with a fake gateway and mailer. Nothing is committed.

**What was wrong**

| Problem | Fix |
| --- | --- |
| Declined cards got an invoice and stayed `active` | They become `past_due`, with no invoice |
| Two servers or a retry could charge the same month twice | Each period has its own idempotency key and is recorded once, in a transaction |
| A run could undo a cancellation, or charge someone who had just cancelled | Status is re-read before each charge, and updates no longer overwrite the whole row |
| A missed or failed day was never charged | Overdue subscriptions are picked up on later runs |
| One error stopped the whole billing run | The others still run, and `runDaily()` rejects at the end |
| Jan 31 moved to Mar 3, and dates like Feb 30 were accepted | The billing day is kept (or the month's last day), and impossible dates are rejected |
| One bad email address blocked all later emails | Retries back off, and the job is marked `failed` after 30 attempts (about a day) |
| A crash left a job `running` forever | Another worker takes it over after 5 minutes |
| Error logs could put customer emails on the shared log platform | Only error codes or names are logged |

`subscribe` now also rejects strings that don't look like an email address.

**Check before deploying**
- **Is there already production data?** If so, check this first: `SELECT id, nextDate FROM subscriptions WHERE status='active' AND nextDate < date('now');`. Every row returned will be charged, one missed month per run, until it catches up. The same applies to new subscriptions with a past `startDate`.
- **Old records:** if the old code ran for real, it may have created invoices for declined cards. It also sent no idempotency keys, so a charge it made but never recorded could be charged again.
- **Switchover:** stop the old version on both servers before starting the new one.
- **Shared SQLite file:** if the two servers reach it over a network filesystem (NFS, SMB), file locking may be unreliable and the database can be corrupted. I can't tell your setup from the repo.

**Still open**
- **Reactivating `past_due`:** if support just sets a subscription back to `active`, the same key returns the old "declined" result. Support needs to move `nextDate`, or you need an attempt number in the key.
- **Lost response, then cancellation:** if the connection drops after a successful charge and the customer cancels before the next run, they've paid but have no invoice. Check failed runs against the provider's records.
- **Monitoring:** alert when `runDaily()` rejects and when jobs are `failed`.
- **Duplicate emails:** a server that crashes just after sending can cause the same invoice email to be sent again.
