import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {bindWeeklyList,weeklyDrafts,restoreWeeklyDrafts} from '../public/stock-ops/weekly-list-ui.js';

const admin={id:'admin',role:'admin'},now='2026-12-01T06:30:00Z';
const catalog=[{id:'chef',code:'PPDL0001',name:'主题娃娃-面包大厨'}];
const seed=()=>({...emptyStock(),skus:[{id:'a',name:'面包大厨挂件'},{id:'b',name:'面包大厨挂件'},{id:'c',name:'冰箱贴相框',spec:'晚安款'}],observations:[{skuId:'a',date:'2026-11-28',available:302}],events:[{id:'history'}],purchases:[{id:'purchase'}]});
const makeCommand=(s,data)=>({action:'weeklyList',data,revision:s.revision,requestId:randomUUID()});
const run=(s,data,user=admin)=>transact(s,makeCommand(s,data),user,{now,catalogProducts:catalog});

test('batch removal and restore are atomic, reversible, audited and do not change stock',()=>{
  const s=seed(),before=structuredClone(s),rows=[{skuId:'a',productId:'chef'},{skuId:'c'}];
  const cmd=makeCommand(s,{rows,hidden:true}),result=transact(s,cmd,admin,{now,catalogProducts:catalog});
  assert.equal(result.state.skus.filter(k=>k.weeklyHidden).length,3);
  for(const key of ['observations','events','purchases'])assert.deepEqual(result.state[key],s[key]);
  assert.equal(result.state.audit[0].result.length,2);assert.deepEqual(result.state.audit[0].result[0].skuIds,['a','b']);
  assert.equal(transact(result.state,cmd,admin,{now,catalogProducts:catalog}).replayed,true);
  const restored=run(result.state,{rows,hidden:false}).state;
  assert.equal(restored.skus.filter(k=>k.weeklyHidden).length,0);
  assert.equal(restored.skus[1].weeklyListHistory.length,2);assert.deepEqual(s,before);
});
test('invalid batch, stale catalog, duplicate products and unauthorized users leave every row unchanged',()=>{
  const s=seed(),before=structuredClone(s);
  for(const rows of [[],[{skuId:'c'},null],[{skuId:'c'},{skuId:'missing'}],[{skuId:'c'},{skuId:'c'}],[{skuId:'a',productId:'wrong'}],[{skuId:'a',productId:'chef'},{skuId:'b',productId:'chef'}]])assert.throws(()=>run(s,{rows,hidden:true}));
  assert.throws(()=>run(s,{rows:[{skuId:'c'}],hidden:true},{id:'viewer',stockRole:'viewer'}),/权限/);
  assert.deepEqual(s,before);
});

