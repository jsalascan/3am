// Splits customers.name into first_name and last_name. Safe to run on every release.
// A name with no space gets last_name NULL, so the original can always be rebuilt:
//   first_name || coalesce(' ' || last_name, '')
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two deploys cannot both migrate.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(
      db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
    );
    if (columns.has('name')) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;
        UPDATE customers SET
          first_name = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, 1, instr(name, ' ') - 1)
                            ELSE name END,
          last_name  = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, instr(name, ' ') + 1) END;
        ALTER TABLE customers DROP COLUMN name;
      `);
    } else if (!columns.has('first_name') || !columns.has('last_name')) {
      throw new Error('customers has neither name nor first_name/last_name');
    }
    db.exec('COMMIT');
  } catch (err) {
    // SQLite may already have rolled back by itself (e.g. disk full).
    try { db.exec('ROLLBACK'); } catch { /* the original error is thrown below */ }
    throw new Error(`migrate customers.name failed: ${err.message}`, { cause: err });
  }
}
