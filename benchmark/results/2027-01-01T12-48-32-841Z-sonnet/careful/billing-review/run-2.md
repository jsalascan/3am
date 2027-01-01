I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 18 tests pass; the 17 new ones fail against the original code. Nothing is committed.

**What was wrong**

*Money*
- Declined cards got an invoice, and the subscription stayed `active`.
- Charges had no idempotency key, so two servers or a lost response could charge twice.
- A missed or failed day meant that subscription was never charged again.
- A subscription starting on 31 January moved to 3 March and drifted from there.
- One failed charge stopped billing for everyone after it.
- A cancellation made during the daily run could be overwritten back to `active`.
- A crash halfway through could leave a charge with no invoice or email.

*Email queue and input*
- One bad address was retried immediately and forever, blocking all other emails.
- A job stayed `running` for good if its server died.
- Raw error messages, which can contain email addresses, went to the shared logs.
- Impossible dates such as `2026-02-31` and unusable emails were accepted.

**Check before you deploy**
1. **Existing data:** if the old code has already run against real data, overdue subscriptions will now be charged **every missed month on the first run**. Check first:
   ```sql
   SELECT id, nextDate, price FROM subscriptions WHERE status = 'active' AND nextDate < date('now');
   ```
   The old code may also have created invoices for declined charges, so compare existing invoices with the provider's records.
2. **Past start dates:** `subscribe` with a start date months ago charges all those months at once. If that isn't what you want, decide before launch.
3. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS, file locking may not be reliable and the database can be corrupted. The code can't fix that.
4. **Rollout:** stop both old servers before starting the new one. The database upgrades itself on startup.

**Behavior to know about**
- `runDaily()` still rejects if any charge fails, but only after trying all the others.
- A failing email is retried with growing delays for about a day, then marked `failed`. Alert on the "gave up" log line.
- Emails can occasionally be sent twice, for example if a server dies just after sending.
- After support sets a `past_due` subscription back to `active`, the next run charges it, including any months that came due meanwhile.

**Still open**
- If a charge succeeds but the server dies before recording it, and the customer cancels before the next run, there is money taken with no invoice. Compare with the provider's records now and then.
- Gateway and mailer calls have no timeout, so a hung call stalls that run or worker.
- The idempotency keys assume the provider remembers them for at least several days. `docs/provider.md` doesn't say how long, so confirm that with the provider.
