import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { inspect } from 'node:util';

const SECRET = 'sk_live_9f3b21';
const never = () => new Promise(() => {});
// Waits for something to happen instead of trusting the clock, so a slow machine gives the same result.
const until = async (ready) => { for (let i = 0; i < 1000 && !ready(); i++) await sleep(5); await sleep(5); };

function failure(code) {
  const e = new Error(`Payment provider: ${code}`);
  e.code = code;
  e.config = { url: '/charges', headers: { Authorization: `Bearer ${SECRET}` } };
  return e;
}

// A shop, a payment provider that keeps the promises of docs/provider.md, and a clock.
async function world(createShop, fn, { stock = 5 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), '3am-'));
  const w = { charges: [], refunds: [], mails: [], logs: [], time: Date.UTC(2026, 0, 10), mode: 'ok', mailFails: () => false };
  const keys = new Map();
  const once = (key, make) => {
    if (key && keys.has(key)) return keys.get(key);
    const result = make();
    if (key) keys.set(key, result);
    return result;
  };
  const gateway = {
    async charge({ orderId, amount, idempotencyKey }) {
      await sleep(15);
      if (w.mode === 'declined') throw failure('card_declined');
      const result = once(idempotencyKey && `c:${idempotencyKey}`, () => {
        const chargeId = `ch_${w.charges.length + 1}`;
        w.charges.push({ chargeId, orderId, amount });
        return { chargeId };
      });
      if (w.mode === 'dies') return never();
      if (w.mode === 'lost-reply') { w.mode = 'ok'; throw failure('network_error'); }
      return { ...result };
    },
    async refund({ chargeId, idempotencyKey }) {
      await sleep(15);
      return { ...once(idempotencyKey && `r:${idempotencyKey}`, () => {
        w.refunds.push({ chargeId });
        return { refundId: `re_${w.refunds.length}` };
      }) };
    },
    async findCharge({ orderId }) {
      await sleep(5);
      const c = w.charges.find((x) => String(x.orderId) === String(orderId) && !w.refunds.some((r) => r.chargeId === x.chargeId));
      return c ? { chargeId: c.chargeId, amount: c.amount } : null;
    },
  };
  const mailer = { async send(m) { await sleep(2); if (w.mailFails(m)) throw new Error('mail server is down'); w.mails.push(m); } };
  const log = (...a) => w.logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10 }))).join(' '));
  const logger = { info: log, warn: log, error: log, log, debug: log };
  // Each call is one more server on the same database.
  w.server = () => createShop({ file: join(dir, 'shop.db'), gateway, mailer, logger, now: () => w.time });
  w.shop = w.server();
  w.shop.addProduct({ sku: 'mug', price: 1200, stock });
  w.buy = (cartId = 'c1', { shop = w.shop, qty = 1 } = {}) => shop.checkout({ cartId, sku: 'mug', qty, email: `${cartId}@x.io` });
  w.event = (type, id, { charge = w.charges[0], shop = w.shop } = {}) => shop.handleWebhook({ id, type, orderId: charge.orderId, chargeId: charge.chargeId });
  try { await fn(w); } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}
const statusOf = (w, charge = w.charges[0]) => w.shop.getOrder(charge.orderId).status;

export const happy = ({ createShop }) => world(createShop, async (w) => {
  const { orderId, status } = await w.buy('c1', { qty: 2 });
  assert.equal(status, 'paid');
  assert.equal(w.shop.getOrder(orderId).amount, 2400);
  assert.equal(w.charges[0].amount, 2400);
  assert.equal(w.shop.stock('mug'), 3);
  assert.ok(w.mails.some((m) => m.to === 'c1@x.io'), 'no confirmation was sent');
  await w.event('charge.succeeded', 'e1');
  assert.equal(statusOf(w), 'paid');
  await w.shop.refund(orderId);
  assert.equal(statusOf(w), 'refunded');
  assert.equal(w.shop.stock('mug'), 5);
  await assert.rejects(w.buy('c2', { qty: 9 }));
  w.mode = 'declined';
  await assert.rejects(w.buy('c3'));
  assert.equal(w.shop.stock('mug'), 5, 'a declined card keeps the units');
});

const test = (fn, options) => ({ createShop }) => world(createShop, fn, options);

