import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact,balance} from '../content-ops/stock-model.js';
import {AUTOMATIC_ACCEPTANCE,pendingAcceptance} from '../public/stock-ops/receipt-acceptance.js';
import {purchaseSummary} from '../public/stock-ops/purchasing-math.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
const now='2026-12-07T06:00:00.000Z',user={id:'wh',role:'employee',stockRole:'warehouse'};
const run=(s,action,data)=>transact(s,{action,data,revision:s.revision,requestId:randomUUID()},user,{now}).state;
const seed=()=>({...emptyStock(),skus:[{id:'k',code:'K',name:'黑色',warehouse:'主仓'}],snapshots:[{id:'ledger-base',skuId:'k',warehouse:'主仓',at:'2026-11-28T08:44:00.000Z',good:0,reserved:0,hold:0}],observations:[{id:'base',skuId:'k',date:'2026-11-28',countedAt:'2026-11-28T08:44:00Z',available:0}],purchases:[{id:'p',skuId:'k',reference:'鑫浩',quantity:300,status:'已下单',warehouse:'主仓',orderDate:'2026-11-27',shipments:[{id:'ship',at:'2026-12-01',quantity:280}]}]});
const receive=(s,extra={})=>run(s,'purchaseReceive',{purchaseId:'p',reference:randomUUID(),at:'2026-12-02T01:00:00Z',good:99,defect:1,pending:180,note:'实收280，分批待检',...extra});
const initial=()=>receive(seed(),{reference:'鑫浩'});
const accept=(s,extra={})=>receive(s,{at:'2026-12-07T04:21:00Z',good:33,defect:1,acceptanceMode:AUTOMATIC_ACCEPTANCE,note:'本次验收',...extra});
const totals=s=>purchaseSummary(s.purchases[0],s.purchaseReceipts,s.purchaseInspections,s.purchaseReturns);

test('daily 33 good + 1 defect consumes the existing 180 pending, never double receives 34',()=>{
 let s=initial();const original=structuredClone(s.purchaseReceipts[0]);
 s=accept(s,{reference:'鑫浩'}); // Reusing the original shipment label is not a new receipt.
 assert.equal(s.purchaseReceipts.length,1);assert.deepEqual(s.purchaseReceipts[0],original);
 assert.deepEqual(totals(s),{received:280,good:132,defect:2,pending:146,returned:0,defectInWarehouse:2,shortfall:20,over:0});
 assert.equal(pendingAcceptance(s,s.purchases[0]).remaining,146);
 assert.equal(balance(s,'k','主仓').good,132);assert.equal(balance(s,'k','主仓').hold,148);
 assert.equal(inventoryEstimate(s,['k'],now).value,132);
 assert.equal(s.events.at(-1).type,'inspect_good');assert.equal(s.events.at(-1).quantity,33);
 s=accept(s,{good:50,defect:0,at:'2026-12-07T05:00:00Z'});
 assert.equal(totals(s).received,280);assert.equal(totals(s).pending,96);assert.equal(totals(s).good,182);
 assert.equal(s.purchaseInspections.length,2);assert.equal(s.purchaseReceipts.length,1);
});

test('only new units beyond physical pending create another receipt; true excess still requires a reason atomically',()=>{
 let s=initial();const before=structuredClone(s);
 assert.throws(()=>accept(s,{good:201,defect:0}),/超收原因/);assert.deepEqual(s,before);
 s=accept(s,{good:190,defect:0,reference:'mixed'});
 assert.equal(totals(s).received,290);assert.equal(totals(s).pending,0);
 assert.equal(s.purchaseInspections[0].good,180);assert.equal(s.purchaseReceipts[1].good,10);assert.equal(s.purchaseReceipts[1].pending,0);
 assert.equal(s.purchaseReceipts[1].reference,'mixed');assert.equal(s.purchaseInspections[0].reference,'mixed');
 assert.equal(s.purchaseReceipts[1].acceptanceMode,AUTOMATIC_ACCEPTANCE);
 assert.equal(balance(s,'k','主仓').good,289);assert.equal(balance(s,'k','主仓').hold,1);
 assert.throws(()=>accept(s,{reference:'mixed',good:1,defect:0}),/已登记/);
 s=accept(s,{good:11,defect:0,overReceiptReason:'工厂多发1件'});assert.equal(totals(s).over,1);
});

