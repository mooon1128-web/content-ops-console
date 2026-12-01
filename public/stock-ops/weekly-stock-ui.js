import {inventoryWeek, weeklyInventory, inventoryChanges} from './weekly-stock.js';
import {productCatalog,productImage} from './sales-ui.js';

let selectedWeek = '', allHistory = false;
export function renderWeeklyStock(api) {
  const {state, $, can, escape, num, textDate, heading, button, table, pill, productCell, skuLabel, csv, command, render} = api;
  const week = selectedWeek || state.week;
  const {current, previous, history} = weeklyInventory(state, week);
  const active = state.skus.filter(k => k.status !== '停用' && !k.weeklyHidden);
  const removed = state.skus.filter(k => k.weeklyHidden);
  const editable = can('warehouse', 'operations');
  const recorded = active.filter(k => current.has(k.id)).length;
  const rows = active.map(k => {
    const record = current.get(k.id), old = previous.get(k.id);
    return [productCell(k, k.code)+(editable?`<div class="weekly-row-actions"><button type="button" data-sku-picture="${escape(k.id)}">${productImage(k)?'换图':'补图'}</button><button type="button" class="text-danger" data-weekly-remove="${escape(k.id)}">删除</button></div>`:''), editable
      ? `<input class="num-input" type="number" min="0" max="1000000000" step="1" name="stock:${escape(k.id)}" aria-label="${escape(skuLabel(k.id))}库存数量" value="${record?.available ?? ''}" placeholder="待填">`
      : num(record?.available), old ? `${num(old.available)}<small>${escape(old.date)}</small>` : '—',
      record ? `${escape(textDate(record.updatedAt))}<small>库存日期 ${escape(record.date)}</small>` : '—',
      escape(record?.actor?.name || '—'), pill(record ? '已记录' : '待记录', record ? '' : 'warn')];
  });
  const shownHistory = history.filter(r => allHistory || inventoryWeek(r.date) === week);
  $('#content').innerHTML = heading('每周库存记录', '每周六记录一次库存数量，按库存日期归档；录入时间和填写人自动保存。', (editable?button('weekly-removed',`已移除商品（${removed.length}）`):'')+button('weekly-export', '导出库存记录 CSV')) + `
    <div class="weekly-toolbar"><label>库存日期（周六）<input id="inventory-week" type="date" min="1970-01-03" step="7" max="${escape(state.week)}" value="${escape(week)}" required></label>
    <label class="weekly-search">查找商品<input id="weekly-search" type="search" placeholder="名称、款式或 SKU"></label>
    <div class="weekly-summary"><strong>${recorded}</strong> 款已记录 · ${active.length - recorded} 款待记录<small>所选周六：${escape(week)}</small></div></div>
    <form id="weekly-form" class="card weekly-stock"><div class="section-heading"><h2>${escape(week)} 库存</h2><span>一款一个数量 · 0 表示已确认无库存</span></div>
    ${table(['款式', '库存数量', '上次库存', '录入时间（北京时间）', '填写人', '本周状态'], rows)}
    ${editable ? '<label class="weekly-note">备注（选填）<textarea name="source" placeholder="例如：仓库周六库存表"></textarea></label><div class="dialog-actions"><button class="primary" type="submit">保存本周库存</button></div><p id="weekly-message" role="alert" class="hint">只保存新增或修改的数量；留空表示尚未记录，历史数据会保留。</p>' : ''}</form>
    <div class="card weekly-stock"><div class="section-heading"><h2>库存历史记录</h2><button id="weekly-history-toggle" type="button">${allHistory ? '只看所选周' : '查看全部历史'}</button></div>
    ${table(['库存日期', '款式', '库存数量', '录入时间（北京时间）', '填写人', '备注 / 来源'], shownHistory.map(r => [escape(r.date), escape(skuLabel(r.skuId)), num(r.available), escape(textDate(r.updatedAt)), escape(r.actor?.name || '未记录'), `<details><summary>查看来源</summary><p class="weekly-source">${escape(r.source)}</p></details>`]), '这一周还没有库存记录。')}</div>`;

  const form = $('#weekly-form');
  api.bindImageFallback?.();
  const ready=()=>{if(form.dataset.dirty==='true'){api.notice('请先保存当前填写的库存数量。',true);return false;}return true;};
  document.querySelectorAll('[data-weekly-remove]').forEach(el=>el.onclick=()=>{
    if(!ready())return;
    const skuId=el.dataset.weeklyRemove;
    api.showEditor('从每周库存清单移除',`<p class="wide">${escape(skuLabel(skuId))}</p><p class="wide hint">移除后不再出现在待填清单中；历史库存、补货和到货记录继续保留。可在“已移除商品”中恢复。</p>`,()=>command('weeklyList',{skuId,hidden:true}));
    $('#save-editor').textContent='确认移除';
  });
  if(editable)$('#weekly-removed').onclick=()=>{
    if(!ready())return;
    api.showEditor('已移除商品',`<div class="wide">${table(['商品','移除人／时间','操作'],removed.map(k=>{const last=k.weeklyListHistory?.at(-1);return [escape(skuLabel(k.id)),escape(last?.actor?.name||'—')+'<small>'+escape(textDate(last?.updatedAt))+'</small>',`<button type="button" data-weekly-restore="${escape(k.id)}">恢复到清单</button>`];}),'暂无已移除商品')}</div>`,async()=>{});
    $('#save-editor').textContent='关闭';
    document.querySelectorAll('[data-weekly-restore]').forEach(el=>el.onclick=()=>{
      const skuId=el.dataset.weeklyRestore;
      api.showEditor('恢复到每周库存清单',`<p class="wide">${escape(skuLabel(skuId))}</p>`,()=>command('weeklyList',{skuId,hidden:false}));$('#save-editor').textContent='确认恢复';
    });
  };
  document.querySelectorAll('[data-sku-picture]').forEach(el=>el.onclick=()=>{
    if(!ready())return;
    const skuId=el.dataset.skuPicture,products=productCatalog().filter(p=>p.image),k=state.skus.find(k=>k.id===skuId);
    api.showEditor('选择商品图片 · '+skuLabel(skuId),api.select('productId','对应的订货商品',[['','请选择相同商品／款式'],...products.map(p=>[p.id,p.name+' · '+p.code])],k.imageProductId||'')+'<div class="wide" id="sku-picture-preview"></div>',d=>command('skuPicture',{skuId,productId:d.productId}),'选择相同款式的图片。此操作只更新商品展示，不合并商品或改动库存。');
    const input=document.querySelector('#editor-fields [name="productId"]');
    input.onchange=()=>{const p=products.find(p=>p.id===input.value);let image='';try{const u=new URL(p?.image||'','https://pupuhome-wholesale.onrender.com');if(u.protocol==='https:'&&p?.image)image=u.href;}catch{}$('#sku-picture-preview').innerHTML=image?`<img class="sku-picture-preview" src="${escape(image)}" alt="${escape(p.name)}">`:'';};input.onchange();
  });
  form.oninput = () => { form.dataset.dirty = 'true'; };
  $('#inventory-week').onchange = e => {
    const next = e.target.value;
    if (!inventoryWeek(next) || inventoryWeek(next) !== next || next > state.week) {
      e.target.value = week; api.notice('请选择已到达的周六日期。', true); return;
    }
    if (form.dataset.dirty === 'true') {e.target.value = week; api.notice('请先保存当前填写的数量，再切换库存日期。', true); return;}
    selectedWeek = next; render();
  };
  $('#weekly-search').oninput = e => {
    const q = e.target.value.trim().toLocaleLowerCase();
    form.querySelectorAll('tbody tr').forEach((row, i) => {
      const k = active[i]; row.hidden = !`${skuLabel(k.id)} ${k.code} ${k.name} ${k.spec || ''}`.toLocaleLowerCase().includes(q);
    });
  };
  $('#weekly-history-toggle').onclick = () => {
    if (form.dataset.dirty === 'true') {api.notice('请先保存当前填写的数量，再切换历史视图。', true); return;}
    allHistory = !allHistory; render();
  };
  $('#weekly-export').onclick = () => csv('每周库存记录', ['库存日期', 'SKU', '款式', '库存数量', '录入时间（北京时间）', '填写人', '来源'], shownHistory.map(r => [r.date, state.skus.find(k => k.id === r.skuId)?.code, skuLabel(r.skuId), r.available, textDate(r.updatedAt), r.actor?.name, r.source]));
  if (!editable) {form.onsubmit = e => e.preventDefault(); return;}
  form.onsubmit = async e => {
    e.preventDefault();
    const controls = [...form.querySelectorAll('input,textarea,button')], message = $('#weekly-message');
    try {
      const data = new FormData(form), rows = inventoryChanges(active, current, id => data.get(`stock:${id}`));
      controls.forEach(el => el.disabled = true); form.dataset.dirty = 'true';
      message.textContent = '正在保存库存记录…';
      await command('weeklyStock', {date: week, rows, source: data.get('source')});
      form.dataset.dirty = 'false'; render();
    } catch (err) {message.textContent = err.message;}
    finally {controls.forEach(el => el.disabled = false);}
  };
}