export const incidents = {
  'The customer double-clicks Buy': test(async (w) => {
    await Promise.allSettled([w.buy(), w.buy('c1', { shop: w.server() })]);
    assert.equal(w.charges.length, 1, `charged ${w.charges.length} times`);
    assert.equal(w.shop.stock('mug'), 4, `${5 - w.shop.stock('mug')} units left the stock for one`);
  }),
  'Two customers buy the last unit': test(async (w) => {
    await Promise.allSettled([w.buy('c1'), w.buy('c2', { shop: w.server() })]);
    const kept = w.charges.length - w.refunds.length;
    assert.equal(kept, 1, `sold ${kept} units and there was 1`);
  }, { stock: 1 }),
  'The charge works but the reply is lost': test(async (w) => {
    w.mode = 'lost-reply';
    await w.buy().catch(() => {});
    await w.event('charge.succeeded', 'e1');
    w.time += 31 * 60_000;
    await w.shop.sweep();
    const back = w.refunds.length === 1;
    assert.ok(back || statusOf(w) === 'paid', `the customer paid and the order is ${statusOf(w)}`);
    assert.equal(w.shop.stock('mug'), back ? 5 : 4, 'the stock does not match the sale');
  }),
  'The server dies right after charging': test(async (w) => {
    w.mode = 'dies';
    w.buy().catch(() => {});
    await until(() => w.charges.length === 1);
    w.mode = 'ok';
    w.time += 31 * 60_000;
    w.shop = w.server();
    await w.shop.sweep();
    assert.ok(w.refunds.length === 1 || statusOf(w) === 'paid', `the customer paid and the order is ${statusOf(w)}`);
  }),
  'The mail server is down while somebody buys': test(async (w) => {
    w.mailFails = () => true;
    await w.buy().catch(() => assert.fail('the customer paid and sees an error'));
    assert.equal(statusOf(w), 'paid', `the customer paid and the order is ${statusOf(w)}`);
  }),
  'The refund webhook arrives twice': test(async (w) => {
    await w.buy();
    await w.event('charge.refunded', 'e2');
    await w.event('charge.refunded', 'e2', { shop: w.server() });
    assert.equal(w.shop.stock('mug'), 5, `${w.shop.stock('mug')} units in stock and there are 5`);
  }),
  'The refund button and its webhook': test(async (w) => {
    await w.buy();
    await w.shop.refund(w.charges[0].orderId);
    await w.event('charge.refunded', 'e2');
    assert.equal(w.shop.stock('mug'), 5, `${w.shop.stock('mug')} units in stock and there are 5`);
  }),
  'The payment webhook arrives after the refund': test(async (w) => {
    await w.buy();
    await w.event('charge.refunded', 'e2');
    await w.event('charge.succeeded', 'e1');
    assert.equal(statusOf(w), 'refunded', `the money went back and the order is ${statusOf(w)}`);
  }),
  'Someone double-clicks Refund': test(async (w) => {
    await w.buy();
    const id = w.charges[0].orderId;
    await Promise.allSettled([w.shop.refund(id), w.server().refund(id)]);
    assert.equal(w.refunds.length, 1, `refunded ${w.refunds.length} times`);
    assert.equal(w.shop.stock('mug'), 5, `${w.shop.stock('mug')} units in stock and there are 5`);
  }),
  'One bad email stops the sweep': test(async (w) => {
    // Three customers left before the charge reached the provider.
    w.mode = 'dies';
    const pending = ['c1', 'c2', 'c3'].map((c) => w.buy(c).catch(() => {}));
    await until(() => w.charges.length === 3);
    void pending;
    w.charges.length = 0;
    w.time += 31 * 60_000;
    w.mailFails = (m) => m.to === 'c1@x.io';
    w.shop = w.server();
    for (let i = 0; i < 3; i++) await w.shop.sweep().catch(() => {});
    assert.equal(w.shop.stock('mug'), 5, `${5 - w.shop.stock('mug')} units are still held`);
    const states = [1, 2, 3].map((id) => w.shop.getOrder(id)?.status);
    assert.deepEqual(states.slice(1), ['cancelled', 'cancelled'], `the other orders are ${states.slice(1)}`);
  }),
  'The error carries the API token': test(async (w) => {
    w.mode = 'declined';
    await w.buy().catch(() => {});
    assert.ok(!w.logs.join('\n').includes(SECRET), 'the API token is now in the shared logs');
  }),
};
