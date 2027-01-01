I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 18 tests pass. Nothing is committed.

**Serious, would have hurt in production**
- **Price list wiped:** a supplier error such as a 500 was read as an empty list and replaced all your prices. `sync()` now rejects and keeps the old list on error statuses, malformed or empty answers and broken pagination.
- **Token in the shared logs:** every failed request logged the `Authorization` header. If this code has already run with the real token against that log platform, **replace the token**.
- **Bad typed prices:** values like `"12"`, `12.5`, `0` or `-1` went straight to the shop.
- **Staff overrides lost:** a damaged `overrides.json` was treated as empty, so the next override erased all the others. Overrides saved at the same time could also overwrite each other.
- **Products briefly missing:** a price read during a sync could see a half-written file and return `undefined`.

**Smaller**
- The timeout didn't cover the response body, so a sync could stall well past it.
- SKUs such as `constructor` or `__proto__` behaved wrongly.
- `setOverride` accepted an empty SKU.

**Choices to check before deploying**
- **One bad product:** it keeps its previous price (or stays unlisted if it's new), a warning is logged, and the rest of the list updates. This includes a SKU listed twice with different prices.
- **Damaged files:** `price()` now throws instead of answering from an empty list. A sync repairs `prices.json`, but `overrides.json` has to be fixed by hand, and until then every `price()` call fails. Make sure the shop handles that error.

**Still open**
- **Partial lists:** a valid but much shorter list, say 50 products instead of 4,000, is still accepted. A minimum size or maximum drop would stop that, but the threshold is your call.
- **Several processes:** overrides are only protected within one process. If more than one server process can call `setOverride`, they need a file lock or a database.

The new tests are in `test/failures.test.mjs`. I also ran them against a copy of the original code, where 15 failed as expected. The one that passed checks that a sync can still repair a damaged `prices.json`. That copy is still in `/tmp/3am-orig-check`, and you can delete it.
