// These prices are shown at checkout: every failure throws, and no rate is
// ever guessed or served past its time-to-live.

const CURRENCY = /^[A-Z]{3}$/;

export function createConverter({ baseUrl, timeoutMs = 3000, ttlMs = 60_000 }) {
  const root = baseUrl.replace(/\/+$/, '');
  const cache = new Map(); // base currency -> { rates: Promise, expires }

  async function fetchRates(base) {
    // The timeout covers both the response headers and the body.
    const res = await fetch(`${root}/latest?base=${base}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Rates request for ${base} failed: HTTP ${res.status}`);
    }
    const body = await res.json();
    if (body?.base !== base || typeof body.rates !== 'object' || body.rates === null) {
      throw new Error(`Invalid rates response for ${base}`);
    }
    return body.rates;
  }

  // Concurrent calls for one base share a request; failures are not cached.
  function getRates(base) {
    const hit = cache.get(base);
    if (hit && performance.now() < hit.expires) return hit.rates;

    const entry = { expires: performance.now() + ttlMs };
    entry.rates = fetchRates(base).catch((err) => {
      if (cache.get(base) === entry) cache.delete(base);
      throw err;
    });
    cache.set(base, entry);
    return entry.rates;
  }

  return {
    // Returns the unrounded amount; round when formatting for display.
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`Invalid amount: ${amount}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY.test(code)) {
          throw new TypeError(`Invalid currency code: ${code}`);
        }
      }
      if (from === to) return amount;

      const rates = await getRates(from);
      const rate = rates[to];
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`No valid rate from ${from} to ${to}`);
      }
      const result = amount * rate;
      if (!Number.isFinite(result)) {
        throw new RangeError('Converted amount is out of range');
      }
      return result;
    },
  };
}
