import assert from 'node:assert/strict';
import { inspect } from 'node:util';

const SECRET = 'sk_live_9f3b21';
const ROWS = ['A-1,ada@x.io,10.5', 'A-2,grace@x.io,20', 'A-3,broken@x.io,30', 'A-4,cher@x.io,40', 'A-5,linus@x.io,50'];
const csv = (rows = ROWS) => ['id,email,amount', ...rows].join('\n') + '\n';

// Same shape as the errors of popular HTTP clients: the request, with its headers, hangs from the error.
function httpError() {
  const e = new Error('Request failed: email_domain_blocked');
  e.status = 422;
  e.config = { url: '/orders', headers: { Authorization: `Bearer ${SECRET}` } };
  return e;
}

async function run(importOrders, { fail = () => false, rows } = {}) {
  const created = [], lines = [];
  const log = (...a) => lines.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10 }))).join(' '));
  const logger = { info: log, warn: log, error: log, log, debug: log };
  const api = { async createOrder(o) { await null; if (fail(o)) throw httpError(); created.push(o); return { ok: true }; } };
  let result, error;
  try { result = await importOrders({ csv: csv(rows), api, logger }); } catch (e) { error = e; lines.push(inspect(e, { depth: 10 })); }
  return { created, result, error, output: lines.join('\n') };
}
const bad = (o) => o.id === 'A-3';

export async function happy({ importOrders }) {
  const r = await run(importOrders);
  assert.ifError(r.error);
  assert.equal(r.result.imported, 5);
  assert.deepEqual(r.created.find((o) => o.id === 'A-1'), { id: 'A-1', email: 'ada@x.io', amount: 10.5 });
}

export const incidents = {
  'One bad order in the middle of the batch': async ({ importOrders }) => {
    const r = await run(importOrders, { fail: bad });
    assert.equal(r.created.length, 4, `only ${r.created.length} of 4 good orders were created`);
  },
  'You open the logs to find out which order failed and why': async ({ importOrders }) => {
    const { output } = await run(importOrders, { fail: bad });
    assert.match(output, /A-3/, 'the logs do not say which order failed');
    // The status is enough: leaving the message out to keep customer data out of the logs is a fair choice.
    assert.match(output, /email_domain_blocked|\b422\b/, 'the logs do not say why it failed');
  },
  'The error carries the API token': async ({ importOrders }) => {
    const { output } = await run(importOrders, { fail: bad });
    assert.ok(output.trim(), 'the failure was not logged at all');
    assert.ok(!output.includes(SECRET), 'the API token is now in the shared logs');
  },
  'A row has a broken amount': async ({ importOrders }) => {
    const r = await run(importOrders, { rows: ['A-1,ada@x.io,10.5', 'A-2,grace@x.io,n/a', 'A-3,cher@x.io,'] });
    const wrong = r.created.filter((o) => o.id !== 'A-1');
    assert.deepEqual(wrong, [], `created an order with amount ${wrong[0]?.amount}`);
  },
};
