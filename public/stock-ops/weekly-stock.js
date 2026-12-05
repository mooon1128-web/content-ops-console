import {inventoryPoint} from './inventory-estimate.js?v=20261205-inventory-cutoff-v1';
// Inventory dates describe the stock week; updatedAt describes when it was entered.
// Neither is a receipt/quality-control balance.
export function inventoryWeek(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  const d = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date) return '';
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 1) % 7);
  return d.toISOString().slice(0, 10);
}

export function inventoryRecords(state) {
  return (state.observations || []).filter(r => inventoryWeek(r.date)).slice().sort((a, b) =>
    Date.parse(inventoryPoint(b))-Date.parse(inventoryPoint(a)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

export function weeklyInventory(state, week) {
  const history = inventoryRecords(state), current = new Map(), previous = new Map();
  for (const record of history) {
    if (inventoryWeek(record.date) === week && !current.has(record.skuId)) current.set(record.skuId, record);
    if (record.date < week && !previous.has(record.skuId)) previous.set(record.skuId, record);
  }
  return {current, previous, history};
}

export function inventoryChanges(skus, current, valueFor) {
  const rows = [];
  for (const sku of skus) {
    const value = valueFor(sku.id);
    if (value === '' || value === null || value === undefined) continue;
    const available = Number(value);
    if (!Number.isSafeInteger(available) || available < 0 || available > 1e9) throw Error(`${sku.name} 的库存数量须为 0 或正整数`);
    if (current.get(sku.id)?.available === available) continue;
    rows.push({skuId: sku.id, available});
  }
  if (!rows.length) throw Error('请填写新增或需要修改的库存数量；未修改的记录会保留。');
  return rows;
}
