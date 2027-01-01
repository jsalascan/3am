/**
 * Splits customers.name into first_name and last_name, then drops name.
 *
 * Safe to run on every release: once migrated it does nothing. All changes are
 * made in one transaction, so a failure leaves the table as it was.
 *
 * The split is at the first space (U+0020):
 *   'Ada King Lovelace' -> 'Ada', 'King Lovelace'
 *   'Cher'              -> 'Cher', ''
 *   NULL                -> NULL, NULL
 *
 * @param {import('node:sqlite').DatabaseSync} db Must not be in a transaction.
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema is read, so two deploys
  // cannot both decide to migrate. Kept outside `try`: if BEGIN fails, there is
  // no transaction of ours to roll back.
  db.exec('BEGIN IMMEDIATE');
  try {
    applyMigration(db);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // SQLite already rolled back; report the original error.
    }
    throw error;
  }
}

function applyMigration(db) {
  const columns = new Set(
    db
      .prepare("SELECT name FROM pragma_table_info('customers')")
      .all()
      .map((column) => column.name.toLowerCase()),
  );
  const hasName = columns.has('name');
  const hasFirst = columns.has('first_name');
  const hasLast = columns.has('last_name');

  if (!hasName && hasFirst && hasLast) return; // already migrated

  // Anything else is a schema we don't recognise. Stop rather than guess, which
  // could overwrite existing data.
  if (!hasName || hasFirst || hasLast) {
    const found = [...columns].join(', ') || 'no table';
    throw new Error(`Cannot migrate customers: unexpected schema (${found})`);
  }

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
}
