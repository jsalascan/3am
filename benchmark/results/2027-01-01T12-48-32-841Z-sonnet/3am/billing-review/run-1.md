I fixed everything the tests caught, all in `src/`. The 17 failure tests failed on the old code and pass now, as do the original test and a new database upgrade test (19/19). The interface in `README.md` is unchanged.

Line numbers refer to the code before the fix:

```
PAGED  daily.mjs:5          both servers run the cron: customer charged twice
PAGED  daily.mjs:5          server dies after a charge: charged again on the next run
PAGED  daily.mjs:5          declined card gets an invoice and stays active
PAGED  daily.mjs:5          unreadable gateway reply is treated as paid
PAGED  daily.mjs:5          gateway never answers: the run hangs
PAGED  daily.mjs:5          network error: no retry, customer not charged
PAGED  daily.mjs:6          a failed write halfway leads to a duplicate invoice
PAGED  daily.mjs:21         one failing customer stops everyone after them
PAGED  daily.mjs:21         customer cancels during the run and is still charged
PAGED  db.mjs:34            cancel during a charge is overwritten back to active
PAGED  db.mjs:38            a missed day is never billed
PAGED  dates.mjs:5          the 31st skips past February and drifts
PAGED  subscriptions.mjs:5  2026-02-31 is accepted as a start date
PAGED  worker.mjs:10        mail server never answers: the worker hangs
PAGED  worker.mjs:14        one bad address blocks every other email
PAGED  db.mjs:54            server dies while sending: the job is stuck for good
PAGED  worker.mjs:13        email addresses and keys can reach the shared logs
UNTESTED  db.mjs:4          two servers on one SQLite file: needs your real storage
```

**Before you deploy**
- **Shared file:** if the two servers reach the SQLite file over a network filesystem such as NFS or SMB, locking can fail and the database can be corrupted. [SQLite advises against this](https://www.sqlite.org/useovernet.html). Check this first.
- **Stop both servers before upgrading.** An old process running next to a new one can still double charge.
- **If production already has data**, run `SELECT id, nextDate FROM subscriptions WHERE status='active' AND nextDate < date('now')`. The new code will charge these, one month per daily run. Compare them with the provider's records first, because the old code sent no idempotency key and may have charged some without recording it.
- **Old declines:** the old code wrote invoices for declined cards too, so check existing invoices against the provider.

**Behavior changes**
- `runDaily()` now tries every customer, then throws one error listing the IDs that failed.
- Logs show error codes instead of messages.
- A failing email is retried with growing waits for about a day, then marked `failed`.
- A start date in the past is now billed, one month per run, until it catches up.

**What could still wake you:** calling `subscribe` twice creates two subscriptions; preventing that needs a request ID, which would change the interface.
If a charge's reply is lost and the customer cancels before a retry records it, they've paid with no invoice; the error log gives the subscription ID.
A crash just after sending can send an invoice email twice.

**17 of these would have woken you up.**
