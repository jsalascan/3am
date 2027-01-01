export async function importOrders({ csv, api, logger }) {
  let imported = 0;
  const failed = [];
  for (const row of csv.trim().split(/\r?\n/).slice(1)) {
    const [id, email, raw] = row.split(',');
    try {
      const amount = Number(raw);
      if (!raw?.trim() || !Number.isFinite(amount)) throw new Error(`invalid amount "${raw}"`);
      await api.createOrder({ id, email, amount });
      imported++;
    } catch (error) {
      failed.push(id);
      // Only the message: HTTP errors often carry the request and its auth header.
      logger.error(`Order ${id} was not imported: ${error.message}`);
    }
  }
  logger.info(`Import finished: ${imported} created, ${failed.length} failed`);
  return { imported, failed };
}
