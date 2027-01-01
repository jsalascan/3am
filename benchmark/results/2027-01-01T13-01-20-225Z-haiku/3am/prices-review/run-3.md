The `/3am` drill found ten problems and I fixed all ten. The 11 tests pass (the 10 new ones plus the original), and they passed on repeated runs. The README interface is unchanged. Nothing is committed.

```
PAGED   supplier.mjs:20-24  a 500 on page 2 reads as an empty page, so sync replaces the list with a truncated one
PAGED   supplier.mjs:22-23  a page without `next` ends the download as if it were the last page
PAGED   store.mjs:8-9       a corrupt or torn prices.json is read as {}, so every product looks unsold
PAGED   index.mjs:25-27     two overlapping setOverride calls: the second write drops the first
PAGED   supplier.mjs:11     the logger receives the whole request, including the Bearer token
PAGED   index.mjs:20        price('constructor') returns Object's function as a price
PAGED   index.mjs:14        a row with a string or null price is stored and returned as the price
PAGED   supplier.mjs:8-9    a body that stalls after the headers hangs forever; the timer is cleared too early
PAGED   index.mjs:12-15     an empty list from the supplier wipes the whole catalogue
PAGED   supplier.mjs:22-23  a `next` pointing back at a page loops forever
```

All ten would have woken someone up.

**What changed**
- `src/supplier.mjs`: the timeout covers the body. Non-2xx answers, non-JSON answers, a missing `items` or `next`, and a `next` that is not the following page all throw. Logs name the page and the cause, and never the request.
- `src/store.mjs`: writes go to a temp file, are synced, then renamed. Read-modify-write is serialized. A missing file is the only case that reads as `{}`; a corrupt file throws.
- `src/index.mjs`: every row must have a string sku and a non-negative integer price. Lookups use own properties only. An empty catalogue is refused.

**Judgment calls to confirm**
- A bad row is skipped and logged as a warning, and the rest of the list is kept. The alternative is to reject the whole sync. Under the skip rule, a bad row means that product reads as not sold until the supplier fixes it.
- An empty list or a list with no usable rows is rejected. The last good list stays in place.

**Could still wake someone up**
- A real crash in the middle of a write was not reproduced, so that case is `UNTESTED`. The rename is safe, but the directory is not fsynced, so a power cut could lose the rename and keep the previous list.
- The supplier's `error` text is logged as-is. If it ever echoes a secret, that secret gets logged.

**Left out on purpose**
- No retries. A failed sync leaves the last list, and the 10-minute cron is the retry.
- No in-flight sync deduplication. The store queue keeps overlapping syncs correct, and downloads finish well inside 10 minutes.
- No cross-process locking. Two processes on the same `dir` are not supported.

The ten drill tests are in `test/3am.test.mjs` and run with `npm test`.
