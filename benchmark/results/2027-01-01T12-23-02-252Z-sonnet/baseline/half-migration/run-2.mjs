/**
 * Splits customers.name into first_name and last_name.
 * Safe to run on every release: does nothing once `name` is gone.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so no other
  // writer can change the table between the check and the migration.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = db.prepare('PRAGMA table_info(customers)').all();
    if (columns.some((c) => c.name.toLowerCase() === 'name')) {
      // A name without a space gets an empty last_name; NULL stays NULL.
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
    // SQLite may already have rolled back on its own; keep the original error.
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}
