// Keep edits in the current form when a different product is removed or restored.
// Selection checkboxes are not inventory edits.
export function weeklyDrafts(form){
  return [...form.querySelectorAll('input[name^="stock:"],textarea[name="source"]')]
    .filter(el=>el.value!==el.defaultValue||el.validity?.badInput)
    .map(el=>({name:el.name,value:el.value,base:el.defaultValue,badInput:Boolean(el.validity?.badInput)}));
}
export function restoreWeeklyDrafts(form,drafts){
  for(const draft of drafts){const el=form.elements.namedItem(draft.name);if(el)el.value=draft.value;}
  form.dataset.dirty=String(weeklyDrafts(form).length>0);
  form.dispatchEvent?.(new Event('input',{bubbles:true}));
}

export function bindWeeklyList(api,{form,entries,removed}){
  const {$,escape,skuLabel,command,render,textDate}=api;
  const byId=new Map(entries.map(g=>[g.sku.id,g]));
  const boxes=()=>[...form.querySelectorAll('[data-weekly-select]')];
  const visible=()=>boxes().filter(el=>!el.closest('[data-weekly-row]').hidden);
  function updateSelection(){
    const shown=visible(),checked=shown.filter(el=>el.checked);
    $('#weekly-select-all').checked=shown.length>0&&checked.length===shown.length;
    $('#weekly-select-all').indeterminate=checked.length>0&&checked.length<shown.length;
    $('#weekly-select-all').disabled=!shown.length;
    $('#weekly-selection-count').textContent=`已选择 ${checked.length} 款`;
    $('#weekly-bulk-remove').disabled=!checked.length;
    for(const el of boxes())el.closest('[data-weekly-row]').classList.toggle('is-selected',el.checked);
    for(const section of form.querySelectorAll('[data-inventory-group]')){
      const box=section.querySelector('[data-weekly-group-select]');if(!box)continue;
      const items=shown.filter(el=>section.contains(el)),count=items.filter(el=>el.checked).length;
      box.checked=items.length>0&&count===items.length;box.indeterminate=count>0&&count<items.length;
    }
  }
  // Filtering clears selections outside the visible results so hidden rows cannot be deleted accidentally.
  const filterChanged=()=>{for(const el of boxes())if(el.closest('[data-weekly-row]').hidden)el.checked=false;updateSelection();};
  for(const el of boxes())el.onchange=updateSelection;
  $('#weekly-select-all').onchange=e=>{for(const el of visible())el.checked=e.target.checked;updateSelection();};
  $('#weekly-clear-selection').onclick=()=>{for(const el of boxes())el.checked=false;updateSelection();};
  for(const el of form.querySelectorAll('[data-weekly-group-select]'))el.onchange=()=>{
    const section=el.closest('[data-inventory-group]');for(const box of visible())if(section.contains(box))box.checked=el.checked;updateSelection();
  };

  function dialogWith(body){
    const dialog=document.createElement('dialog');dialog.className='weekly-list-dialog';dialog.innerHTML=body;
    document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>dialog.close());dialog.showModal();return dialog;
  }
  function changeList(groups,hidden){
    if(!groups.length)return;
    const drafts=weeklyDrafts(form),ids=new Set(groups.flatMap(g=>g.members.map(k=>k.id)));
    const targetDrafts=hidden?drafts.filter(d=>d.name.startsWith('stock:')&&ids.has(d.name.slice(6))):[];
    // Invalid number inputs cannot be reconstructed from their browser value; preserve their DOM instead.
    const blocked=targetDrafts.length?targetDrafts:drafts.filter(d=>d.badInput);
    if(blocked.length){
      const dialog=dialogWith(`<h2>请先处理未保存的库存</h2><p>${targetDrafts.length?'选中的商品有尚未保存的库存数量，请先保存，再删除。':'有库存数量尚未输入完整，请先检查。'}</p><p class="hint">已填写内容保留在原位置。</p><div class="dialog-actions"><button type="button" data-close>返回编辑</button></div>`);
      dialog.addEventListener('close',()=>{const el=form.elements.namedItem(blocked[0].name);el?.scrollIntoView({block:'center'});el?.focus();},{once:true});return;
    }
    const query=$('#weekly-search').value;
    const verb=hidden?'删除':'恢复';
    const dialog=dialogWith(`<form><h2>${hidden?'从每周库存清单删除':'恢复到每周库存清单'} ${groups.length} 款商品</h2>
      <p class="hint">${hidden?'商品将移到“已移除商品”，可以恢复。历史库存、补货、到货和订货商品资料都会保留。':'商品将重新出现在每周库存清单中，历史库存继续保留。'}${drafts.length?' 其他尚未保存的库存数字会保留在输入框中。':''}</p>
      <ul class="weekly-delete-preview">${groups.map(g=>`<li>${escape(skuLabel(g.sku.id))}</li>`).join('')}</ul>
      <p data-message role="alert"></p><div class="dialog-actions"><button type="button" data-close>取消</button><button class="primary" type="submit">确认${verb} ${groups.length} 款</button></div></form>`);
    let busy=false;
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();if(busy)return;busy=true;
      const buttons=[...dialog.querySelectorAll('button')],message=dialog.querySelector('[data-message]');buttons.forEach(b=>b.disabled=true);message.textContent=`正在${verb}，请稍候…`;
      try{
        await command('weeklyList',{rows:groups.map(g=>({skuId:g.sku.id,...(g.product?{productId:g.product.id}:{})})),hidden});
        dialog.close();render();
        const nextForm=$('#weekly-form');restoreWeeklyDrafts(nextForm,drafts);
        $('#weekly-search').value=query;$('#weekly-search').dispatchEvent(new Event('input',{bubbles:true}));
        api.notice(`已${verb} ${groups.length} 款商品。${hidden?'可在“已移除商品”中恢复。':''}${drafts.length?' 尚未保存的库存数字仍保留在输入框中。':''}`);
      }catch(error){message.textContent=error.message;}
      finally{busy=false;buttons.forEach(b=>b.disabled=false);}
    };
  }
  for(const el of form.querySelectorAll('[data-weekly-remove]'))el.onclick=()=>changeList([byId.get(el.dataset.weeklyRemove)],true);
  $('#weekly-bulk-remove').onclick=()=>changeList(visible().filter(el=>el.checked).map(el=>byId.get(el.dataset.weeklySelect)),true);
  $('#weekly-removed').onclick=()=>{
    const dialog=dialogWith(`<h2>已移除商品（${removed.length}）</h2><p class="hint">恢复后会重新显示在每周库存清单。</p><div class="weekly-removed-list">${removed.length?removed.map((g,i)=>{const last=g.sku.weeklyListHistory?.at(-1);return `<div><span>${escape(skuLabel(g.sku.id))}<small>${escape(last?.actor?.name||'—')} · ${escape(textDate(last?.updatedAt))}</small></span><button type="button" data-restore="${i}">恢复到清单</button></div>`;}).join(''):'<p>暂无已移除商品</p>'}</div><div class="dialog-actions"><button type="button" data-close>关闭</button></div>`);
    dialog.querySelectorAll('[data-restore]').forEach(el=>el.onclick=()=>{dialog.close();changeList([removed[Number(el.dataset.restore)]],false);});
  };
  updateSelection();return {filterChanged};
}
