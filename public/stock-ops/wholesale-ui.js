import {wholesaleSummary,pendingWholesale} from './wholesale-summary.js';
let sources=[],loading=false,error='',loaded=false,history=false;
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
  if(loading)return;loading=true;error='';a.render();
  try{const result=await a.request('/api/stock-ops/wholesale-orders');sources=result.orders;loaded=true;}
  catch(e){error=e.message;}
  finally{loading=false;a.render();}
  if(openId&&!error){const q=sources.find(o=>o.sourceOrderId===openId);if(q)reviewOrder(a,q);else a.notice('未找到这张订货单，请检查订单号。',true);}
}
export async function openWholesaleOrder(a,id){
  const saved=(a.state.wholesaleOrders||[]).find(o=>o.sourceOrderId===id);
  if(saved)return details(a,saved);
  if(a.state.role!=='admin')return a.notice('请由管理员审核订单并确认收款。',true);
  return loadSources(a,id);
}
function reviewOrder(a,q){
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
  const {escape:e,showEditor,field,area,table}=a,s=wholesaleSummary(order,a.state.events),shipmentId=crypto.randomUUID();
  const remaining=s.lines.filter(l=>l.remaining>0);
  showEditor('登记本次发货',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p>已发 ${s.shipped} 件 · <strong>剩余 ${s.remaining} 件未发</strong></p>${table(['商品','下单','已发','剩余','本次发货'],remaining.map(l=>[e(l.name),l.quantity,l.shipped,`<b>${l.remaining}</b>`,`<input name="qty-${e(l.id)}" type="number" min="0" max="${l.remaining}" step="1" placeholder="不发留空" aria-label="${e(l.name)}本次发货数量">`]))}</div>`+
    field('at','实际发货时间',a.localNow(),'datetime-local')+field('warehouse','发货仓库','主仓')+field('reference','物流／出库单号（选填）','','text',false,true)+area('note','发货备注（选填）','',false),
    d=>a.command('wholesaleShip',{orderId:order.id,shipmentId,at:a.iso(d.at),warehouse:d.warehouse,reference:d.reference,note:d.note,lines:remaining.filter(l=>d['qty-'+l.id]!==''&&Number(d['qty-'+l.id])!==0).map(l=>({lineId:l.id,quantity:d['qty-'+l.id]}))}),
    '只填写这次实际发出的数量。可分批保存，未发商品留空；已发数量会计入线下批发出库及自动库存计算。');
  a.$('#save-editor').textContent='保存本次发货';
}
function details(a,order){
  const e=a.escape,s=wholesaleSummary(order,a.state.events);
  a.showEditor('批发订单详情',`<div class="wide"><h3>${e(order.buyerName)} · ${e(order.sourceOrderId)}</h3><p>确认收款：${e(when(order.paidAt))} · ${e(order.actor?.name||order.actor?.username)}</p>${a.state.role==='admin'?`<p>本次实收 ${money(order.receivedAmount)} · 订单总额 ${money(order.totalAmount)}</p>`:''}<p>联系人 ${e(order.contact||'未填写')} · ${e(order.phone||'未填写')}</p><p>${a.pill(s.status)} · 已发 ${s.shipped} · <strong>剩余 ${s.remaining}</strong></p>${a.table(['商品','下单','已发','剩余'],s.lines.map(l=>[e(l.name)+`<small>${e(l.code)}</small>`,l.quantity,l.shipped,l.remaining]))}<h3>分批发货记录</h3>${a.table(['发货时间／操作人','商品与数量','仓库／物流单号'],(order.shipments||[]).map(x=>[e(when(x.at))+`<small>${e(x.actor?.name||x.actor?.username)}</small>`,x.lines.map(l=>e(order.lines.find(r=>r.id===l.lineId)?.name||l.lineId)+' × '+l.quantity).join('<br>'),e(x.warehouse)+`<small>${e(x.reference||'未填写')}</small>`]))}</div>`,async()=>{});
  a.$('#save-editor').textContent='关闭';
}
export function renderWholesale(a){
  const {$,escape:e,table,button,bind,bindAll,state}=a,all=(state.wholesaleOrders||[]).map(o=>wholesaleSummary(o,state.events)),pending=all.filter(r=>r.remaining),finished=all.filter(r=>!r.remaining),rows=history?finished:pending;
  const paidIds=new Set(all.map(r=>r.order.sourceOrderId)),unreviewed=sources.filter(q=>!paidIds.has(q.sourceOrderId));
  $('#content').innerHTML=a.heading('线下批发','确认收款后进入待发货；每次实际发货逐款登记，自动计算剩余数量。',state.role==='admin'?'<a class="pill" href="https://pupuhome-wholesale.onrender.com/admin.html" target="_blank" rel="noopener">打开订货系统</a>':'')+
    `<div class="actions wholesale-tabs">${button('wholesale-pending',`待发货（${pending.length}）`,!history)}${button('wholesale-history',`已发完（${finished.length}）`,history)}</div><div class="card">${table(['合作商／订单','商品','下单','已发','剩余未发','操作'],rows.map(r=>[`${e(r.order.buyerName)}<small>${e(r.order.sourceOrderId)}</small><small>收款 ${e(when(r.order.paidAt))}</small>`,r.lines.map(l=>e(l.name)+` × ${l.quantity}`).join('<br>'),r.quantity,r.shipped,`<strong class="wholesale-remaining">${r.remaining}</strong><small>${a.pill(r.status)}</small>`,`<div class="actions"><button data-wholesale-details="${e(r.order.id)}">详情</button>${r.remaining?`<button class="primary" data-wholesale-ship="${e(r.order.id)}">登记发货</button>`:''}</div>`]),history?'暂无已发完订单。':'暂无待发货订单。')}</div>`+
    (state.role==='admin'?`<section class="card wholesale-review"><div class="page-heading"><div><h2>订货单审核</h2><p>只在核实到账后确认收款。</p></div>${button('load-wholesale',loading?'正在读取…':'读取最新订货单')}</div>${error?`<p class="error">${e(error)}</p>`:''}${loaded?table(['合作商／订单','订货状态','本次应付','操作'],unreviewed.map(q=>[e(q.buyerName)+`<small>${e(q.sourceOrderId)} · ${e(q.date)}</small>`,e(q.sourceStatus),money(q.payNowAmount),`<button data-wholesale-review="${e(q.sourceOrderId)}">审核／确认收款</button>`]),'当前读取的订单均已确认收款。'):'<p class="muted">点击读取最新订货单，选择需要审核的订单。</p>'}</section>`:'');
  bind('wholesale-pending',()=>{history=false;a.render();});bind('wholesale-history',()=>{history=true;a.render();});
  bind('load-wholesale',()=>loadSources(a));if($('#load-wholesale'))$('#load-wholesale').disabled=loading;
  bindAll('[data-wholesale-details]',el=>details(a,all.find(r=>r.order.id===el.dataset.wholesaleDetails).order));
  bindAll('[data-wholesale-ship]',el=>shipping(a,all.find(r=>r.order.id===el.dataset.wholesaleShip).order));
  bindAll('[data-wholesale-review]',el=>reviewOrder(a,sources.find(q=>q.sourceOrderId===el.dataset.wholesaleReview)));
}
