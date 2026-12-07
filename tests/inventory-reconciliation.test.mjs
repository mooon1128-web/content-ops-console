import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStockStore} from '../content-ops/stock-store.js';
import {createStockArchives} from '../content-ops/stock-archives.js';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {reconcileInventoryCounts} from '../content-ops/inventory-reconciliation.js';
import {pendingInventoryArrivals} from '../public/stock-ops/inventory-arrivals.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
const now='2026-12-07T03:00:00.000Z',cutoff='2026-12-05T08:58:58.000Z';
const admin={id:'admin',role:'admin'},warehouse={id:'warehouse',role:'employee',stockRole:'warehouse'};
const run=(s,action,data,user=warehouse,context={})=>transact(s,{action,data,requestId:randomUUID(),revision:s.revision},user,{now,...context}).state;
function seed(){return {...emptyStock(),skus:[{id:'k',code:'PPDL0004',name:'睡衣天使',warehouse:'主仓'}],observations:[{id:'base',skuId:'k',date:'2026-11-28',countedAt:'2026-11-28T08:44:00Z',available:45}],purchases:[{id:'p',skuId:'k',reference:'工厂批次',quantity:100,status:'已下单',orderDate:'2026-12-01',warehouse:'主仓',shipments:[{id:'ship',at:'2026-12-05',quantity:100}]}],events:[{id:'out',skuId:'k',type:'offline',at:'2026-12-05T08:19:00Z',delta:{good:-65}},{id:'online',skuId:'k',type:'sale',at:'2026-12-04T03:00:00Z',delta:{good:-2}}]};}
function count(s=seed(),context={}){const members=s.skus.map(k=>k.id),arrivalChecks=pendingInventoryArrivals(s,members,cutoff).map(a=>({purchaseId:a.purchaseId,key:a.key,decision:'in-transit'}));return run(s,'weeklyStock',{date:'2026-12-05',countedAt:cutoff,rows:[{skuId:'k',available:28,arrivalChecks,reviewReason:'真实盘点数量，待复核到货流水'}]},warehouse,context);}
const receive=(s,extra={},context={})=>run(s,'purchaseReceive',{purchaseId:'p',reference:'IN',at:'2026-12-05T01:58:00Z',good:53,defect:1,pending:0,note:'补录实际到货',...extra},warehouse,context);
const rec=s=>s.observations.find(r=>r.reconciliation)?.reconciliation;
const editData=(s,extra={})=>({...s.purchaseReceipts[0],purchaseId:'p',receiptId:s.purchaseReceipts[0].id,expectedKey:receiptRevisionKey(s,s.purchaseReceipts[0].id),reason:'核对后更正',...extra});
const repair=s=>run(s,'inventoryReconcile',{reason:'补录后重新核对全部原盘点'},admin);

