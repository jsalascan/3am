I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. Before deploying, check the first two items under "Before you deploy".

**Fixed**

| Problem | Now |
| --- | --- |
| The two servers both charged the same subscription | Charges carry an idempotency key, and each period gets one invoice and one email job |
| Declined cards got an invoice and stayed `active` | They become `past_due`, with no invoice |
| Cancelling during the daily run was overwritten with `active` | It stays `cancelled` |
| Jan 31 was followed by Mar 3 | It's followed by Feb 28, then Mar 31 |
| A missed cron day meant that period was never charged | Overdue subscriptions are charged, one period per run |
| One charge error stopped the whole run | The others still get charged, and `runDaily` still rejects at the end |
| A failing email blocked the queue | Retries back off, and the job is marked `failed` after 12 attempts |
| A server dying mid-job left the job stuck | It's picked up again after 10 minutes |
| Error messages could put email addresses in the shared logs | Only the error code or type is logged |

`subscribe` now also rejects past dates, impossible dates such as Feb 31, and emails without `@`.

The existing test passes. In throwaway scripts I also checked two real processes on one database (100 subscriptions, 100 invoices), upgrading tables made by the old code, network errors and job recovery. The payment provider and mailer were fakes, and I added no tests to the repo.

**Before you deploy**
1. **Idempotency keys:** ask the provider whether a second call made *while the first is still running* also returns the first result, and how long keys are kept. `docs/provider.md` says neither, and double-charge protection depends on it.
2. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS, SQLite's locking can't be relied on. That risks corruption and breaks the protections above.
3. **Existing data:** if there's already a production database:
   - Startup will fail if it holds duplicate invoices for a period.
   - Overdue `active` subscriptions will start being charged.
   - Declines already recorded as paid won't be corrected.
4. **Rollout:** stop the old code on both servers before starting the new, because the old code charges without a key.

**For operations**
- **Reactivating a `past_due` customer:** setting `status` back to `active` charges the unpaid period, then one later missed period per day. If those months shouldn't be billed, support should also move `nextDate` forward.
- **Failed emails:** alert on the "giving up" log line. An email can also occasionally be sent twice if a server dies just after sending it.
- **Rare gap:** if a charge succeeds but the response is lost, and the customer cancels before the next run, they've paid with no invoice. Reconciling against the provider's records would catch that.

Nothing is committed. There is one new file, `src/errors.mjs`.
