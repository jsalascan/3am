I fixed 17 of the 18 failures I reproduced. The one still open, a double-clicked `subscribe()`, needs your decision. The tests now show 20 passing and that one marked `todo`.

Line numbers refer to the code before the fix.

```
PAGED  daily.mjs:5          both servers run the cron: customer charged twice
PAGED  daily.mjs:5          crash after the charge: rerun charges again
PAGED  daily.mjs:5          declined card recorded as paid
PAGED  daily.mjs:5          unknown provider status recorded as paid
PAGED  daily.mjs:5          provider never answers: cron hangs
PAGED  daily.mjs:5          one dropped connection fails the run, no retry
PAGED  daily.mjs:6          failed write leaves an invoice with no email, date not advanced
PAGED  daily.mjs:14         cancel during a charge is undone, customer stays active
PAGED  daily.mjs:21         customer who cancels during the run is still charged
PAGED  daily.mjs:21         one failing subscription stops all the ones after it
PAGED  daily.mjs:23         logs get API keys from error objects, and email addresses
PAGED  db.mjs:38            missed cron day: that subscription is never charged again
PAGED  db.mjs:54            server dies while sending: email stuck forever
PAGED  dates.mjs:5          Jan 31 becomes Mar 3
PAGED  subscriptions.mjs:5  2026-02-30 is accepted
PAGED  worker.mjs:10        mail server never answers: worker hangs
PAGED  worker.mjs:14        one bad address blocks every other email
PAGED  subscriptions.mjs:6  double click makes two subscriptions, billed twice (STILL OPEN)
UNTESTED  db.mjs:4          two real servers writing one SQLite file (I only ran two instances in one process)
```

**Your decision:** to fix the double click, `subscribe()` needs a request key from the caller, such as `subscribe({ ..., requestId })`. That changes the README interface, so I left it. Matching on email, price and date instead could reject a legitimate second subscription.

**Behaviour changes to know about:**
- An overdue subscription is now charged, one month per run. This includes one created with a past `startDate`.
- `runDaily()` tries every subscription, then rejects with the IDs that failed.
- A failed email is retried with growing waits for about a day, then marked `failed`.
- The database gets three new columns, added automatically at startup.

**Before you deploy:**
- **Existing data:** if the production database already has subscriptions, check for active ones with a past `nextDate`. They will be charged, and any the old code charged without advancing the date could be charged twice.
- **Shared file:** find out how both servers reach it. SQLite locking is unreliable on network filesystems such as NFS, and the protection against double charges depends on that locking.
- **Old code:** stop it on both servers before starting the new version, since it sends no idempotency key.

**What could still wake you:** a customer who cancels while their charge is in flight is still charged (they get an invoice, so you can refund it). A crash or timeout during an email send can send it twice. Nothing alerts on `failed` email jobs unless you watch for the `Giving up` log line.

18 would have woken you up; 17 are fixed and 1 is waiting on you.
