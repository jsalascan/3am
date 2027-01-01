import { join } from 'node:path';
import { createStore } from './store.mjs';
import { createSupplier } from './supplier.mjs';

export function createPrices({ dir, baseUrl, token, logger = console, timeout = 10_000 }) {
  const list = createStore(join(dir, 'prices.json'));
  const overrides = createStore(join(dir, 'overrides.json'));
  const supplier = createSupplier({ baseUrl, token, logger, timeout });

  return {
    async sync() {
      const items = await supplier.download();
      const prices = {};
      for (const { sku, price } of items) prices[sku] = price;
      await list.write(prices);
      logger.info(`Synced ${items.length} prices`);
    },
    async price(sku) {
      const byHand = await overrides.read();
      if (byHand[sku] !== undefined) return byHand[sku];
      return (await list.read())[sku];
    },
    async setOverride(sku, price) {
      if (!Number.isInteger(price) || price <= 0) throw new Error(`Invalid price for ${sku}: ${price}`);
      const byHand = await overrides.read();
      byHand[sku] = price;
      await overrides.write(byHand);
      logger.info(`Price of ${sku} set by hand to ${price}`);
    },
  };
}