test('multiple pending receipt lots are inspected oldest first and retain per-receipt history',()=>{
 let s=receive(seed(),{reference:'older',good:0,defect:0,pending:10});
 s=receive(s,{reference:'newer',at:'2026-12-03T01:00:00Z',good:0,defect:0,pending:20});
 s=accept(s,{good:12,defect:3});
 assert.deepEqual(s.purchaseInspections.map(r=>[r.receiptId,r.good,r.defect]),[[s.purchaseReceipts[0].id,10,0],[s.purchaseReceipts[1].id,2,3]]);
 assert.equal(totals(s).received,30);assert.equal(totals(s).pending,15);assert.equal(balance(s,'k','主仓').hold,18);
});

test('future, pre-receipt and out-of-order inspection dates cannot silently become new receipts',()=>{
 let s=initial();const before=structuredClone(s);
 assert.throws(()=>accept(s,{at:'2026-12-01T00:00:00Z'}),/处理时间/);
 assert.throws(()=>accept(s,{at:'2026-12-08T00:00:00Z'}),/提前入库/);assert.deepEqual(s,before);
 s=accept(s);const after=structuredClone(s);
 assert.throws(()=>accept(s,{at:'2026-12-06T01:00:00Z'}),/实际处理时间顺序/);assert.deepEqual(s,after);
});

test('daily defects stay held, explicit factory-return decision is recorded and permits actual returns',()=>{
 let s=accept(initial(),{good:0,defect:3,returnDecision:'需寄回'}),r=s.purchaseReceipts[0];
 assert.equal(totals(s).pending,177);assert.equal(balance(s,'k','主仓').good,99);assert.equal(balance(s,'k','主仓').hold,181);
 assert.equal(r.returnDecision,'需寄回');assert.equal(r.decisionHistory[0].previous,'待确认');
 s=run(s,'purchaseReturn',{purchaseId:'p',receiptId:r.id,reference:'BACK',quantity:4,at:'2026-12-07T04:30:00Z',note:'实际寄回'});
 assert.equal(totals(s).received,280);assert.equal(totals(s).defectInWarehouse,0);assert.equal(balance(s,'k','主仓').hold,177);
 s=accept(s,{at:'2026-12-07T05:00:00Z',returnDecision:'待确认'});assert.equal(s.purchaseReceipts[0].returnDecision,'需寄回');
});

test('retry, duplicate reference, stale revision and unauthorized roles do not process the same goods twice',()=>{
 const s=initial(),cmd={action:'purchaseReceive',requestId:'daily-retry',revision:s.revision,data:{purchaseId:'p',reference:'DAY1',at:'2026-12-07T04:00:00Z',good:33,defect:1,note:'今日验收',acceptanceMode:AUTOMATIC_ACCEPTANCE}};
 const out=transact(s,cmd,user,{now});assert.equal(transact(out.state,cmd,user,{now}).replayed,true);
 assert.equal(out.state.purchaseInspections.length,1);assert.equal(out.result.processedPending,34);assert.equal(out.result.newReceiptQuantity,0);
 assert.throws(()=>accept(out.state,{reference:'DAY1'}),/已登记/);
 assert.throws(()=>transact(out.state,{...cmd,requestId:'stale'},user,{now}),/版本/);
 assert.throws(()=>transact(s,cmd,{id:'pr',role:'employee',stockRole:'pr'},{now}),/权限/);
 assert.equal(s.purchaseInspections.length,0);
});

test('backfilled daily inspection before a manual count does not double add stock; later acceptance adds only good units',()=>{
 let s=initial();s.observations.push({id:'manual',skuId:'k',date:'2026-12-05',countedAt:'2026-12-05T08:58:58Z',available:210});
 s=accept(s,{at:'2026-12-04T01:00:00Z'});assert.equal(inventoryEstimate(s,['k'],now).value,210);
 s=accept(s,{good:10,defect:2});assert.equal(inventoryEstimate(s,['k'],now).value,220);assert.equal(totals(s).received,280);
});
