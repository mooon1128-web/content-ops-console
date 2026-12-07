import {pendingInventoryArrivals} from './inventory-arrivals.js?v=20261206-arrival-check-v1';
import {AUTOMATIC_ACCEPTANCE} from './receipt-acceptance.js?v=20261207-daily-acceptance-v1';
import {pendingAcceptanceField,bindPendingAcceptance} from './receipt-acceptance-ui.js?v=20261207-daily-acceptance-v1';
import {createInventoryEstimator,inventoryComparison} from './inventory-estimate.js?v=20261205-count-review-v1';
import {inventoryProducts} from './inventory-products.js?v=20261205-sample-dates-v1';
import {productCatalog,productPresentation} from './sales-ui.js';

// This dialog never replaces the inventory form. Receipt saves refresh shared
// state only, so all inventory drafts and the fixed count cutoff stay intact.
export async function checkInventoryBeforeSave(api,{rows,countedAt}){
  const {escape,textDate}=api,choices=new Map(),reasons=new Map(),receiptDrafts=new Map(),committed=new Set();
  const state=()=>api.getState?.()||api.state;
  function checks(){
    const s=state(),groups=inventoryProducts(s.skus,s.observations,productCatalog()),estimate=createInventoryEstimator(s);
    return rows.map(row=>{
      const group=groups.find(g=>g.members.some(k=>k.id===row.skuId)),ids=group?.members.map(k=>k.id)||[row.skuId];
      return {...row,name:productPresentation(group?.sku||s.skus.find(k=>k.id===row.skuId)).fullName,arrivals:pendingInventoryArrivals(s,ids,countedAt),comparison:inventoryComparison(estimate(ids,countedAt),row.available)};
    });
  }
  if(checks().every(r=>!r.arrivals.length&&r.comparison?.status!=='review'))return rows;
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='inventory-detail inventory-preflight';
    let working=false,finished=false;
    const finish=value=>{if(working||finished)return;finished=true;dialog.close();dialog.remove();resolve(value);};
    const message=text=>{dialog.querySelector('[data-check-message]').textContent=text;};
    const field=(name,label,value='',type='text',required=true)=>`<label>${label}<input data-receipt-field="${name}" type="${type}" value="${escape(value)}" ${required?'required':''} ${type==='number'?'min="0" step="1"':type==='datetime-local'?'step="1"':''}></label>`;
    function paint(){
      const current=checks();
      dialog.innerHTML=`<div class="section-heading"><h2>保存库存前核对</h2><button type="button" data-check-cancel>取消，保留填写</button></div><p>盘点截止：${escape(textDate(countedAt))}。请先确认是否漏登记到货；已发货不代表已经入库。</p><p class="hint">补录请填写真实收货时间。早于已有盘点截止的到货只补流水，不会在该盘点库存上重复增加。补录完成后会重新核对差额。</p><div data-check-rows>${current.map(row=>{
        const relevant=row.arrivals.length||row.comparison?.status==='review';if(!relevant)return `<p>${escape(row.name)}：盘点 ${row.available} 件，到货及差额核对已完成。</p>`;
        return `<section class="card" data-check-sku="${escape(row.skuId)}"><h3>${escape(row.name)} · 人工盘点 ${row.available} 件</h3>${row.arrivals.map(a=>{
          const prior=choices.get(a.purchaseId),choice=prior?.key===a.key?prior.decision:'';
          let draft=receiptDrafts.get(a.purchaseId);if(!draft){draft={reference:'COUNT-IN-'+crypto.randomUUID()};receiptDrafts.set(a.purchaseId,draft);}
          return `<section class="hint" data-arrival-purchase="${escape(a.purchaseId)}"><strong>批次 ${escape(a.reference)} · ${escape(a.warehouse)}</strong><p>已发 ${a.shipped} 件 · 已登记实收 ${a.received} 件 · 尚未登记到货 ${a.outstanding} 件</p><label>请核对实际到货情况<select data-arrival-choice required><option value="">请选择核对结果</option><option value="in-transit" ${choice==='in-transit'?'selected':''}>已核实，剩余货物仍在途中</option><option value="received" ${choice==='received'?'selected':''}>已收到，漏登记或未登记完整</option></select></label><fieldset data-arrival-form ${choice==='received'?'':'hidden disabled'}><legend>补登记这批到货</legend><p>填写本次实际验收的合格、瑕疵数量，优先处理已实收待检，不重复增加实收；剩余待验收自动计算。</p><div class="form-grid">${field('reference','本次收货单号',draft.reference)}${field('trackingNumber','物流单号（选填）',draft.trackingNumber||'','text',false)}${field('at','实际验收／入库时间（北京时间）',draft.at||'','datetime-local')}${field('good','已验收合格数量',draft.good??'','number')}${field('defect','已确认瑕疵数量',draft.defect??'','number')}${pendingAcceptanceField()}<label class="wide">收货验收说明<textarea data-receipt-field="note" required>${escape(draft.note||'')}</textarea></label><label class="wide">超收原因（未超收可留空）<textarea data-receipt-field="overReceiptReason">${escape(draft.overReceiptReason||'')}</textarea></label></div><button type="button" class="primary" data-save-arrival>保存到货，重新核对</button><p data-arrival-message role="status"></p></fieldset></section>`;
        }).join('')}${row.comparison?.status==='review'?`<p class="inventory-review">${escape(row.comparison.message)}</p><label>差异原因（必填，交管理员审核）<textarea data-review-reason="${escape(row.skuId)}" maxlength="2000" required placeholder="例如：已核实到货，仍有出库记录待补；首次盘点调整及核对依据">${escape(reasons.get(row.skuId)||'')}</textarea></label>`:''}</section>`;
      }).join('')}</div><p data-check-message role="alert"></p><div class="actions"><button type="button" class="primary" data-check-confirm>核对完成，保存库存</button></div>`;
      dialog.querySelector('[data-check-cancel]').onclick=()=>finish(null);
      dialog.querySelectorAll('[data-review-reason]').forEach(el=>el.oninput=()=>reasons.set(el.dataset.reviewReason,el.value));
      dialog.querySelectorAll('[data-arrival-purchase]').forEach(section=>{
        const id=section.dataset.arrivalPurchase,a=current.flatMap(r=>r.arrivals).find(a=>a.purchaseId===id),select=section.querySelector('[data-arrival-choice]'),fieldset=section.querySelector('fieldset');
        select.onchange=()=>{choices.set(id,{key:a.key,decision:select.value});fieldset.hidden=select.value!=='received';fieldset.disabled=fieldset.hidden;};
        section.querySelectorAll('[data-receipt-field]').forEach(el=>el.oninput=()=>{receiptDrafts.get(id)[el.dataset.receiptField]=el.value;});
        bindPendingAcceptance(section,{state,order:state().purchases.find(p=>p.id===id),goodSelector:'[data-receipt-field="good"]',defectSelector:'[data-receipt-field="defect"]'});
        section.querySelector('[data-save-arrival]').onclick=()=>saveArrival(section,id);
      });
      dialog.querySelector('[data-check-confirm]').onclick=()=>{
        if(working)return;
        try{
          const result=checks().map(row=>{
            const arrivalChecks=row.arrivals.map(a=>{const choice=choices.get(a.purchaseId);if(choice?.key!==a.key||choice.decision!=='in-transit')throw Error('请逐批确认到货情况；已收到的货物须先完成到货登记。');return {purchaseId:a.purchaseId,key:a.key,decision:'in-transit'};});
            const reviewReason=(reasons.get(row.skuId)||'').trim();if(row.comparison?.status==='review'&&!reviewReason)throw Error('差值超过 5 件，请填写差异原因后保存，交管理员审核。');
            return {skuId:row.skuId,available:row.available,arrivalChecks,...(row.comparison?.status==='review'?{reviewReason}:{})};
          });finish(result);
        }catch(e){message(e.message);}
      };
    }
    async function saveArrival(section,id){
      if(working)return;
      const fields=[...section.querySelectorAll('[data-receipt-field]')],status=section.querySelector('[data-arrival-message]');
      if(!committed.has(id)&&fields.some(el=>!el.reportValidity()))return;
      const controls=[...dialog.querySelectorAll('input,textarea,select,button')].map(el=>[el,el.disabled]);
      working=true;controls.forEach(([el])=>el.disabled=true);
      try{
        const draft=receiptDrafts.get(id);
        if(!committed.has(id)){
          status.textContent='正在保存到货，盘点数量保留中…';
          await api.command('purchaseReceive',{...draft,acceptanceMode:AUTOMATIC_ACCEPTANCE,purchaseId:id,at:new Date(draft.at+(draft.at.length===16?':00':'')+'+08:00').toISOString(),returnDecision:'待确认'});
          committed.add(id);
        }
        const saved=()=>{const s=state(),receipts=s.purchaseReceipts?.filter(r=>r.purchaseId===id)||[],ids=new Set(receipts.map(r=>r.id));return receipts.some(r=>r.reference===draft.reference)||s.purchaseInspections?.some(r=>ids.has(r.receiptId)&&r.reference===draft.reference);};
        if(!saved())await api.refreshState();
        if(!saved())throw Error('到货已保存，暂未同步到页面，请再次点击核对；不会重复登记。');
        committed.delete(id);receiptDrafts.delete(id);choices.delete(id);api.updateEstimates?.();paint();message('到货已保存，盘点输入已保留。请核对剩余到货情况和更新后的差额。');
      }catch(e){status.textContent=committed.has(id)?'到货已保存，列表同步未完成；再次点击只会重新同步，不会重复登记。':e.message;}
      finally{working=false;controls.forEach(([el,disabled])=>el.disabled=disabled);}
    }
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
    dialog.addEventListener('close',()=>{if(!finished){finished=true;dialog.remove();resolve(null);}});
    paint();document.body.append(dialog);dialog.showModal();
  });
}
