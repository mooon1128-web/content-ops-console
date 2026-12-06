import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {inventoryEstimate,inventoryComparison,inventoryCoverageTypes} from '../public/stock-ops/inventory-estimate.js';
import {emptyStock,transact} from '../content-ops/stock-model.js';

const start='2026-11-28T10:00:00.000Z',end='2026-12-01T09:00:00.000Z';
const baseline={id:'base',skuId:'a',date:'2026-11-28',countedAt:start,available:100,updatedAt:'2026-12-01T01:00:00Z'};
const event=(type,good,extra={})=>({id:randomUUID(),type,skuId:'a',warehouse:'主仓',at:'2026-11-29T00:00:00Z',delta:{good},...extra});
const state=()=>({...emptyStock(),skus:[{id:'a',name:'A',code:'A',warehouse:'主仓'}],observations:[structuredClone(baseline)]});
const admin={id:'test',role:'admin',name:'测试'};
const save=(s,available,extra={})=>transact(s,{action:'weeklyStock',requestId:randomUUID(),revision:s.revision,data:{date:'2026-11-28',countedAt:end,rows:[{skuId:'a',available,reviewReason:'测试实盘核对，出入库资料待补'}],...extra}},admin,{now:end}).state;

test('estimate follows dated physical movements, not payment, net sales, reservations or refund amounts',()=>{
 const s=state();s.monthly=[{skuId:'a',paid:1000,refund:10,net:990}];
 s.events=[event('sale',-12),event('offline',-20),event('sample',-3),event('receipt',30),event('return_good',2),event('return_hold',0),event('reserve',0),event('sale',-999,{at:start}),event('sale',-99,{at:'2026-12-02T00:00:00Z'})];
 const before=structuredClone(s),e=inventoryEstimate(s,['a'],end);
 assert.equal(e.value,97);assert.equal(e.movements.length,5);assert.equal(e.totals.sale,-12);assert.deepEqual(s,before);
 assert.equal(e.complete,false);assert.match(e.pending.join(''),/线上已发货/);
});
test('same physical product archives are one baseline; movements across aliases count once per source line',()=>{
 const s=state();s.observations.push({...baseline,id:'older',skuId:'alias',available:90,countedAt:'2026-11-27T10:00:00Z'});
 s.events=[event('sale',-3,{ref:'order-1',skuId:'alias'})];
 const shipment={id:'x',ref:'order-1',skuId:'alias',quantity:3,at:'2026-11-29T00:00:00Z'};
 s.collections=[{calculation:{shipments:[shipment]}},{calculation:{shipments:[shipment]}}];
 assert.equal(inventoryEstimate(s,['a','alias'],end).value,97);
 s.events.push(event('sale',-3,{ref:'order-1'}));
 assert.equal(inventoryEstimate(s,['a','alias'],end).value,97);
 s.collections[1].calculation.shipments=[{...shipment,quantity:5}];
 assert.match(inventoryEstimate(s,['a','alias'],end).pending.join(''),/单据数据冲突/);
 s.observations.push({...baseline,id:'conflict',skuId:'alias',available:80});
 assert.match(inventoryEstimate(s,['a','alias'],end).pending.join(''),/档案数量冲突/);
});
test('inclusive five-unit tolerance, larger positive and negative gaps, zero and first count',()=>{
 const e={value:100};for(const actual of [95,100,105])assert.equal(inventoryComparison(e,actual).withinTolerance,true);
 for(const actual of [94,106])assert.equal(inventoryComparison(e,actual).status,'review');
 assert.match(inventoryComparison(e,106).message,/【差值过大，管理员需要审核】/);
 assert.equal(inventoryComparison({value:0},0).withinTolerance,true);
 assert.equal(inventoryComparison({value:null},0).status,'no-baseline');
 for(const actual of ['',null,undefined,-1,1.5])assert.equal(inventoryComparison(e,actual),null);
});
test('coverage must span the actual interval, and missing dates or negative estimates stay visible',()=>{
 const s=state();s.inventoryCoverage=inventoryCoverageTypes.map(type=>({type,from:start,through:end,complete:true,source:'已核实实际出入库'}));
 assert.equal(inventoryEstimate(s,['a'],end).complete,true);
 s.inventoryCoverage[0].from='2026-11-29T00:00:00Z';assert.equal(inventoryEstimate(s,['a'],end).complete,false);
 s.events=[event('sale',-101)];assert.equal(inventoryEstimate(s,['a'],end).value,-1);
 delete s.observations[0].countedAt;assert.match(inventoryEstimate(s,['a'],end).pending.join(''),/旧库存只有日期/);
 assert.equal(inventoryEstimate(s,['missing'],end).value,null);
});
test('server recomputes expected quantity, keeps count history, and accepts small manual difference as next baseline',()=>{
 const s=state();s.inventoryCoverage=inventoryCoverageTypes.map(type=>({type,from:start,through:end,complete:true,source:'测试已核对'}));s.events=[event('sale',-20)];const out=save(s,75,{expected:999});
 const row=out.observations.at(-1);assert.equal(row.reconciliation.expected,80);assert.equal(row.reconciliation.difference,-5);assert.equal(row.reconciliation.status,'within-tolerance');
 assert.equal(row.countedAt,end);assert.equal(out.observations.length,2);assert.equal(out.issues.length,0);
 assert.equal(inventoryEstimate(out,['a'],'2026-12-01T10:00:00Z').value,75);assert.deepEqual(s.observations,[baseline]);
});
test('large difference creates a review warning without losing manual count or its audit trail',()=>{
 const s=state();s.inventoryCoverage=inventoryCoverageTypes.map(type=>({type,from:start,through:end,complete:true,source:'测试已核对'}));const out=save(s,94),row=out.observations.at(-1);
 assert.equal(row.available,94);assert.equal(row.reconciliation.status,'review');assert.equal(out.issues.length,1);
 assert.match(out.issues[0].title,/差值过大，管理员需要审核/);assert.equal(out.issues[0].quantity,-6);assert.equal(out.audit.at(-1).action,'weeklyStock');
 assert.equal(inventoryEstimate(out,['a'],end).value,94);
});
test('incomplete movements never block a physical count and still flag an absolute gap over five',()=>{
 for(const available of [0,94,95,100,105,106,10000]){
  const s=state(),out=save(s,available,{rows:[{skuId:'a',available,reviewReason:'测试实盘核对',reconciliation:{expected:available,status:'within-tolerance'}}]}),row=out.observations.at(-1);
  const review=Math.abs(available-100)>5;
  assert.equal(row.available,available);assert.equal(row.reconciliation.complete,false);
  assert.equal(row.reconciliation.expected,100);assert.equal(row.reconciliation.difference,available-100);
  assert.equal(row.reconciliation.requiresAdminReview,review);assert.equal(out.issues.length,review?1:0);
  assert.equal(row.reconciliation.status,review?'review':'pending-data');
  if(review){assert.match(row.reconciliation.message,/【差值过大，管理员需要审核】/);assert.match(row.reconciliation.message,/暂不判定盘盈盘亏/);}
  assert.equal(inventoryEstimate(out,['a'],end).value,available);
  assert.equal(out.observations[0].available,100);
 }
 assert.equal(inventoryComparison({value:-26,complete:false},0).requiresAdminReview,true);
 assert.equal(inventoryComparison({value:null,complete:false},10000).requiresAdminReview,false);
});
test('uncertain shipment timing only flags counts more than five outside the entire estimate range',()=>{
 const e={value:100,range:{min:80,max:100},complete:false};
 for(const actual of [75,80,95,100,105]){
  const c=inventoryComparison(e,actual);assert.equal(c.status,'pending-data');assert.equal(c.requiresAdminReview,false);assert.equal(c.difference,null);
 }
 for(const [actual,gap]of [[74,-6],[106,6]]){
  const c=inventoryComparison(e,actual);assert.equal(c.status,'review');assert.equal(c.requiresAdminReview,true);assert.equal(c.difference,null);assert.equal(c.reviewDifference,gap);assert.match(c.message,/至少相差 6 件，可正常保存/);
 }
 const s=state();s.events=[event('sample',-20,{at:undefined,occurredOn:'2026-11-28',timePrecision:'day',quantity:20})];
 const out=save(s,74),row=out.observations.at(-1);
 assert.deepEqual(row.reconciliation.range,{min:80,max:100});assert.equal(row.available,74);assert.equal(out.issues[0].quantity,-6);assert.match(out.issues[0].detail,/至少相差 6 件/);
});
test('invalid or future cutoffs and a bad batch do not modify the original inventory',()=>{
 const s=state(),before=structuredClone(s);
 for(const countedAt of ['2026-12-01T09:00:01Z','2026-11-27T00:00:00Z','not-a-date'])assert.throws(()=>save(s,90,{countedAt}));
 assert.throws(()=>save(s,90,{rows:[{skuId:'a',available:90},{skuId:'missing',available:3}]}));
 assert.deepEqual(s,before);
});

