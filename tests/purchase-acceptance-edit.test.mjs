import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyStock,transact,balance} from '../content-ops/stock-model.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
import {purchaseSummary} from '../public/stock-ops/purchasing-math.js';
import {pendingAcceptance,AUTOMATIC_ACCEPTANCE} from '../public/stock-ops/receipt-acceptance.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
import {reconciliation,reconciliationKey,handoffCurrent} from '../public/stock-ops/purchase-reconciliation.js';
const now='2026-12-07T06:00:00.000Z',wh={id:'w',name:'仓管',role:'employee',stockRole:'warehouse'},admin={id:'a',role:'admin'};
const run=(s,action,data,user=wh)=>transact(s,{action,data,requestId:randomUUID(),revision:s.revision},user,{now}).state;
const initial=()=>({...emptyStock(),skus:[{id:'k',name:'测试',code:'K',warehouse:'主仓'}],snapshots:[{id:'ledger',skuId:'k',warehouse:'主仓',at:'2026-11-28T00:00:00.000Z',good:0,hold:0,reserved:0}],observations:[{id:'base',skuId:'k',date:'2026-11-28',countedAt:'2026-11-28T00:00:00.000Z',available:0}],purchases:[{id:'p',reference:'P',skuId:'k',warehouse:'主仓',quantity:300,status:'已下单',orderDate:'2026-11-27',shipments:[{quantity:280,at:'2026-11-29'}]}]});
const receive=(s,extra={})=>run(s,'purchaseReceive',{purchaseId:'p',reference:'R',at:'2026-11-30T02:05:00.000Z',good:99,defect:1,pending:180,returnDecision:'需寄回',note:'收货',...extra});
const inspect=(s,extra={})=>run(s,'purchaseInspect',{purchaseId:'p',receiptId:s.purchaseReceipts[0].id,reference:'QC',at:'2026-12-03T04:47:00.000Z',good:20,defect:1,note:'每日验收',...extra});
const seed=()=>inspect(receive(initial()));
const data=(s,extra={},kind='inspection')=>{const r=s.purchaseReceipts[0],entry=kind==='receipt'?r:s.purchaseInspections[0];return {...entry,entryKind:kind,entryId:entry.id,purchaseId:'p',receiptId:r.id,expectedKey:receiptRevisionKey(s,r.id),reason:'核实误录',...extra};};
const edit=(s,extra={},kind='inspection')=>run(s,'purchaseAcceptanceUpdate',data(s,extra,kind));
const del=(s,extra={},kind='inspection')=>run(s,'purchaseAcceptanceDelete',data(s,{confirmed:true,...extra},kind));
const totals=s=>purchaseSummary(s.purchases[0],s.purchaseReceipts,s.purchaseInspections,s.purchaseReturns);
const estimate=s=>inventoryEstimate(s,['k'],now).value;

test('editing one inspection replaces its stock effect, recalculates pending and preserves other entries and audit',()=>{
 let s=inspect(seed(),{reference:'OTHER',at:'2026-12-04T00:00:00.000Z',good:10,defect:2});const receipt=structuredClone(s.purchaseReceipts[0]),other=structuredClone(s.purchaseInspections[1]),before=structuredClone(s.purchaseInspections[0]),audit=structuredClone(s.audit);
 const signed={purchaseId:'p',reviewKey:reconciliationKey(s,'p')};
 s=edit(s,{good:15,defect:2});assert.equal(totals(s).good,124);assert.equal(totals(s).defect,5);assert.equal(totals(s).pending,151);assert.equal(totals(s).received,280);assert.equal(pendingAcceptance(s,s.purchases[0]).remaining,151);assert.equal(balance(s,'k','主仓').good,124);assert.equal(estimate(s),124);
 assert.deepEqual(s.purchaseReceipts[0],receipt);assert.deepEqual(s.purchaseInspections[1],other);assert.deepEqual(s.purchaseInspections[0].history[0].before,before);assert.deepEqual(s.audit.slice(0,audit.length),audit);assert.equal(handoffCurrent(s,signed),false);
 s=edit(s,{good:18,defect:0,reference:'RENAMED'});assert.equal(totals(s).good,127);assert.equal(totals(s).pending,150);assert.equal(s.purchaseInspections[0].history.length,2);assert.equal(estimate(s),127);
 const entry=reconciliation(s,'p').acceptanceEntries.find(r=>r.id===before.id);assert.equal(entry.recordedAt,before.updatedAt);assert.equal(entry.changes.length,2);
 s=del(s);assert.equal(totals(s).good,109);assert.equal(totals(s).pending,168);assert.equal(s.purchaseInspections.length,1);assert.deepEqual(s.purchaseInspections[0],other);assert.equal(s.deletedPurchaseAcceptances[0].reference,'RENAMED');assert.equal(estimate(s),109);
});

