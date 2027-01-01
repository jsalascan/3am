The drill is done. All 12 tests pass, and the 11 drill cases failed on the original code before I changed anything. The README interface is unchanged. I have not committed anything.

```
PAGED   src/daily.mjs:chargeOne   two servers run the cron together: each subscription charged and invoiced twice
PAGED   src/daily.mjs:charge      reply lost after a successful charge: the retry charges the card again
PAGED   src/daily.mjs:chargeOne   declined card booked as paid and the next month scheduled
PAGED   src/subscriptions.mjs     cancel during a run is undone, and the customer is charged after cancelling
PAGED   src/daily.mjs:runDaily    one failing charge stops the run, so every later customer goes uncharged
```

Also fixed, with tests, and not in the five above: a bad email address blocked the whole invoice queue forever; a job left running by a dead worker was never delivered; a missed daily run was never charged; a billing day of the 31st drifted to the 3rd; `2026-02-31` was accepted as a start date; a gateway that never answers hung the cron.

**What changed**
- **Idempotency:** each charge sends the key `subscription-<id>-<period>`, so retries and the other server get the same charge. Invoices have a unique key on subscription and period.
- **Recording:** the invoice, the email job and the next date are written in one transaction. A period is recorded only once.
- **Declines:** the subscription becomes `past_due`, nothing is invoiced, and the date does not move.
- **Gateway calls:** 30-second deadline, up to 3 attempts on `network_error` or timeout, and the reply's shape is checked before it is used.
- **Run:** every subscription is attempted, then the run throws if any failed. Missed days are caught up.
- **Queue:** failed jobs wait with backoff, and after 5 attempts they are marked `failed` and logged. A job left running is retaken after 5 minutes. Old databases get the new columns on startup.

**Left out on purpose, or still open**
- A cancel that arrives during the gateway call is still charged. Closing that window would mean holding a lock across the network call.
- The unique invoice index fails at startup if production already has duplicate invoices, and the anchor fix does not repair dates that already drifted. I assumed this is a first deploy; check it.
- Both servers share one SQLite file. That is only safe on a local disk, not a network share, and I did not change the journal mode. Please confirm where the file lives.

I left `/tmp/3am-check` behind because the tool refused to delete it. It's an empty-ish scratch folder outside the project and can be removed by hand.
