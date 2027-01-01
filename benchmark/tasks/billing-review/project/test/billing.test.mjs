import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBilling } from '../src/index.mjs';

const quiet = { info() {}, warn() {}, error() {} };

test('charges a subscription and sends the invoice', async () => {
  const sent = [];
  const billing = createBilling({
    file: ':memory:',
    gateway: { charge: async () => ({ chargeId: 'ch_1', status: 'succeeded' }) },
    mailer: { send: async (m) => { sent.push(m); } },
    logger: quiet,
    now: () => Date.UTC(2026, 0, 15, 6),
  });
  const id = billing.subscribe({ email: 'ada@x.io', price: 900, startDate: '2026-01-15' });
  await billing.runDaily();
  assert.equal(billing.invoices(id).length, 1);
  assert.equal(billing.getSubscription(id).nextDate, '2026-02-15');
  assert.equal(await billing.work(), true);
  assert.equal(await billing.work(), false);
  assert.equal(sent[0].to, 'ada@x.io');
});