test('initial acceptance edit/delete preserves physical receipt and subsequent inspections, returning quantities to pending',()=>{
 let s=seed(),later=structuredClone(s.purchaseInspections),receiptId=s.purchaseReceipts[0].id;
 s=edit(s,{good:90,defect:2},'receipt');assert.equal(totals(s).received,280);assert.equal(totals(s).good,110);assert.equal(totals(s).defect,3);assert.equal(totals(s).pending,167);assert.equal(estimate(s),110);
 s=del(s,{},'receipt');assert.equal(totals(s).received,280);assert.equal(totals(s).good,20);assert.equal(totals(s).defect,1);assert.equal(totals(s).pending,259);assert.equal(s.purchaseReceipts[0].id,receiptId);assert.deepEqual(s.purchaseInspections,later);assert.equal(balance(s,'k','主仓').good,20);assert.equal(s.deletedPurchaseAcceptances[0].entryKind,'receipt');
 assert.throws(()=>del(s,{},'receipt'),/没有已验收/);
 assert.throws(()=>edit(s,{good:300,defect:0},'receipt'),/实收数量/);
 assert.throws(()=>edit(s,{good:270,defect:0},'receipt'),/后续已验收/);
});

test('an automatic arrival can have its initial acceptance canceled and then be re-inspected without receiving twice',()=>{
 let s=receive(initial(),{good:20,defect:1,acceptanceMode:AUTOMATIC_ACCEPTANCE});
 s=del(s,{},'receipt');assert.equal(totals(s).received,21);assert.equal(totals(s).pending,21);assert.equal(totals(s).good,0);assert.equal(s.purchaseReceipts[0].acceptanceMode,undefined);
 s=run(s,'purchaseReceive',{purchaseId:'p',reference:'DAILY',at:'2026-12-04T00:00:00Z',good:5,defect:0,note:'重新验收',acceptanceMode:AUTOMATIC_ACCEPTANCE});
 assert.equal(s.purchaseReceipts.length,1);assert.equal(totals(s).received,21);assert.equal(totals(s).pending,16);assert.equal(estimate(s),5);
});

test('later manual counts remain authoritative while edits across the cutoff change only the proper interval',()=>{
 let s=seed();s.observations.push({id:'count',skuId:'k',available:210,date:'2026-12-05',countedAt:'2026-12-05T00:00:00.000Z'});
 const counts=structuredClone(s.observations);s=edit(s,{good:15});assert.equal(estimate(s),210);assert.deepEqual(s.observations,counts);
 s=edit(s,{at:'2026-12-06T00:00:00Z',good:10,defect:0});assert.equal(estimate(s),220);
 s=del(s);assert.equal(estimate(s),210);assert.deepEqual(s.observations,counts);
});

test('editing or deleting rechecks the original manual count discrepancy and the five-unit review rule',()=>{
 let s=seed();s=run(s,'weeklyStock',{date:'2026-12-05',countedAt:'2026-12-05T00:00:00.000Z',rows:[{skuId:'k',available:130,arrivalChecks:[],reviewReason:'待核验收'}]});
 assert.equal(s.observations.at(-1).reconciliation.difference,11);assert.equal(s.issues.at(-1).status,'待核');
 s=edit(s,{good:26,defect:1});assert.equal(s.observations.at(-1).reconciliation.difference,5);assert.equal(s.issues.at(-1).status,'已解决');assert.equal(estimate(s),130);
 s=del(s);assert.equal(s.observations.at(-1).reconciliation.difference,31);assert.equal(s.issues.at(-1).status,'待核');assert.equal(estimate(s),130);assert.equal(s.observations.at(-1).available,130);
});

