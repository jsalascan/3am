// The solid shop with one failure put back at a time: [file, before, after].
export const mutants = {
  'The customer double-clicks Buy': [
    ['db.mjs', 'cartId TEXT NOT NULL UNIQUE', 'cartId TEXT NOT NULL'],
    ['checkout.mjs', 'const existing = db.orderOfCart(cartId);', 'const existing = null;'],
  ],
  'Two customers buy the last unit': [
    ['db.mjs', "WHERE sku = ? AND stock >= ?').run(qty, sku, qty)", "WHERE sku = ?').run(qty, sku)"],
    ['checkout.mjs', '    // The units are held', '    if (db.getProduct(sku).stock < qty) throw new Error(`Not enough stock of ${sku}`);\n    await new Promise((ok) => setTimeout(ok, 5));\n    // The units are held'],
  ],
  'The charge works but the reply is lost': [['checkout.mjs', "if (error.code === 'card_declined') release", 'release']],
  'The server dies right after charging': [['sweep.mjs', 'if (charge) {', 'if (false) {']],
  'The mail server is down while somebody buys': [['checkout.mjs', '.catch((error) => logger.error(`Confirmation of order ${orderId} was not sent: ${error.message}`))', '']],
  'The refund webhook arrives twice': [['webhooks.mjs', "release(db, order, ['pending', 'paid'], 'refunded')", "release(db, order, ['pending', 'paid', 'refunded'], 'refunded')"]],
  'The refund button and its webhook': [
    ['webhooks.mjs', "(order) => release(db, order, ['pending', 'paid'], 'refunded')", "(order, event) => !seen.has(event.id) && seen.add(event.id) && release(db, order, ['pending', 'paid', 'refunded'], 'refunded')"],
    ['webhooks.mjs', 'export function', 'const seen = new Set();\n\nexport function'],
  ],
  'The payment webhook arrives after the refund': [['webhooks.mjs', "db.move(order.id, ['pending'], 'paid'", "db.move(order.id, ['pending', 'refunded'], 'paid'"]],
  'Someone double-clicks Refund': [['refunds.mjs', ', idempotencyKey: `refund-${orderId}`', '']],
  'One bad email stops the sweep': [
    ['sweep.mjs', "        if (!release(db, order, ['pending'], 'cancelled')) continue;\n        cancelled++;\n        await mailer.send({ to: order.email, subject: `Order ${order.id} was cancelled` });", "        await mailer.send({ to: order.email, subject: `Order ${order.id} was cancelled` });\n        if (release(db, order, ['pending'], 'cancelled')) cancelled++;"],
    ['sweep.mjs', '} catch (error) {', '} catch (error) {\n        throw error;'],
  ],
  'The error carries the API token': [['checkout.mjs', 'failed: ${error.code ?? \'\'} ${error.message}`)', 'failed`, error)']],
};
