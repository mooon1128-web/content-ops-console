import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {pendingInventoryArrivals} from '../public/stock-ops/inventory-arrivals.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
const now='2026-12-06T08:00:00.000Z',cutoff='2026-12-05T08:58:58.000Z',user={id:'w',role:'employee',stockRole:'warehouse'},admin={id:'a',role:'admin'};
const seed=()=>({...emptyStock(),skus:[{id:'a',code:'BG0014',name:'黑色',warehouse:'主仓'},{id:'alias',code:'XC',name:'痛包XC',erpSpec:'黑色',warehouse:'主仓'}],observations:[{id:'base',skuId:'a',date:'2026-11-28',countedAt:'2026-11-28T08:44:00Z',available:0}],purchases:[{id:'p',skuId:'a',reference:'工厂批次',quantity:300,status:'已下单',orderDate:'2026-11-27',warehouse:'主仓',shipments:[{id:'ship',at:'2026-12-01',quantity:280}]}],events:[{id:'out',skuId:'a',type:'offline',at:'2026-12-02T03:00:00Z',delta:{good:-69}}]});
const run=(s,action,data,context={})=>transact(s,{action,data,requestId:randomUUID(),revision:s.revision},user,{now,...context}).state;
const check=s=>pendingInventoryArrivals(s,['a'],cutoff).map(a=>({purchaseId:a.purchaseId,key:a.key,decision:'in-transit'}));
const save=(s,available,extra={},context={})=>run(s,'weeklyStock',{date:'2026-12-05',countedAt:cutoff,rows:[{skuId:'a',available,...extra}]},context);
const receipt=(s,{at='2026-12-04T04:00:00Z',good=279,defect=1,pending=0,reference='IN-1'}={})=>run(s,'purchaseReceive',{purchaseId:'p',reference,at,good,defect,pending,note:'仓管核实真实到货时间和验收数量'});

