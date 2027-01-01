// Closes an order and returns its units, once, whoever gets here first.
export function release(db, order, from, status) {
  return db.transaction(() => {
    const moved = db.move(order.id, from, status);
    if (moved) db.returnStock(order.sku, order.qty);
    return moved;
  });
}
