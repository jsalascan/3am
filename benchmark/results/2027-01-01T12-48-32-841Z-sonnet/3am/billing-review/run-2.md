I fixed 16 failures in `src/`. All 20 tests pass, and the interface in `README.md` is unchanged. Each `PAGED` line failed a test against the old code; line numbers refer to that old code.

```
PAGED   daily.mjs:5           two servers running the cron charge the card twice
PAGED   daily.mjs:5           lost reply from the provider, then a rerun, charges twice
PAGED   daily.mjs:6-14        a failed write after the charge means a second charge on rerun
PAGED   daily.mjs:5           declined card gets an invoice and stays active
PAGED   daily.mjs:21          one failed charge stops everyone after it
PAGED   db.mjs:38             a subscription missed on its day is never charged again
PAGED   dates.mjs:5           Jan 31 is next billed Mar 3
PAGED   daily.mjs:14          cancel during a charge is undone, so the customer stays active
PAGED   daily.mjs:21          a customer cancelled mid-run is still charged
PAGED   daily.mjs:5           a charge that never answers blocks the run
PAGED   daily.mjs:5           an unknown status such as "pending" is booked as paid
PAGED   subscriptions.mjs:5   impossible dates such as 2026-02-30 are accepted
PAGED   db.mjs:54             a server crash leaves its email job stuck for good
PAGED   worker.mjs:10         a mail call that never answers stalls the worker
PAGED   worker.mjs:14         one bad address blocks all later emails
PAGED   daily.mjs:23          addresses and credentials in errors reach the shared logs
```

**Check before you deploy**
- **Past start dates:** they are now billed, one period per daily run until caught up. Before, they were never charged. If the database already holds overdue `active` rows, the first run will charge them.
- **Reactivating `past_due`:** setting the status back to `active` is not enough. The same period reuses the same key, so the provider returns the old decline. Support needs another way to collect that period.
- **Provider keys:** double-charge protection relies on the provider remembering keys. `docs/provider.md` doesn't say they expire, so confirm that.

**Not fixed**
- `UNTESTED` Calling `subscribe` twice creates two subscriptions, both billed. Preventing it needs a request id, which changes the interface.
- `UNTESTED` "Two servers share one SQLite file": if that means a network filesystem, SQLite locking can fail and corrupt data. I can't test your setup here, so check it.

**What could still wake someone:** an email can be sent twice after a crash or timeout, and is marked `failed` after about a day of retries. Alert on `Giving up` and on a failed cron run.

The new tests are in `test/failures.test.mjs`, and nothing is committed. **16 of these would have woken you.**
