I fixed all 12 failures in `src/`. All 14 tests now pass: the original one, the 12 that failed before my changes, and a recovery check. The interface in `README.md` is unchanged.

Line numbers refer to the original code:

```
PAGED  supplier.mjs:11  a failed request writes the supplier token to the shared log
PAGED  supplier.mjs:22  a 503 answer counts as an empty list and wipes all prices
PAGED  index.mjs:15     an empty list from the supplier wipes all prices
PAGED  supplier.mjs:23  an answer missing "next" saves a partial list
PAGED  store.mjs:14     a sync interrupted mid-write leaves every product "not sold"
PAGED  store.mjs:9      a damaged price file reads as "we do not sell it"
PAGED  store.mjs:9      setting a price over a damaged overrides file erases the other hand-set prices
PAGED  index.mjs:25     prices set by hand at the same time overwrite each other
PAGED  supplier.mjs:8   a stalled response body hangs the sync past the timeout
PAGED  supplier.mjs:23  a "next" page that goes backwards is followed again instead of rejected
PAGED  index.mjs:14     one null row stops the whole sync, and bad prices are saved as they are
PAGED  index.mjs:21     price('constructor') returns a function instead of undefined
```

Behaviour that changes in production:
- **Bad supplier rows:** the product keeps its last good price, or stays unlisted if it never had one. The rest sync, and the bad rows are logged as a warning.
- **Damaged files:** `price()` and `setOverride()` now reject and name the file. The next sync rebuilds `prices.json`, but `overrides.json` has to be repaired by hand.
- **Empty lists:** `sync()` rejects if there isn't a single valid price, and keeps the old list.

The new tests are in `test/failures.test.mjs`, and `npm test` runs them. The interrupted-write test uses `sh` and `ulimit`, so it won't run on plain Windows. Nothing is committed.

**Before you deploy:** if the old code has run anywhere that logs to the shared platform, rotate the supplier token.

Could still wake someone: a well-formed but much shorter list is accepted, and hand-set prices are only protected from overlapping writes within one process, so check that the shop doesn't write them from several.
Left out on purpose: retries (the cron runs again in 10 minutes), a file lock across processes, and a minimum list size.

**12 would have woken you up.**
