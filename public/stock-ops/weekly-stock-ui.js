import {checkInventoryBeforeSave} from './weekly-preflight-ui.js?v=20261207-daily-acceptance-v1';
import {inventoryWeek, weeklyInventory} from './weekly-stock.js?v=20261206-arrival-check-v1';
import {weeklyRow,showWeeklyDetails} from './weekly-card-ui.js?v=20261207-count-recheck-v1';
import {bindWeeklySaves} from './weekly-save-ui.js?v=20261206-arrival-check-v1';
import {bindWeeklyEstimates,beijingInput} from './weekly-estimate-ui.js?v=20261207-count-recheck-v1';
import {inventoryGroups} from './inventory-order.js';
import {inventoryProducts,productInventory} from './inventory-products.js?v=20261206-arrival-check-v1';
import {productCatalog} from './sales-ui.js';
import {bindWeeklyList} from './weekly-list-ui.js?v=20261201-weekly-save-v1';
import {showSkuPicture} from './sku-picture-ui.js';

let selectedWeek = '', allHistory = false;
const countCutoffs=new Map();
export function prepareWeeklyBoardView(){selectedWeek='';allHistory=false;}
export function renderWeeklyStock(api) {
  const {state, $, can, escape, num, textDate, heading, button, table, pill, productCell, skuLabel, csv, command, render} = api;
  const week = selectedWeek || state.week;
  const {current, previous, history} = weeklyInventory(state, week);
  const catalog=productCatalog();
  const entries=inventoryProducts(state.skus.filter(k=>k.status!=='停用'&&!k.weeklyHidden),history,catalog);
  const allProducts=inventoryProducts(state.skus,history,catalog);
  const estimateEntries=entries.map(g=>({...g,members:allProducts.find(full=>full.members.some(k=>k.id===g.sku.id))?.members||g.members}));
  const active=entries.map(g=>g.sku),bySku=new Map(entries.map(g=>[g.sku.id,g]));
  const removed=inventoryProducts(state.skus.filter(k=>k.weeklyHidden),history,catalog);
  const displayed=new Map(),prior=new Map(),conflicts=new Set();
  for(const group of entries){const now=productInventory(group,current),old=productInventory(group,previous);if(now.record)displayed.set(group.sku.id,now.record);if(old.record)prior.set(group.sku.id,old.record);if(now.conflict)conflicts.add(group.sku.id);}
  const editable = can('warehouse', 'operations');
  const recorded = active.filter(k => displayed.has(k.id)).length;
  const cutoff=countCutoffs.get(week)||(week===state.week?beijingInput(new Date().toISOString()):week+'T23:59:59');
  countCutoffs.set(week,cutoff);
  const latestSales=(state.collections||[]).filter(j=>j.status==='已入账').map(j=>j.end).sort().at(-1);
  const latestShipmentImport=(state.shipmentImports||[]).map(r=>r.through).sort().at(-1);
  const groups=inventoryGroups(active);
  const rows=groups.map(g=>`<tbody data-inventory-group><tr class="inventory-group-heading"><th colspan="6" scope="rowgroup">${editable?`<label class="weekly-group-select"><input type="checkbox" class="weekly-select" data-weekly-group-select aria-label="选择${escape(g.name)}分类">${escape(g.name)}</label>`:escape(g.name)}<small>${g.rows.length} 款</small></th></tr>${g.rows.map(k=>weeklyRow(k,displayed.get(k.id),prior.get(k.id),{escape,editable,num,pill,textDate,product:bySku.get(k.id).product,conflict:conflicts.has(k.id)})).join('')}</tbody>`).join('');
  const shownHistory = history.filter(r => allHistory || inventoryWeek(r.date) === week);
  const historyTable=records=>table(['库存日期', '款式', '库存数量', '盘点截止（北京时间）', '录入时间（北京时间）', '填写人', '备注 / 来源'], records.map(r => [escape(r.date), escape(skuLabel(r.skuId)), num(r.available), escape(r.countedAt?textDate(r.countedAt):'时间未确认'), escape(textDate(r.updatedAt)), escape(r.actor?.name || '未记录'), `<details><summary>查看来源</summary><p class="weekly-source">${escape(r.source)}</p></details>`]), '这一周还没有库存记录。');
  $('#content').innerHTML = heading('每周库存记录', '库存随时可以盘点、修改并保存，每周六提醒核对；历次人工记录和实际出入库明细保留。', (editable?button('weekly-removed',`已移除商品（${removed.length}）`):'')+button('weekly-export', '导出库存记录 CSV')) + `
    <div class="weekly-toolbar"><label>库存日期（周六）<input id="inventory-week" type="date" min="1970-01-03" step="7" max="${escape(state.week)}" value="${escape(week)}" required></label>
    <label class="weekly-search">查找商品<input id="weekly-search" type="search" placeholder="名称、款式或 SKU"></label>
    <div class="weekly-summary"><span id="weekly-record-count"><strong>${recorded}</strong> 款已记录 · ${active.length - recorded} 款待记录</span><small>所选周六：${escape(week)}${week!==state.week?'（历史周）':''}</small></div></div>
    <p class="hint">每周六提醒核对并进入新一周，上次人工数量保留，本周人工栏留空待填；自动估算继续按出入库计算。选择历史日期可补录或修改；正在填写的内容不会因换周而清空。</p>
    <div class="weekly-estimate-toolbar"><label>本次盘点截止（北京时间）<input id="weekly-counted-at" type="datetime-local" step="1" value="${escape(cutoff)}" min="${escape(week)}T00:00" max="${beijingInput(new Date().toISOString())}" required></label><button id="weekly-use-now" type="button">改为当前时间</button><p>仓内合格实物估算 = 最近人工盘点 ＋ 验收合格入库 − 线上已发货 − 批发已发货 − 博主已寄出。按实际发生时间计算，待检与瑕疵不计入；人工栏记录实盘，合格到货更新到自动库存。盘点截止固定，保存时间不会改变它。保存前核对同款已发货未到货的批次；漏登记请先补录，仍在途需确认。相差超过 5 件时填写原因并标注【差值过大，管理员需要审核】。到货补录或更正后会按原盘点截止重算差额，不超过 5 件取消红色提醒，超过 5 件仍需管理员审核。数据未齐时差额仅供核查。${api.openEvents?'<button type="button" id="weekly-events">查看／登记出入库</button>':''}</p></div>
    <p class="hint">当前是已登记流水推算，非实时库存。${latestShipmentImport?'已导入线上发货报表核对截止 '+escape(textDate(latestShipmentImport))+'（见计算明细，仍有待核项目）。':''}最近已入账销售覆盖至 ${escape(latestSales||'尚未采集')}，销售月报不等于实际发货流水；各类出入库完整截止请看“计算明细”。仓管盘点期间若继续出入库，请补齐到同一截止时间后再比较。</p>
    ${editable?'<div class="weekly-save-toolbar"><button class="primary" type="submit" form="weekly-form" id="weekly-save-all">保存本周库存</button><span id="weekly-message" role="status" aria-live="polite">一次保存所有改动；也可在数量下方单独保存这款。</span></div>':''}
    <form id="weekly-form" class="card weekly-stock"><div class="section-heading"><h2>${escape(week)} 库存</h2><span>一款一个数量 · 0 表示已确认无库存</span></div>
    ${editable?`<div class="weekly-bulk-toolbar"><label><input id="weekly-select-all" class="weekly-select" type="checkbox">全选当前筛选结果</label><span id="weekly-selection-count" aria-live="polite">已选择 0 款</span><button type="button" id="weekly-clear-selection">取消选择</button><button type="button" id="weekly-bulk-remove" class="text-danger" disabled>批量删除</button><small>删除后可在“已移除商品”恢复</small></div>`:''}
    <div class="table-wrap"><table class="inventory-table"><colgroup><col class="inventory-product-column"><col><col><col><col><col></colgroup><thead><tr><th>商品 / 系列</th><th>人工库存</th><th>已登记流水推算／暂差</th><th>上次库存</th><th>录入时间 / 填写人</th><th>操作</th></tr></thead>${rows}</table></div><p id="weekly-no-results" class="empty" hidden>没有找到对应商品。</p>
    ${editable ? '<label class="weekly-note">备注（选填）<textarea name="source" placeholder="例如：仓库周六库存表"></textarea></label><p class="hint">只保存新增或修改的数量；留空表示尚未记录，历史数据会保留。</p>' : ''}</form>
    <div class="card weekly-stock"><div class="section-heading"><h2>库存历史记录</h2><button id="weekly-history-toggle" type="button">${allHistory ? '只看所选周' : '查看全部历史'}</button></div>
    <div id="weekly-history-content">${historyTable(shownHistory)}</div></div>`;

  const form = $('#weekly-form');
  api.bindImageFallback?.();
  const ready=()=>{if(form.dataset.dirty==='true'){api.notice('请先保存当前填写的库存数量。',true);return false;}return true;};
  const estimates=bindWeeklyEstimates(api,{form,entries:estimateEntries,displayed});
  $('#weekly-counted-at').addEventListener('change',()=>countCutoffs.set(week,$('#weekly-counted-at').value));
  $('#weekly-use-now').onclick=()=>{if(!ready())return;const field=$('#weekly-counted-at');field.value=beijingInput(new Date().toISOString());field.dispatchEvent(new Event('change'));};
  if($('#weekly-events'))$('#weekly-events').onclick=()=>{if(ready())api.openEvents();};
  const selection=editable?bindWeeklyList(api,{form,entries,removed}):null;
  document.querySelectorAll('[data-sku-picture]').forEach(el=>el.onclick=()=>{if(ready())showSkuPicture(api,state.skus.find(k=>k.id===el.dataset.skuPicture));});
  document.querySelectorAll('[data-weekly-detail]').forEach(el=>el.onclick=()=>{const latest=api.getState?.()||state;showWeeklyDetails({...api,state:latest},latest.skus.find(k=>k.id===el.dataset.weeklyDetail));});
  $('#inventory-week').onchange = e => {
    const next = e.target.value;
    if (!inventoryWeek(next) || inventoryWeek(next) !== next || next > state.week) {
      e.target.value = week; api.notice('请选择已到达的周六日期。', true); return;
    }
    if (form.dataset.dirty === 'true') {e.target.value = week; api.notice('请先保存当前填写的数量，再切换库存日期。', true); return;}
    selectedWeek = next===state.week?'':next; render();
  };
  $('#weekly-search').oninput = e => {
    const q = e.target.value.trim().toLocaleLowerCase();
    const byId=new Map(active.map(k=>[k.id,k]));
    form.querySelectorAll('[data-weekly-row]').forEach(row => {
      const k = byId.get(row.dataset.weeklyRow),group=bySku.get(k.id); row.hidden = ![group.product?.name,group.product?.code,...group.members.map(m=>`${skuLabel(m.id)} ${m.code} ${m.name} ${m.spec||''} ${m.category||''}`)].join(' ').toLocaleLowerCase().includes(q);
    });
    form.querySelectorAll('[data-inventory-group]').forEach(group=>group.hidden=!group.querySelector('[data-weekly-row]:not([hidden])'));
    $('#weekly-no-results').hidden=Boolean(form.querySelector('[data-weekly-row]:not([hidden])'));
    selection?.filterChanged();
  };
  $('#weekly-history-toggle').onclick = () => {
    if (form.dataset.dirty === 'true') {api.notice('请先保存当前填写的数量，再切换历史视图。', true); return;}
    allHistory = !allHistory; render();
  };
  const latestHistory=()=>weeklyInventory(api.getState?.()||state,week).history.filter(r=>allHistory||inventoryWeek(r.date)===week);
  $('#weekly-export').onclick = () => csv('每周库存记录', ['库存日期', 'SKU', '款式', '库存数量', '盘点截止（北京时间）', '录入时间（北京时间）', '填写人', '来源'], latestHistory().map(r => [r.date, state.skus.find(k => k.id === r.skuId)?.code, skuLabel(r.skuId), r.available, r.countedAt?textDate(r.countedAt):'时间未确认', textDate(r.updatedAt), r.actor?.name, r.source]));
  if (!editable) {form.onsubmit = e => e.preventDefault(); return;}
  bindWeeklySaves(api,{form,active,displayed,week,getMetadata:estimates.getMetadata,onInput:estimates.update,beforeSave:data=>checkInventoryBeforeSave({...api,updateEstimates:estimates.update},data),onSaved(rows,receipt){
    const latest=api.getState?.()||state,{current:updated}=weeklyInventory(latest,week);
    for(const row of rows){
      const record=updated.get(row.skuId),entry=[...form.querySelectorAll('[data-weekly-row]')].find(el=>el.dataset.weeklyRow===row.skuId)?.querySelector('.inventory-entry');
      const saved=record?.available===row.available?record:{...row,date:week,updatedAt:receipt?.updatedAt,actor:api.user};
      displayed.set(row.skuId,saved);
      if(entry)entry.innerHTML=saved.updatedAt?`${escape(textDate(saved.updatedAt))}<small>${escape(saved.actor?.name||'未记录')} 录入</small>`:'已保存';
    }
    const count=active.filter(k=>displayed.has(k.id)).length;
    $('#weekly-record-count').innerHTML=`<strong>${count}</strong> 款已记录 · ${active.length-count} 款待记录`;
    $('#weekly-history-content').innerHTML=historyTable(latestHistory());
  }});
}
