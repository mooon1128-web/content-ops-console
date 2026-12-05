import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {inventoryEstimate,inventoryComparison,inventoryCoverageStatus,inventoryCoverageTypes} from '../public/stock-ops/inventory-estimate.js';
import {weeklyInventory} from '../public/stock-ops/weekly-stock.js';
import {productInventory} from '../public/stock-ops/inventory-products.js';
const from='2026-11-28T08:44:00.000Z',now='2026-12-05T07:00:00.000Z',admin={id:'a',role:'admin'};
const seed=()=>({...emptyStock(),skus:[{id:'a',code:'A',name:'A',warehouse:'主仓'}],observations:[{id:'old',skuId:'a',date:'2026-11-28',available:100,updatedAt:'2026-11-28T09:00:00.000Z',source:'原表D2'},{id:'later',skuId:'a',date:'2026-11-28',countedAt:'2026-12-04T09:00:00Z',available:80,updatedAt:'2026-12-04T09:01:00Z'}]});
const correction=s=>({requestId:'correction',action:'observationCorrect',revision:s.revision,data:{id:'old',available:107,countedAt:from,reason:'原表仓内数量，用户确认截止16:44',expected:{available:s.observations[0].available,countedAt:s.observations[0].countedAt||null,updatedAt:s.observations[0].updatedAt}}});
test('baseline correction retains source, before-value and later counts; selection uses counting time',()=>{
 const s=seed(),c=correction(s),before=structuredClone(s),r=transact(s,c,admin,{now}).state;
 assert.deepEqual(s,before);assert.equal(r.observations.length,2);assert.equal(r.observations[0].source,'原表D2');assert.equal(r.observations[0].corrections[0].before.available,100);assert.equal(r.observations[0].countedAt,from);
 assert.deepEqual(r.observations[1],s.observations[1]);assert.equal(inventoryEstimate(r,['a'],now).base.id,'later');
 assert.equal(weeklyInventory(r,'2026-11-28').current.get('a').id,'later');
 assert.equal(productInventory({sku:{id:'a'},members:[{id:'a'},{id:'b'}]},new Map([['a',r.observations[0]],['b',{...r.observations[1],skuId:'b'}]])).record.id,'later');
 assert.throws(()=>transact(r,{...c,requestId:'stale',revision:r.revision},admin,{now}),/已变化/);
});
test('baseline correction enforces role, original week and real timestamp',()=>{
 const s=seed(),c=correction(s);
 assert.throws(()=>transact(s,c,{id:'w',role:'employee',stockRole:'warehouse'},{now}));
 for(const countedAt of ['2026-12-05T06:00:00Z','2026-11-27T08:00:00Z','2026-12-06T00:00:00Z'])assert.throws(()=>transact(s,{...c,data:{...c.data,countedAt}},admin,{now}),/原库存周|现在/);
});
test('late imported movements use actual event time; baseline boundary excluded; receipt good only and offline actual only',()=>{
 const s=seed();s.observations=[{...s.observations[0],countedAt:from}];
 s.events=[{id:'before',skuId:'a',type:'sale',at:from,delta:{good:-3}},{id:'after',skuId:'a',type:'sale',at:'2026-11-28T08:44:01Z',updatedAt:now,delta:{good:-4}},{id:'arrival',skuId:'a',type:'receipt',at:'2026-11-29T00:00:00Z',quantity:12,delta:{good:10,hold:2}},{id:'offline',skuId:'a',type:'offline',at:'2026-11-29T00:00:01Z',quantity:5,delta:{good:-5}},{id:'future',skuId:'a',type:'sale',at:'2026-12-05T09:00:00Z',delta:{good:-20}}];
 s.monthly=[{skuId:'a',net:900}];s.wholesaleOrders=[{lines:[{skuId:'a',quantity:100}]}];
 const e=inventoryEstimate(s,['a'],now);assert.equal(e.value,101);assert.equal(e.totals.receipt,10);assert.equal(e.totals.offline,-5);assert.equal(inventoryComparison(e,70).status,'pending-data');
});
test('outbound coverage cannot imply arrivals complete; gaps and SKU scope remain pending',()=>{
 const s=seed();s.inventoryCoverage=inventoryCoverageTypes.filter(t=>t!=='receipt').map(type=>({type,from,through:now,complete:true,source:'verified'}));
 assert.equal(inventoryCoverageStatus(s,['a'],from,now).find(c=>c.type==='receipt').complete,false);
 s.inventoryCoverage.push({type:'receipt',from,through:'2026-12-01T00:00:00Z',complete:true,source:'A'},{type:'receipt',from:'2026-12-02T00:00:00Z',through:now,complete:true,source:'B'});
 assert.equal(inventoryCoverageStatus(s,['a'],from,now).find(c=>c.type==='receipt').through,'2026-12-01T00:00:00.000Z');
 s.inventoryCoverage.push({type:'receipt',from,through:now,skuIds:['b'],complete:true,source:'C'});
 assert.equal(inventoryCoverageStatus(s,['a'],from,now).find(c=>c.type==='receipt').complete,false);
});

test('shipment import is atomic, idempotent and keeps actual times, exact recipe evidence and source hashes',()=>{
 const s=seed();s.salesRecipes=[{id:'recipe',channel:'淘宝',shop:'shop',itemId:'item',platformSkuId:'spec',components:[{skuId:'a',units:2}],validFrom:'2026-11-01',validTo:'2026-11-30'}];
 const row={channel:'淘宝',shop:'shop',orderId:'order',lineId:'line',itemId:'item',platformSkuId:'spec',at:'2026-12-01T08:00:00+08:00',quantity:3,sourceRow:2,components:[{skuId:'a',units:2}],mappingEvidence:{recipeIds:['recipe'],basis:'exact item/spec confirmed'}};
 const c={action:'platformShipments',requestId:'ship',revision:0,data:{from,through:now,sources:[{channel:'淘宝',name:'report.xlsx',sha256:'a'.repeat(64),query:'all statuses'}],rows:[row,row]}};
 const r=transact(s,c,admin,{now});assert.equal(r.result.inserted,1);assert.equal(r.result.duplicates,1);assert.equal(r.state.events[0].delta.good,-6);assert.equal(r.state.events[0].at,'2026-12-01T00:00:00.000Z');assert.equal(r.state.events[0].source.report.sha256,'a'.repeat(64));assert.equal(r.state.inventoryCoverage,undefined);assert.equal(r.state.salesRecipes[0].validTo,'2026-11-30');
 const again=transact(r.state,{...c,requestId:'ship-again',revision:r.state.revision},admin,{now});assert.equal(again.result.inserted,0);assert.equal(again.state.events.length,1);
 assert.throws(()=>transact(r.state,{...c,requestId:'conflict',revision:r.state.revision,data:{...c.data,rows:[{...row,quantity:4}]}},admin,{now}),/不同时间或数量/);
 assert.throws(()=>transact(s,{...c,data:{...c.data,rows:[row,{...row,lineId:'bad',components:[{skuId:'a',units:1}]}]}},admin,{now}),/组成/);assert.equal(s.events.length,0);
 assert.throws(()=>transact(s,c,{id:'w',role:'employee',stockRole:'warehouse'},{now}),/权限|允许|角色/);
});
