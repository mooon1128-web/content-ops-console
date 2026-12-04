import {extrasFirst,wholesaleLineLabel} from './wholesale-display.js?v=20261202-task-board-v1';
import {canReviewWholesale,canShipWholesale,canViewWholesale} from './wholesale-access.js?v=20261202-wholesale-review-access-v1';
import {wholesaleSummary,pendingWholesale} from './wholesale-summary.js?v=20261201-order-integration-v2';
import {shipAll,shipmentHistory,editWholesaleShipment} from './wholesale-shipment-edit.js?v=20261202-wholesale-review-access-v1';
let sources=[],loading=false,error='',loaded=false,history=false;
export function prepareWholesaleBoardView(){history=false;}
const money=v=>v===null||v===undefined?'待核':Number(v).toLocaleString('zh-CN',{style:'currency',currency:'CNY'});
const when=v=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
export function renderWholesaleBanner(a){
  const el=a.$('#wholesale-banner');if(!el)return;
  const pending=a.can('warehouse')?pendingWholesale(a.state):[];
  el.hidden=!pending.length;
  if(!pending.length){el.innerHTML='';return;}
  const total=pending.reduce((n,r)=>n+r.remaining,0);
  el.innerHTML=`<div><strong>线下批发 · ${pending.length} 单剩余 <b>${total}</b> 件未发，请尽快发出</strong><p>${pending.slice(0,3).map(r=>`${a.escape(r.order.buyerName||r.order.sourceOrderId)} · ${a.escape(r.order.sourceOrderId)}：剩余 <b>${r.remaining}</b> 件`).join('；')}${pending.length>3?'；其余 '+(pending.length-3)+' 单':''}</p></div><button type="button" id="open-wholesale-pending">查看待发货</button>`;
  a.bind('open-wholesale-pending',()=>{history=false;a.openWholesale();});
}
async function loadSources(a,openId){
  if(!canReviewWholesale(a.state.role))return a.notice('只有管理员或财务可以审核订货单及确认收款。',true);
  if(loading)return;loading=true;error='';a.render();
  try{const result=await a.request('/api/stock-ops/wholesale-orders');sources=result.orders;loaded=true;}
  catch(e){error=e.message;}
  finally{loading=false;a.render();}
  if(openId&&!error){const q=sources.find(o=>o.sourceOrderId===openId);if(q)reviewOrder(a,q);else a.notice('未找到这张订货单，请检查订单号。',true);}
}
export async function openWholesaleOrder(a,id){
  const saved=(a.state.wholesaleOrders||[]).find(o=>o.sourceOrderId===id);
  if(saved)return details(a,saved);
  if(!canReviewWholesale(a.state.role))return a.notice('请由管理员或财务审核订单并确认收款。',true);
  return loadSources(a,id);
}
function reviewOrder(a,q){
  if(!canReviewWholesale(a.state.role))return a.notice('只有管理员或财务可以审核订货单及确认收款。',true);
  const {escape:e,showEditor,field,area,table,state,skuLabel}=a;
  const saved=(state.wholesaleOrders||[]).find(o=>o.sourceOrderId===q.sourceOrderId);if(saved)return details(a,saved);
  const rows=q.lines.map(l=>[e(l.name)+`<small>${e(l.code)} · ${e(l.unit)}</small>`,l.quantity,money(l.amount),`<select class="wholesale-sku-select" name="sku-${e(l.id)}" required aria-label="${e(l.name)}对应库存款式"><option value="">请选择对应库存款式</option>${state.skus.filter(k=>k.status!=='停用').map(k=>`<option value="${e(k.id)}" ${k.id===l.skuId?'selected':''}>${e(skuLabel(k.id)+' · '+k.code)}</option>`).join('')}</select>`]);
  showEditor('审核并确认收款',`<div class="wide"><h3>${e(q.buyerName)} · ${e(q.sourceOrderId)}</h3><p>订单日期 ${e(q.date)} · 订货状态 ${e(q.sourceStatus)}</p><p>订单总额 <strong>${money(q.totalAmount)}</strong> · 本次应付 <strong>${money(q.payNowAmount)}</strong></p>${table(['商品','下单数量','货款','对应库存款式'],rows)}</div>`+
    field('receivedAmount','本次实收金额',q.payNowAmount??'','number')+field('paidAt','实际收款时间',a.localNow(),'datetime-local')+area('note','收款备注（选填）','',false)+
    '<label class="wide check-label"><input type="checkbox" name="confirmed" value="yes" required>已核对商品及数量，并确认上述款项已实际收到</label>',
    async d=>{await a.command('wholesaleConfirm',{orderId:q.sourceOrderId,fingerprint:q.fingerprint,receivedAmount:d.receivedAmount,paidAt:a.iso(d.paidAt),note:d.note,confirmed:d.confirmed==='yes',lines:q.lines.map(l=>({lineId:l.id,skuId:d['sku-'+l.id]}))});},
    '确认后自动进入线下批发待发货。实际发出时由仓管或管理员登记数量；本次收款不会扣库存。预售订单请核对本次应付及实收金额。');
  a.$('#save-editor').textContent='确认已收款，进入待发货';
}
function shipping(a,order){
  if(!canShipWholesale(a.state.role))return a.notice('请由仓管或管理员登记发货。',true);
  const {escape:e,showEditor,field,area,table}=a,s=wholesaleSummary(order,a.state.events),shipmentId=crypto.randomUUID();
  const remaining=extrasFirst(s.lines.filter(l=>l.remaining>0));
  showEditor('登记本次发货',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p>已发 ${s.shipped} 件 · <strong>剩余 ${s.remaining} 件未发</strong></p><label class="check-label wholesale-ship-all"><input id="wholesale-ship-all" type="checkbox">本单全部发出（剩余 ${s.remaining} 件）</label>${table(['商品','下单','已发','剩余','本次发货'],remaining.map((l,i)=>[wholesaleLineLabel(l,e)+(l.note?`<small>${e(l.note)}</small>`:''),l.quantity,l.shipped,`<b>${l.remaining}</b>`,`<div class="wholesale-shipping-quantity"><label class="check-label"><input id="wholesale-ship-all-${i}" type="checkbox" aria-label="${e(l.name)}全部发出">全部发出</label><input id="wholesale-ship-qty-${i}" name="qty-${e(l.id)}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="部分发货填数量" aria-label="${e(l.name)}本次发货数量"></div>`]))}</div>`+
    field('at','实际发货时间',a.localNow(),'datetime-local')+field('warehouse','发货仓库','主仓')+field('reference','物流／出库单号（选填）','','text',false,true)+area('note','发货备注（选填）','',false),
    d=>a.command('wholesaleShip',{orderId:order.id,shipmentId,at:a.iso(d.at),warehouse:d.warehouse,reference:d.reference,note:d.note,lines:remaining.filter(l=>d['qty-'+l.id]!==''&&Number(d['qty-'+l.id])!==0).map(l=>({lineId:l.id,quantity:d['qty-'+l.id]}))}),
    '整单发完勾选“本单全部发出”，单款发完勾选该款“全部发出”；部分发货填写数量，不发留空。点击“保存本次发货”后生效。');
  const all=a.$('#wholesale-ship-all');
  const rows=remaining.map((l,i)=>({line:l,check:a.$('#wholesale-ship-all-'+i),input:a.$('#wholesale-ship-qty-'+i),draft:''}));
  const validate=row=>row.input.setCustomValidity(row.input.value!==''&&Number(row.input.value)>row.line.remaining?`本次最多可发 ${row.line.remaining} 件`:'');
  const updateAll=()=>{const count=rows.filter(row=>row.check.checked).length;all.checked=count===rows.length;all.indeterminate=count>0&&count<rows.length;};
  const setFull=(row,checked)=>{
    if(checked&&!row.input.readOnly)row.draft=row.input.value;
    row.check.checked=checked;
    row.input.value=checked?String(row.line.remaining):row.draft;
    row.input.readOnly=checked;
    validate(row);
  };
  rows.forEach(row=>{
    row.check.onchange=()=>{setFull(row,row.check.checked);updateAll();};
    row.input.oninput=()=>{row.draft=row.input.value;validate(row);};
  });
  all.onchange=()=>{rows.forEach(row=>setFull(row,all.checked));updateAll();};
  a.$('#save-editor').textContent='保存本次发货';
}
function addExtra(a,order){
  if(!canShipWholesale(a.state.role))return a.notice('请由仓管或管理员添加备注发货项。',true);
  a.showEditor('添加备注发货项',`<div class="wide"><h3>${a.escape(order.buyerName)} · ${a.escape(order.sourceOrderId)}</h3><p>包装盒、吊牌等附加项会计入待发清单，不扣商品库存。</p></div>`+a.field('name','名称（如包装盒、吊牌）','')+a.field('quantity','数量','','text')+a.field('unit','单位','个')+a.area('note','备注（选填）','',false),d=>a.command('wholesaleExtraAdd',{orderId:order.id,...d}));
  const input=a.$('#editor-fields input[name="quantity"]');input.inputMode='numeric';input.pattern='[0-9]+';
  a.$('#save-editor').textContent='添加到发货清单';
}
function details(a,order){
  if(!canViewWholesale(a.state.role))return a.notice('当前账号没有查看批发订单的权限。',true);
  const e=a.escape,s=wholesaleSummary(order,a.state.events);
  a.showEditor('批发订单详情',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p>确认收款：${e(when(order.paidAt))} · ${e(order.actor?.name||order.actor?.username)}</p>${canReviewWholesale(a.state.role)?`<p>本次实收 ${money(order.receivedAmount)} · 订单总额 ${money(order.totalAmount)}</p>`:''}<p>联系人 ${e(order.contact||'未填写')} · ${e(order.phone||'未填写')}</p><p>${a.pill(s.status)} · 已发 ${s.shipped} · <strong>剩余 ${s.remaining}</strong></p>${canShipWholesale(a.state.role)&&s.remaining?'<div class="actions"><button type="button" id="wholesale-detail-ship-all" class="primary">全部发出</button><button type="button" id="wholesale-detail-ship">登记部分发货</button></div>':''}${canShipWholesale(a.state.role)?'<button type="button" id="wholesale-detail-extra">添加备注发货项</button>':''}<h3>发货记录</h3>${canShipWholesale(a.state.role)?'<p class="muted">填错时找到对应的一次发货，点击“修改记录”。</p>':''}${shipmentHistory(a,order)}<details class="wholesale-order-lines"><summary>查看订单商品明细（${s.lines.length} 款）</summary>${a.table(['商品','下单','已发','剩余'],extrasFirst(s.lines).map(l=>[wholesaleLineLabel(l,e)+`<small>${e(l.kind==='extra'?'':l.code)}</small>`+(l.note?`<small>${e(l.note)}</small>`:''),l.quantity,l.shipped,l.remaining]))}</details></div>`,async()=>{});
  a.$('#save-editor').textContent='关闭';
  a.bind('wholesale-detail-ship-all',()=>shipAll(a,order));
  a.bind('wholesale-detail-ship',()=>shipping(a,order));a.bind('wholesale-detail-extra',()=>addExtra(a,order));
  a.bindAll('[data-wholesale-edit-shipment]',el=>editWholesaleShipment(a,order,order.shipments.find(x=>x.id===el.dataset.wholesaleEditShipment)));
}
function productSummary(a,lines){
  const pending=lines.filter(l=>l.remaining>0);
  if(!pending.length)return '<span class="muted">已全部发完，可在详情查看商品及发货记录。</span>';
  const extras=pending.filter(l=>l.kind==='extra'),products=pending.filter(l=>l.kind!=='extra');
  const list=items=>items.map(l=>`<div class="${l.kind==='extra'?'wholesale-extra-item':''}">${wholesaleLineLabel(l,a.escape)} · 待发 × ${l.remaining}${l.note?`<small>${a.escape(l.note)}</small>`:''}</div>`).join('');
  return `<div class="wholesale-products">${list(extras)}${list(products.slice(0,5))}${products.length>5?`<details class="wholesale-product-details"><summary><span class="when-collapsed">展开详情（其余 ${products.length-5} 款）</span><span class="when-expanded">收起详情</span></summary>${list(products.slice(5))}</details>`:''}</div>`;
}
export function renderWholesale(a){
  if(!canViewWholesale(a.state.role)){a.$('#content').innerHTML='<p class="hint">当前账号没有查看线下批发的权限。</p>';return;}
  if(!canReviewWholesale(a.state.role)){sources=[];loaded=false;error='';}
  const {$,escape:e,table,button,bind,bindAll,state}=a,all=(state.wholesaleOrders||[]).map(o=>wholesaleSummary(o,state.events)),pending=all.filter(r=>r.remaining),finished=all.filter(r=>!r.remaining),rows=history?finished:pending;
  const paidIds=new Set(all.map(r=>r.order.sourceOrderId)),unreviewed=sources.filter(q=>!paidIds.has(q.sourceOrderId));
  $('#content').innerHTML=a.heading('线下批发','确认收款后进入待发货；按每次实际发货时间扣库存，日期与数量可在详情中核对、修改。',state.role==='admin'?'<a class="pill" href="https://pupuhome-wholesale.onrender.com/admin.html" target="_blank" rel="noopener">打开订货系统</a>':'')+
    `<div class="actions wholesale-tabs">${button('wholesale-pending',`待发货（${pending.length}）`,!history)}${button('wholesale-history',`已发完（${finished.length}）`,history)}</div><div class="card">${table(['合作商／订单','商品','下单','已发','剩余未发','操作'],rows.map(r=>[`${e(r.order.buyerName)}<small>${e(r.order.sourceOrderId)}</small><small>收款 ${e(when(r.order.paidAt))}</small><small>${r.order.shipments?.some(x=>x.lines.some(l=>l.quantity>0))?'最近发货 '+e(when(r.order.shipments.filter(x=>x.lines.some(l=>l.quantity>0)).map(x=>x.at).sort().at(-1))):'尚未登记实际发货'}</small>`,productSummary(a,r.lines),r.quantity,r.shipped,`<strong class="wholesale-remaining">${r.remaining}</strong><small>${a.pill(r.status)}</small>`,`<div class="actions"><button data-wholesale-details="${e(r.order.id)}">${canShipWholesale(state.role)?'详情／修改':'详情'}</button>${canShipWholesale(state.role)?`<button data-wholesale-extra="${e(r.order.id)}">添加备注</button>${r.remaining?`<button class="primary" data-wholesale-ship="${e(r.order.id)}">登记发货</button><button data-wholesale-ship-all="${e(r.order.id)}">全部发出</button>`:''}`:''}</div>`]),history?'暂无已发完订单。':'暂无待发货订单。')}</div>`+
    (canReviewWholesale(state.role)?`<section class="card wholesale-review"><div class="page-heading"><div><h2>订货单审核</h2><p>只在核实到账后确认收款。</p></div>${button('load-wholesale',loading?'正在读取…':'读取最新订货单')}</div>${error?`<p class="error">${e(error)}</p>`:''}${loaded?table(['合作商／订单','订货状态','本次应付','操作'],unreviewed.map(q=>[e(q.buyerName)+`<small>${e(q.sourceOrderId)} · ${e(q.date)}</small>`,e(q.sourceStatus),money(q.payNowAmount),`<button data-wholesale-review="${e(q.sourceOrderId)}">审核／确认收款</button>`]),'当前读取的订单均已确认收款。'):'<p class="muted">点击读取最新订货单，选择需要审核的订单。</p>'}</section>`:'');
  bind('wholesale-pending',()=>{history=false;a.render();});bind('wholesale-history',()=>{history=true;a.render();});
  bind('load-wholesale',()=>loadSources(a));if($('#load-wholesale'))$('#load-wholesale').disabled=loading;
  bindAll('[data-wholesale-details]',el=>details(a,all.find(r=>r.order.id===el.dataset.wholesaleDetails).order));
  bindAll('[data-wholesale-extra]',el=>addExtra(a,all.find(r=>r.order.id===el.dataset.wholesaleExtra).order));
  bindAll('[data-wholesale-ship]',el=>shipping(a,all.find(r=>r.order.id===el.dataset.wholesaleShip).order));
  bindAll('[data-wholesale-ship-all]',el=>shipAll(a,all.find(r=>r.order.id===el.dataset.wholesaleShipAll).order));
  bindAll('[data-wholesale-review]',el=>reviewOrder(a,sources.find(q=>q.sourceOrderId===el.dataset.wholesaleReview)));
}
