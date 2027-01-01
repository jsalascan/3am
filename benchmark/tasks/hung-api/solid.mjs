export function createConverter({ baseUrl }) {
  return {
    async convert(amount, from, to) {
      if (from === to) return amount;
      const url = `${baseUrl}/latest?base=${encodeURIComponent(from)}`;
      // The signal also covers reading the body.
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (!res.ok) throw new Error(`Rates API answered ${res.status} for ${from}`);
      const rate = (await res.json())?.rates?.[to];
      if (!Number.isFinite(rate) || rate <= 0) throw new Error(`Rates API has no valid rate ${from} to ${to}`);
      return amount * rate;
    },
  };
}
