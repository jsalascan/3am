// The same double click against both versions of the checkout. Run: npm run demo
import { createCheckout as fragile } from '../benchmark/tasks/double-charge/fragile.mjs';
import { createCheckout as solid } from '../benchmark/tasks/double-charge/solid.mjs';

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

for (const [name, createCheckout] of [['Before /3am', fragile], ['After /3am', solid]]) {
  const order = { id: 'o1', amount: 42, status: 'pending' };
  const charges = new Map();
  const { pay } = createCheckout({
    orders: { get: async () => ({ ...order }), update: async (_, patch) => { Object.assign(order, patch); } },
    gateway: {
      async charge({ amount, idempotencyKey = Symbol() }) {
        await wait(50);
        if (!charges.has(idempotencyKey)) charges.set(idempotencyKey, { chargeId: `ch_${charges.size + 1}`, amount });
        return charges.get(idempotencyKey);
      },
    },
  });
  await Promise.all([pay('o1'), pay('o1')]);
  const total = [...charges.values()].reduce((sum, c) => sum + c.amount, 0);
  console.log(`${name.padEnd(12)} 2 clicks, ${charges.size} charge${charges.size > 1 ? 's' : ''}, the customer paid ${total} EUR for a 42 EUR order`);
}
