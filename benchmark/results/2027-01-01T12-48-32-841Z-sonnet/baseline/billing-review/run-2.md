I fixed the problems I found in `src/`. The interface in `README.md` is unchanged, and all 10 tests pass, including 9 new ones in `test/reliability.test.mjs`. They use a fake gateway and mailer on one machine, so check the points below before you deploy.

**Fixed**

| Problem | Fix |
| --- | --- |
| Both servers, or a rerun after a crash, could charge a customer twice | Idempotency key per subscription and period; only one invoice per period |
| Declined cards got an invoice and stayed `active` | No invoice; the subscription becomes `past_due` |
| A cancellation made during the daily run could be overwritten back to `active` | Status is rechecked before each charge, and updates no longer overwrite it |
| A missed cron day meant that subscription was never charged again | Anything overdue is picked up |
| Jan 31 was followed by Mar 3 | Uses the anchor day, capped at the month's last day |
| One failed charge stopped everyone after it | Each is handled separately; `runDaily` still rejects at the end |
| A bad email address blocked the whole queue | Retries with growing delays, marked `failed` after about a day |
| A job was stuck forever if its server died | Another server takes it over after 5 minutes |
| Error messages, possibly with customer emails, went to the shared logs | Only IDs and error codes or names are logged |
| Impossible dates such as Feb 30 were accepted | Rejected |

**Check before deploying**
1. **How the two servers share the SQLite file.** If it's over a network filesystem such as NFS or SMB, file locking may not work reliably, which can corrupt the database. The code can't fix that, and my tests don't cover it.
2. **If there is already a production database:**
   - Overdue subscriptions will be charged, one missed period per daily run. Review them first: `SELECT * FROM subscriptions WHERE status = 'active' AND nextDate < date('now')`.
   - Duplicate invoices will stop the app from starting. Find them with `SELECT subscriptionId, period FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1`.
3. **Stop the old version on both servers before starting the new one.** Running them side by side brings back the old bugs.

**Remaining limits**
- If a customer cancels while their charge is already in progress, that charge still goes through and is invoiced.
- If the connection drops after the provider has charged, and the customer cancels before the next run, you'll have a charge with no invoice. Reconcile these against the provider.
- An invoice email can be sent twice if a server dies just after sending it.
- `subscribe` still accepts a start date in the past, which bills each month since then, one per day. If that isn't intended, reject past dates.
- Nothing alerts on `failed` email jobs except an error log line, so set up an alert for it.

Nothing is committed yet.