function harness(){
  const groups=['a','b','c'].map(id=>({sku:{id},members:[{id}]}));
  const row={};const boxes=groups.map(g=>{const id=g.sku.id;row[id]={hidden:false,classList:{toggle(){}}};return {dataset:{weeklySelect:id},checked:false,closest:()=>row[id]};});
  const drafts=[{name:'stock:a',value:'302',defaultValue:'302'},{name:'stock:b',value:'',defaultValue:''},{name:'stock:c',value:'7',defaultValue:''},{name:'source',value:'手工记录',defaultValue:''}];
  const form={dataset:{dirty:'true'},querySelectorAll:q=>q==='[data-weekly-select]'?boxes:q==='[data-weekly-remove]'?removes:q==='[data-inventory-group]'?[]:drafts,elements:{namedItem:n=>drafts.find(d=>d.name===n)}};
  const removes=groups.map(g=>({dataset:{weeklyRemove:g.sku.id}}));
  const els={'#weekly-form':form,'#weekly-search':{value:'冰箱贴',dispatchEvent(){}},...Object.fromEntries(['weekly-select-all','weekly-selection-count','weekly-bulk-remove','weekly-clear-selection','weekly-removed'].map(id=>['#'+id,{}]))};
  const dialogs=[],calls=[];let renders=0,fail=false;
  const doc={createElement(){
    const listeners={},controls={form:{},'[data-message]':{}},buttons=[{},{}];
    const dialog={closed:false,innerHTML:'',showModal(){},remove(){},addEventListener(type,cb){(listeners[type]??=[]).push(cb);},close(){this.closed=true;for(const cb of listeners.close||[])cb();},querySelector:q=>controls[q],querySelectorAll:q=>q==='button'?buttons:q==='[data-close]'?[buttons[0]]:[]};
    dialogs.push({dialog,controls,buttons});return dialog;
  },body:{append(){}}};
  const api={$:q=>els[q],escape:String,skuLabel:id=>id,command:async(...args)=>{if(fail)throw Error('保存失败');calls.push(args);},render:()=>{renders++;for(const d of drafts)d.value=d.defaultValue;},textDate:String,notice(){}};
  return {form,groups,boxes,row,drafts,els,removes,dialogs,doc,api,calls,get renders(){return renders;},set fail(v){fail=v;}};
}
test('select-all uses visible products, filtering clears hidden selections, checkboxes do not dirty stock',()=>{
  const h=harness(),ui=bindWeeklyList(h.api,{form:h.form,entries:h.groups,removed:[]});
  h.row.c.hidden=true;h.els['#weekly-select-all'].onchange({target:{checked:true}});
  assert.deepEqual(h.boxes.map(b=>b.checked),[true,true,false]);assert.equal(h.els['#weekly-selection-count'].textContent,'已选择 2 款');
  h.row.b.hidden=true;ui.filterChanged();assert.deepEqual(h.boxes.map(b=>b.checked),[true,false,false]);
  const snapshot=weeklyDrafts(h.form);assert.deepEqual(snapshot.map(d=>d.name),['stock:c','source']);
  restoreWeeklyDrafts(h.form,snapshot);assert.equal(h.form.dataset.dirty,'true');
  for(const d of h.drafts)d.value=d.defaultValue;
  assert.deepEqual(weeklyDrafts(h.form),[]);
});
test('deleting another row keeps unsaved quantities on success and cancel; failure stays in the dialog',async()=>{
  const h=harness(),previous=globalThis.document;globalThis.document=h.doc;
  try{
    bindWeeklyList(h.api,{form:h.form,entries:h.groups,removed:[]});
    h.removes[1].onclick();let dialog=h.dialogs.at(-1);
    assert.match(dialog.dialog.innerHTML,/其他尚未保存的库存数字会保留/);
    dialog.buttons[0].onclick();assert.equal(h.renders,0);assert.equal(h.drafts[2].value,'7');assert.equal(h.calls.length,0);
    h.removes[1].onclick();dialog=h.dialogs.at(-1);h.fail=true;
    await dialog.controls.form.onsubmit({preventDefault(){}});
    assert.equal(dialog.dialog.closed,false);assert.equal(dialog.controls['[data-message]'].textContent,'保存失败');
    h.fail=false;await dialog.controls.form.onsubmit({preventDefault(){}});
    assert.deepEqual(h.calls,[['weeklyList',{rows:[{skuId:'b'}],hidden:true}]]);
    assert.equal(h.renders,1);assert.equal(h.drafts[2].value,'7');assert.equal(h.drafts[3].value,'手工记录');assert.equal(h.form.dataset.dirty,'true');
  }finally{globalThis.document=previous;}
});
test('deleting a row with its own unsaved quantity explains the blocker without submitting or discarding',()=>{
  const h=harness(),previous=globalThis.document;globalThis.document=h.doc;
  try{
    bindWeeklyList(h.api,{form:h.form,entries:h.groups,removed:[]});h.removes[2].onclick();
    assert.match(h.dialogs.at(-1).dialog.innerHTML,/选中的商品有尚未保存的库存数量/);
    assert.equal(h.calls.length,0);assert.equal(h.renders,0);assert.equal(h.drafts[2].value,'7');
  }finally{globalThis.document=previous;}
});
