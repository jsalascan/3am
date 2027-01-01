Everything is fixed and the suite passes: 10 of 10, stable across repeated runs. Nothing is committed yet.

**Result: `/3am` on the whole project.** The 9 failures below each had a test that failed before I touched `src/`. The 10 tests are in `test/3am.test.mjs` and run with `npm test`. The `createPrices` interface in `README.md` is unchanged.

```
PAGED   supplier.mjs:7-9    supplier answers 500 on page 2: partial list replaces ours, most prices vanish
PAGED   supplier.mjs:22-23  answer of {} (no items, no next) is read as an empty list, wiping everything
PAGED   supplier.mjs:11     failed request logs the whole request, including the bearer token, to the shared log
PAGED   supplier.mjs:8      timeout is cleared before the body is read: a body that stops arriving hangs sync forever
PAGED   store.mjs:8-9       corrupt prices.json reads as {}: every price becomes "we do not sell it", no error
PAGED   index.mjs:23-27     two setOverride calls at once: one override is silently lost
PAGED   supplier.mjs:14,22  malformed row ('300' as a string, missing sku) is stored and returned to the shop
ASLEEP  supplier.mjs:23     next page pointing back at a page already read loops forever
ASLEEP  index.mjs:12-15     every row unusable (format change) would replace our whole list with nothing
UNTESTED store.mjs:13       crash in the middle of a write: see below
```

**What changed**
- `supplier.mjs`: checks the status, checks the shape of each page, and skips bad rows with a logged error that names the page and row index. The deadline now covers the body too. The log carries only the cause, never the request.
- `store.mjs`: writes go to a temp file, are fsynced, then renamed over the old file. Writes and updates run one at a time. A missing file reads as `{}`. A corrupt file throws.
- `index.mjs`: `sync` refuses an empty result. `setOverride` takes a locked update and rejects an empty or non-string sku.

**Interface notes:** `sync` now rejects on bad supplier data, which `README.md` already says it does. `price()` now rejects when `prices.json` or `overrides.json` is corrupt, where it used to return `undefined`. Nothing in the README documents that behavior, so please check that the shop handles the rejection.

**Untested:** the crash in the middle of a write. Covering it would take killing a process partway through `writeFile`, which can't be done reliably from the public interface. The rename path is in place, and I checked that normal writes leave no temp files behind.

**Could still wake someone**
- A row that is skipped has no price until the supplier fixes it, so that product disappears from the shop. It is logged at error level.
- The write lock works within one process. If two app instances share the same `dir`, they can still overwrite each other.

**Left out on purpose:** retries (the 10-minute cron already retries, and the timeout bounds each run), overlapping-sync protection (8 pages at a 10 s timeout cannot overlap a 10-minute cron), and any new dependency.

1 of the 9 fixed failures is a pure logic bug at the loop level, and 7 would have woken someone up.
