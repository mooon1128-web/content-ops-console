import {productPresentation} from './sales-ui.js';
import {inventoryRecords} from './weekly-stock.js';

export function weeklyRow(k,record,old,{escape,editable,num,pill,textDate}){
  const p=productPresentation(k),title=p.spec||p.name,series=p.spec?p.name:k.category||'';
  return `<tr class="inventory-product" data-weekly-row="${escape(k.id)}"><td><div class="inventory-product-cell">
    <button type="button" class="inventory-photo product-photo" data-weekly-detail="${escape(k.id)}" aria-label="查看${escape(title)}库存详情">${p.image?`<img src="${escape(p.image)}" alt="${escape(p.fullName)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:'<span>待配图</span>'}</button>
    <div><h3>${escape(title)}</h3><p class="inventory-series">${escape(series)}</p><small class="inventory-code">${escape(k.code||'')}</small></div></div></td>
    <td><div class="inventory-quantity">${editable?`<input class="num-input" type="number" min="0" max="1000000000" step="1" name="stock:${escape(k.id)}" aria-label="${escape(p.fullName)}库存数量" value="${record?.available??''}" placeholder="待填">`:`<strong>${num(record?.available)}</strong>`}${pill(record?'已记录':'待记录',record?'':'warn')}</div></td>
    <td class="inventory-previous">${old?`${num(old.available)} 件<small>${escape(old.date)}</small>`:'尚无记录'}</td>
    <td class="inventory-entry">${record?`${escape(textDate(record.updatedAt))}<small>${escape(record.actor?.name||'未记录')} 录入</small>`:'等待本周六登记'}</td>
    <td><div class="weekly-row-actions"><button type="button" data-weekly-detail="${escape(k.id)}">详情</button>${editable?`<button type="button" data-sku-picture="${escape(k.id)}">${p.image?'换图':'补图'}</button><button type="button" class="text-danger" data-weekly-remove="${escape(k.id)}">删除</button>`:''}</div></td></tr>`;
}

// This read-only dialog leaves unsaved quantities in the underlying form intact.
export function showWeeklyDetails(api,k){
  const {escape,num,textDate,table,state}=api,p=productPresentation(k);
  const records=inventoryRecords(state).filter(r=>r.skuId===k.id);
  const dialog=document.createElement('dialog');dialog.className='inventory-detail';
  dialog.innerHTML=`<div class="section-heading"><div><h2>${escape(p.spec||p.name)}</h2><p class="inventory-series">${escape(p.spec?p.name:k.category||'')}</p></div><button type="button" data-close-detail aria-label="关闭库存详情">关闭</button></div>
    <div class="inventory-detail-top">${p.image?`<img src="${escape(p.image)}" alt="${escape(p.fullName)}">`:''}<div><p>SKU：${escape(k.code)}</p><p>历次库存记录 ${records.length} 条</p><p class="hint">同一周的修改记录也会保留，最新录入显示在前。</p></div></div>
    ${table(['库存日期','库存数量','录入时间（北京时间）','填写人','备注／来源'],records.map(r=>[escape(r.date),num(r.available),escape(textDate(r.updatedAt)),escape(r.actor?.name||'未记录'),`<p class="weekly-source">${escape(r.source)}</p>`]),'这款商品还没有登记过库存。')}`;
  document.body.append(dialog);dialog.querySelector('[data-close-detail]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
