import {createInventoryEstimator,inventoryComparison,movementLabels} from './inventory-estimate.js?v=20261205-count-review-v1';
import {inventoryWeek} from './weekly-stock.js?v=20261205-count-review-v1';

export const estimateLabel=(e,num)=>e.range?`${num(e.range.min)}–${num(e.range.max)}`:e.value===null?'—':num(e.value);
const movementDate=(m,textDate)=>m.timePrecision==='day'?m.occurredOn+'（时分未知）':textDate(m.at);
export const beijingInput=iso=>new Date(Date.parse(iso)+8*3600000).toISOString().slice(0,19);
export function bindWeeklyEstimates(api,{form,entries,displayed}){
  const {escape,num,textDate,table,$}=api,field=$('#weekly-counted-at');
  const inputs=new Map([...form.querySelectorAll('input[name^="stock:"]')].map(el=>[el.name.slice(6),el]));
  const cells=new Map([...form.querySelectorAll('[data-inventory-estimate]')].map(el=>[el.dataset.inventoryEstimate,el]));
  const comparisons=new Map([...form.querySelectorAll('[data-inventory-comparison]')].map(el=>[el.dataset.inventoryComparison,el]));
  const estimates=new Map();
  let sourceState,estimateInventory;
  function getMetadata(){
    field.max=beijingInput(new Date().toISOString());
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(field.value))throw Error('请填写本次盘点截止时间。');
    const countedAt=new Date(field.value+(field.value.length===16?':00':'')+'+08:00').toISOString();
    if(Date.parse(countedAt)>Date.now())throw Error('盘点截止时间不能晚于现在。');
    if(inventoryWeek(field.value.slice(0,10))!==$('#inventory-week').value)throw Error('盘点截止时间须在所选库存周内。');
    return {countedAt};
  }
  function compare(id){
    const e=estimates.get(id);if(!e)return;
    const input=inputs.get(id),record=displayed.get(id),saved=(api.getState?.()||api.state).observations?.find(r=>r.id===record?.id)||record;
    const changed=input&&(input.value!==input.defaultValue||input.validity.badInput);
    const comparison=changed?inventoryComparison(e,input.value):saved?.reconciliation?{...saved.reconciliation,...inventoryComparison({value:saved.reconciliation.expected,complete:saved.reconciliation.complete,range:saved.reconciliation.range},saved.available)}:null;
    const el=comparisons.get(id);if(el){
      el.classList.toggle('inventory-review',comparison?.status==='review');
      el.textContent=comparison?`${changed?'':saved?.reconciliation?.recalculatedAt?'补录后重新核对：':'上次保存：'}${comparison.message}${!changed&&saved?.reconciliation?.reason?' 核对说明：'+saved.reconciliation.reason:''}${(changed?e.pending:saved?.reconciliation?.pending)?.length?'（出入库数据仍待核对）':''}`:'填写本次人工实盘数量，与估算核对';
    }
  }
  function update(changedId){
    // Typing a quantity only changes its comparison, not the movement evidence.
    // Cutoff changes and confirmed saves still refresh estimates.
    if(changedId!==undefined){if(changedId)compare(changedId);return;}
    let countedAt;try{({countedAt}=getMetadata());}catch{ return; }
    const state=api.getState?.()||api.state;
    if(state!==sourceState){sourceState=state;estimateInventory=createInventoryEstimator(state);}
    for(const group of entries){
      const id=group.sku.id,e=estimateInventory(group.members.map(m=>m.id),countedAt);estimates.set(id,e);
      const cell=cells.get(id);
      if(cell)cell.innerHTML=`<strong class="inventory-estimate-value">${estimateLabel(e,num)}</strong><small>${e.base?`基准 ${num(e.base.available)} 件 · ${escape(textDate(e.baseAt))}`:'尚无人工库存基准'}</small><small>合格到货 +${num(e.totals.receipt+e.totals.inspect_good)} · 退货合格 +${num(e.totals.return_good)}</small><small>线上发货 ${num(-e.totals.sale||0)} · 批发 ${num(-e.totals.offline||0)} · 寄样 ${num(-e.totals.sample||0)}</small>${e.range?'<small class="warning">同日寄样与盘点先后待核，显示可能范围</small>':''}<span class="pill ${e.complete?'':'warn'}">${e.complete?'该时段流水已核对':'非实时 · 数据未齐'}</span><button type="button" data-estimate-detail="${escape(id)}">计算明细</button>`;
      compare(id);
    }
  }
  field.onchange=()=>update();
  form.addEventListener('click',event=>{
    const button=event.target.closest('[data-estimate-detail]');if(!button)return;
    const e=estimates.get(button.dataset.estimateDetail);if(!e)return;
    const dialog=document.createElement('dialog');dialog.className='inventory-detail';
    dialog.innerHTML=`<div class="section-heading"><h2>按固定截止时间核对库存</h2><button type="button" data-close>关闭</button></div><p>人工库存基准 − 线上已发货 − 线下批发 − 博主寄样 ＋ 合格入库 ＋ 退货回仓，另计已登记的其他库存变动。</p><p>计算截止：${escape(textDate(e.asOf))}</p><p>基准：${e.base?`${num(e.base.available)} 件 · ${escape(textDate(e.baseAt))}`:'尚未登记'}　估算：${e.value===null?'待建立基准':estimateLabel(e,num)+' 件'}</p>${e.coverage?table(['出入库类型','已核对完整覆盖至','状态'],e.coverage.map(c=>[escape(movementLabels[c.type]),c.complete?escape(textDate(e.asOf)):c.through?escape(textDate(c.through)):'尚未确认连续覆盖',c.complete?'已覆盖本次截止':'数据待补'])):''}${e.pending.length?`<div class="hint">${e.pending.map(escape).join('<br>')}<br>只计算已登记的流水，未采集不代表没有出货。退款只有实际合格回仓后才加回。</div>`:''}${table(['变动类型','库存增减'],Object.entries(e.totals).filter(([,v])=>v!==0).map(([k,v])=>[escape(movementLabels[k]),num(v)]),'该期间尚未登记出入库变动。')}${(e.uncertainMovements||[]).length?'<h3>与盘点先后待核的出库</h3>'+table(['日期','类型','数量增减','单据'],e.uncertainMovements.map(m=>[escape(movementDate(m,textDate)),escape(movementLabels[m.type]),num(m.delta),escape(m.note)])):''}${table(['实际发生时间','类型','数量增减','单据'],e.movements.map(m=>[escape(movementDate(m,textDate)),escape(movementLabels[m.type]),num(m.delta),escape(m.note)+(m.ref?'<small>'+escape(m.ref)+'</small>':'')]),'暂无流水明细。')}`;
    document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  });
  update();return {update,getMetadata};
}
