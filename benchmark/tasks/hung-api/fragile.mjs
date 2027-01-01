export function createConverter({ baseUrl }) {
  return {
    async convert(amount, from, to) {
      const res = await fetch(`${baseUrl}/latest?base=${from}`);
      const { rates } = await res.json();
      return amount * rates[to];
    },
  };
}
