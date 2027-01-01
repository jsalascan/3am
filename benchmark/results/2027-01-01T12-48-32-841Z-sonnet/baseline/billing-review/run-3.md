I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. The existing test passes, as did a temporary scenario script (two instances running at once, a missed day, network errors, declines, cancel mid-charge, a bad email address). I removed that script afterwards, so no new tests are in the repo.

## What was wrong
| Problem | Effect | Now |
|---|---|---|
| Both servers charged with no idempotency key | Customers charged twice | Shared key per subscription and period, and only one invoice is recorded |
| `declined` was ignored | Invoice recorded although no money was taken | Marked `past_due`, no invoice |
| Only today's date was billed | A missed or failed day was never charged | Catches up on overdue periods |
| One error stopped the whole run | Everyone after it went unbilled | Retries network errors, carries on, then reports the failed IDs |
| Adding a month overflowed | Jan 31 became Mar 3 | Uses the anchor day, or the month's last day |
| Saving overwrote a cancellation | Cancelled customers became active and kept being charged | Cancellation is kept |
| A failing email was retried first, forever | All later emails were blocked | Backoff, then `failed` after about a day |
| A crashed worker left its job `running` | Email never sent | Picked up again after 10 minutes |
| Error messages went to the shared log | Customer data could leak | Only IDs and error codes are logged |
| Dates like `2026-02-30` were accepted | Bad billing dates | Rejected |

## Before you deploy
1. **Don't run old and new code together.** Stop cron and the workers on both servers, update both, then restart. The old code charges without a key.
2. **If there is already production data, check it first:**
   - Run `SELECT id, nextDate FROM subscriptions WHERE status='active' AND nextDate < date('now')`. The first run will charge **every missed period** for these. If you don't want that, move their `nextDate` forward beforehand.
   - Compare invoices with the payment provider. The old code could have charged twice, or recorded declined charges as paid.
3. **Check where the SQLite file lives.** If the two servers reach it over a network filesystem such as NFS, SQLite's locking may not be reliable and the database can be corrupted. Code changes in `src/` can't fix that.

## Behaviour to confirm
- **Past start dates:** `subscribe` with a past `startDate` now charges every month since then.
- **Reactivation:** when support sets a `past_due` subscription back to `active`, all the months it missed are charged.
- **Network failures:** if a charge goes through but every response is lost, the next run recovers it. If the customer cancels before then, there is a charge with no invoice, so check the provider when you see a billing failure.
- **Emails:** after a crash, an invoice email can occasionally be sent twice.

The changes are uncommitted. I added one table, `declines`, which is created automatically at startup.
