const DEFAULT_TIMEOUT_MS = 5000;
const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * @param {object} options
 * @param {string} options.baseUrl Root URL of the rates API; may include a path.
 * @param {number} [options.timeoutMs] Limit for one rates request, body included.
 */
export function createConverter({ baseUrl, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  // Parsed here so that a bad configuration fails at startup, not at checkout.
  const endpoint = new URL(baseUrl);
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/latest`;

  async function fetchRate(from, to) {
    const url = new URL(endpoint);
    url.searchParams.set('base', from);

    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      // Release the connection; the error body is not used.
      await response.body?.cancel();
      throw new Error(`Rates API answered HTTP ${response.status} for base ${from}`);
    }

    const data = await response.json();
    // An API that ignores or replaces `base` would otherwise give wrong prices.
    if (data?.base !== from) {
      throw new Error(`Rates API did not return rates for base ${from}`);
    }

    const rate = data.rates?.[to];
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Rates API returned no usable rate from ${from} to ${to}`);
    }
    return rate;
  }

  return {
    /**
     * The result is not rounded; round to the currency's minor unit for display.
     * Rejects rather than guessing when no trustworthy rate is available.
     */
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError('amount must be a finite number');
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY_CODE.test(code)) {
          throw new TypeError('currency must be a three-letter uppercase code');
        }
      }
      if (from === to) return amount;

      const converted = amount * (await fetchRate(from, to));
      if (!Number.isFinite(converted)) {
        throw new RangeError('converted amount is out of range');
      }
      return converted;
    },
  };
}