test('accepted arrivals and later inspection feed the weekly estimate at their actual times; a fresh manual count resets the baseline',()=>{
 let s=state();const run=(action,data)=>{s=transact(s,{action,data,revision:s.revision,requestId:randomUUID()},admin,{now:end}).state;};
 run('purchase',{skuId:'a',reference:'TEST-PO',quantity:72,status:'已下单',orderDate:'2026-11-28',expectedShipAt:'2026-11-29',warehouse:'主仓',note:'测试'});
 const purchaseId=s.purchases[0].id;
 run('purchaseReceive',{purchaseId,reference:'TEST-IN',at:'2026-11-29T00:00:00Z',good:50,defect:2,pending:20,returnDecision:'待确认',note:'验收'});
 assert.equal(inventoryEstimate(s,['a'],'2026-11-28T23:59:59Z').value,100);
 assert.equal(inventoryEstimate(s,['a'],end).value,150);
 run('purchaseInspect',{purchaseId,receiptId:s.purchaseReceipts[0].id,reference:'TEST-QC',at:'2026-11-30T00:00:00Z',good:18,defect:2,note:'待检验收'});
 assert.equal(inventoryEstimate(s,['a'],end).value,168);
 assert.equal(inventoryEstimate(s,['a'],end).totals.inspect_good,18);
 s=save(s,166);assert.equal(s.observations.at(-1).reconciliation.expected,168);
 assert.equal(inventoryEstimate(s,['a'],'2026-12-01T10:00:00Z').value,166);
 assert.equal(inventoryEstimate(s,['a'],'2026-12-01T10:00:00Z').totals.receipt,0);
});
