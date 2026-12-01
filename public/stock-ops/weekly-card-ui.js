import {productPresentation,productCatalog} from './sales-ui.js';
import {inventoryProducts} from './inventory-products.js';
import {inventoryRecords} from './weekly-stock.js';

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
    <div class="inventory-detail-top">${p.image?`<img src="${escape(p.image)}" alt="${escape(p.fullName)}">`:''}<div><p>SKU：${escape(group.product?.code||k.code)}</p><p>历次库存记录 ${records.length} 条</p><p class="hint">同一周的修改记录也会保留，最新录入显示在前。同款旧档案的数量不相加。</p></div></div>
    ${group.members.length>1?`<details><summary>关联的历史档案（${group.members.length}）</summary>${table(['原名称','原规格','原编码'],group.members.map(m=>[escape(m.name),escape(m.erpSpec||m.spec||'—'),escape(m.code)]))}</details>`:''}
    ${table(['库存日期／盘点截止','人工库存','保存时估算／差额','录入时间（北京时间）','填写人','备注／来源'],records.map(r=>[escape(r.date)+(r.countedAt?`<small>${escape(textDate(r.countedAt))}</small>`:''),num(r.available),r.reconciliation?`<span class="${r.reconciliation.status==='review'?'text-danger':''}">${r.reconciliation.expected===null?'首次建立基准':`${num(r.reconciliation.expected)} 件 · 差额 ${num(r.reconciliation.difference)} 件`}</span><small>${escape(r.reconciliation.message)}</small>${r.reconciliation.pending?.length?'<small>当时出入库数据待核对</small>':''}`:'未计算',escape(textDate(r.updatedAt)),escape(r.actor?.name||'未记录'),`<p class="weekly-source">${escape(r.source)}${group.members.length>1?' · '+escape(group.members.find(m=>m.id===r.skuId)?.code||r.skuId):''}</p>`]),'这款商品还没有登记过库存。')}`;
  document.body.append(dialog);dialog.querySelector('[data-close-detail]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
