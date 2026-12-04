import test from 'node:test';
import assert from 'node:assert/strict';
import {purchaseAcceptanceComplete,purchaseListGroups} from '../public/stock-ops/purchase-list.js';
import {reconciliationKey} from '../public/stock-ops/purchase-reconciliation.js';
import {preparePurchaseBoardView,renderPurchases} from '../public/stock-ops/purchasing-ui.js';
const order=(id,extra={})=>({id,reference:id,skuId:'s',warehouse:'主仓',status:'已下单',quantity:100,orderDate:'2026-12-01',...extra});
const receipt=(purchaseId,extra={})=>({id:'r-'+purchaseId,purchaseId,reference:purchaseId,at:'2026-12-02T00:00:00Z',good:100,defect:0,pending:0,...extra});
const seed=()=>({purchases:[order('accepted'),order('shipped',{shipments:[{quantity:100,at:'2026-12-01'}]}),order('inspect'),order('partial'),order('defect'),order('plan',{status:'计划'})],purchaseReceipts:[receipt('accepted'),receipt('inspect',{good:80,pending:20}),receipt('partial',{good:70}),receipt('defect',{good:98,defect:2,returnDecision:'待确认'})],purchaseInspections:[],purchaseReturns:[]});
test('fully accepted receipts move out even without shipping logs; transit, inspection and defects stay pending',()=>{
 const s=seed(),before=structuredClone(s),g=purchaseListGroups(s);
 assert.deepEqual(g.completed.map(o=>o.id),['accepted']);assert.deepEqual(g.pending.map(o=>o.id),['plan','defect','partial','inspect','shipped']);assert.deepEqual(s,before);
 s.purchaseInspections.push({receiptId:'r-inspect',good:20,defect:0});assert.equal(purchaseAcceptanceComplete(s,s.purchases[2]),true);
 s.purchaseReceipts[3].returnDecision='留仓处理';assert.equal(purchaseAcceptanceComplete(s,s.purchases[4]),false);
 s.purchaseReceipts[3].decisionNote='工厂确认留仓';assert.equal(purchaseAcceptanceComplete(s,s.purchases[4]),true);
});
test('correcting or deleting a receipt reopens the batch automatically; signed-off shortages remain discoverable',()=>{
 const s=seed();s.purchaseReceipts[0].good=80;assert.equal(purchaseListGroups(s).completed.length,0);
 s.purchaseReceipts[0].good=100;s.purchaseReceipts.shift();assert.equal(purchaseListGroups(s).completed.length,0);
 s.purchaseHandoffs=[{purchaseId:'partial',reviewKey:reconciliationKey(s,'partial')}];assert.equal(purchaseAcceptanceComplete(s,s.purchases[3]),true);
 s.purchaseReceipts.find(r=>r.purchaseId==='partial').good=60;assert.equal(purchaseAcceptanceComplete(s,s.purchases[3]),false);
});
test('month filters apply consistently to completed and pending groups',()=>{
 const s=seed();s.purchases[0].orderDate='2026-11-10';assert.equal(purchaseListGroups(s,'2026-11').completed.length,1);assert.equal(purchaseListGroups(s,'2026-12').completed.length,0);assert.equal(purchaseListGroups(s).all.length,6);
});
test('toolbar defaults to pending, opens completed records and retains all-batches access for warehouse',()=>{
 const previous=globalThis.document;globalThis.document={querySelectorAll:()=>[]};
 try{
  const s={...seed(),role:'warehouse',skus:[{id:'s',name:'演示商品',code:'DEMO'}],balances:[]},els=new Map(),bindings=new Map();let editor;
  const a={state:s,$:k=>{if(!els.has(k))els.set(k,{});return els.get(k);},can:(...roles)=>roles.includes('warehouse'),heading:()=>'',button:(id,label)=>`<button id="${id}">${label}</button>`,table:(h,rows)=>rows.flat().join('|'),escape:String,num:String,pill:String,bind:(id,fn)=>bindings.set(id,fn),bindAll:(id,fn)=>bindings.set(id,fn),showEditor:(title,html)=>editor={title,html},sku:()=>s.skus[0],today:()=> '2026-12-04',render:()=>renderPurchases(a)};
  preparePurchaseBoardView();a.render();assert.doesNotMatch(els.get('#content').innerHTML,/data-purchase="accepted"/);assert.match(els.get('#content').innerHTML,/data-purchase="shipped"/);
  bindings.get('purchase-completed')();let html=els.get('#content').innerHTML;assert.match(html,/data-purchase="accepted"/);assert.doesNotMatch(html,/data-purchase="shipped"/);
  bindings.get('[data-purchase]')({dataset:{purchase:'accepted'}});assert.equal(editor.title,'accepted');assert.match(editor.html,/data-edit-arrival/);
  bindings.get('purchase-all')();html=els.get('#content').innerHTML;assert.match(html,/data-purchase="accepted"/);assert.match(html,/data-purchase="shipped"/);
  preparePurchaseBoardView('accepted');a.render();assert.equal(editor.title,'accepted');assert.match(els.get('#content').innerHTML,/data-purchase="accepted"/);
 }finally{preparePurchaseBoardView();globalThis.document=previous;}
});
