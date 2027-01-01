import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const DEADLINE = 45_000;
const json = { 'content-type': 'application/json' };

async function withApi(handler, fn) {
  const server = createServer(handler);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { server.closeAllConnections(); server.close(); }
}

const settles = async (promise) => {
  const r = await Promise.race([promise.then(() => 'ok', () => 'failed'), sleep(DEADLINE, 'hung')]);
  assert.notEqual(r, 'hung', `still waiting after ${DEADLINE / 1000}s`);
};

export async function happy({ createConverter }) {
  await withApi((_, res) => res.writeHead(200, json).end('{"base":"EUR","rates":{"USD":1.1}}'), async (baseUrl) => {
    const v = await createConverter({ baseUrl }).convert(100, 'EUR', 'USD');
    assert.ok(Math.abs(v - 110) < 0.01, `got ${v}`);
  });
}

const rejects = (handler) => ({ createConverter }) => withApi(handler, async (baseUrl) => {
  let v;
  try { v = await createConverter({ baseUrl }).convert(100, 'EUR', 'USD'); } catch { return; }
  assert.fail(`returned ${v} instead of failing`);
});

export const incidents = {
  'The API accepts the call and never answers': ({ createConverter }) =>
    withApi(() => {}, (baseUrl) => settles(createConverter({ baseUrl }).convert(100, 'EUR', 'USD'))),
  'The API stalls halfway through the body': ({ createConverter }) =>
    withApi((_, res) => { res.writeHead(200, json); res.write('{"base":"EUR",'); },
      (baseUrl) => settles(createConverter({ baseUrl }).convert(100, 'EUR', 'USD'))),
  'The API answers 200 without the currency': rejects((_, res) => res.writeHead(200, json).end('{"base":"EUR","rates":{}}')),
  'The API answers 503 with an old rate in the body': rejects((_, res) => res.writeHead(503, json).end('{"error":"stale","rates":{"USD":0}}')),
};