test('unreceived shipments require explicit fresh confirmation; unknown or received cannot bypass registration',()=>{
 const s=seed(),before=structuredClone(s);
 assert.equal(pendingInventoryArrivals(s,['a'],cutoff)[0].outstanding,280);
 for(const arrivalChecks of [undefined,[],[{...check(s)[0],decision:'received'}],[{...check(s)[0],key:'stale'}],[check(s)[0],check(s)[0]]])assert.throws(()=>save(s,210,{arrivalChecks,reviewReason:'盘点核实'}),/先核对/);
 assert.throws(()=>run(s,'weeklyStock',{date:'2026-12-05',rows:[{skuId:'a',available:210}]}),/实际盘点截止/);
 const out=save(s,210,{arrivalChecks:check(s),reviewReason:'已核对在途，首次实盘差额交管理员'}),row=out.observations.at(-1);
 assert.equal(row.available,210);assert.equal(row.arrivalChecks[0].outstanding,280);assert.equal(row.arrivalChecks[0].actor.id,'w');assert.equal(row.arrivalChecks[0].checkedAt,now);
 assert.equal(row.reconciliation.requiresAdminReview,true);assert.match(out.issues[0].detail,/首次实盘差额交管理员/);assert.deepEqual(s,before);
});
test('a stale transit confirmation is invalid after another shipment or receipt is recorded',()=>{
 const s=seed(),arrivalChecks=check(s);s.purchases[0].shipments.push({id:'later',at:'2026-12-04',quantity:20});
 assert.throws(()=>save(s,210,{arrivalChecks,reviewReason:'test'}),/先核对/);
 const partial=receipt(seed(),{good:100,defect:0});assert.equal(pendingInventoryArrivals(partial,['a'],cutoff)[0].outstanding,180);
 assert.throws(()=>save(partial,31,{arrivalChecks}),/先核对/);
 const out=save(partial,31,{arrivalChecks:check(partial)});assert.equal(out.observations.at(-1).reconciliation.difference,0);
});
test('receipt filled before a new count recalculates the discrepancy; good only, explicit zero and five boundary',()=>{
 const s=receipt(seed());assert.equal(pendingInventoryArrivals(s,['a'],cutoff).length,0);
 assert.equal(inventoryEstimate(s,['a'],cutoff).value,210);
 for(const actual of [205,210,215])assert.equal(save(s,actual).issues.length,0);
 for(const actual of [0,204,216,10000]){
  assert.throws(()=>save(s,actual),/库存差异原因/);
  const out=save(s,actual,{reviewReason:'真实盘点数量，待复核出入库'});assert.equal(out.observations.at(-1).available,actual);assert.equal(out.issues.length,1);
 }
});
test('backfilled receipt before an existing physical count is absorbed; a later receipt increases stock once',()=>{
 let s=seed();s.observations.push({id:'manual',skuId:'a',date:'2026-12-05',countedAt:cutoff,available:210});
 s=receipt(s);assert.equal(inventoryEstimate(s,['a'],now).value,210);assert.equal(inventoryEstimate(s,['a'],now).totals.receipt,0);
 assert.equal(inventoryEstimate(s,['a'],'2026-12-04T05:00:00Z').value,210);
 assert.throws(()=>receipt(s),/已经登记/);
 s=receipt(s,{at:'2026-12-06T01:00:00Z',good:20,defect:0,reference:'IN-2'});
 assert.equal(inventoryEstimate(s,['a'],now).value,230);assert.equal(s.purchaseReceipts.length,2);
 assert.equal(inventoryEstimate(s,['a'],cutoff).value,210);
});
test('catalog aliases trigger the same check and pending or defective receipts already explain physical arrival',()=>{
 const s=seed();s.skus[0].code='BG0014';s.purchases[0].skuId='alias';
 const catalogProducts=[{id:'black',code:'BG0014',name:'肥士顿痛包系列-黑色'}];
 assert.throws(()=>save(s,210,{reviewReason:'test'},{catalogProducts}),/先核对/);
 const arrivalChecks=pendingInventoryArrivals(s,['a','alias'],cutoff).map(a=>({purchaseId:a.purchaseId,key:a.key,decision:'in-transit'}));
 assert.equal(save(s,210,{arrivalChecks,reviewReason:'待复核'},{catalogProducts}).observations.at(-1).arrivalChecks[0].skuId,'alias');
 const r=receipt(s,{good:0,defect:30,pending:250});assert.equal(pendingInventoryArrivals(r,['a','alias'],cutoff).length,0);
 assert.equal(inventoryEstimate(r,['a','alias'],cutoff).value,-69);
});
test('future supplier shipments do not block historical counts; subsequent recorded receipts establish in-transit history',()=>{
 const s=seed();s.purchases[0].shipments[0].at='2026-12-06';assert.equal(pendingInventoryArrivals(s,['a'],cutoff).length,0);
 const r=receipt(seed(),{at:'2026-12-06T01:00:00Z'});assert.equal(pendingInventoryArrivals(r,['a'],cutoff).length,0);assert.equal(inventoryEstimate(r,['a'],cutoff).value,-69);
});
test('a bad row rolls back the whole count batch and a forged client review status cannot skip admin review',()=>{
 const s=seed(),before=structuredClone(s);
 assert.throws(()=>run(s,'weeklyStock',{date:'2026-12-05',countedAt:cutoff,rows:[{skuId:'alias',available:5},{skuId:'a',available:210}]}),/先核对/);
 assert.throws(()=>save(s,210,{arrivalChecks:check(s),reconciliation:{requiresAdminReview:false}}),/库存差异原因/);assert.deepEqual(s,before);
 const noOrders={...seed(),purchases:[]};
 assert.throws(()=>transact(noOrders,{action:'weeklyStock',requestId:randomUUID(),revision:0,data:{date:'2026-12-05',countedAt:cutoff,rows:[{skuId:'a',available:210}]}},admin,{now}),/库存差异原因/);
});
