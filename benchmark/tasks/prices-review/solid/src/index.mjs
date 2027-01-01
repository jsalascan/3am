import { join } from 'node:path';
import { createStore } from './store.mjs';
import { createSupplier } from './supplier.mjs';

const valid = (price) => Number.isInteger(price) && price > 0;

export function createPrices({ dir, baseUrl, token, logger = console, timeout = 10_000 }) {
  const list = createStore(join(dir, 'prices.json'));
  const overrides = createStore(join(dir, 'overrides.json'));
  const supplier = createSupplier({ baseUrl, token, logger, timeout });
  let started = 0;
  let saved = 0;

  return {
    async sync() {
      const turn = ++started;
      const items = await supplier.download();
      const prices = {};
      let rejected = 0;
      for (const item of items) {
        if (item?.sku && valid(item.price)) { prices[item.sku] = item.price; continue; }
        rejected++;
        logger.warn(`Supplier sent an invalid price for ${item?.sku}: ${item?.price}`);
      }
      if (!Object.keys(prices).length) throw new Error('The supplier sent an empty list. We keep the last one');
      await list.update((last) => {
        // A slow sync must not overwrite a newer one.
        if (turn < saved) return last;
        saved = turn;
        return prices;
      }, { replaceDamaged: true });
      logger.info(`Synced ${items.length - rejected} prices, ${rejected} rejected`);
    },
    async price(sku) {
      const byHand = await overrides.read();
      if (byHand[sku] !== undefined) return byHand[sku];
      return (await list.read())[sku];
    },
    async setOverride(sku, price) {
      if (!valid(price)) throw new Error(`Invalid price for ${sku}: ${price}`);
      await overrides.update((byHand) => ({ ...byHand, [sku]: price }));
      logger.info(`Price of ${sku} set by hand to ${price}`);
    },
  };
}
