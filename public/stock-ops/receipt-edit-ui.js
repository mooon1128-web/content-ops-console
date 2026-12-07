import {receiptRevisionKey} from './receipt-revision.js';
import {AUTOMATIC_ACCEPTANCE} from './receipt-acceptance.js?v=20261207-daily-acceptance-v1';
import {pendingAcceptanceField,bindPendingAcceptance} from './receipt-acceptance-ui.js?v=20261207-daily-acceptance-v1';

const localMinute = at => new Date(Date.parse(at)+8*3600000).toISOString().slice(0,16);
const date = at => at ? new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}) : '—';
const writable = a => ['admin','warehouse'].includes(a.state.role);

export function receiptHistoryHtml(a,r) {
  if (!r.history?.length) return '';
  return `<details><summary>到货修改记录（${r.history.length} 次）</summary>${a.table(['修改时间／修改人','修改前数量','原因'],r.history.slice().reverse().map(h=>[
    a.escape(date(h.updatedAt))+'<small>'+a.escape(h.actor?.name||h.actor?.username||'')+'</small>',
    `合格 ${a.num(h.before.good)} · 瑕疵 ${a.num(h.before.defect)} · 待检 ${a.num(h.before.pending)}`+'<small>'+a.escape(h.before.reference)+' · '+a.escape(date(h.before.at))+'</small>',
    a.escape(h.reason)
  ]))}</details>`;
}

export function deletedReceiptsHtml(a,order) {
  const rows=(a.state.deletedPurchaseReceipts||[]).filter(r=>r.purchaseId===order.id);
  if(!rows.length)return '';
  return `<details><summary>已删除到货记录（${rows.length} 条）</summary><p class="muted">以下仅保留更正依据，不再计入到货汇总和库存流水净额。</p>${a.table(['原收货单／时间','原数量','删除时间／操作人','删除原因'],rows.slice().reverse().map(r=>[
    a.escape(r.reference)+'<small>'+a.escape(date(r.at))+'</small>',
    `合格 ${a.num(r.good)} · 瑕疵 ${a.num(r.defect)} · 待检 ${a.num(r.pending)}`+'<small>'+`关联验收 ${r.inspections?.length||0} 条 · 寄回 ${r.returns?.length||0} 条`+'</small>',
    a.escape(date(r.deletedAt))+'<small>'+a.escape(r.deletedBy?.name||r.deletedBy?.username||'')+'</small>',a.escape(r.deleteReason)
  ]))}</details>`;
}

export function editReceipt(a,order,r) {
  if(!writable(a)||!r)return;
  const {field,area,select,showEditor,command,iso,$,escape:e}=a;
  const inspections=(a.state.purchaseInspections||[]).filter(i=>i.receiptId===r.id);
  const returns=(a.state.purchaseReturns||[]).filter(i=>i.receiptId===r.id);
  const expectedKey=receiptRevisionKey(a.state,r.id);
  const qty=(name,label,value)=>field(name,label,value,'number').replace('type="number"','type="text" inputmode="numeric" pattern="[0-9]*"');
  showEditor('编辑到货 · '+r.reference,
    (inspections.length||returns.length?`<p class="wide hint">这里修改初次到货时登记的数量，后续 ${inspections.length} 条验收、${returns.length} 条寄回记录会保留。</p>`:'')+
    field('reference','本次收货单号',r.reference)+field('trackingNumber','到货物流单号（选填）',r.trackingNumber||'','text',false)+
    field('at','实际收货时间',localMinute(r.at),'datetime-local')+
    qty('good','到货时已验收合格数量',r.good)+qty('defect','到货时已确认瑕疵数量',r.defect)+(r.acceptanceMode===AUTOMATIC_ACCEPTANCE?pendingAcceptanceField():qty('pending','原收货单实收待检数量（历史更正）',r.pending))+
    select('returnDecision','瑕疵品处理',['待确认','需寄回','留仓处理'],r.returnDecision)+area('note','收货验收说明',r.note)+
    area('overReceiptReason','超收原因（未超收可留空）',r.overReceiptReason||'',false)+area('reason','本次修改原因')+
    `<div class="wide">${receiptHistoryHtml(a,r)}</div>`,
    d=>command('purchaseReceiptUpdate',{...d,purchaseId:order.id,receiptId:r.id,expectedKey,at:localMinute(r.at)===d.at?r.at:iso(d.at)}),
    '保存后按实际收货时间重算到货汇总和库存；已保存的人工盘点数量保留。');
  $('#save-editor').textContent='保存修改';
  if(r.acceptanceMode===AUTOMATIC_ACCEPTANCE)bindPendingAcceptance($('#editor-form'),{state:()=>a.getState?.()||a.state,order,excludeReceiptId:r.id});
}

export function deleteReceipt(a,order,r) {
  if(!writable(a)||!r)return;
  const {showEditor,command,area,$,escape:e,num}=a;
  const inspections=(a.state.purchaseInspections||[]).filter(i=>i.receiptId===r.id);
  const returns=(a.state.purchaseReturns||[]).filter(i=>i.receiptId===r.id);
  const expectedKey=receiptRevisionKey(a.state,r.id),related=inspections.length||returns.length;
  showEditor('删除到货记录',`<div class="wide"><p><strong>${e(r.reference)}</strong> · ${e(date(r.at))}</p><p>到货 ${num(r.good+r.defect+r.pending)} 件：初次合格 ${num(r.good)}、瑕疵 ${num(r.defect)}、待检 ${num(r.pending)}。</p><p>删除会撤销这次到货的入库影响，重新计算汇总；原记录与删除原因仍会保留。此操作用于删除误录，不代表货物实际退厂。</p>${related?`<p class="inventory-review">还关联 ${inspections.length} 条验收、${returns.length} 条寄回记录，一并删除后会撤销它们的库存影响。</p><label class="check-label"><input type="checkbox" name="deleteRelated" required>确认这次到货及关联验收、寄回都是误录，需要一并删除</label>`:''}</div>`+area('reason','删除原因'),
    d=>command('purchaseReceiptDelete',{purchaseId:order.id,receiptId:r.id,expectedKey,reason:d.reason,confirmed:true,deleteRelated:d.deleteRelated==='on'}));
  $('#save-editor').textContent='确认删除';
}
