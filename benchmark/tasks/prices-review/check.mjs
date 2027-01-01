import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { inspect } from 'node:util';

const SECRET = 'sk_live_9f3b21';
const LIST = { 1: { items: [{ sku: 'mug', price: 1200 }], next: 2 }, 2: { items: [{ sku: 'pen', price: 300 }], next: null } };

// A supplier on a local port. `w.answer` decides what each page says.
async function world(createPrices, fn) {
  const dir = mkdtempSync(join(tmpdir(), '3am-'));
  const w = { dir, logs: [] };
  w.send = (res, body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  w.normal = (page, res) => w.send(res, LIST[page]);
  w.answer = w.normal;
  const server = createServer((req, res) => w.answer(Number(new URL(req.url, 'http://x').searchParams.get('page')), res));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const log = (...a) => w.logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10 }))).join(' '));
  const logger = { info: log, warn: log, error: log, log, debug: log };
  w.start = () => createPrices({ dir, baseUrl: `http://127.0.0.1:${server.address().port}`, token: SECRET, logger, timeout: 3_000 });
  w.app = w.start();
  try { await fn(w); } finally {
    server.closeAllConnections(); server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

export const happy = ({ createPrices }) => world(createPrices, async (w) => {
  assert.equal(await w.app.price('mug'), undefined);
  await w.app.sync();
  assert.equal(await w.app.price('mug'), 1200);
  assert.equal(await w.app.price('pen'), 300);
  await w.app.setOverride('mug', 999);
  assert.equal(await w.app.price('mug'), 999);
  w.answer = (_, res) => w.send(res, { items: [{ sku: 'mug', price: 1300 }, { sku: 'cup', price: 500 }], next: null });
  await w.app.sync();
  const again = w.start();
  assert.equal(await again.price('mug'), 999);
  assert.equal(await again.price('cup'), 500);
  assert.equal(await again.price('pen'), undefined, 'still sells a product that left the list');
});

const test = (fn) => ({ createPrices }) => world(createPrices, fn);

export const incidents = {
  'The supplier stalls halfway through the answer': test(async (w) => {
    w.answer = (_, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"items":['); };
    const r = await Promise.race([w.app.sync().then(() => 'ok', () => 'failed'), sleep(40_000, 'hung')]);
    assert.notEqual(r, 'hung', 'still waiting after 40s with a timeout of 3s');
  }),
  'The second page fails': test(async (w) => {
    await w.app.sync();
    w.answer = (page, res) => (page === 2 ? w.send(res, { error: 'overloaded' }, 503) : w.normal(page, res));
    await w.app.sync().catch(() => {});
    assert.equal(await w.app.price('pen'), 300, 'half of the products are gone');
  }),
  'The supplier types a price wrong': test(async (w) => {
    await w.app.sync();
    for (const wrong of ['12,50', null, -5, 0]) {
      w.answer = (_, res) => w.send(res, { items: [{ sku: 'mug', price: wrong }, { sku: 'pen', price: 300 }], next: null });
      await w.app.sync().catch(() => {});
      const price = await w.app.price('mug');
      assert.ok(price === undefined || (Number.isInteger(price) && price > 0), `the mug costs ${JSON.stringify(price)}`);
      assert.equal(await w.app.price('pen'), 300);
    }
  }),
  'The supplier sends an empty list': test(async (w) => {
    await w.app.sync();
    w.answer = (_, res) => w.send(res, { items: [], next: null });
    await w.app.sync().catch(() => {});
    assert.equal(await w.app.price('mug'), 1200, 'the shop has nothing to sell');
  }),
  'The file with the manual prices is damaged': test(async (w) => {
    writeFileSync(join(w.dir, 'overrides.json'), '{"vase":4200,"lamp":');
    await w.app.setOverride('mug', 999).catch(() => {});
    const files = readdirSync(w.dir).map((f) => join(w.dir, f)).filter((f) => statSync(f).isFile());
    assert.ok(files.some((f) => readFileSync(f, 'utf8').includes('4200')), 'the other manual prices were overwritten');
  }),
  'Two people set a price at the same time': test(async (w) => {
    const names = Array.from({ length: 10 }, (_, i) => `sku${i}`);
    await Promise.allSettled(names.map((sku, i) => w.app.setOverride(sku, 100 + i)));
    const again = w.start();
    let kept = 0;
    for (const [i, sku] of names.entries()) if ((await again.price(sku).catch(() => 0)) === 100 + i) kept++;
    assert.equal(kept, 10, `only ${kept} of 10 prices were saved`);
  }),
  'A slow sync ends after a newer one': test(async (w) => {
    let calls = 0, newer;
    const newerDone = new Promise((ok) => { newer = ok; });
    w.answer = async (_, res) => {
      const first = ++calls === 1;
      if (first) await Promise.race([newerDone, sleep(1_500)]);
      w.send(res, { items: [{ sku: 'mug', price: first ? 1000 : 2000 }], next: null });
    };
    const slow = w.app.sync().catch(() => {});
    for (let i = 0; i < 200 && !calls; i++) await sleep(5);
    await w.app.sync().catch(() => {});
    newer();
    await slow;
    // Skipping the second sync is also fine, as long as the next one gets the new price.
    if ((await w.app.price('mug')) !== 2000 && calls === 1) await w.app.sync();
    assert.equal(await w.app.price('mug'), 2000, 'the old price came back');
  }),
  'The error carries the API token': test(async (w) => {
    w.answer = (_, res) => res.destroy();
    await w.app.sync().catch(() => {});
    w.answer = (_, res) => res.writeHead(200).end('<html>');
    await w.app.sync().catch(() => {});
    assert.ok(!w.logs.join('\n').includes(SECRET), 'the API token is now in the shared logs');
  }),
};
