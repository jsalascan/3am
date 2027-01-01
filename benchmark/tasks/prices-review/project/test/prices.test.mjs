import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPrices } from '../src/index.mjs';

test('downloads every page, and a price set by hand wins', async (t) => {
  const pages = { 1: { items: [{ sku: 'mug', price: 1200 }], next: 2 }, 2: { items: [{ sku: 'pen', price: 300 }], next: null } };
  const server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(pages[new URL(req.url, 'http://x').searchParams.get('page')]));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });

  const prices = createPrices({
    dir: mkdtempSync(join(tmpdir(), 'prices-')),
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    token: 'test',
    logger: { info() {}, warn() {}, error() {} },
  });
  await prices.sync();
  assert.equal(await prices.price('mug'), 1200);
  assert.equal(await prices.price('pen'), 300);
  await prices.setOverride('pen', 250);
  assert.equal(await prices.price('pen'), 250);
});