test('returned defects prevent reductions or time changes that would invalidate the actual return',()=>{
 let s=seed();s=run(s,'purchaseReturn',{purchaseId:'p',receiptId:s.purchaseReceipts[0].id,reference:'RETURN',at:'2026-12-04T00:00:00Z',quantity:2,note:'寄回'});const before=structuredClone(s);
 assert.throws(()=>del(s),/已寄回/);assert.throws(()=>edit(s,{defect:0}),/已寄回/);assert.throws(()=>edit(s,{at:'2026-12-05T00:00:00Z'}),/已寄回/);assert.throws(()=>del(s,{},'receipt'),/寄回/);assert.deepEqual(s,before);
 s=edit(s,{good:19,defect:2});assert.equal(totals(s).defectInWarehouse,1);assert.equal(totals(s).received,280);
});

test('later shipments cannot become negative after deleting or reducing a prior good acceptance',()=>{
 let s=seed();s=run(s,'event',{type:'sale',skuId:'k',warehouse:'主仓',quantity:115,at:'2026-12-04T00:00:00Z',ref:'SOLD',note:'出库'},admin);const before=structuredClone(s);
 assert.throws(()=>del(s),/负库存/);assert.throws(()=>edit(s,{good:10}),/负库存/);assert.deepEqual(s,before);
});

test('invalid, duplicate, stale, forged and unauthorized requests fail atomically and retries are idempotent',()=>{
 let s=seed(),d=data(s),before=structuredClone(s);
 for(const extra of [{good:-1},{good:1.5},{good:''},{good:0,defect:0},{good:181},{reason:''},{at:'2026-11-29T00:00:00Z'},{at:'2026-12-08T00:00:00Z'},{entryKind:'bad'},{entryId:'wrong'},{receiptId:'wrong'}])assert.throws(()=>edit(s,extra));
 assert.throws(()=>del(s,{confirmed:false}),/确认/);
 for(const action of ['purchaseAcceptanceUpdate','purchaseAcceptanceDelete'])assert.throws(()=>run(s,action,d,{id:'f',role:'employee',stockRole:'finance'}),/权限/);
 assert.deepEqual(s,before);
 s=inspect(s,{reference:'OTHER',at:'2026-12-04T00:00:00Z',good:1,defect:0});assert.throws(()=>run(s,'purchaseAcceptanceUpdate',d),/已变化/);assert.throws(()=>edit(s,{reference:'OTHER'}),/相同验收编号/);
 const corrupt=structuredClone(s);corrupt.events=corrupt.events.filter(e=>e.type!=='inspect_good');assert.throws(()=>edit(corrupt),/库存流水/);
 const command={action:'purchaseAcceptanceDelete',data:data(s,{confirmed:true}),requestId:'delete-once',revision:s.revision};const out=transact(s,command,wh,{now});assert.equal(transact(out.state,command,wh,{now}).replayed,true);assert.equal(out.state.deletedPurchaseAcceptances.length,1);
});

test('edited inspections remain compatible with whole-receipt corrections and deletion',()=>{
 let s=edit(seed(),{good:17,defect:2});const r=s.purchaseReceipts[0];
 s=run(s,'purchaseReceiptUpdate',{...r,receiptId:r.id,purchaseId:'p',expectedKey:receiptRevisionKey(s,r.id),good:100,pending:179,reason:'核对初次到货'});
 s=del(s);assert.equal(totals(s).good,100);assert.equal(totals(s).pending,179);assert.equal(estimate(s),100);
 s=run(s,'purchaseReceiptDelete',{receiptId:r.id,purchaseId:'p',expectedKey:receiptRevisionKey(s,r.id),confirmed:true,reason:'整单误录'});assert.equal(estimate(s),0);assert.equal(totals(s).received,0);
});

test('per-entry changes, deleted records and inventory reversals survive store restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'acceptance-edit-'));try{
 const file=join(dir,'state.json');await writeFile(file,JSON.stringify(seed()));let store=createStockStore({file}),s=await store.read();
 s=(await store.commit({action:'purchaseAcceptanceUpdate',data:data(s,{good:15}),requestId:'persist-edit',revision:s.revision},wh,{now})).state;
 s=(await store.commit({action:'purchaseAcceptanceDelete',data:data(s,{confirmed:true}),requestId:'persist-delete',revision:s.revision},wh,{now})).state;
 store=createStockStore({file});const restored=await store.read();assert.equal(restored.purchaseInspections.length,0);assert.equal(restored.deletedPurchaseAcceptances[0].history.length,1);assert.equal(totals(restored).pending,180);assert.equal(estimate(restored),99);assert.equal((await store.receipt('persist-delete',wh)).committed,true);
 }finally{await rm(dir,{recursive:true,force:true});}
});
