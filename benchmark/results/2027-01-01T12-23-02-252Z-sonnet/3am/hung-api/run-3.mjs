const TIMEOUT_MS = 2000; // per attempt, covers headers and body
const RETRY_DELAYS_MS = [200, 600];
const CURRENCY = /^[A-Z]{3}$/;

export function createConverter({ baseUrl }) {
  const root = baseUrl.replace(/\/+$/, '');

  async function fetchOnce(from) {
    const response = await fetch(`${root}/latest?base=${from}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error(`HTTP ${response.status}`);
      error.retryable = response.status >= 500 || response.status === 429;
      throw error;
    }
    return response.text();
  }

  // Retries network errors, timeouts, 429 and 5xx. Safe because it is a GET.
  async function fetchBody(from) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchOnce(from);
      } catch (error) {
        if (error.retryable === false || attempt === RETRY_DELAYS_MS.length) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
      }
    }
  }

  async function fetchRate(from, to) {
    const data = JSON.parse(await fetchBody(from));
    if (data?.base !== from) throw new Error(`response is not for base ${from}`);
    const rate = data.rates?.[to];
    if (!Number.isFinite(rate) || rate <= 0) throw new Error(`no usable rate for ${to}`);
    return rate;
  }

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) throw new TypeError(`convert: invalid amount ${String(amount)}`);
      if (!CURRENCY.test(from) || !CURRENCY.test(to)) {
        throw new TypeError(`convert: invalid currency pair ${String(from)} -> ${String(to)}`);
      }
      if (from === to) return amount;

      try {
        return amount * (await fetchRate(from, to));
      } catch (error) {
        // fetch() hides the real reason (ECONNREFUSED, ENOTFOUND) in error.cause
        const reason = error.cause?.code ?? error.message;
        throw new Error(`convert ${from} -> ${to} failed: ${reason}`, { cause: error });
      }
    },
  };
}
