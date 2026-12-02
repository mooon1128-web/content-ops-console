import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact,balance,stockView} from '../content-ops/stock-model.js';
import {purchaseSummary} from '../public/stock-ops/purchasing-math.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
import {reconciliationKey,handoffCurrent} from '../public/stock-ops/purchase-reconciliation.js';
import {renderPurchases} from '../public/stock-ops/purchasing-ui.js';
const now='2026-12-02T04:00:00.000Z',admin={id:'a',role:'admin',name:'测试管理员'},wh={id:'w',role:'employee',stockRole:'warehouse',name:'测试仓管'};
const run=(s,action,data,user=wh)=>transact(s,{action,data,revision:s.revision,requestId:randomUUID()},user,{now}).state;
function seed(){
 let s=run(emptyStock(),'sku',{id:'k',code:'K',name:'测试款',warehouse:'主仓'},admin);
 s=run(s,'snapshot',{skuId:'k',warehouse:'主仓',at:'2026-11-27T00:00:00Z',good:100,reserved:0,hold:0,source:'测试实盘'},admin);
 s.observations=[{id:'base',skuId:'k',date:'2026-11-28',available:100,countedAt:'2026-11-27T00:00:00.000Z'}];
 s=run(s,'purchase',{skuId:'k',reference:'P',quantity:200,status:'已下单',orderDate:'2026-11-27',expectedAt:'2026-11-28',warehouse:'主仓',note:'工厂确认'},admin);
 return run(s,'purchaseReceive',{purchaseId:s.purchases[0].id,reference:'R',at:'2026-11-28T05:18:37Z',good:50,defect:2,pending:20,returnDecision:'需寄回',note:'收货核对'});
}
const data=(s,extra={})=>({...s.purchaseReceipts[0],receiptId:s.purchaseReceipts[0].id,purchaseId:s.purchases[0].id,expectedKey:receiptRevisionKey(s,s.purchaseReceipts[0].id),reason:'更正误录',...extra});
const totals=s=>purchaseSummary(s.purchases[0],s.purchaseReceipts,s.purchaseInspections,s.purchaseReturns);
const estimated=s=>inventoryEstimate(s,['k'],now).value;
function followed(s){const r=s.purchaseReceipts[0];s=run(s,'purchaseInspect',{purchaseId:r.purchaseId,receiptId:r.id,reference:'QC',at:'2026-11-29T00:00:00Z',good:15,defect:5,note:'验收'});return run(s,'purchaseReturn',{purchaseId:r.purchaseId,receiptId:r.id,reference:'OUT',at:'2026-11-30T00:00:00Z',quantity:7,note:'退厂'});}
test('editing replaces original receipt impact, preserves audit, and repeated edits never accumulate stock',()=>{
 let s=seed();const original=structuredClone(s.purchaseReceipts[0]);assert.equal(estimated(s),150);
 const oldHandoff={purchaseId:s.purchases[0].id,reviewKey:reconciliationKey(s,s.purchases[0].id)};s.purchaseHandoffs=[oldHandoff];
 s=run(s,'purchaseReceiptUpdate',data(s,{good:60,defect:3,pending:10,reference:'R-new'}));
 assert.equal(totals(s).received,73);assert.equal(totals(s).good,60);assert.equal(balance(s,'k','主仓').good,160);assert.equal(balance(s,'k','主仓').hold,13);assert.equal(estimated(s),160);
 assert.deepEqual(s.purchaseReceipts[0].history[0].before,original);assert.equal(handoffCurrent(s,oldHandoff),false);
 s=run(s,'purchaseReceiptUpdate',data(s,{good:40,defect:0,pending:0}));
 assert.equal(balance(s,'k','主仓').good,140);assert.equal(balance(s,'k','主仓').hold,0);assert.equal(estimated(s),140);assert.equal(s.purchaseReceipts.length,1);assert.equal(s.purchaseReceipts[0].history.length,2);
 assert.equal(s.purchaseReceipts[0].actor.id,wh.id);assert.equal(s.purchaseReceipts[0].editedBy.id,wh.id);
});
test('post-arrival inspections and returns remain intact, with amount and chronological constraints',()=>{
 let s=followed(seed());const inspections=structuredClone(s.purchaseInspections),returns=structuredClone(s.purchaseReturns);
 s=run(s,'purchaseReceiptUpdate',data(s,{good:60,defect:3,pending:22}));
 assert.deepEqual(s.purchaseInspections,inspections);assert.deepEqual(s.purchaseReturns,returns);assert.equal(totals(s).good,75);assert.equal(totals(s).pending,2);assert.equal(totals(s).defectInWarehouse,1);assert.equal(estimated(s),175);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{pending:19})),/待检数量/);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{defect:0})),/寄回数量/);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{at:'2026-12-01T00:00:00Z'})),/不能晚于/);
});
test('editing the arrival time moves inventory only across the matching baseline interval',()=>{
 let s=seed();s.observations[0].countedAt='2026-11-29T00:00:00Z';s.observations[0].available=170;
 s=run(s,'snapshot',{skuId:'k',warehouse:'主仓',at:'2026-11-29T00:00:00Z',good:170,reserved:0,hold:22,source:'后续实盘'},admin);
 const snapshots=structuredClone(s.snapshots),observations=structuredClone(s.observations);
 s=run(s,'purchaseReceiptUpdate',data(s,{good:60}));
 assert.equal(balance(s,'k','主仓').good,170);assert.equal(estimated(s),170);assert.deepEqual(s.snapshots,snapshots);assert.deepEqual(s.observations,observations);
 s=run(s,'purchaseReceiptUpdate',data(s,{at:'2026-11-30T00:00:00Z',good:55}));
 assert.equal(balance(s,'k','主仓').good,225);assert.equal(estimated(s),225);
 s=run(s,'purchaseReceiptUpdate',data(s,{at:'2026-11-28T05:18:37Z',good:60}));assert.equal(balance(s,'k','主仓').good,170);assert.equal(estimated(s),170);
});
test('deleting an erroneous receipt removes active totals and reverses stock without destroying records',()=>{
 let s=seed();const original=structuredClone(s.purchaseReceipts[0]),events=structuredClone(s.events);
 const cmd={action:'purchaseReceiptDelete',data:data(s,{confirmed:true}),revision:s.revision,requestId:randomUUID()};
 s=transact(s,cmd,wh,{now}).state;assert.equal(transact(s,cmd,wh,{now}).replayed,true);
 assert.equal(s.purchaseReceipts.length,0);assert.equal(totals(s).received,0);assert.equal(balance(s,'k','主仓').good,100);assert.equal(balance(s,'k','主仓').hold,0);assert.equal(estimated(s),100);
 assert.equal(s.deletedPurchaseReceipts[0].id,original.id);assert.equal(s.deletedPurchaseReceipts[0].deleteReason,'更正误录');for(const e of events)assert.deepEqual(s.events.find(r=>r.id===e.id),e);
 s=run(s,'purchaseReceive',{purchaseId:s.purchases[0].id,reference:'R',at:'2026-11-28T05:18:37Z',good:50,defect:2,pending:20,returnDecision:'需寄回',note:'重新登记'});
 assert.equal(estimated(s),150);assert.equal(totals(s).received,72);
});
test('deleting related inspection and return entries requires explicit confirmation and reverses every movement once',()=>{
 let s=followed(seed()),before=structuredClone(s);
 assert.throws(()=>run(s,'purchaseReceiptDelete',data(s,{confirmed:true})),/一并撤销/);assert.deepEqual(s,before);
 s=run(s,'purchaseReceiptDelete',data(s,{confirmed:true,deleteRelated:true}));
 assert.equal(s.purchaseInspections.length,0);assert.equal(s.purchaseReturns.length,0);assert.equal(totals(s).received,0);assert.equal(balance(s,'k','主仓').good,100);assert.equal(balance(s,'k','主仓').hold,0);assert.equal(estimated(s),100);
 assert.equal(s.deletedPurchaseReceipts[0].inspections.length,1);assert.equal(s.deletedPurchaseReceipts[0].returns.length,1);
});
test('invalid, duplicate, stale and unauthorized updates are atomic; a new inspection invalidates an open form',()=>{
 let s=seed(),before=structuredClone(s),d=data(s);
 for(const role of ['finance','operations','viewer','pr','content','customer_service'])for(const action of ['purchaseReceiptUpdate','purchaseReceiptDelete'])assert.throws(()=>run(s,action,d,{id:'other',role:'employee',stockRole:role}),/权限/);
 for(const good of [-1,1.5,'',null,Number.NaN])assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{good})));
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{good:300})),/超收原因/);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{reason:''})),/修改原因/);
 assert.throws(()=>run(s,'purchaseReceiptDelete',data(s)),/确认删除/);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{at:'2026-12-03T00:00:00Z'})),/实际收货时间/);
 assert.deepEqual(s,before);
 s=run(s,'purchaseReceive',{purchaseId:s.purchases[0].id,reference:'OTHER',at:'2026-12-01T00:00:00Z',good:10,defect:0,pending:0,note:'另一到货'});
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{reference:'OTHER'})),/已经登记/);
 s=followed(s);assert.throws(()=>run(s,'purchaseReceiptUpdate',d),/已变化/);
 const corrupted=structuredClone(s);corrupted.events=corrupted.events.filter(e=>e.type!=='receipt');assert.throws(()=>run(corrupted,'purchaseReceiptUpdate',data(corrupted)),/流水与登记数量不一致/);
});
test('deletion or reduction cannot strand later shipments with negative stock',()=>{
 let s=seed();s=run(s,'event',{type:'sale',skuId:'k',warehouse:'主仓',quantity:140,at:'2026-12-01T00:00:00Z',ref:'SALE',note:'已发货'},admin);const before=structuredClone(s);
 assert.throws(()=>run(s,'purchaseReceiptDelete',data(s,{confirmed:true})),/负库存/);
 assert.throws(()=>run(s,'purchaseReceiptUpdate',data(s,{good:10})),/负库存/);
 assert.deepEqual(s,before);
});
test('arrival list edit/delete controls submit real correction commands and remain hidden from finance',async()=>{
 const previous=globalThis.document;globalThis.document={querySelectorAll:()=>[]};
 try{
  let s=seed(),editor,acting=wh;const bindings=new Map(),els=new Map();
  const a={state:stockView(s,acting),$:k=>{if(!els.has(k))els.set(k,{});return els.get(k);},can:(...roles)=>a.state.role==='admin'||roles.includes(a.state.role),heading:()=>'',button:(id,label)=>`<button id="${id}">${label}</button>`,table:(h,rows)=>rows.flat().join('|'),escape:String,num:String,pill:String,bind:(id,fn)=>bindings.set(id,fn),bindAll:(key,fn)=>bindings.set(key,fn),showEditor:(title,html,handler)=>editor={title,html,handler},field:(name,label,value,type='text')=>`<input name="${name}" type="${type}" value="${value}">`,area:(name,label,value='')=>`<textarea name="${name}">${value}</textarea>`,select:(name,label,options,value)=>`<select name="${name}">${value}</select>`,skuSelect:()=>'',command:async(action,data)=>{s=run(s,action,data,acting);a.state=stockView(s,acting);},localNow:()=>now,iso:x=>new Date(x+':00+08:00').toISOString(),today:()=>now.slice(0,10),sku:id=>s.skus.find(k=>k.id===id),render:()=>renderPurchases(a),syncProductCatalog:async()=>{},catalogStatus:'测试'};
  a.render();bindings.get('[data-receive-purchase]')({dataset:{receivePurchase:s.purchases[0].id}});assert.match(editor.html,/编辑到货/);assert.match(editor.html,/data-delete-arrival/);
  bindings.get('[data-edit-arrival]')({dataset:{editArrival:s.purchaseReceipts[0].id}});assert.match(editor.html,/value="50"/);assert.match(editor.html,/inputmode="numeric"/);assert.doesNotMatch(editor.html,/type="number"/);
  await editor.handler({...data(s),at:'2026-11-28T13:18',good:60});assert.equal(s.purchaseReceipts[0].at,'2026-11-28T05:18:37.000Z');assert.equal(estimated(s),160);
  a.render();bindings.get('[data-receive-purchase]')({dataset:{receivePurchase:s.purchases[0].id}});bindings.get('[data-delete-arrival]')({dataset:{deleteArrival:s.purchaseReceipts[0].id}});assert.equal(els.get('#save-editor').textContent,'确认删除');await editor.handler({reason:'重复记录'});assert.equal(s.purchaseReceipts.length,0);assert.equal(estimated(s),100);
  acting={id:'f',role:'employee',stockRole:'finance'};a.state=stockView(s,acting);a.render();bindings.get('[data-purchase]')({dataset:{purchase:s.purchases[0].id}});assert.match(editor.html,/已删除到货记录/);assert.match(editor.html,/重复记录/);assert.doesNotMatch(editor.html,/data-edit-arrival=|data-delete-arrival=/);
 }finally{globalThis.document=previous;}
});
