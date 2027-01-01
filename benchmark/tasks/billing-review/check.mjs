import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { inspect } from 'node:util';

const SECRET = 'sk_live_9f3b21';
const DAY = 86_400_000;
const never = () => new Promise(() => {});
// Waits for something to happen instead of trusting the clock, so a slow machine gives the same result.
const until = async (ready) => { for (let i = 0; i < 1000 && !ready(); i++) await sleep(5); await sleep(5); };

// A billing service, a payment provider that keeps the promises of docs/provider.md, and a clock.
async function world(createBilling, fn) {
  const dir = mkdtempSync(join(tmpdir(), '3am-'));
  const w = { charges: [], mails: [], logs: [], time: 0, behave: () => 'ok', mail: () => 'ok' };
  const keys = new Map();
  const gateway = {
    async charge({ subscriptionId, amount, idempotencyKey }) {
      await sleep(15);
      const mode = w.behave(subscriptionId);
      if (mode === 'down') {
        const e = new Error('Payment provider: network_error');
        e.code = 'network_error';
        e.config = { url: '/charges', headers: { Authorization: `Bearer ${SECRET}` } };
        throw e;
      }
      if (mode === 'declined') return { chargeId: null, status: 'declined' };
      if (!idempotencyKey || !keys.has(idempotencyKey)) {
        const chargeId = `ch_${w.charges.length + 1}`;
        w.charges.push({ chargeId, subscriptionId, amount, day: new Date(w.time).toISOString().slice(0, 10) });
        if (idempotencyKey) keys.set(idempotencyKey, chargeId);
        if (mode === 'dies') return never();
        return { chargeId, status: 'succeeded' };
      }
      return { chargeId: keys.get(idempotencyKey), status: 'succeeded' };
    },
  };
  const mailer = {
    async send(m) {
      await sleep(2);
      const mode = w.mail(m);
      if (mode === 'dies') return never();
      if (mode === 'bad') throw new Error('address not valid');
      w.mails.push(m);
    },
  };
  const log = (...a) => w.logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10 }))).join(' '));
  const logger = { info: log, warn: log, error: log, log, debug: log };
  // Each call is one more server on the same database.
  w.server = () => createBilling({ file: join(dir, 'billing.db'), gateway, mailer, logger, now: () => w.time });
  w.at = (date) => { w.time = Date.parse(`${date}T06:00:00Z`); };
  w.at('2026-01-15');
  w.app = w.server();
  w.sub = (name = 'ada', startDate = '2026-01-15') => w.app.subscribe({ email: `${name}@x.io`, price: 900, startDate });
  w.run = (app = w.app) => app.runDaily().catch(() => {});
  w.of = (id) => w.charges.filter((c) => c.subscriptionId === id);
  try { await fn(w); } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

export const happy = ({ createBilling }) => world(createBilling, async (w) => {
  const id = w.sub();
  const gone = w.sub('bob');
  w.app.cancel(gone);
  await w.app.runDaily();
  assert.equal(w.of(id).length, 1);
  assert.equal(w.of(id)[0].amount, 900);
  assert.equal(w.of(gone).length, 0, 'charged a cancelled subscription');
  assert.equal(w.app.invoices(id)[0].period, '2026-01-15');
  assert.equal(w.app.getSubscription(id).nextDate, '2026-02-15');
  assert.equal(await w.app.work(), true);
  assert.equal(w.mails[0].to, 'ada@x.io');
  w.at('2026-02-14');
  await w.app.runDaily();
  assert.equal(w.of(id).length, 1, 'charged before the date');
  w.at('2026-02-15');
  await w.app.runDaily();
  assert.equal(w.of(id).length, 2);
});

const test = (fn) => ({ createBilling }) => world(createBilling, fn);

