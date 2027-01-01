I fixed the problems in `src/`, and the interface in `README.md` is unchanged. The existing test passes, as do my temporary checks for the failure cases, all against a local fake supplier. Nothing is committed.

**What was wrong**
- **Token leak:** any failed request wrote the `Authorization` header, token included, to your shared log platform. **If the old code has ever run with real logging, ask the supplier for a new token and purge those log entries.**
- **Price list wiped:** a 401 or 500 from the supplier counted as a successful sync and replaced your list with an empty or partial one.
- **Timeout:** it stopped counting once the response headers arrived, so a stalled response could hang well past it.
- **Bad supplier data:** typos such as `"12"` or `-1` were saved as prices.
- **Damaged files:** an unreadable file was treated as empty, so the next `setOverride` would erase all your other manual prices.
- **Concurrent writes:** simultaneous overrides could lose one, and readers could see a half-written file.
- **Odd SKUs:** `price('constructor')` returned a function instead of `undefined`.

**Behaviour to confirm before deploying**
- **Bad rows:** an invalid or conflicting row keeps that product's previous price, or leaves it out if it's new. The rest of the list still updates, and each bad row is logged as a warning. If you'd rather reject the whole sync, that's a small change.
- **Damaged files:** `price()` and `setOverride` now reject instead of giving a wrong answer, so check that the shop handles that. A damaged `overrides.json` needs fixing by hand. A damaged `prices.json` is replaced by the next successful sync.

**Still not covered**
- **Plausible typos:** `12` typed instead of `1200` is a valid price and will be accepted.
- **Short lists:** if the supplier sends only some products and marks that as the last page, the rest disappear. A limit on how much the list can shrink in one sync would catch this, but you'd need to pick the threshold.
- **Several shop processes:** overrides are protected within one process only. If several processes call `setOverride` on the same `dir`, updates can still be lost.

Run `sync()` once right after deploying, so any bad values saved by the old code get checked. I didn't add tests to `test/`, since you asked for fixes in `src/`.
