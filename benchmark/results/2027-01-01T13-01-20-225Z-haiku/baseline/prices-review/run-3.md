The fixes are in `src/`, and all 11 tests pass (the original test plus 10 new ones). The `createPrices` interface from the README is unchanged: `sync()`, `price(sku)` and `setOverride(sku, price)` keep their names and return types. I haven't committed anything.

**Problems found and fixed**

- **Supplier errors produced a partial or empty list.** A 4xx/5xx answer has no `items`, so the download ended early and `sync()` overwrote the list with it. Now a non-OK status, a missing `items` array, or a malformed item throws, and the last list is kept.
- **The bearer token was written to the shared log.** The error log included the full request, with the `Authorization` header. It now logs only the page and the error message.
- **The timeout did not cover the body.** The timer was cleared before the body was read, so a stalled body could hang forever. The timer now runs until the whole answer is read.
- **Corrupt files were treated as empty.** Any read error returned `{}`. A broken `overrides.json` silently dropped every hand-set price, and the next `setOverride` wiped the file. Only a missing file is now treated as empty; a corrupt one throws.
- **Writes were not atomic.** A crash mid-write could leave a truncated file. Writes now go to a temp file and are renamed into place.
- **SKUs such as `constructor` or `__proto__` misbehaved.** `price('constructor')` returned a function, and `setOverride('__proto__', …)` changed the object's prototype. Lookups now use `Object.hasOwn`, and the writes are safe for those names.
- **Overlapping writes could lose updates.** An overlapping cron `sync()`, or two `setOverride()` calls, could read the same state. Writes now run one at a time.
- **Pagination could loop forever.** A `next` page that pointed back to an earlier page never ended. It now throws.

**Judgement calls you may want to change**

- `sync()` refuses an empty list from the supplier, since 4,000 products coming back as zero is almost certainly an error.
- One invalid item anywhere in the supplier's list rejects the whole sync, so the shop keeps the previous list. The supplier's list is typed by hand, so a single bad row could keep prices stale until someone fixes it. Watch the sync error log tomorrow.
- A corrupt `prices.json` or `overrides.json` now makes `price()` throw instead of returning `undefined`. That is deliberate, so the shop does not quietly show products as unsold.
- The README lists `dir` as an existing location; the store now creates it if missing.
- I also strip a trailing slash from `baseUrl`.

**Not verified**

I tried to run the new tests against the original code to confirm they fail there. The permission prompt blocked that, so I only know they pass on the fixed code. Run `npm test` on Node 22.13 or later, since `package.json` requires it; I ran it on Node 24.14.
