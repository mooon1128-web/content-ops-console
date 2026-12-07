import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
import {AUTOMATIC_ACCEPTANCE} from '../public/stock-ops/receipt-acceptance.js';
import {purchaseSummary} from '../public/stock-ops/purchasing-math.js';

export function correctPurchaseReceipt(s, action, p, order, user, now, h, options={}) {
  const {fail, required, number, instant, stamp, balance} = h;
  const receipt = s.purchaseReceipts.find(r => r.id === p.receiptId && r.purchaseId === order.id);
  if (!receipt) throw fail(404, '这条到货记录不存在或已删除，请刷新列表');
  if (p.expectedKey !== receiptRevisionKey(s, receipt.id)) throw fail(409, '到货或后续验收、寄回记录已变化，请重新打开后核对');
  const reason = required(p.reason, action === 'purchaseReceiptDelete' ? '删除原因' : '修改原因', 2000);
  const inspections = s.purchaseInspections.filter(r => r.receiptId === receipt.id);
  const returns = s.purchaseReturns.filter(r => r.receiptId === receipt.id);
  const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const events = activePurchaseReceiptEvents(s,order,receipt,h);
  const deleting = action === 'purchaseReceiptDelete';
  const version = (receipt.version || 0) + 1;
  let next;
  if (deleting) {
    if (p.confirmed !== true) throw fail(400, '请确认删除这条到货记录');
    if ((inspections.length || returns.length) && p.deleteRelated !== true) throw fail(400, '这条到货还有验收或寄回记录，请确认一并撤销这些记录');
  } else {
    next = {reference:required(p.reference,'本次收货单号'), trackingNumber:String(p.trackingNumber || '').trim().slice(0,200),
      at:instant(p.at), good:number(p.good,'合格品'), defect:number(p.defect,'瑕疵品'), pending:receipt.acceptanceMode===AUTOMATIC_ACCEPTANCE&&!options.reclassify?0:number(p.pending,'待检品'),
      returnDecision:['需寄回','留仓处理'].includes(p.returnDecision) ? p.returnDecision : '待确认',
      note:required(p.note,'验收说明',2000), overReceiptReason:String(p.overReceiptReason || '').trim().slice(0,2000)};
    const day = new Date(Date.parse(next.at) + 8 * 3600000).toISOString().slice(0,10);
    if (next.at > now || day < order.orderDate) throw fail(400,'实际收货时间须在下单后且已实际发生');
    if (next.good + next.defect + next.pending <= 0) throw fail(400,'请填写实收数量；整条误录请使用删除');
    if (s.purchaseReceipts.some(r => r.id !== receipt.id && r.purchaseId === order.id && r.reference === next.reference)) throw fail(409,'这次收货单号已经登记');
    const other = purchaseSummary(order,s.purchaseReceipts.filter(r => r.id !== receipt.id));
    if (other.received + next.good + next.defect + next.pending > order.quantity && !next.overReceiptReason) throw fail(400,'实收超过下单量，请填写超收原因');
    if (next.pending < total(inspections,'good') + total(inspections,'defect')) throw fail(400,'初次待检数量不能少于后续已验收数量，请核对后续验收记录');
    if (next.defect + total(inspections,'defect') < total(returns,'quantity')) throw fail(400,'瑕疵数量不能少于已经实际寄回数量');
    if ([...inspections,...returns].some(r => next.at > r.at)) throw fail(400,'收货时间不能晚于已登记的验收或寄回时间');
    for (const out of returns) if (next.defect + total(inspections.filter(r => r.at <= out.at),'defect') < total(returns.filter(r => r.at <= out.at),'quantity')) throw fail(400,'修改后的瑕疵数量不足以覆盖当时已寄回数量，请核对验收与寄回时间');
  }
  const originals = deleting ? events : events.filter(e => ['receipt','purchase_hold'].includes(e.type));
  const {history = [], ...before} = structuredClone(receipt);
  // Reverse at the original occurrence, not today: later manual counts stay authoritative.
  for (const e of originals) s.events.push({...e,...stamp({},user,now),at:e.at,type:'reverse',reverses:e.id,
    ref:`到货更正:${e.id}`,note:reason,quantity:-e.quantity,delta:Object.fromEntries(Object.entries(e.delta).map(([k,v]) => [k,-v]))});
  const added = [];
  if (!deleting) {
    for (const [type,quantity,delta] of [
      ['receipt',next.good,{good:next.good,reserved:0,hold:0}],
      ['purchase_hold',next.defect+next.pending,{good:0,reserved:0,hold:next.defect+next.pending}]
    ]) {
      if (!quantity) continue;
      const event = {...stamp({},user,now),skuId:order.skuId,warehouse:order.warehouse,at:next.at,type,quantity,released:0,
        ref:`purchase:${order.id}:${receipt.id}:v${version}:${next.reference}`,note:next.note,delta,
        source:{kind:'purchase',purchaseId:order.id,receiptId:receipt.id,version}};
      s.events.push(event);added.push(event.id);
    }
  }
  // Validate the final timeline after both reversals and replacements, including deletion-only changes.
  validatePurchaseTimeline(s,order,h);
  const change = {...stamp({},user,now),reason,before,eventIds:originals.map(e => e.id)};
  if (deleting) {
    s.deletedPurchaseReceipts ??= [];
    s.deletedPurchaseReceipts.push({...receipt,deletedAt:now,deletedBy:change.actor,deleteReason:reason,inspections:structuredClone(inspections),returns:structuredClone(returns),eventIds:events.map(e => e.id)});
    s.purchaseReceipts = s.purchaseReceipts.filter(r => r.id !== receipt.id);
    s.purchaseInspections = s.purchaseInspections.filter(r => r.receiptId !== receipt.id);
    s.purchaseReturns = s.purchaseReturns.filter(r => r.receiptId !== receipt.id);
  } else {
    if(options.reclassify&&next.pending>0)delete receipt.acceptanceMode;
    Object.assign(receipt,next,{version,updatedAt:now,editedBy:change.actor,eventIds:added,history:[...history,change]});
  }
  order.updatedAt = now;
  return {purchaseId:order.id,receiptId:receipt.id,action,reason,before,current:deleting ? null : structuredClone(receipt)};
}

