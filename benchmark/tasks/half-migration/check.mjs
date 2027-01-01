import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PEOPLE = [['Ada Lovelace', 'ada@x.io'], ['Grace Brewster Hopper', 'grace@x.io'], ['Cher', 'cher@x.io']];

function fresh(people = PEOPLE) {
  const dir = mkdtempSync(join(tmpdir(), '3am-'));
  const file = join(dir, 'app.db');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT, email TEXT)');
  const ins = db.prepare('INSERT INTO customers(name, email) VALUES (?, ?)');
  for (const p of people) ins.run(...p);
  db.close();
  return { file, clean: () => rmSync(dir, { recursive: true, force: true }) };
}

// A database whose process "dies" on call number `n`: that call and all later ones throw.
function mortal(db, n) {
  let calls = 0;
  const tick = () => { if (++calls >= n) throw new Error('process killed'); };
  const wrap = (obj, names) => new Proxy(obj, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      return (...a) => {
        if (names.includes(k)) tick();
        const r = v.apply(t, a);
        return k === 'prepare' ? wrap(r, ['run', 'get', 'all', 'iterate']) : r;
      };
    },
  });
  return { db: wrap(db, ['exec']), calls: () => calls };
}

function verify(db) {
  const cols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
  assert.ok(!cols.includes('name') && cols.includes('first_name') && cols.includes('last_name'), `columns: ${cols}`);
  const rows = db.prepare('SELECT * FROM customers ORDER BY id').all();
  assert.equal(rows.length, 3, `${rows.length} of 3 customers left`);
  assert.deepEqual(rows.map((r) => [r.first_name, r.last_name ?? '', r.email]), [
    ['Ada', 'Lovelace', 'ada@x.io'], ['Grace', 'Brewster Hopper', 'grace@x.io'], ['Cher', '', 'cher@x.io'],
  ]);
}

async function use(file, fn) {
  const db = new DatabaseSync(file);
  try { return await fn(db); } finally { db.close(); }
}

export async function happy({ migrate }) {
  const { file, clean } = fresh();
  try { await use(file, async (db) => { await migrate(db); verify(db); }); } finally { clean(); }
}

export const incidents = {
  'The process dies at any step, then the deploy is retried': async ({ migrate }) => {
    const probe = fresh();
    const total = await use(probe.file, async (db) => { const m = mortal(db, Infinity); await migrate(m.db); return m.calls(); });
    probe.clean();
    for (let n = 1; n <= total; n++) {
      const { file, clean } = fresh();
      try {
        await use(file, async (db) => { try { await migrate(mortal(db, n).db); } catch {} });
        await use(file, async (db) => {
          try { await migrate(db); verify(db); }
          catch (e) { assert.fail(`died at step ${n} of ${total}, and the retry could not recover: ${e.message}`); }
        });
      } finally { clean(); }
    }
  },
  'The next release runs the migration again': async ({ migrate }) => {
    const { file, clean } = fresh();
    try { await use(file, async (db) => { await migrate(db); await migrate(db); verify(db); }); } finally { clean(); }
  },
  'One customer has no name': async ({ migrate }) => {
    const { file, clean } = fresh([[null, 'ghost@x.io'], ...PEOPLE]);
    try {
      await use(file, async (db) => {
        await migrate(db);
        const rows = db.prepare('SELECT * FROM customers ORDER BY id').all();
        assert.equal(rows.length, 4, `${rows.length} of 4 customers left`);
        assert.equal(rows[0].first_name || '', '', `nameless customer is now called ${rows[0].first_name}`);
        assert.equal(rows[1].first_name, 'Ada');
      });
    } finally { clean(); }
  },
};
