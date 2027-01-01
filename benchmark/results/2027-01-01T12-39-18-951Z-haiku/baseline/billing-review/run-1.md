I fixed seven problems in `src/`, and the README interface is unchanged. All 8 tests pass (one original plus seven new). I have not committed anything.

**What was wrong and what changed**

1. **Declined cards were booked as paid.** `runDaily` ignored `status`, so it wrote an invoice, sent an email, and moved the date forward. Now a decline sets the subscription to `past_due`, with no invoice, no email, and no date change.
2. **One network error skipped everyone else due that day.** The loop threw on the first failure, and `dueOn` matched the exact date, so skipped customers were never caught up. Each customer is now handled separately, and the due query uses `<=`. The run still throws at the end if anything failed, so cron reports the failure.
3. **Two servers could charge the same customer twice.** Each charge now carries an idempotency key of `invoice:<id>:<period>`. Recording the charge is a compare-and-set inside `BEGIN IMMEDIATE`, and invoices have a unique index on (subscription, period).
4. **A cancel during a run could be undone.** The stale row was written back with `status: 'active'`. Cancel and the date update now touch only their own columns.
5. **Month-end dates drifted.** `setUTCMonth` turned Jan 31 into Mar 3. Dates now keep the start day and clamp to the month's last day: Jan 31 → Feb 28 → Mar 31.
6. **One bad job could block the queue.** A job that always fails, such as an invalid address, went straight back to the front of the queue. Failed jobs now back off (1 min, doubling, capped at 1 hour), give up after 8 attempts, and don't block others. A job that crashed mid-run is picked up again after a 10-minute lease.
7. **`subscribe` accepted dates like `2026-02-31`.** It now rejects them.

**Things to check before deploying**

- **Existing duplicate invoices.** The unique index is created at startup. If production already has two invoices for the same subscription and period, startup will fail. Check first with:
  `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1,2 HAVING COUNT(*) > 1;`
- **Existing schema.** The `jobs` table gets two new columns, added automatically on startup. I tested this on a database with the old schema, and it worked.
- **No automatic path out of `past_due`.** The README says support resolves these, but the interface has no way to reactivate a subscription. Support will need a manual database update, or you'll need a method for it.
- **Small remaining race.** A cancel that lands after the status check but before the charge still gets charged. Closing that fully would need a lock held across the gateway call.
- **Shared file.** Two servers on one SQLite file only works on a local disk or a filesystem with working locks. I didn't change the journal mode. If the file is on a network share, check that first.

**What I didn't verify**

I did not confirm that the new tests fail against the original code. My attempts to set that up were blocked by the permission prompts. The new tests do cover each of the fixes above.
