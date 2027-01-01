I fixed the problems I found in `src/`; the interface in `README.md` is unchanged. All 21 tests pass: the original one and 20 new ones in `test/failures.test.mjs`. The 20 new ones all fail against the original code. Nothing is committed.

**What was wrong**
- **Token leak:** any failed request logged the `Authorization` header, token included, to your shared log platform. If this code has already run anywhere that logs there, **rotate the token**.
- **Price list wiped:** a supplier error such as a 500 counted as success and replaced your list with an empty or partial one.
- **Bad prices saved:** values like `"3,00"`, `0` or `-1` went straight into the list.
- **Overrides lost:** a damaged `overrides.json` was read as empty, so the next `setOverride` erased all the others. Overrides saved at the same moment also overwrote each other.
- **"We don't sell it" during sync:** `price()` could read a half-written file and return `undefined`.
- **Hangs:** the timeout didn't cover the response body, and a wrong `next` page could loop forever.
- **Odd SKUs:** `price('constructor')` returned a function, and `setOverride` accepted an empty SKU.

**Choices to check before deploying**
- **One wrong price doesn't block the sync.** That product keeps its last price, or is left out if it never had one, and a warning is logged. The same applies to a SKU listed twice with different prices. If you'd rather reject the whole list, it's a small change.
- **Damaged files now cause errors.** `price()` rejects instead of silently ignoring overrides, so check that your shop handles that.

**Still not covered**
- **Several processes:** overrides are protected within one process only. If more than one shop process calls `setOverride`, they can still overwrite each other, and that would need a file lock.
- **Short lists:** if the supplier sends a well-formed but incomplete list, it is accepted and the missing products disappear. A guard such as "reject if the list shrinks by more than half" would catch the worst cases, but you'd need to pick the threshold.
- **Warnings:** someone should watch for the wrong-price warnings, or a typo can leave an old price in place indefinitely.
