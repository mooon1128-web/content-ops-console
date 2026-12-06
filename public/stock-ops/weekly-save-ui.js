import {inventoryChanges} from './weekly-stock.js';
import {weeklyDrafts} from './weekly-list-ui.js';

// Save in place: other rows may contain drafts (including incomplete number inputs).
// Rebuilding the form here would discard those edits or move the user's position.
export function bindWeeklySaves(api,{form,active,displayed,week,onSaved,getMetadata,onInput,beforeSave}){
  const {$,command}=api;
  const inputs=[...form.querySelectorAll('input[name^="stock:"]')];
  const buttons=[...form.querySelectorAll('[data-weekly-save]')];
  const fields=new Map(inputs.map(input=>[input.name.slice(6),input]));
  const messages=new Map([...form.querySelectorAll('[data-weekly-save-message]')].map(el=>[el.dataset.weeklySaveMessage,el]));
  const top=$('#weekly-message');
  let busy=false;
  function update(changedId){
    form.dataset.dirty=String(busy||weeklyDrafts(form).length>0);
    for(const button of buttons){
      const input=fields.get(button.dataset.weeklySave),changed=input.value!==input.defaultValue||input.validity.badInput;
      button.disabled=busy||(!changed&&!getMetadata)||input.value===''||!input.validity.valid;
      const status=input.closest('[data-weekly-row]').querySelector('[data-weekly-status]');
      if(status){status.textContent=changed?'未保存':input.defaultValue===''?'待记录':'已记录';status.classList.toggle('warn',changed||input.defaultValue==='');}
    }
    onInput?.(changedId);
  }
  form.oninput=e=>{
    const id=e.target?.name?.startsWith('stock:')?e.target.name.slice(6):null;
    if(id)messages.get(id).textContent='';
    update(id);
  };
  async function save(id){
    if(busy)return;
    const target=id?messages.get(id):top;
    const selected=id?active.filter(k=>k.id===id):active;
    const controls=[...form.querySelectorAll('input,textarea,button'),$('#weekly-save-all'),$('#inventory-week'),$('#weekly-search'),$('#weekly-counted-at')].filter(Boolean).map(el=>[el,el.disabled]);
    try{
      for(const sku of selected){const input=fields.get(sku.id);if(!input.checkValidity()){input.reportValidity();throw Error('请填写 0 或正整数的库存数量。');}}
      const metadata=getMetadata?.()||{};
      let rows=id&&getMetadata?[{skuId:id,available:Number(fields.get(id).value)}]:inventoryChanges(selected,displayed,skuId=>fields.get(skuId).value);
      if(id&&fields.get(id).value==='')throw Error('请填写库存数量，未知不能填 0。');
      const source=form.elements.namedItem('source');
      busy=true;form.dataset.dirty='true';controls.forEach(([el])=>el.disabled=true);
      if(beforeSave){
        target.textContent='正在核对到货登记与盘点差额…';
        const checked=await beforeSave({rows,...metadata});
        if(!checked){target.textContent='尚未保存库存，填写内容已保留。';return;}
        rows=checked;
      }
      target.textContent=id?'正在保存这款库存…':'正在保存库存改动…';
      const receipt=await command('weeklyStock',{date:week,rows,source:source?.value||'',...metadata});
      for(const row of rows){
        const input=fields.get(row.skuId);input.value=String(row.available);input.defaultValue=input.value;
        displayed.set(row.skuId,{...displayed.get(row.skuId),...row,date:week});
      }
      if(source)source.defaultValue=source.value;
      if(form.isConnected!==false)onSaved?.(rows,receipt);
      target.textContent=id?'这款库存已保存':`已保存 ${rows.length} 款库存改动`;
      top.textContent=id?'这款库存已保存；其他尚未保存的数量保留在原处。':target.textContent;
    }catch(error){target.textContent=error.message;}
    finally{busy=false;controls.forEach(([el,disabled])=>el.disabled=disabled);update();}
  }
  for(const button of buttons)button.onclick=()=>save(button.dataset.weeklySave);
  form.onsubmit=e=>{e.preventDefault();return save();};
  update();
}
