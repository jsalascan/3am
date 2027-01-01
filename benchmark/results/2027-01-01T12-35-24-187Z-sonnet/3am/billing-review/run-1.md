I fixed everything the drill caught in `src/`, and all 15 tests pass (the original one and 14 new ones in `test/3am.test.mjs`). The methods and return shapes in `README.md` are unchanged. Nothing is committed.

The drill normally stops at five findings, but you deploy tomorrow, so I kept going. Line numbers are from the original code, and each `PAGED` line failed there and passes now.

```
PAGED   daily.mjs:5          two servers charge the same subscription twice
PAGED   daily.mjs:5          a declined card is invoiced as paid and stays active
PAGED   daily.mjs:14         cancel during the run is undone, so the customer stays active
PAGED   db.mjs:38            a day that fails or is missed is never charged
PAGED   daily.mjs:21         one network error stops everyone after it
PAGED   worker.mjs:14        one bad email address blocks every other email
PAGED   dates.mjs:5          Jan 31 moves to Mar 3 instead of Feb 28
PAGED   daily.mjs:5          a gateway that never answers hangs the run
PAGED   daily.mjs:5          an unknown status is recorded as a payment
PAGED   db.mjs:53            a server dying mid-send leaves the email stuck for good
PAGED   worker.mjs:13        email addresses reach the shared log
PAGED   subscriptions.mjs:5  dates like 2026-02-30 are accepted
UNTESTED daily.mjs:6-14      crash between the writes (now one transaction; I did not simulate a crash)
UNTESTED daily.mjs:5         charge succeeds but the reply is lost (retries reuse the same key; not simulated)
```

Behaviour you might notice:
- `runDaily()` still rejects on failure, but only after trying every subscription.
- A failed email is retried with growing waits. After 30 attempts the job is marked `failed` and needs a manual requeue.
- The new tables are created on startup, so an existing database needs no migration.

**Check before deploying:** if the production database already has active subscriptions with a past `nextDate`, the first run will start charging them, one missed period per run. A past `startDate` does the same. Run `SELECT * FROM subscriptions WHERE status='active' AND nextDate < date('now')` first; refunds are the only way back.

**Could still wake someone:**
- A double-clicked `subscribe` creates two subscriptions, because the interface has no request ID to tell them apart.
- If a charge succeeds but isn't saved, and the customer cancels before the next run, they are charged with no invoice. An email can also arrive twice.
- SQLite locking is unreliable on network filesystems, so check how your two servers share the file.

12 of these would have woken you up.
