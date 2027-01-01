I fixed the problems in `src/` and added regression tests. All 7 tests pass on Node v24.14.1. I did not commit anything.

**What was wrong and what changed**

1. **Partial or empty price list written on supplier errors (most serious).** A 4xx/5xx reply has no `items` or `next`, so the download stopped quietly and `sync()` overwrote the full list with a partial one. `sync()` now rejects on any non-OK status, a missing `items` array, or malformed items, and leaves the last list in place. This matches the README's "rejects when it could not".
2. **API token written to the shared log.** The logger received the whole request object, including the `Bearer` token. It now logs only the page number and the error message.
3. **Timeout did not cover the response body.** The timer was cleared before the body was read, so a stalled body could hang forever. The timer now covers the whole answer.
4. **Damaged files read as empty.** Any read error, including corrupt JSON, became `{}`. A corrupt `overrides.json` would have silently dropped every staff price. Only a missing file now reads as empty; a damaged one throws.
5. **Non-atomic writes.** Files are now written to a temporary file and renamed into place, so a crash cannot leave a half-written `prices.json`.
6. **SKUs named like object keys.** `price('constructor')` returned a function, and `'__proto__'` was silently lost. Lookups now use own-property checks.
7. **Concurrent `setOverride` calls could overwrite each other.** They are now serialized.
8. **Pagination.** A `next` that does not advance now throws instead of risking an infinite loop.

The public interface (`createPrices`, `sync`, `price`, `setOverride`) is unchanged.

**Judgement calls**

- Supplier items with price `0` are accepted, because the supplier's format only requires whole cents. Staff overrides still reject `0`, as before.
- I added six tests to `test/prices.test.mjs` covering the cases above.

**Not verified**

- I could not confirm the new tests fail on the original code. I tried, but the shell blocked several commands, so I could not run the check or review the final `git diff`. Please run `npm test` once before deploying.

**Left alone (worth a look before tomorrow)**

- The cron runs `sync()` every 10 minutes. If a sync ever takes longer than that, two can overlap. The atomic write keeps the file consistent, but it wastes requests. Guarding with a "sync already running" flag would fix it.
