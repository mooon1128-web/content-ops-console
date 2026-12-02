import {extrasFirst,wholesaleLineLabel} from './wholesale-display.js?v=20261202-task-board-v1';
import {canShipWholesale} from './wholesale-access.js?v=20261202-wholesale-review-access-v1';
import {wholesaleSummary} from './wholesale-summary.js?v=20261201-order-integration-v2';

const when=v=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const localTime=v=>new Date(Date.parse(v)+8*3600000).toISOString().slice(0,19);
const iso=v=>new Date(v+'+08:00').toISOString();
const quantityRows=(order,lines,e)=>lines.length?extrasFirst(lines.map(l=>({...order.lines.find(r=>r.id===l.lineId),...l}))).map(l=>`${wholesaleLineLabel({...l,name:l.name||l.lineId},e)} × ${l.quantity}`).join('<br>'):'0 件（该次未发）';

export function shipAll(a,order){
  if(!canShipWholesale(a.state.role))return a.notice('请由仓管或管理员登记发货。',true);
  const s=wholesaleSummary(order,a.state.events),lines=extrasFirst(s.lines.filter(l=>l.remaining>0)),shipmentId=crypto.randomUUID(),e=a.escape;
  if(!lines.length)return a.notice('此订单已经全部发完。');
  a.showEditor('整单全部发出',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p class="wholesale-quick-total">本次发出剩余 <strong>${s.remaining}</strong> 件，共 ${lines.length} 款</p><details><summary>查看本次发货明细</summary>${a.table(['商品','本次发货'],lines.map(l=>[wholesaleLineLabel(l,e),l.remaining]))}</details></div>`+
    a.field('at','实际发货时间',a.localNow(),'datetime-local')+a.field('warehouse','发货仓库','主仓')+a.field('reference','物流／出库单号（选填）','','text',false,true)+a.area('note','发货备注（选填）','',false),
    d=>a.command('wholesaleShip',{orderId:order.id,shipmentId,at:iso(d.at),warehouse:d.warehouse,reference:d.reference,note:d.note,lines:lines.map(l=>({lineId:l.id,quantity:l.remaining}))}),
    '已自动选中本单所有剩余未发商品，无需逐款勾选或填写数量。确认后计入已发货及库存扣减。');
  a.$('#save-editor').textContent=`确认全部发出（${s.remaining} 件）`;
}

export function shipmentHistory(a,order){
  const e=a.escape;
  return a.table(['发货时间／记录人','商品与数量','仓库／物流单号','操作'],(order.shipments||[]).slice().reverse().map(x=>[
    `${e(when(x.at))}<small>${e(x.actor?.name||x.actor?.username)}</small>${x.history?.length?`<small>修改于 ${e(when(x.updatedAt))} · ${e(x.editedBy?.name||x.editedBy?.username)}</small>`:''}`,
    quantityRows(order,x.lines,e),
    `${e(x.warehouse)}<small>${e(x.reference||'未填写')}</small>${x.note?`<small>${e(x.note)}</small>`:''}`,
    `${canShipWholesale(a.state.role)?`<button type="button" data-wholesale-edit-shipment="${e(x.id)}">修改记录</button>`:''}${x.history?.length?`<details class="wholesale-edit-history"><summary>查看修改前记录（${x.history.length} 次）</summary>${x.history.slice().reverse().map(h=>`<section><strong>${e(when(h.updatedAt))} · ${e(h.actor?.name||h.actor?.username)}</strong><p>修改原因：${e(h.reason)}</p><p>修改前发货时间：${e(when(h.before.at))}<br>仓库：${e(h.before.warehouse)}<br>物流／出库单号：${e(h.before.reference||'未填写')}<br>备注：${e(h.before.note||'未填写')}</p><div>${quantityRows(order,h.before.lines,e)}</div></section>`).join('')}</details>`:''}`
  ]),'暂无发货记录。');
}

export function editWholesaleShipment(a,order,shipment){
  if(!canShipWholesale(a.state.role))return a.notice('请由仓管或管理员修改发货记录。',true);
  const e=a.escape,summary=wholesaleSummary(order,a.state.events),version=shipment.version||0;
  const rows=extrasFirst(summary.lines).map(l=>({...l,old:shipment.lines.find(x=>x.lineId===l.id)?.quantity||0}));
  a.showEditor('修改发货记录',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p>原发货时间 ${e(when(shipment.at))} · 本次原登记 ${shipment.lines.reduce((n,l)=>n+l.quantity,0)} 件</p>${a.table(['商品','下单','其他批次已发','本次修改为'],rows.map((l,i)=>[wholesaleLineLabel(l,e),l.quantity,l.shipped-l.old,`<input id="wholesale-edit-qty-${i}" name="qty-${e(l.id)}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${l.old}" aria-label="${e(l.name)}本次修改为"><small>本次最多 ${l.remaining+l.old} 件</small>`]))}</div>`+
    a.field('at','实际发货时间',localTime(shipment.at),'datetime-local')+a.field('warehouse','发货仓库',shipment.warehouse)+a.field('reference','物流／出库单号（选填）',shipment.reference,'text',false,true)+a.area('note','发货备注（选填）',shipment.note,false)+a.area('reason','修改原因',''),
    d=>a.command('wholesaleShipmentUpdate',{orderId:order.id,shipmentId:shipment.id,version,at:iso(d.at),warehouse:d.warehouse,reference:d.reference,note:d.note,reason:d.reason,lines:rows.filter(l=>d['qty-'+l.id]!==''&&Number(d['qty-'+l.id])!==0).map(l=>({lineId:l.id,quantity:d['qty-'+l.id]}))}),
    '填写这一次实际发货的总数量，不是新增数量。填 0 或留空表示该次未发。保存后重算已发、剩余及库存，其他批次和修改前的记录会保留。');
  a.$('#editor-fields input[name="at"]').step='1';
  rows.forEach((l,i)=>{const input=a.$('#wholesale-edit-qty-'+i);input.oninput=()=>input.setCustomValidity(input.value!==''&&Number(input.value)>l.remaining+l.old?`本次最多可发 ${l.remaining+l.old} 件`:'');});
  a.$('#save-editor').textContent='保存修改并重算库存';
}
