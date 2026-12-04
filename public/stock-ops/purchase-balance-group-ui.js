import {balanceCents,paymentDueDate,purchaseBalanceAccount,purchaseBalanceOwners} from './purchase-balances.js?v=20261204-balance-group-v1';
import {productCell,productPresentation} from './sales-ui.js';

export function balanceProductList(row,a){
  if(!row.group)return productCell(a.sku(row.order.skuId),row.order.reference);
  const items=row.orders.map(o=>`<li><strong>${a.escape(o.productName||productPresentation(a.sku(o.skuId)).fullName)}</strong> × ${a.num(o.quantity)}<small>${a.escape(o.reference)}</small></li>`).join('');
  return `<div class="balance-group-products"><strong>${a.escape(row.group.label)}</strong><small>合并尾款 · ${row.orders.length} 款 · ${a.num(row.orders.reduce((n,o)=>n+o.quantity,0))} 件</small><ul>${items}</ul></div>`;
}

export function showBalanceGroupEditor(a,purchaseId){
  if(a.state.role!=='admin')return;
  const {state,$,escape,field,showEditor,command,sku}=a,privateRows=state.purchasePrivate||{};
  const account=purchaseBalanceAccount(state.purchases,privateRows,purchaseId),order=account.owner;
  if(!order||account.priv.settlement?.status==='已结清')return;
  const selected=new Set(account.orders.map(o=>o.id)),owners=purchaseBalanceOwners(privateRows);
  const choices=[...state.purchases].sort((x,y)=>Number(selected.has(y.id))-Number(selected.has(x.id))||String(y.orderDate).localeCompare(String(x.orderDate)));
  const html=choices.map(o=>{
    const priv=privateRows[o.id]||{},owner=owners.get(o.id);
    const reason=owner&&owner!==order.id?'已关联另一笔尾款':priv.settlement?.status==='已结清'?'已结清':o.id!==order.id&&balanceCents(priv.balanceDue)>0?'已单独填写尾款，需先核对并清空重复金额':'';
    const name=productPresentation(sku(o.skuId)).fullName;
    return `<div class="balance-group-choice"><label class="check-label"><input type="checkbox" data-balance-member="${escape(o.id)}" ${selected.has(o.id)?'checked':''} ${o.id===order.id||reason?'disabled':''}><span><strong>${escape(name)}</strong> × ${a.num(o.quantity)}<small>${escape(o.reference)} · 下单 ${escape(o.orderDate)}${o.id===order.id?' · 原尾款登记商品':''}</small>${reason?`<small class="muted">${escape(reason)}</small>`:''}</span></label></div>`;
  }).join('');
  showEditor('关联同单商品',field('label','采购单名称／编号',account.group?.label||order.reference+' 合并采购单')+
    field('balanceDue','整单尾款金额（元，只计算一次）',account.priv.balanceDue??'','number')+
    field('dueAt','整单预计结款日期',account.group?.dueAt||paymentDueDate(order.expectedShipAt)||'','date')+
    `<div class="wide"><label>查找商品或批次<input id="balance-group-search" type="search" placeholder="输入商品名称或批次"></label><p id="balance-group-count" role="status"></p><fieldset class="balance-group-choices"><legend>勾选这笔尾款包含的商品</legend>${html}</fieldset><p class="muted">金额填写整单尾款总额。只保留原登记商品，可取消合并；其他商品的独立发货、验收记录继续保留。</p></div>`,async d=>{
      const ids=[order.id,...Array.from(document.querySelectorAll('[data-balance-member]:checked')).map(el=>el.dataset.balanceMember).filter(id=>id!==order.id)];
      return command('purchaseBalanceGroup',{purchaseId:order.id,purchaseIds:ids,label:d.label,balanceDue:d.balanceDue,dueAt:d.dueAt});
    },'一笔尾款关联多个商品，整单金额只统计一次，付款后整单一起结清。');
  $('#editor').classList.add('purchase-dialog');$('#save-editor').textContent='保存关联';
  const update=()=>{$('#balance-group-count').textContent=`已选 ${document.querySelectorAll('[data-balance-member]:checked').length} 款商品，尾款只计一笔。`;};
  document.querySelectorAll('[data-balance-member]').forEach(el=>el.addEventListener('change',update));update();
  $('#balance-group-search').oninput=e=>{const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.balance-group-choice').forEach(el=>{el.hidden=!el.textContent.toLowerCase().includes(q);});};
}
