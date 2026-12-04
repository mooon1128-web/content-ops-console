import {balanceProductList,showBalanceGroupEditor} from './purchase-balance-group-ui.js?v=20261204-balance-group-v1';
import {purchaseBalanceSummary} from './purchase-balances.js?v=20261204-balance-group-v1';
import {productCell,bindImageFallback} from './sales-ui.js';
let view='pending';
export function preparePurchaseBalancesView(){view='pending';}
export function renderPurchaseBalances(a){
  const {state,$,heading,button,table,escape,num,pill,bind,bindAll,showEditor,field,command,today,sku,render,onBack}=a;
  if(!['admin','finance'].includes(state.role))return;
  const info=purchaseBalanceSummary(state.purchases,state.purchasePrivate,today()),history=view==='settled',rows=history?info.settled:info.pending;
  const products=row=>balanceProductList(row,a);
  const shipping=row=>{const dates=[...new Set(row.orders.map(o=>o.expectedShipAt).filter(Boolean))].sort();return dates.length>1?dates[0]+' 至 '+dates.at(-1):dates[0]||row.expectedShipAt||'待补时间';};
  const money=cents=>cents===null?'<span class="missing">待填写</span>':'¥'+(cents/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  $('#content').innerHTML=heading('尾款情况','单品按预计出货时间 + 15 天；合并尾款可统一设置结款日期',button('balance-back','返回补货与到货'))+
    `<div class="sales-totals"><div><span>全部未结清尾款</span><strong>${money(info.totalCents)}</strong></div><div><span>未结清尾款（笔）</span><strong>${num(info.pending.length)}</strong></div><p>每笔整单尾款只统计一次；未填写或 0 元表示无尾款。${info.missingDateCount?`<br>${num(info.missingDateCount)} 笔尾款待补结款日期。`:''}</p></div>`+
    `<div class="sales-toolbar"><div class="actions">${button('balance-pending',`未结清（${info.pending.length}）`,!history)}${button('balance-history',`已结清历史（${info.settled.length}）`,history)}</div></div><div class="card">${table(['商品／采购单','下单状态','预计出货时间','预计结款日期',history?'已结清金额':'尾款金额','结款状态',...(history?['实际结清日期']:[]),'操作'],rows.map(r=>[products(r),pill([...new Set(r.orders.map(o=>o.status==='计划'?'计划未下单':o.status))].join('／')),escape(shipping(r)),r.dueAt?`<strong>${escape(r.dueAt)}</strong>${r.overdueDays?`<small><span class="shipping-overdue">已超期 ${r.overdueDays} 天</span></small>`:!history&&r.dueAt===today()?'<small>今天结款</small>':''}`:'<span class="missing">待补预计出货时间</span>',money(r.amountCents),pill(history?'已结清':'未结清',history?'':'warn'),...(history?[escape(r.settlement.settledAt)]:[]),state.role!=='admin'?'仅查阅':history?`<button type="button" data-reopen-balance="${escape(r.order.id)}">恢复未结清</button>`:`<div class="actions"><button type="button" data-balance-group="${escape(r.order.id)}">${r.group?'编辑关联商品':'关联同单商品'}</button><button type="button" data-settle-balance="${escape(r.order.id)}">登记付款</button></div>`]),history?'暂无已结清记录。':'暂无需支付的未结清尾款。')}</div><p class="muted">确认尾款已全部付清并登记后，自动移入已结清历史，原补货、合同与金额保留。单品结款日期随预计出货时间更新，合并尾款按整单设置；已结清历史保留当时日期。</p>`;
  bind('balance-back',onBack);bind('balance-pending',()=>{view='pending';render();});bind('balance-history',()=>{view='settled';render();});
  bindAll('[data-balance-group]',el=>showBalanceGroupEditor(a,el.dataset.balanceGroup));
  bindAll('[data-settle-balance]',el=>{
    const row=info.pending.find(r=>r.order.id===el.dataset.settleBalance);if(!row||row.amountCents===null)return;
    showEditor('登记尾款结清',`<div class="wide">${products(row)}<p>尾款 <strong>${money(row.amountCents)}</strong></p><p>预计结款日期：${escape(row.dueAt||'待补预计出货时间')}</p></div>`+field('settledAt','实际结清日期',today(),'date'),d=>command('purchaseSettle',{purchaseId:row.order.id,settledAt:d.settledAt}),'请在整笔尾款全部付清后登记。关联商品统一结清，保存后整笔移入已结清历史。');
    $('#save-editor').textContent='确认已结清';bindImageFallback();
  });
  bindAll('[data-reopen-balance]',el=>{
    const row=info.settled.find(r=>r.order.id===el.dataset.reopenBalance);if(!row)return;
    showEditor('恢复未结清',`<div class="wide">${products(row)}<p>${row.amountCents===0?'此笔尾款为 0 元，恢复后仍不计入未结清列表。':`将尾款 ${money(row.amountCents)} 恢复到未结清列表，并重新计入总额。`}</p></div>`,()=>command('purchaseReopen',{purchaseId:row.order.id}),'原结清记录继续保留。');
    $('#save-editor').textContent='恢复未结清';bindImageFallback();
  });
  bindImageFallback();
}