export function activePurchaseReceiptEvents(s,order,receipt,{fail}) {
  const inspections=s.purchaseInspections.filter(r=>r.receiptId===receipt.id),returns=s.purchaseReturns.filter(r=>r.receiptId===receipt.id);
  const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
  const reversed = new Set(s.events.filter(e => e.reverses).map(e => e.reverses));
  const events = s.events.filter(e => e.source?.kind === 'purchase' && e.source.purchaseId === order.id && e.source.receiptId === receipt.id && !e.reverses && !reversed.has(e.id));
  const expected = {receipt:receipt.good, purchase_hold:receipt.defect + receipt.pending, inspect_good:total(inspections,'good'), factory_return:total(returns,'quantity')};
  if (events.some(e => !Object.hasOwn(expected,e.type)) || Object.entries(expected).some(([type,qty]) => total(events.filter(e => e.type === type),'quantity') !== qty)) {
    throw fail(409, '这条到货的库存流水与登记数量不一致，请管理员核对后再更正');
  }
  return events;
}

export function validatePurchaseTimeline(s,order,{balance,fail}) {
  const times = new Set([...s.events,...s.snapshots].filter(r => r.skuId === order.skuId && r.warehouse === order.warehouse).map(r => r.at));
  for (const at of times) {
    const b = balance(s,order.skuId,order.warehouse,at);
    if (b && (b.good < 0 || b.hold < 0 || b.reserved < 0 || b.reserved > b.good)) throw fail(422,'更正后会出现负库存或预留不足，请先核对后续出库与盘点记录');
  }
}
