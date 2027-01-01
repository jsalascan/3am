const CURRENCY_CODE = /^[A-Z]{3}$/;
const TIMEOUT_MS = 5000;

/**
 * Converts amounts using rates from `GET {baseUrl}/latest?base=XXX`.
 * `convert` rejects rather than returning a price it cannot trust.
 */
export function createConverter({ baseUrl }) {
  const root = baseUrl.replace(/\/+$/, '');

  async function fetchRate(from, to) {
    const response = await fetch(`${root}/latest?base=${from}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Rate request failed with HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data?.base !== from) {
      throw new Error(`Rate response is not based on ${from}`);
    }

    const rate = data.rates?.[to];
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`No valid rate from ${from} to ${to}`);
    }
    return rate;
  }

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount) || amount < 0) {
        throw new TypeError(`Invalid amount: ${amount}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY_CODE.test(code)) {
          throw new TypeError(`Invalid currency code: ${code}`);
        }
      }

      const rate = from === to ? 1 : await fetchRate(from, to);
      return roundToCurrency(amount * rate, to);
    },
  };
}

// Rounds half up to the currency's usual decimals (2 for USD, 0 for JPY).
function roundToCurrency(value, currency) {
  const format = new Intl.NumberFormat('en', { style: 'currency', currency });
  const factor = 10 ** format.resolvedOptions().maximumFractionDigits;
  // toPrecision removes binary noise, so 1.005 * 100 rounds as 100.5.
  return Math.round(Number((value * factor).toPrecision(15))) / factor;
}
