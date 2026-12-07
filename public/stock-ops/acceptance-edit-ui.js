import {receiptRevisionKey} from './receipt-revision.js';
const localMinute=at=>new Date(Date.parse(at)+8*3600000).toISOString().slice(0,16);
const date=at=>at?new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const writable=a=>['admin','warehouse'].includes(a.state.role);
function target(a,entry){
  const s=a.getState?.()||a.state;
  const receipt=s.purchaseReceipts.find(r=>r.id===entry.receiptId);
  const record=entry.kind==='receipt'?receipt:s.purchaseInspections.find(r=>r.id===entry.id&&r.receiptId===receipt?.id);
  if(!receipt||!record)throw Error('这条验收记录已变化，请刷新列表');
  return {receipt,record,expectedKey:receiptRevisionKey(s,receipt.id)};
}
export function editAcceptance(a,order,entry){
  if(!writable(a))return;
  const {$,showEditor,field,area,command}=a,{receipt,record,expectedKey}=target(a,entry),key=crypto.randomUUID();
  const received=receipt.good+receipt.defect+receipt.pending;
  showEditor('修改本次验收 · '+record.reference,
    field('reference','本次验收编号',record.reference)+field('at',entry.kind==='receipt'?'实际到货／验收时间（北京时间）':'实际验收时间（北京时间）',localMinute(record.at),'datetime-local')+
    field('good','本次合格数量',record.good,'number')+field('defect','本次瑕疵数量',record.defect,'number')+
    area('note','本次验收说明',record.note)+area('reason','修改原因'),
    d=>command('purchaseAcceptanceUpdate',{...d,purchaseId:order.id,receiptId:receipt.id,entryKind:entry.kind,entryId:record.id,expectedKey,
      at:localMinute(record.at)===d.at?record.at:a.iso(d.at)},key),
    `只修改这一笔验收；原到货实收 ${received} 件保留，其他验收记录保留。减少的验收数量退回待检，库存按实际时间重新计算。${entry.kind==='receipt'?'这条是到货时验收，时间同时用于原到货记录。':''}`);
  $('#save-editor').textContent='保存验收修改';
}
export function deleteAcceptance(a,order,entry){
  if(!writable(a))return;
  const {$,showEditor,escape:e,num,area,command}=a,{receipt,record,expectedKey}=target(a,entry),key=crypto.randomUUID();
  showEditor('删除这一笔验收',`<div class="wide"><p><strong>${e(record.reference)}</strong> · ${e(date(record.at))}</p><p>本次合格 ${num(record.good)} 件、瑕疵 ${num(record.defect)} 件。</p><p>删除后这 ${num(record.good+record.defect)} 件恢复待检，合格库存撤销本次入库影响；原到货单和其他验收记录保留。</p></div>`+area('reason','删除原因'),
    d=>command('purchaseAcceptanceDelete',{purchaseId:order.id,receiptId:receipt.id,entryKind:entry.kind,entryId:record.id,expectedKey,reason:d.reason,confirmed:true},key));
  $('#save-editor').textContent='确认删除这次验收';
}
export function deletedAcceptancesHtml(a,order,receiptId){
  const rows=(a.state.deletedPurchaseAcceptances||[]).filter(r=>r.purchaseId===order.id&&(!receiptId||r.receiptId===receiptId));
  if(!rows.length)return '';
  return `<details data-deleted-acceptances><summary>已删除验收记录（${rows.length} 条）</summary><p class="muted">仅保留核查记录，不再计入已验收数量。</p>${a.table(['原验收编号／时间','原本次合格／瑕疵','删除时间／操作人','删除原因'],rows.slice().reverse().map(r=>[
    a.escape(r.reference)+'<small>'+a.escape(date(r.at))+'</small>',`${a.num(r.good)} / ${a.num(r.defect)}`,
    a.escape(date(r.deletedAt))+'<small>'+a.escape(r.deletedBy?.name||r.deletedBy?.username||'未记录')+'</small>',a.escape(r.deleteReason)
  ]))}</details>`;
}
