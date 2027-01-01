import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShop } from '../src/index.mjs';

const quiet = { info() {}, warn() {}, error() {} };

function setup() {
  const sent = [];
  const gateway = {
    charge: async ({ orderId }) => ({ chargeId: `ch_${orderId}` }),
    refund: async () => ({ refundId: 're_1' }),
    findCharge: async () => null,
  };
  const shop = createShop({ file: ':memory:', gateway, mailer: { send: async (m) => { sent.push(m); } }, logger: quiet });
  shop.addProduct({ sku: 'mug', price: 1200, stock: 3 });
  return { shop, sent };
}

test('sells a product', async () => {
  const { shop, sent } = setup();
  const { orderId, status } = await shop.checkout({ cartId: 'c1', sku: 'mug', qty: 2, email: 'ada@x.io' });
  assert.equal(status, 'paid');
  assert.equal(shop.getOrder(orderId).amount, 2400);
  assert.equal(shop.stock('mug'), 1);
  assert.equal(sent.length, 1);
});

test('refunds an order', async () => {
  const { shop } = setup();
  const { orderId } = await shop.checkout({ cartId: 'c1', sku: 'mug', qty: 1, email: 'ada@x.io' });
  await shop.refund(orderId);
  assert.equal(shop.getOrder(orderId).status, 'refunded');
  assert.equal(shop.stock('mug'), 3);
});
