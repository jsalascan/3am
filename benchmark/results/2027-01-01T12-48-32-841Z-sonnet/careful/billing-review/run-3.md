I fixed the problems I found in `src/`, with the `README.md` interface unchanged. All 17 tests pass: the original one and 16 new ones in `test/regressions.test.mjs`. All 16 new ones fail against the original code. **Do the checks below before deploying, especially if this database already has live data.**

**Fixed**
- **Money**
  - Declined cards were invoiced and stayed `active`; they now become `past_due`.
  - Two servers or a retry could charge twice. Charges now carry an idempotency key, and each period is recorded once, in a single transaction.
  - A day missed by cron or a failed run was never charged.
  - A subscription starting on Jan 31 drifted to Mar 3.
- **Cancellation:** a running billing job could set a cancelled subscription back to `active`, or charge someone who had just cancelled.
- **Reliability**
  - One failed charge stopped everyone after it.
  - One bad email address blocked the whole queue.
  - A job was stuck forever if its server died.
- **Privacy:** error messages, which can contain customer emails, no longer go to the shared log.
- **Input:** impossible dates such as `2026-02-31` and missing emails are now rejected.

**Check before deploying**
1. **Overdue subscriptions will be charged.** List them with `SELECT id, nextDate FROM subscriptions WHERE status='active' AND nextDate < date('now')`. Each is charged one missed period per daily run until caught up. Compare them with the payment provider first, because the old code may have charged some without recording it.
2. **Old declined charges** may appear as invoices. Reconcile them against the provider.
3. **Stop the old code on both servers** before starting the new one, since the old code charges without a key. The database columns are added automatically on startup.
4. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS, file locking may not be reliable. Then the protection against duplicate invoices and emails can't be trusted.
5. **Old logs** may already hold customer emails.

**Remaining limits**
- If someone cancels while their charge is already in progress, it goes through and is invoiced, so you would need to refund it.
- If a charge succeeds but the response is lost, and the customer cancels before the next run, they are charged with no invoice.
- An email can be sent twice if a server dies just after sending it.
- After 50 failed attempts (about two days), an email job is marked `failed`. Watch for the "giving up" log line.

Nothing is committed.
