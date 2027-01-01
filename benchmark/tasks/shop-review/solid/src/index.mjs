import { openDb } from './db.mjs';
import { createCheckout } from './checkout.mjs';
import { createRefunds } from './refunds.mjs';
import { createWebhooks } from './webhooks.mjs';
import { createSweep } from './sweep.mjs';

export function createShop({ file, gateway, mailer, logger = console, now = Date.now }) {
  const db = openDb(file);
  const deps = { db, gateway, mailer, logger, now };
  return {
    addProduct: db.addProduct,
    stock: (sku) => db.getProduct(sku).stock,
    getOrder: db.getOrder,
    checkout: createCheckout(deps),
    refund: createRefunds(deps),
    handleWebhook: createWebhooks(deps),
    sweep: createSweep(deps),
  };
}
