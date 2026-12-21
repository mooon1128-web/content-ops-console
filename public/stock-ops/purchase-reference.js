// The form previews this number. Only the server assigns it, from the revision
// being committed, after checking for a replay of the same request.
export function nextPurchaseReference(orders, factory, orderDate) {
  const prefix = factory.trim() + '-' + orderDate.replaceAll('-', '') + '-';
  const used = new Set(orders.map(order => order.reference));
  let sequence = 1;
  while (used.has(prefix + String(sequence).padStart(2, '0'))) sequence++;
  return prefix + String(sequence).padStart(2, '0');
}
