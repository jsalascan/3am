/**
 * Splits customers.name into first_name and last_name, then drops name.
 *
 * Safe to run on every release: once migrated, it does nothing. All changes are
 * made in one transaction, so a failure leaves the database as it was.
 *
 * The first space is the separator. A name without a space gets last_name = ''.
 * A NULL name gives NULL in both columns.
 *
 * @param {import('node:sqlite').DatabaseSync} db Must not already be in a transaction.
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two deploys
  // cannot both decide that the migration still needs to run.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(
      db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
    );
    const hasName = columns.has('name');
    const hasFirst = columns.has('first_name');
    const hasLast = columns.has('last_name');

    if (hasName && !hasFirst && !hasLast) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;
        UPDATE customers SET
          first_name = CASE
            WHEN instr(name, ' ') > 0 THEN substr(name, 1, instr(name, ' ') - 1)
            ELSE name
          END,
          last_name = CASE
            WHEN name IS NULL THEN NULL
            WHEN instr(name, ' ') > 0 THEN substr(name, instr(name, ' ') + 1)
            ELSE ''
          END;
        ALTER TABLE customers DROP COLUMN name;
      `);
    } else if (hasName || !hasFirst || !hasLast) {
      // Not a state this migration can produce. Guessing could destroy data.
      throw new Error(
        `migrate: unexpected customers schema (columns: ${[...columns].join(', ') || 'table not found'})`,
      );
    }

    db.exec('COMMIT');
  } catch (error) {
    // SQLite rolls back by itself after some errors (for example a full disk).
    // A second ROLLBACK then fails and must not hide the original error.
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  }
}
