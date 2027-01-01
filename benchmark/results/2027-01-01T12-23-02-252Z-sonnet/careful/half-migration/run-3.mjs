/**
 * Split customers.name into first_name and last_name at the first space.
 *
 * Safe to run on every release: once `name` is gone this does nothing.
 * All changes happen in one transaction, so a failure leaves the table as it was.
 * `db` must not already be inside a transaction.
 *
 * NULL name         -> first_name NULL, last_name NULL
 * name with no space -> first_name = name, last_name ''
 *
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two deploys
  // cannot both decide that the migration still needs to run.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(
      db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
    );
    if (columns.size === 0) {
      throw new Error('migrate: table "customers" does not exist');
    }

    if (columns.has('name')) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;

        UPDATE customers SET
          first_name = CASE
            WHEN instr(name, ' ') > 0 THEN substr(name, 1, instr(name, ' ') - 1)
            ELSE name
          END,
          last_name = CASE
            WHEN instr(name, ' ') > 0 THEN substr(name, instr(name, ' ') + 1)
            WHEN name IS NOT NULL THEN ''
          END;

        ALTER TABLE customers DROP COLUMN name;
      `);
    } else if (!columns.has('first_name') || !columns.has('last_name')) {
      throw new Error('migrate: "customers" has no "name" column but is not fully migrated');
    }

    db.exec('COMMIT');
  } catch (error) {
    // Some SQLite errors (e.g. disk full) roll back on their own; a failing
    // ROLLBACK must not hide the original error.
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  }
}
