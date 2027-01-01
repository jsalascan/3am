I fixed the problems I found in `src/`, and the README interface is unchanged. All 7 tests pass (`npm test`), including new ones for each fix. The changes are uncommitted in the working tree.

**What was wrong and what changed**

1. **Declined cards were recorded as paid.** `runDaily` never checked the charge status, so it wrote an invoice, queued an email and advanced the billing date. Now a `declined` charge marks the subscription `past_due`, writes no invoice, sends no email, and leaves the date where it was.
2. **Double charges across the two servers.** Both servers run the daily job, and no idempotency key was sent. Each charge now uses the key `subscription-<id>-<period>`, so retries and the second server get the first result back. The invoice check, invoice insert, email enqueue and date advance run in one `BEGIN IMMEDIATE` transaction, and the date advance only applies if the date is still the one that was charged.
3. **One network error stopped the whole run.** A `network_error` now only affects that subscription. The rest are still charged, and the failed one is retried on the next run with the same key. `runDaily` still throws at the end if anything failed, so cron can see it.
4. **Month-end drift.** `setUTCMonth` turned Jan 31 into Mar 3. Dates now stay on the start day and clamp to shorter months (Jan 31 → Feb 28 → Mar 31). Start dates like `2026-02-31` are rejected.
5. **A single bad job blocked the queue.** A job that always fails (for example, an invalid address) was retried first forever. Jobs now count attempts, give up after 5 and are marked `failed`. Fresh jobs go before retries. The `attempts` column is added automatically on startup for existing databases, which I checked against an old-schema file.
6. **`cancel` could overwrite newer data.** It wrote back a whole row read earlier, which could undo the other server's date change. It now updates only the status.
7. **Missed runs were never charged.** The daily query matched the exact date only. It now matches dates on or before today, so a run that didn't happen is caught up.

**Decisions for you to confirm**

- Missed days are now caught up (item 7). If you'd rather not charge late, change `dueOn` back to `=`.
- Max attempts is 5 with no delay between attempts. I picked that number; it's easy to change.

**Before deploying tomorrow**

- **Check production data.** If the old code ran on both servers, it may already have duplicate invoices for the same subscription and period. I didn't add a unique index because it would fail at startup on that data. Also check for subscriptions whose `nextDate` drifted off their start day.
- **Past-due reactivation.** The provider caches a declined result per key. If support reactivates a `past_due` subscription without changing its period, the next run will replay the decline. There's no reactivation method in the README interface, so this needs a decision.
- **Jobs stuck in `running`.** If a server crashes mid-email, that job stays `running` forever. I didn't add recovery because the table has no timestamp to detect it.
- **Shared SQLite file.** This is only safe on a local disk or a shared volume that supports SQLite locking, not a network filesystem. I left WAL mode off because I couldn't check your storage setup.
- **Provider behavior.** The tests use a fake provider that follows `docs/provider.md`. I haven't run against the real provider or mail server.
