import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyStock,transact,stockView} from '../content-ops/stock-model.js';
import {workspaceView,createStockArchives} from '../content-ops/stock-archives.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {stockCommandReceipt} from '../content-ops/stock-command-receipt.js';
import {applyWeeklyReceipt} from '../public/stock-ops/weekly-receipt.js';
import {inventoryEstimate,createInventoryEstimator} from '../public/stock-ops/inventory-estimate.js';

const now='2026-12-04T09:00:00.000Z',admin={id:'a',role:'admin'},warehouse={id:'w',role:'employee',stockRole:'warehouse'};
const seed=()=>({...emptyStock(),skus:['a','b'].map(id=>({id,name:id,code:id,warehouse:'主仓'})),observations:[{id:'base',skuId:'a',date:'2026-11-28',countedAt:'2026-11-28T09:00:00Z',available:100}],purchasePrivate:{p:{secret:'private'}},costWorkbook:{secret:'cost'}});
const command=(revision=0)=>({action:'weeklyStock',requestId:'test',revision,data:{date:'2026-11-28',countedAt:now,rows:[{skuId:'a',available:80,reviewReason:'测试实盘核对'},{skuId:'b',available:0}]}});
test('confirmed compact receipt produces the same workspace as a full refresh, with no private payload',()=>{
 for(const user of [admin,warehouse]){
  const s=seed(),before=structuredClone(s),c=command(),result=transact(s,c,user,{now});
  const receipt=stockCommandReceipt(c,result),current=workspaceView(stockView(s,user,new Date(now)));
  const patched=applyWeeklyReceipt(current,receipt),expected=workspaceView(stockView(result.state,user,new Date(now)));
  assert.deepEqual(patched,expected);assert.deepEqual(s,before);assert.equal(patched.balances[1].reported,true);
  assert.equal(patched.issues.length,1);assert.equal(patched.observations.at(-2).reconciliation.status,'review');assert.equal(patched.observations.at(-2).reconciliation.requiresAdminReview,true);assert.match(patched.observations.at(-2).reconciliation.message,/【差值过大，管理员需要审核】/);assert.equal(patched.observations.at(-1).available,0);
  assert.doesNotMatch(JSON.stringify(receipt),/private|secret|costWorkbook|purchasePrivate|requests/);
  assert.equal(applyWeeklyReceipt(patched,receipt),patched);assert.equal(patched.observations.length,3);
 }
});
test('gaps, replays, old responses and week rollovers cannot overwrite another revision',()=>{
 const s=seed(),c=command(),result=transact(s,c,warehouse,{now}),receipt=stockCommandReceipt(c,result),current=workspaceView(stockView(s,warehouse,new Date(now)));
 assert.equal(applyWeeklyReceipt({...current,revision:-1},receipt),null);
 assert.equal(applyWeeklyReceipt({...current,week:'2026-12-05'},receipt),null);
 const newer={...current,revision:3};assert.equal(applyWeeklyReceipt(newer,receipt),newer);
 const replay=stockCommandReceipt(c,transact(result.state,c,warehouse,{now}));assert.equal(replay.weeklyPatch,undefined);assert.equal(applyWeeklyReceipt(current,replay),null);
 assert.equal(applyWeeklyReceipt(current,{...receipt,weeklyPatch:undefined}),null);
});
test('inventory commits read shipment evidence only, preserve all archives and remain durable after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fast-stock-'));try{
  const file=join(dir,'state.json'),rows=new Map(),reads=[];
  const remote=async(path,o)=>{
   if(o?.method==='POST'){const row=JSON.parse(o.body);rows.set(row.id,row);return [];}
   const id=new URL(path,'http://local').searchParams.get('id').slice(3);
   if(o?.method==='PATCH'){const row=JSON.parse(o.body);rows.set(id,{...rows.get(id),...row});return [{updated_at:row.updated_at}];}
   reads.push(id);if(path.includes('select=requests:')){const row=rows.get(id);return row?[{requests:row.state.requests,revision:row.state.revision,updated_at:row.updated_at}]:[];}
   return rows.has(id)?[rows.get(id)]:[];
  };
  const s=seed();s.costWorkbook=undefined;s.collections=[{id:'job',results:[{raw:'r'.repeat(70000)}],calculation:{raw:'c'.repeat(70000),shipments:[{id:'sale',skuId:'a',at:'2026-12-01T00:00:00Z',quantity:10}]},resultVersions:[{old:'v'.repeat(70000)}],monthlyBaseline:[{old:'b'.repeat(70000)}],previousMonthly:[{old:'p'.repeat(70000)}]}];
  const packed=await createStockArchives({file,remote,stateId:'test'}).pack(s);rows.set('test',{id:'test',state:packed,updated_at:now});
  const store=createStockStore({file,remote,stateId:'test'}),saved=await store.commit(command(),warehouse);
  assert.deepEqual(reads,['test',packed.collections[0].calculation._stockArchiveKey]);assert.equal(saved.result[0].reconciliation.expected,90);
  const stored=rows.get('test').state;
  for(const key of ['results','resultVersions','monthlyBaseline','previousMonthly'])assert.deepEqual(stored.collections[0][key],packed.collections[0][key]);
  const restored=await createStockStore({file,remote,stateId:'test'}).read();assert.deepEqual(restored.collections,s.collections);assert.equal(restored.observations.at(-1).available,0);
  assert.equal((await store.receipt('test',warehouse)).committed,true);assert.equal((await store.receipt('test',admin)).committed,false);
  assert.equal(JSON.parse(await readFile(file,'utf8')).revision,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('indexed estimates preserve alias conflicts, duplicate precedence, reversal boundaries and time cutoffs',()=>{
 const s=seed();s.observations.push({...s.observations[0],id:'other',skuId:'alias',available:110});
 s.events=[{id:'e',skuId:'a',type:'offline',at:'2026-12-01T00:00:00Z',ref:'one',delta:{good:-2}},
  {id:'dup',skuId:'alias',type:'offline',at:'2026-12-01T00:00:00Z',ref:'one',delta:{good:-3}},
  {id:'rev',skuId:'alias',type:'reverse',at:'2026-12-02T00:00:00Z',reverses:'e',delta:{good:2}},
  {id:'missing',skuId:'b',type:'reverse',at:'2026-12-02T00:00:00Z',reverses:'unknown',delta:{good:2}}];
 s.collections=[{calculation:{shipments:[{id:'s',skuId:'alias',quantity:4,at:'2026-12-03T00:00:00Z'}]}}];
 const indexed=createInventoryEstimator(s);
 for(const ids of [['a'],['alias','a'],['a','alias'],['b'],['absent']])for(const at of ['2026-11-01T00:00:00Z','2026-12-01T00:00:00Z',now])assert.deepEqual(indexed(ids,at),inventoryEstimate(s,ids,at));
 assert.equal(indexed(['alias','a'],now).totals.offline,0);
});
