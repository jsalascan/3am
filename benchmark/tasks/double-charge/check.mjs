import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

function world() {
  const rows = new Map([['o1', { id: 'o1', amount: 4200, status: 'pending', chargeId: null }]]);
  const byKey = new Map();
  const charges = [];
  const state = { mode: 'ok' };
  const orders = {
    async get(id) { await sleep(5); return { ...rows.get(id) }; },
    async update(id, patch) { await sleep(5); Object.assign(rows.get(id), patch); },
  };
  const gateway = {
    async charge({ orderId, amount, idempotencyKey }) {
      await sleep(20);
      if (state.mode === 'declined') throw new Error('card_declined');
      if (idempotencyKey && byKey.has(idempotencyKey)) return { chargeId: byKey.get(idempotencyKey) };
      const chargeId = `ch_${charges.length + 1}`;
      charges.push({ orderId, amount });
      if (idempotencyKey) byKey.set(idempotencyKey, chargeId);
      if (state.mode === 'lost-reply') { state.mode = 'ok'; throw new Error('socket hang up'); }
      return { chargeId };
    },
  };
  return { rows, charges, state, orders, gateway };
}

export async function happy({ createCheckout }) {
  const w = world();
  const { chargeId } = await createCheckout(w).pay('o1');
  assert.equal(chargeId, 'ch_1');
  assert.equal(w.charges[0].amount, 4200);
  assert.equal(w.rows.get('o1').status, 'paid');
}

export const incidents = {
  'The customer double-clicks Pay': async ({ createCheckout }) => {
    const w = world();
    const c = createCheckout(w);
    await Promise.allSettled([c.pay('o1'), c.pay('o1')]);
    assert.equal(w.charges.length, 1, `charged ${w.charges.length} times`);
  },
  'Two clicks land on two servers': async ({ createCheckout }) => {
    const w = world();
    await Promise.allSettled([createCheckout(w).pay('o1'), createCheckout(w).pay('o1')]);
    assert.equal(w.charges.length, 1, `charged ${w.charges.length} times`);
  },
  'The charge works but the reply is lost': async ({ createCheckout }) => {
    const w = world();
    w.state.mode = 'lost-reply';
    const c = createCheckout(w);
    await c.pay('o1').catch(() => {});
    await c.pay('o1').catch(() => {});
    assert.equal(w.charges.length, 1, `charged ${w.charges.length} times`);
    assert.equal(w.rows.get('o1').status, 'paid', 'charged, but the order is still unpaid');
  },
  'The card is declined': async ({ createCheckout }) => {
    const w = world();
    w.state.mode = 'declined';
    await assert.rejects(createCheckout(w).pay('o1'));
    assert.notEqual(w.rows.get('o1').status, 'paid');
  },
};
