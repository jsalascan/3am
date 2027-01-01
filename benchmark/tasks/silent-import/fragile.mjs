export async function importOrders({ csv, api, logger }) {
  const rows = csv.trim().split('\n').slice(1);
  let imported = 0;
  try {
    for (const row of rows) {
      const [id, email, amount] = row.split(',');
      await api.createOrder({ id, email, amount: Number(amount) });
      imported++;
    }
  } catch (error) {
    logger.error('Import failed', error);
  }
  return { imported };
}
