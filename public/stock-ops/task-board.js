import {purchaseSummary,shippingSummary} from './purchasing-math.js';
import {latestHandoff,handoffCurrent} from './purchase-reconciliation.js';
import {pendingWholesale} from './wholesale-summary.js';
import {weeklyInventory} from './weekly-stock.js';
import {inventoryProducts,productInventory} from './inventory-products.js';
import {monthlyReadModel} from './sales-ui.js';

// Read existing records only. Completing work in its own section removes the reminder.
export function warehouseTasks(state,catalog=[],today){
  const {current,history}=weeklyInventory(state,state.week);
  const groups=inventoryProducts((state.skus||[]).filter(k=>k.status!=='停用'&&!k.weeklyHidden),history,catalog);
  const pendingInventory=groups.filter(g=>!productInventory(g,current).record);
  const reversed=new Set((state.events||[]).filter(e=>e.reverses).map(e=>e.reverses));
  const events=(state.events||[]).filter(e=>!reversed.has(e.id));
  const ordinary=(state.cases||[]).map(c=>{
    const used=types=>events.filter(e=>e.source?.caseId===c.id&&types.includes(e.type)).reduce((n,e)=>n+e.quantity,0);
    const send=Math.max(0,c.replacementQty-used(['replacement'])),receive=Math.max(0,c.returnQty-used(['return_good','return_hold']));
    return {id:c.id,reference:c.reference,target:'aftersales',title:c.reference,subtitle:c.reason,detail:`待补发 ${send} 件 · 待退回 ${receive} 件`,status:'待出入库',updatedAt:c.updatedAt,priority:2,pending:send+receive};
  }).filter(c=>c.pending>0);
  const special=(state.specialCases||[]).filter(c=>!c.closedAt).map(c=>{
    const overdue=Boolean(c.dueDate&&c.dueDate<today),s=c.summary||{};
    return {id:c.id,target:'special',title:c.reference,subtitle:c.nextAction||c.reason,detail:[c.owner,c.dueDate?'跟进 '+c.dueDate:'',s.stockReady?'库存足够，可核实补发':''].filter(Boolean).join(' · '),status:s.status||'待处理',overdue,updatedAt:c.updatedAt,priority:overdue?0:s.stockReady?1:2};
  });
  const aftersales=[...special,...ordinary].sort((a,b)=>a.priority-b.priority||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  const purchases=(state.purchases||[]).filter(o=>o.status==='已下单'&&!handoffCurrent(state,latestHandoff(state,o.id))).map(o=>{
    const s=purchaseSummary(o,state.purchaseReceipts,state.purchaseInspections,state.purchaseReturns),shipping=shippingSummary(o,state.purchaseReceipts,today);
    return {id:o.id,skuId:o.skuId,title:o.reference,target:'purchases',pending:s.pending,waiting:s.shortfall,inTransit:Math.max(0,shipping.shipped-s.received),status:s.pending?'待验收':s.shortfall?'待到货':s.defectInWarehouse?'瑕疵待处理':'待完成对账',detail:`待收 ${s.shortfall} 件 · 待检 ${s.pending} 件`+(s.defectInWarehouse?` · 瑕疵在库 ${s.defectInWarehouse} 件`:''),subtitle:o.expectedAt?'预计到货 '+o.expectedAt:o.expectedShipAt?'预计出货 '+o.expectedShipAt:'到货时间待确认',priority:s.pending?0:s.defectInWarehouse?1:2};
  }).sort((a,b)=>a.priority-b.priority||a.title.localeCompare(b.title));
  const wholesale=pendingWholesale(state).map(s=>({id:s.order.sourceOrderId,target:'wholesale',title:s.order.buyerName||s.order.sourceOrderId,subtitle:s.order.sourceOrderId,detail:`已发 ${s.shipped} 件 · 剩余 ${s.remaining} 件未发`,status:s.status,remaining:s.remaining}));
  const sales=monthlyReadModel(state),month=sales.map(r=>r.month).sort().at(-1)||'',monthly=sales.filter(r=>r.month===month);
  return {aftersales,purchases,wholesale,inventory:{week:state.week,total:groups.length,recorded:groups.length-pendingInventory.length,pending:pendingInventory},sales:{month,products:new Set(monthly.map(r=>r.skuId)).size,partial:monthly.some(r=>r.partial||r.refundPending||r.net===null)},counts:{special:aftersales.length,purchases:purchases.length,wholesale:wholesale.length,warehouse:pendingInventory.length}};
}

export function renderTaskBoard(a,board){
  const e=a.escape,n=v=>Number(v).toLocaleString('zh-CN'),targets=[];
  const button=(target,body,cls='')=>{const index=targets.push(target)-1;return `<button type="button" class="${cls}" data-task-target="${index}">${body}</button>`;};
  const metrics=[
    ['special','售后处理',board.aftersales.length,'单待跟进',board.aftersales.filter(x=>x.overdue).length+' 单已过跟进日'],
    ['wholesale','线下批发',board.wholesale.length,'单待发货',n(board.wholesale.reduce((s,x)=>s+x.remaining,0))+' 件剩余未发'],
    ['purchases','补货与到货',board.purchases.length,'批待跟进',n(board.purchases.reduce((s,x)=>s+x.waiting,0))+' 件待收 · '+n(board.purchases.reduce((s,x)=>s+x.pending,0))+' 件待检'],
    ['warehouse','每周库存',board.inventory.pending.length,'款待填写',board.inventory.week+' · 已录 '+n(board.inventory.recorded)+' 款'],
    ['monthly','月度销售',board.sales.products,'款有销售记录',board.sales.month?(board.sales.month+(board.sales.partial?' · 含待核数据':'')):'尚无月销记录']
  ];
  const section=(title,target,rows,empty)=>`<section class="task-panel"><header><h2>${title}<span>${rows.length}</span></h2>${button({target},'查看全部 →','task-more')}</header><div class="task-items">${rows.slice(0,5).map(r=>button(r,`<span class="task-item-top"><strong>${e(r.title)}</strong><span class="task-state ${r.overdue?'overdue':''}">${e(r.overdue?'已过跟进日 · '+r.status:r.status)}</span></span>${r.target==='purchases'?`<span class="task-item-product">${e(a.skuLabel(r.skuId))}</span>`:''}<span class="task-item-detail">${e(r.detail)}</span><small>${e(r.subtitle||'')}</small>`,'task-item')).join('')||`<p class="task-empty">${empty}</p>`}${rows.length>5?button({target},`还有 ${rows.length-5} 项，查看全部`,'task-more'):''}</div></section>`;
  a.$('#content').innerHTML=a.heading('任务看板','待办集中看，点击卡片或具体项目进入处理；登记完成后提醒会随数据同步更新。')+
    `<div class="task-overview" aria-label="业务提醒汇总">${metrics.map(([target,label,value,unit,note])=>button({target,month:board.sales.month},`<span class="task-metric-label">${label} ↗</span><strong>${n(value)}<small>${unit}</small></strong><span class="task-metric-note">${e(note)}</span>`,'task-metric')).join('')}</div>`+
    `<div class="task-board-grid">${section('售后待办','special',board.aftersales,'暂无待处理售后。')}${section('批发待发货','wholesale',board.wholesale,'当前批发订单已全部发完。')}${section('到货与验收','purchases',board.purchases,'暂无待跟进的到货批次。')}<section class="task-panel"><header><h2>本周库存<span>${board.inventory.pending.length}</span></h2>${button({target:'warehouse'},'进入库存 →','task-more')}</header><p class="task-progress">${e(board.inventory.week)} 库存周 · 每周六提醒核对 · ${board.inventory.recorded} / ${board.inventory.total} 款已记录</p><progress aria-label="本周库存填写进度" value="${board.inventory.recorded}" max="${Math.max(1,board.inventory.total)}"></progress><div class="task-items">${board.inventory.pending.slice(0,4).map(g=>button({target:'warehouse',id:g.sku.id},`<strong>${e(a.skuLabel(g.sku.id))}</strong><span class="task-state">待填写 →</span>`,'task-inventory-item')).join('')||'<p class="task-empty">本周库存已全部记录，仍可随时更新。</p>'}</div></section></div>`;
  a.bindAll('[data-task-target]',el=>a.open(targets[Number(el.dataset.taskTarget)]));
}
