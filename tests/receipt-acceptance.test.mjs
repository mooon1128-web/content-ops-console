import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {pendingAcceptance,AUTOMATIC_ACCEPTANCE} from '../public/stock-ops/receipt-acceptance.js';
import {purchaseSummary} from '../public/stock-ops/purchasing-math.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
const now='2026-12-07T03:00:00.000Z',user={id:'w',role:'employee',stockRole:'warehouse'};
const seed=()=>({...emptyStock(),skus:[{id:'k',code:'K',name:'测试款',warehouse:'主仓'}],observations:[{id:'base',skuId:'k',date:'2026-11-28',countedAt:'2026-11-28T08:44:00Z',available:0}],purchases:[{id:'p',skuId:'k',reference:'P',quantity:100,status:'已下单',orderDate:'2026-11-28',warehouse:'主仓',shipments:[{id:'ship',at:'2026-12-01',quantity:100}]}]});
const run=(s,action,data)=>transact(s,{action,data,requestId:randomUUID(),revision:s.revision},user,{now}).state;
const receive=(s,extra={})=>run(s,'purchaseReceive',{purchaseId:'p',reference:randomUUID(),at:'2026-12-05T01:00:00Z',good:20,defect:1,acceptanceMode:AUTOMATIC_ACCEPTANCE,note:'实际到货验收',...extra});
const summary=s=>pendingAcceptance(s,s.purchases[0]);
const totals=s=>purchaseSummary(s.purchases[0],s.purchaseReceipts,s.purchaseInspections,s.purchaseReturns);
test('readonly remainder uses cumulative accepted quantities, including current draft and later inspections',()=>{
 let s=seed();assert.equal(summary(s).remaining,100);assert.equal(pendingAcceptance(s,s.purchases[0],{good:20,defect:1}).remaining,79);
 s=receive(s,{good:25,defect:5});assert.equal(summary(s).remaining,70);
 assert.equal(pendingAcceptance(s,s.purchases[0],{good:20,defect:1}).remaining,49);
 s=receive(s,{good:20,defect:1});assert.equal(summary(s).remaining,49);
});
test('multiple partial receipts never count the outstanding shipment as received or add it to stock',()=>{
 let s=receive(seed(),{pending:999});assert.equal(s.purchaseReceipts[0].pending,0);assert.equal(s.purchaseReceipts[0].acceptanceMode,AUTOMATIC_ACCEPTANCE);
 assert.equal(totals(s).received,21);assert.equal(totals(s).pending,0);assert.equal(inventoryEstimate(s,['k'],now).value,20);assert.equal(summary(s).remaining,79);
 s=receive(s,{good:10,defect:2});assert.equal(totals(s).received,33);assert.equal(totals(s).good,30);assert.equal(totals(s).defect,3);assert.equal(inventoryEstimate(s,['k'],now).value,30);assert.equal(summary(s).remaining,67);
 s=receive(s,{good:67,defect:0});assert.equal(summary(s).remaining,0);assert.equal(totals(s).received,100);assert.equal(inventoryEstimate(s,['k'],now).value,97);
});
test('legacy warehouse pending stays distinct and inspection/returns do not double count accepted units',()=>{
 let s=receive(seed(),{acceptanceMode:undefined,good:20,defect:1,pending:79,returnDecision:'需寄回'});const r=s.purchaseReceipts[0];
 assert.equal(summary(s).remaining,79);assert.equal(summary(s).receivedPending,79);
 s=run(s,'purchaseInspect',{purchaseId:'p',receiptId:r.id,reference:'QC',at:'2026-12-06T01:00:00Z',good:20,defect:1,note:'后续验收'});
 assert.equal(summary(s).remaining,58);assert.equal(summary(s).receivedPending,58);
 s=run(s,'purchaseReturn',{purchaseId:'p',receiptId:r.id,reference:'RETURN',at:'2026-12-06T02:00:00Z',quantity:2,note:'实际退厂'});assert.equal(summary(s).remaining,58);
 const editing=pendingAcceptance(s,s.purchases[0],{excludeReceiptId:r.id,good:25,defect:2});assert.equal(editing.accepted,21);assert.equal(editing.remaining,52);
});
test('missing or insufficient shipping remains unknown, zero is displayed only when truly exhausted',()=>{
 let s=seed();s.purchases[0].shipments=[];assert.equal(summary(s).remaining,null);
 s=receive(s);assert.equal(summary(s).remaining,null);assert.equal(totals(s).received,21);
 s.purchases[0].shipments=[{quantity:10,at:'2026-12-01'}];assert.equal(summary(s).remaining,null);
 s.purchases[0].shipments[0].quantity=21;assert.equal(summary(s).remaining,0);
 for(const good of [-1,1.5,'invalid'])assert.equal(pendingAcceptance(s,s.purchases[0],{good}).remaining,null);
});
test('editing or deleting an automatic receipt recalculates from facts and cannot forge pending inventory',()=>{
 let s=receive(seed());const r=s.purchaseReceipts[0];s=receive(s,{good:10,defect:0});
 assert.equal(pendingAcceptance(s,s.purchases[0],{excludeReceiptId:r.id,good:5,defect:1}).remaining,84);
 s=run(s,'purchaseReceiptUpdate',{...r,receiptId:r.id,purchaseId:'p',expectedKey:receiptRevisionKey(s,r.id),good:5,pending:1000,reason:'核实初次验收数量'});
 assert.equal(s.purchaseReceipts[0].pending,0);assert.equal(summary(s).remaining,84);assert.equal(totals(s).received,16);assert.equal(inventoryEstimate(s,['k'],now).value,15);
 s=run(s,'purchaseReceiptDelete',{purchaseId:'p',receiptId:r.id,expectedKey:receiptRevisionKey(s,r.id),confirmed:true,reason:'误录删除'});assert.equal(summary(s).remaining,90);assert.equal(inventoryEstimate(s,['k'],now).value,10);
});
test('empty receipt, stale save and retries cannot invent arrivals or accepted quantities',()=>{
 const s=seed();assert.throws(()=>receive(s,{good:0,defect:0}),/实收/);assert.throws(()=>receive(s,{acceptanceMode:'unrecognized'}),/验收方式/);
 const command={action:'purchaseReceive',requestId:'same',revision:s.revision,data:{purchaseId:'p',reference:'R',at:'2026-12-05T01:00:00Z',good:20,defect:1,acceptanceMode:AUTOMATIC_ACCEPTANCE,note:'实际验收'}};
 const out=transact(s,command,user,{now});assert.equal(transact(out.state,command,user,{now}).replayed,true);assert.equal(summary(out.state).remaining,79);
 assert.throws(()=>transact(out.state,{...command,requestId:'different'},user,{now}),/版本/);assert.equal((s.purchaseReceipts||[]).length,0);
});
test('backfilled automatic receipt still respects a later manual count without adding goods twice',()=>{
 let s=seed();s.observations.push({id:'manual',skuId:'k',available:28,date:'2026-12-05',countedAt:'2026-12-05T08:58:58Z'});
 s=receive(s,{good:53,defect:1});assert.equal(inventoryEstimate(s,['k'],now).value,28);assert.equal(summary(s).remaining,46);assert.equal(totals(s).received,54);
});