test('backfilled good receipt rechecks original cutoff, resolves small gap and never adds stock twice',()=>{
 const before=count(),row=structuredClone(before.observations.at(-1)),audit=structuredClone(before.audit[0]);
 assert.equal(rec(before).expected,-22);assert.equal(rec(before).difference,50);
 const s=receive(before),updated=s.observations.at(-1);assert.equal(rec(s).expected,31);assert.equal(rec(s).difference,-3);assert.equal(rec(s).requiresAdminReview,false);assert.equal(rec(s).status,'pending-data');
 assert.equal(s.issues[0].status,'已解决');assert.equal(s.issues[0].resolutionType,'automatic-recalculation');assert.equal(updated.reconciliationHistory[0].previous.difference,50);
 for(const key of ['available','countedAt','date','actor','updatedAt','arrivalChecks'])assert.deepEqual(updated[key],row[key]);
 assert.deepEqual(s.audit[0],audit);assert.equal(inventoryEstimate(s,['k'],now).value,28);assert.equal(inventoryEstimate(s,['k'],now).totals.receipt,0);
 assert.equal(s.audit.at(-1).inventoryReconciliation.updated.length,1);assert.equal(s.audit.at(-1).result.id,s.purchaseReceipts[0].id);
});
test('absolute five is allowed; either direction beyond five keeps administrator review',()=>{
 for(const [good,difference,review] of [[45,5,false],[44,6,true],[55,-5,false],[56,-6,true]]){
  const s=receive(count(),{good,defect:0});assert.equal(rec(s).difference,difference);assert.equal(rec(s).requiresAdminReview,review);assert.equal(s.issues[0].status,review?'待核':'已解决');
 }
});
test('receipts outside original interval do not erase the old gap',()=>{
 for(const at of ['2026-11-28T08:40:00Z','2026-12-06T01:00:00Z']){
  const before=count();before.purchases[0].orderDate='2026-11-27';const s=receive(before,{at});assert.equal(rec(s).difference,50);assert.equal(rec(s).requiresAdminReview,true);
  assert.deepEqual(s.observations,before.observations);assert.equal(inventoryEstimate(s,['k'],now).value,at.startsWith('2026-12-06')?81:28);
 }
});
test('receipt correction, cutoff change and deletion reopen or resolve review using preserved history',()=>{
 let s=receive(count());s=run(s,'purchaseReceiptUpdate',editData(s,{good:40}));assert.equal(rec(s).difference,10);assert.equal(s.issues[0].status,'待核');
 s=run(s,'purchaseReceiptUpdate',editData(s,{good:53,at:'2026-12-06T01:00:00Z'}));assert.equal(rec(s).difference,50);assert.equal(inventoryEstimate(s,['k'],now).value,81);
 s=run(s,'purchaseReceiptUpdate',editData(s,{at:'2026-12-05T01:58:00Z'}));assert.equal(rec(s).difference,-3);assert.equal(s.issues[0].status,'已解决');assert.equal(inventoryEstimate(s,['k'],now).value,28);
 s=run(s,'purchaseReceiptDelete',editData(s,{confirmed:true}));assert.equal(rec(s).difference,50);assert.equal(s.issues[0].status,'待核');assert.equal(s.observations.at(-1).reconciliationHistory.length,5);assert.equal(inventoryEstimate(s,['k'],now).value,28);
});
test('pending or defective arrival cannot count as good stock; subsequent good inspection rechecks',()=>{
 let s=receive(count(),{good:0,defect:1,pending:53});assert.equal(rec(s).difference,50);
 s=run(s,'purchaseInspect',{purchaseId:'p',receiptId:s.purchaseReceipts[0].id,reference:'QC',at:'2026-12-05T02:30:00Z',good:53,defect:0,note:'核实实际验收时间'});
 assert.equal(rec(s).difference,-3);assert.equal(s.issues[0].status,'已解决');assert.equal(inventoryEstimate(s,['k'],now).value,28);
});
test('catalog alias receipt triggers physical product comparison',()=>{
 const s=seed();s.skus=[{id:'k',code:'BG0014',name:'黑色',warehouse:'主仓'},{id:'alias',code:'XC',name:'痛包XC',erpSpec:'黑色',warehouse:'主仓'}];s.purchases[0].skuId='alias';
 const context={catalogProducts:[{id:'black',code:'BG0014',name:'肥士顿痛包系列-黑色'}]},out=receive(count(s,context),{},context);
 assert.equal(rec(out).difference,-3);assert.equal(out.issues[0].status,'已解决');assert.equal(inventoryEstimate(out,['k','alias'],now).value,28);
});
test('later and same-time counts cannot become their own baseline during repair',()=>{
 let s=count();const first=s.observations.at(-1);s.observations.push({...structuredClone(first),id:'next-count',available:30,reconciliation:{...first.reconciliation,baseId:first.id,baseAt:cutoff,expected:28,difference:2,requiresAdminReview:false}});
 s=receive(s);assert.equal(s.observations.find(r=>r.id===first.id).reconciliation.difference,-3);assert.equal(s.observations.at(-1).reconciliation.expected,28);assert.equal(s.observations.at(-1).reconciliation.difference,2);
 assert.equal(s.observations.at(-1).reconciliation.baseId,first.id);
});
test('admin bulk repair covers legacy stale receipts, is repeatable and preserves flows and old audit',()=>{
 const original=count();let s=receive(original);s.observations=structuredClone(original.observations);s.issues=structuredClone(original.issues);const events=structuredClone(s.events),receipts=structuredClone(s.purchaseReceipts);
 s=repair(s);assert.equal(rec(s).difference,-3);const observations=structuredClone(s.observations),issues=structuredClone(s.issues);
 s=repair(s);assert.deepEqual(s.observations,observations);assert.deepEqual(s.issues,issues);assert.deepEqual(s.events,events);assert.deepEqual(s.purchaseReceipts,receipts);assert.equal(s.audit.at(-1).result.updated.length,0);
 const cmd={action:'inventoryReconcile',data:{reason:'再次核对'},requestId:randomUUID(),revision:s.revision};const out=transact(s,cmd,admin,{now});assert.equal(transact(out.state,cmd,admin,{now}).replayed,true);
});
test('new evidence reopens prior administrator resolution, unchanged evidence preserves it',()=>{
 let s=receive(count(),{good:40});s.issues[0].status='已解决';s=repair(s);assert.equal(s.issues[0].status,'已解决');
 s=run(s,'purchaseReceiptUpdate',editData(s,{good:39}));assert.equal(s.issues[0].status,'待核');assert.equal(s.issues[0].quantity,11);
});
test('database JSON key order does not create repeated histories or reopen an unchanged review',()=>{
 const reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;
 const s=reorder(receive(count(),{good:40}));s.issues[0].status='已解决';const out=repair(s);
 assert.deepEqual(out.observations,s.observations);assert.deepEqual(out.issues,s.issues);assert.equal(out.audit.at(-1).result.updated.length,0);
});
test('warehouse cannot close or rename managed review; missing original baseline never silently clears',()=>{
 const s=count(),before=structuredClone(s);assert.throws(()=>run(s,'inventoryReconcile',{reason:'test'}),/权限/);
 for(const title of ['差值过大，管理员需要审核','其他'])assert.throws(()=>run(s,'issue',{...s.issues[0],title,status:'已解决'}),/管理员/);
 assert.deepEqual(s,before);s.observations=s.observations.filter(r=>r.id!=='base');const report=reconcileInventoryCounts(s,{user:admin,now,cause:'缺失基准核查'});
 assert.equal(report.skipped.length,1);assert.equal(rec(s).difference,50);assert.equal(s.issues[0].status,'待核');
});
test('repaired comparisons persist through archive packing and store restart with historical evidence intact',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'count-recheck-'));try{
  const file=join(dir,'state.json'),original=count(),s=receive(original);s.observations=structuredClone(original.observations);s.issues=structuredClone(original.issues);
  s.collections=[{id:'collection',calculation:{raw:'x'.repeat(70000),shipments:[]},results:[],resultVersions:[]}];s.audit[0].result={...s.audit[0].result,evidence:'y'.repeat(70000)};
  const archived=await createStockArchives({file,stateId:'test'}).pack(s);await writeFile(file,JSON.stringify(archived));
  const store=createStockStore({file,stateId:'test'});await store.commit({action:'inventoryReconcile',requestId:'durable',revision:s.revision,data:{reason:'历史补录核对',skuIds:['k']}},admin);
  const restored=await createStockStore({file,stateId:'test'}).read();assert.equal(rec(restored).difference,-3);assert.equal(restored.issues[0].status,'已解决');const persisted=JSON.parse(JSON.stringify(s));assert.deepEqual(restored.events,persisted.events);assert.deepEqual(restored.purchaseReceipts,persisted.purchaseReceipts);assert.deepEqual(restored.collections,persisted.collections);assert.deepEqual(restored.audit.slice(0,s.audit.length),persisted.audit);
  assert.equal((await store.receipt('durable',admin)).committed,true);
 }finally{await rm(dir,{recursive:true,force:true});}
});
