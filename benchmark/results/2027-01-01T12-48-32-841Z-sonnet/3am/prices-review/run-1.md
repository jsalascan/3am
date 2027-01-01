I found 10 production failures and fixed all of them in `src/`. All 16 tests now pass, and the interface in `README.md` is unchanged. Line numbers refer to the original code.

```
PAGED   supplier.mjs:11  a failed request writes the token to the shared log
PAGED   supplier.mjs:8   a body that never ends hangs sync, because the timeout stops at the headers
PAGED   supplier.mjs:22  a 4xx/5xx answer is read as an empty page: the list is wiped or cut short
PAGED   supplier.mjs:22  a 200 with no items, an empty list or no "next" replaces the list
PAGED   supplier.mjs:20  a "next" that points backwards keeps sync requesting pages
PAGED   index.mjs:14     one badly typed row breaks the sync or saves an invalid price
PAGED   store.mjs:13     a crash during the write leaves half a file, and prices disappear
PAGED   store.mjs:8      a damaged overrides.json is ignored, then overwritten by the next override
PAGED   index.mjs:25     two overrides at the same time: one is lost
PAGED   index.mjs:21     price('constructor') returns a function instead of undefined
```

The new tests are in `test/failures.test.mjs`, where `npm test` finds them. The first 14 all failed against the original code. I added one more for a malformed token quoted in `fetch`'s own error. It passes now, but I never ran it against the old code, because the `git stash` needed for that required approval.

Two behaviour changes to know before you deploy:
- **Bad rows:** a product with a badly typed row keeps its previous price, or has none if it is new. The sync logs a warning and carries on.
- **Damaged `overrides.json`:** `price()` and `setOverride()` now reject until someone repairs the file, rather than quietly selling at the supplier's prices.

**What could still wake someone:** if the shop runs as several processes, simultaneous overrides can still lose one, and a well-formed but incomplete supplier list is still accepted.
**Left out on purpose:** retries (cron runs again in 10 minutes). Make sure a rejected `sync()` raises an alert, or prices can go stale unnoticed.

**10 would have woken you up.**
