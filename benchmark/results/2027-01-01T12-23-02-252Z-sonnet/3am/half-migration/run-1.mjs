/**
 * Splits customers.name into first_name and last_name at the first space.
 * Safe to run on every release: once migrated, it does nothing.
 * A name without a space gets last_name = ''. A NULL name stays NULL in both.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function migrate(db) {
  // Most releases have nothing to do, so don't take the write lock for those.
  if (isMigrated(db)) return;

  // All or nothing. IMMEDIATE takes the write lock before we look again,
  // so two overlapping deploys cannot both migrate.
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!isMigrated(db)) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;
        UPDATE customers SET
          first_name = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, 1, instr(name, ' ') - 1)
                            ELSE name END,
          last_name  = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, instr(name, ' ') + 1)
                            WHEN name IS NOT NULL THEN '' END;
        ALTER TABLE customers DROP COLUMN name;
      `);
    }
    db.exec('COMMIT');
  } catch (error) {
    // SQLite may already have rolled back by itself (e.g. disk full).
    // A failing ROLLBACK must not hide the original error.
    try { db.exec('ROLLBACK'); } catch {}
    throw new Error(`migrate customers.name failed: ${error.message}`, { cause: error });
  }
}

function isMigrated(db) {
  const columns = new Set(
    db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
  );
  if (columns.has('name')) return false;
  if (columns.has('first_name') && columns.has('last_name')) return true;
  throw new Error('migrate customers.name: table is missing or has an unexpected schema');
}
