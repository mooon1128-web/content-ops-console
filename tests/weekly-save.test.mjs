import test from 'node:test';
import assert from 'node:assert/strict';
import {bindWeeklySaves} from '../public/stock-ops/weekly-save-ui.js';
import {restoreWeeklyDrafts} from '../public/stock-ops/weekly-list-ui.js';

function harness(){
  const active=['a','b','c'].map(id=>({id,name:id}));
  const displayed=new Map([['a',{available:8}],['b',{available:5}]]);
  const fields=new Map(active.map(({id})=>{
    const value=String(displayed.get(id)?.available??''),status={classList:{toggle(){}}};
    return [id,{name:'stock:'+id,value,defaultValue:value,disabled:false,validity:{valid:true,badInput:false},checkValidity(){return this.validity.valid;},reportValidity(){this.reported=true;},closest:()=>({querySelector:()=>status}),status}];
  }));
  const buttons=active.map(({id})=>({dataset:{weeklySave:id},disabled:true}));
  const messages=active.map(({id})=>({dataset:{weeklySaveMessage:id},textContent:''}));
  const source={name:'source',value:'',defaultValue:'',disabled:false};
  const controls=[...fields.values(),source,...buttons];
  const form={dataset:{},isConnected:true,elements:{namedItem:n=>n==='source'?source:fields.get(n.slice(6))},querySelectorAll:q=>{
    if(q==='input[name^="stock:"]')return [...fields.values()];
    if(q==='[data-weekly-save]')return buttons;
    if(q==='[data-weekly-save-message]')return messages;
    if(q==='input,textarea,button')return controls;
    return [...fields.values(),source];
  }};
  const els=Object.fromEntries(['weekly-message','weekly-save-all','inventory-week','weekly-search'].map(id=>['#'+id,{textContent:'',disabled:false}]));
  const calls=[],saved=[];let fail=false,wait;
  const api={$:key=>els[key],command:async(action,data)=>{calls.push({action,data});if(wait)await wait;if(fail)throw Error('网络错误，填写内容保留');return {updatedAt:'2026-12-01T08:00:00Z'};}};
  bindWeeklySaves(api,{form,active,displayed,week:'2026-11-28',onSaved:(...args)=>saved.push(args)});
  return {form,fields,buttons,messages,source,els,calls,saved,displayed,set fail(v){fail=v;},set wait(v){wait=v;},change(id,value){const input=fields.get(id);input.value=value;form.oninput({target:input});},save:id=>buttons.find(b=>b.dataset.weeklySave===id).onclick(),saveAll:()=>form.onsubmit({preventDefault(){}})};
}

test('saving one row keeps other changed and incomplete inputs, source and filter in place',async()=>{
  const h=harness();h.els['#weekly-search'].value='搜索中';h.source.value='周中修正';
  h.change('a','7');h.change('b','4');h.change('c','');h.fields.get('c').validity={valid:false,badInput:true};
  await h.save('a');
  assert.deepEqual(h.calls[0],{action:'weeklyStock',data:{date:'2026-11-28',rows:[{skuId:'a',available:7}],source:'周中修正'}});
  assert.equal(h.fields.get('a').defaultValue,'7');assert.equal(h.buttons[0].disabled,true);
  assert.equal(h.fields.get('b').value,'4');assert.equal(h.fields.get('b').defaultValue,'5');
  assert.equal(h.fields.get('c').validity.badInput,true);assert.equal(h.form.dataset.dirty,'true');
  assert.equal(h.els['#weekly-search'].value,'搜索中');assert.equal(h.source.value,'周中修正');
  assert.equal(h.saved.length,1);assert.match(h.messages[0].textContent,/已保存/);
});

test('bulk save after an individual save only submits remaining changes including explicit zero',async()=>{
  const h=harness();h.change('a','7');h.change('b','0');h.change('c','3');
  await h.save('a');await h.saveAll();
  assert.deepEqual(h.calls[1].data.rows,[{skuId:'b',available:0},{skuId:'c',available:3}]);
  assert.equal(h.form.dataset.dirty,'false');assert.equal(h.fields.get('b').value,'0');
  assert.equal(h.displayed.get('b').available,0);assert.equal(h.fields.get('c').status.textContent,'已记录');
  assert.equal(h.calls.length,2);await h.saveAll();assert.equal(h.calls.length,2);
});

test('a failed row save preserves drafts and retry, and a double click cannot send twice',async()=>{
  const h=harness();h.change('a','0');let resolve;h.wait=new Promise(r=>resolve=r);
  const saving=h.save('a');assert.equal(h.els['#weekly-save-all'].disabled,true);
  assert.equal(h.els['#inventory-week'].disabled,true);await h.save('a');assert.equal(h.calls.length,1);
  h.fail=true;resolve();await saving;
  assert.equal(h.fields.get('a').value,'0');assert.equal(h.fields.get('a').defaultValue,'8');
  assert.equal(h.form.dataset.dirty,'true');assert.equal(h.buttons[0].disabled,false);
  assert.match(h.messages[0].textContent,/网络错误/);assert.equal(h.saved.length,0);
  h.fail=false;h.wait=null;await h.save('a');assert.equal(h.fields.get('a').defaultValue,'0');
  assert.equal(h.form.dataset.dirty,'false');assert.equal(h.saved.length,1);
});

test('blank, unchanged, invalid and fractional values never become saved zero entries',async()=>{
  const h=harness();await h.save('a');h.change('a','');await h.save('a');
  assert.equal(h.buttons[0].disabled,true);assert.equal(h.calls.length,0);
  h.change('a','1.5');await h.save('a');assert.equal(h.calls.length,0);
  h.fields.get('a').validity={valid:false,badInput:true};await h.save('a');assert.equal(h.calls.length,0);
  assert.equal(h.fields.get('a').reported,true);assert.equal(h.displayed.get('a').available,8);
});

test('saving a visible week remains attached to that Saturday and preserves disabled controls',async()=>{
  const h=harness();h.els['#inventory-week'].value='2026-12-05';h.source.disabled=true;
  h.change('c','0');await h.save('c');
  assert.equal(h.calls[0].data.date,'2026-11-28');assert.equal(h.source.disabled,true);
  assert.equal(h.displayed.get('c').available,0);assert.equal(h.messages[2].textContent,'这款库存已保存');
});

test('drafts restored after another product is removed re-enable individual save buttons',async()=>{
  const h=harness();h.form.dispatchEvent=e=>h.form.oninput(e);
  restoreWeeklyDrafts(h.form,[{name:'stock:b',value:'4'}]);
  assert.equal(h.buttons[1].disabled,false);assert.equal(h.fields.get('b').status.textContent,'未保存');
  await h.save('b');assert.deepEqual(h.calls[0].data.rows,[{skuId:'b',available:4}]);
});
