import {productPresentation,productCatalog} from './sales-ui.js';
import {inventoryProducts} from './inventory-products.js?v=20261205-sample-dates-v1';
import {inventoryRecords} from './weekly-stock.js?v=20261205-sample-dates-v1';

export function weeklyRow(k,record,old,{escape,editable,num,pill,textDate,product,conflict=false}){
  const p=productPresentation(k),title=p.spec||p.name,series=p.spec?p.name:k.category||'';
  return `<tr class="inventory-product" data-weekly-row="${escape(k.id)}"><td><div class="inventory-product-cell">
    ${editable?`<input type="checkbox" class="weekly-select" data-weekly-select="${escape(k.id)}" aria-label="选择${escape(p.fullName)}">`:''}
    <button type="button" class="inventory-photo product-photo" data-weekly-detail="${escape(k.id)}" aria-label="查看${escape(title)}库存详情">${p.image?`<img src="${escape(p.image)}" alt="${escape(p.fullName)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:'<span>待配图</span>'}</button>
    <div><h3>${escape(title)}</h3><p class="inventory-series">${escape(series)}</p><small class="inventory-code">${escape(product?.code||k.code||'')}</small></div></div></td>
    <td><div class="inventory-quantity">${editable?`<input class="num-input" type="number" min="0" max="1000000000" step="1" name="stock:${escape(k.id)}" aria-label="${escape(p.fullName)}库存数量" value="${record?.available??''}" placeholder="待填">`:`<strong>${num(record?.available)}</strong>`}<span data-weekly-status class="pill ${record?'':'warn'}">${record?'已记录':'待记录'}</span>${editable?`<button type="button" class="primary weekly-save-one" data-weekly-save="${escape(k.id)}" aria-label="保存${escape(p.fullName)}库存" disabled>保存这款</button><small data-weekly-save-message="${escape(k.id)}" role="status" aria-live="polite"></small>`:''}${conflict?'<small class="text-danger">历史数量有差异，请查看详情核对</small>':''}</div></td>
    <td class="inventory-estimate"><div data-inventory-estimate="${escape(k.id)}"></div><p class="inventory-comparison" data-inventory-comparison="${escape(k.id)}" role="status" aria-live="polite"></p></td>
    <td class="inventory-previous">${old?`${num(old.available)} 件<small>${escape(old.date)}</small>`:'尚无记录'}</td>
    <td class="inventory-entry">${record?`${escape(textDate(record.updatedAt))}<small>${escape(record.actor?.name||'未记录')} 录入</small>`:'等待本周六登记'}</td>
    <td><div class="weekly-row-actions"><button type="button" data-weekly-detail="${escape(k.id)}">详情</button>${editable?`<button type="button" data-sku-picture="${escape(k.id)}">${p.image?'换图':'补图'}</button><button type="button" class="text-danger" data-weekly-remove="${escape(k.id)}">删除</button>`:''}</div></td></tr>`;
}

// This read-only dialog leaves unsaved quantities in the underlying form intact.
export function showWeeklyDetails(api,k){
  const {escape,num,textDate,table,state}=api,p=productPresentation(k);
  const group=inventoryProducts(state.skus||[k],state.observations,productCatalog()).find(g=>g.members.some(m=>m.id===k.id))||{sku:k,members:[k]};
  const memberIds=new Set(group.members.map(m=>m.id));
  const records=inventoryRecords(state).filter(r=>memberIds.has(r.skuId));
  const dialog=document.createElement('dialog');dialog.className='inventory-detail';
  dialog.innerHTML=`<div class="section-heading"><div><h2>${escape(p.spec||p.name)}</h2><p class="inventory-series">${escape(p.spec?p.name:k.category||'')}</p></div><button type="button" data-close-detail aria-label="关闭库存详情">关闭</button></div>
    <div class="inventory-detail-top">${p.image?`<img src="${escape(p.image)}" alt="${escape(p.fullName)}">`:''}<div><p>SKU：${escape(group.product?.code||k.code)}</p><p>历次库存记录 ${records.length} 条</p><p class="hint">同一周的修改记录也会保留，按实际盘点截止时间排序。同款旧档案的数量不相加。</p></div></div>
    ${group.members.length>1?`<details><summary>关联的历史档案（${group.members.length}）</summary>${table(['原名称','原规格','原编码'],group.members.map(m=>[escape(m.name),escape(m.erpSpec||m.spec||'—'),escape(m.code)]))}</details>`:''}
    ${table(['库存日期／盘点截止','人工库存','核对估算／差额','录入时间（北京时间）','填写人','备注／来源',''],records.map(r=>[escape(r.date)+(r.countedAt?`<small>${escape(textDate(r.countedAt))}</small>`:''),num(r.available),r.reconciliation?`<span class="${r.reconciliation.status==='review'?'text-danger':''}">${r.reconciliation.expected===null?'首次建立基准':`${num(r.reconciliation.expected)} 件 · 差额 ${num(r.reconciliation.difference)} 件`}</span><small>${escape(r.reconciliation.message)}</small>${r.reconciliation.reason?`<small>核对说明：${escape(r.reconciliation.reason)}</small>`:''}${r.reconciliation.recalculatedAt?`<small>重新核对：${escape(textDate(r.reconciliation.recalculatedAt))} · 按原盘点截止计算</small>`:''}${r.reconciliationHistory?.length?`<details><summary>历次核对（${r.reconciliationHistory.length}）</summary>${r.reconciliationHistory.map(h=>`<p>${escape(textDate(h.at))} · ${escape(h.cause)}<br>重算前：${escape(h.previous.message)}</p>`).join('')}</details>`:''}${r.arrivalChecks?.length?`<small>已核对仍在途批次：${r.arrivalChecks.map(a=>escape(a.reference)).join('、')}</small>`:''}${r.reconciliation.pending?.length?'<small>数据仍未齐，仅为暂差，不判定盘盈盘亏</small>':''}`:'未计算',escape(textDate(r.updatedAt)),escape(r.actor?.name||'未记录'),`<p class="weekly-source">${escape(r.source)}${group.members.length>1?' · '+escape(group.members.find(m=>m.id===r.skuId)?.code||r.skuId):''}${r.corrections?.length?'<br>更正记录：'+r.corrections.map(c=>escape(textDate(c.at)+' · '+c.reason+'（更正前 '+c.before.available+' 件，截止 '+(c.before.countedAt?textDate(c.before.countedAt):'未确认')+'）')).join('<br>'):''}</p>`,api.can?.('operations')?`<button type="button" data-correct-baseline="${escape(r.id)}">更正盘点基准</button>`:'']), '这款商品还没有登记过库存。')}`;
  if(api.can?.('operations'))dialog.querySelectorAll('[data-correct-baseline]').forEach(button=>button.onclick=()=>{
    if(api.$('#weekly-form')?.dataset.dirty==='true'){api.notice('请先保存当前填写的库存数量。',true);return;}
    const record=records.find(r=>r.id===button.dataset.correctBaseline),expected={available:record.available,countedAt:record.countedAt||null,updatedAt:record.updatedAt};
    const value=record.countedAt?new Date(Date.parse(record.countedAt)+8*3600000).toISOString().slice(0,19):'';dialog.close();
    api.showEditor('更正盘点基准',`<label>实际盘点截止（北京时间）<input name="countedAt" type="datetime-local" step="1" value="${escape(value)}" required></label><label>仓内合格实物数量<input name="available" type="number" min="0" step="1" value="${record.available}" required></label><label>更正依据<textarea name="reason" required></textarea></label>`,data=>api.command('observationCorrect',{...data,id:record.id,expected,countedAt:new Date(data.countedAt+'+08:00').toISOString()}),'填写当时实际盘点时间，不能用录入时间代替。只修正这条基准，保留原值、后续实盘和出入库记录。');
  });
  document.body.append(dialog);dialog.querySelector('[data-close-detail]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
