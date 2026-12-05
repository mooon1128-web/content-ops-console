import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {inventoryEstimate,inventoryComparison,createInventoryEstimator} from '../public/stock-ops/inventory-estimate.js';
import {estimateLabel} from '../public/stock-ops/weekly-estimate-ui.js';
const now='2026-12-05T07:00:00.000Z',user={id:'test-admin',role:'admin',name:'测试'};
const placements=[{id:'p1',creator:'甲',product:'商品A'},{id:'p2',creator:'乙',product:'商品A'}];
const initial=()=>({...emptyStock(),skus:[{id:'a',name:'商品A',warehouse:'主仓'},{id:'b',name:'商品B',warehouse:'主仓'}],observations:[{id:'base',skuId:'a',countedAt:'2026-11-28T08:44:00.000Z',date:'2026-11-28',available:100}]});
const row=(extra={})=>({placementId:'p1',skuId:'a',warehouse:'主仓',shipment:'tracking-1',quantity:2,occurredOn:'2026-12-03',note:'用户发货表 G 列，只有日期',...extra});
const apply=(s,data,id='request-1',actor=user)=>transact(s,{action:'sample',requestId:id,revision:s.revision,data},actor,{now,placements});
test('date-only batch preserves evidence, deducts once, enforces roles and rolls back invalid rows',()=>{
 const s=initial(),before=structuredClone(s),c={rows:[row(),row({skuId:'b',quantity:3})]},r=apply(s,c);
 assert.equal(r.state.events.length,2);assert.equal(r.state.revision,1);assert.deepEqual(s,before);
 assert.equal(r.state.events[0].occurredOn,'2026-12-03');assert.equal(r.state.events[0].timePrecision,'day');
 assert.equal(inventoryEstimate(r.state,['a'],now).value,98);assert.equal(apply(r.state,c).replayed,true);
 assert.throws(()=>apply(s,{rows:[row(),row({skuId:'missing'})]}),/SKU/);assert.deepEqual(s,before);
 assert.throws(()=>apply(s,c,'x',{id:'viewer',stockRole:'viewer'}),/权限/);
 assert.throws(()=>apply(s,{rows:[row({rows:[]})]}),/200/);
 assert.throws(()=>apply(s,row({occurredOn:'2026-12-06'})),/提前/);
 assert.throws(()=>apply(s,row({occurredOn:'2026-02-30'})),/日期/);
 assert.throws(()=>apply(s,row({at:now})),/同时/);
 assert.throws(()=>apply(s,row({quantity:null})),/未知/);
 assert.throws(()=>apply(r.state,row({placementId:'p2'}),'other-request'),/重复/);
});
test('same-day count or cutoff gives a range instead of inventing a shipment time',()=>{
 const r=apply(initial(),row()).state;
 r.observations.push({id:'later',skuId:'a',countedAt:'2026-12-03T07:38:00.000Z',date:'2026-12-03',available:80});
 const e=inventoryEstimate(r,['a'],now);assert.equal(e.value,80);assert.deepEqual(e.range,{min:78,max:80});
 assert.equal(e.uncertainMovements.length,1);assert.equal(e.totals.sample,0);assert.equal(e.complete,false);
 assert.match(inventoryComparison(e,79).message,/78 至 80/);assert.equal(inventoryComparison(e,79).difference,null);
 assert.equal(estimateLabel(e,String),'78–80');assert.deepEqual(createInventoryEstimator(r)(['a'],now),e);
 const s=apply(initial(),row()).state;
 const mid=inventoryEstimate(s,['a'],'2026-12-03T07:00:00Z');assert.deepEqual(mid.range,{min:98,max:100});
 const next=inventoryEstimate(s,['a'],'2026-12-04T00:00:00+08:00');assert.equal(next.value,98);assert.equal(next.range,null);
});
test('pre-count days are absorbed, and midnight/end-of-day boundaries remain exact',()=>{
 const r=apply(initial(),row({occurredOn:'2026-11-27'})).state;
 assert.equal(inventoryEstimate(r,['a'],now).value,100);assert.equal(inventoryEstimate(r,['a'],now).range,null);
 const same=apply(initial(),row({occurredOn:'2026-11-28'})).state;
 assert.deepEqual(inventoryEstimate(same,['a'],now).range,{min:98,max:100});
 same.observations[0].countedAt='2026-11-28T23:59:59.999+08:00';assert.equal(inventoryEstimate(same,['a'],now).range,null);
 same.observations[0].countedAt='2026-11-27T23:59:59.999+08:00';assert.equal(inventoryEstimate(same,['a'],now).value,98);
});
test('a date-only shipment observed today retains uncertainty before observation',()=>{
 const r=apply(initial(),row({occurredOn:'2026-12-05'})).state;
 assert.equal(r.events[0].at,now);assert.equal(inventoryEstimate(r,['a'],now).value,98);
 assert.deepEqual(inventoryEstimate(r,['a'],'2026-12-05T06:59:59Z').range,{min:98,max:100});
});
test('aliases dedupe evidence; saved count retains the unresolved range; strict snapshot blocks ambiguity',()=>{
 const r=apply(initial(),row()).state;r.events.push({...r.events[0],id:'alias-event',skuId:'alias'});
 const e=inventoryEstimate(r,['a','alias'],now);assert.equal(e.value,98);assert.equal(e.movements.length,1);
 r.observations[0].countedAt='2026-12-03T07:00:00Z';
 const out=transact(r,{action:'weeklyStock',requestId:'count',revision:r.revision,data:{date:'2026-12-05',countedAt:now,rows:[{skuId:'a',available:99}]}},user,{now});
 assert.deepEqual(out.state.observations.at(-1).reconciliation.range,{min:98,max:100});assert.equal(out.state.issues.length,0);
 const strict=initial();strict.snapshots=[{skuId:'a',warehouse:'主仓',at:'2026-12-03T07:00:00Z',good:100,reserved:0,hold:0}];
 assert.throws(()=>apply(strict,row()),/具体时间/);
});