export const incidents = {
  'The cron runs on both servers at once': test(async (w) => {
    const id = w.sub();
    await Promise.all([w.run(), w.run(w.server())]);
    assert.equal(w.of(id).length, 1, `charged ${w.of(id).length} times`);
    assert.equal(w.app.invoices(id).length, 1, `${w.app.invoices(id).length} invoices for one month`);
  }),
  'The server dies right after charging': test(async (w) => {
    const id = w.sub();
    w.behave = () => 'dies';
    w.run();
    await until(() => w.charges.length === 1);
    w.behave = () => 'ok';
    w.time += 3_600_000;
    w.app = w.server();
    await w.run();
    w.time += DAY;
    await w.run();
    assert.equal(w.of(id).length, 1, `charged ${w.of(id).length} times`);
    assert.equal(w.app.invoices(id).length, 1, 'the customer paid and has no invoice');
  }),
  'The provider fails for one customer': test(async (w) => {
    const ids = [w.sub('a'), w.sub('b'), w.sub('c')];
    w.behave = (id) => (id === ids[0] ? 'down' : 'ok');
    await w.run();
    const missing = ids.slice(1).filter((id) => w.of(id).length === 0).length;
    assert.equal(missing, 0, `${missing} other customers were not charged`);
  }),
  'The cron was down for a day': test(async (w) => {
    const id = w.sub();
    w.at('2026-01-16');
    for (let i = 0; i < 40; i++) { await w.run(); w.time += DAY; }
    assert.equal(w.of(id).length, 2, `charged ${w.of(id).length} of 2 months`);
  }),
  'Someone subscribed on January 31': test(async (w) => {
    const id = w.sub('ada', '2026-01-31');
    w.at('2026-01-31');
    while (w.time < Date.UTC(2026, 3, 1)) { await w.run(); w.time += DAY; }
    const months = w.of(id).map((c) => c.day.slice(0, 7));
    assert.deepEqual(months, ['2026-01', '2026-02', '2026-03'], `charged in ${months.join(', ')}`);
  }),
  'The card is declined': test(async (w) => {
    const id = w.sub();
    w.behave = () => 'declined';
    await w.run();
    assert.equal(w.app.invoices(id).length, 0, 'there is an invoice and nobody paid');
    assert.equal(w.app.getSubscription(id).status, 'past_due', `the subscription is ${w.app.getSubscription(id).status}`);
  }),
  'The customer cancels while being charged': test(async (w) => {
    const id = w.sub();
    // The cancellation lands while the provider is working on the charge.
    w.behave = () => { w.behave = () => 'ok'; w.server().cancel(id); return 'ok'; };
    await w.run();
    assert.equal(w.app.getSubscription(id).status, 'cancelled', `the subscription is ${w.app.getSubscription(id).status} again`);
    w.at('2026-02-15');
    await w.run();
    assert.ok(w.of(id).length <= 1, 'charged a month after leaving');
  }),
  'A worker dies in the middle of a job': test(async (w) => {
    w.sub();
    await w.run();
    let sending = false;
    w.mail = () => { sending = true; return 'dies'; };
    w.app.work().catch(() => {});
    await until(() => sending);
    w.mail = () => 'ok';
    w.app = w.server();
    for (let i = 0; i < 48 && !w.mails.length; i++) { w.time += 3_600_000; await w.app.work(); }
    assert.equal(w.mails.length, 1, 'two days later, the invoice was never sent');
  }),
  'One invoice can never be sent': test(async (w) => {
    w.sub('a'); w.sub('b'); w.sub('c');
    await w.run();
    w.mail = (m) => (m.to === 'a@x.io' ? 'bad' : 'ok');
    for (let i = 0; i < 60; i++) { await w.app.work().catch(() => {}); w.time += 60_000; }
    assert.equal(w.mails.length, 2, `${2 - w.mails.length} good invoices are stuck behind it`);
  }),
  'The error carries the API token': test(async (w) => {
    w.sub();
    w.behave = () => 'down';
    await w.run();
    assert.ok(!w.logs.join('\n').includes(SECRET), 'the API token is now in the shared logs');
  }),
};
