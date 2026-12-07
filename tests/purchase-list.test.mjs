import test from 'node:test';
import assert from 'node:assert/strict';
import {purchaseAcceptanceComplete,purchaseAcceptanceStatus,purchaseListGroups} from '../public/stock-ops/purchase-list.js';
import {reconciliationKey} from '../public/stock-ops/purchase-reconciliation.js';
import {preparePurchaseBoardView,renderPurchases} from '../public/stock-ops/purchasing-ui.js';
const order=(id,extra={})=>({id,reference:id,skuId:'s',warehouse:'主仓',status:'已下单',quantity:100,orderDate:'2026-12-01',...extra});
const receipt=(purchaseId,extra={})=>({id:'r-'+purchaseId,purchaseId,reference:purchaseId,at:'2026-12-02T00:00:00Z',good:100,defect:0,pending:0,...extra});
const seed=()=>({purchases:[order('accepted'),order('shipped',{shipments:[{quantity:100,at:'2026-12-01'}]}),order('inspect'),order('partial'),order('defect'),order('plan',{status:'计划'})],purchaseReceipts:[receipt('accepted'),receipt('inspect',{good:80,pending:20}),receipt('partial',{good:70}),receipt('defect',{good:98,defect:2,returnDecision:'待确认'})],purchaseInspections:[],purchaseReturns:[]});
test('fully received unresolved defects have their own queue; transit and inspection stay pending',()=>{
 const s=seed(),before=structuredClone(s),g=purchaseListGroups(s);
 assert.deepEqual(g.completed.map(o=>o.id),['accepted']);assert.deepEqual(g.pending.map(o=>o.id),['plan','partial','inspect','shipped']);assert.deepEqual(g.defects.map(o=>o.id),['defect']);assert.deepEqual(s,before);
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
test('month filters apply consistently to every exclusive status group',()=>{
 const s=seed();s.purchases[0].orderDate='2026-11-10';assert.equal(purchaseListGroups(s,'2026-11').completed.length,1);assert.equal(purchaseListGroups(s,'2026-12').completed.length,0);assert.equal(purchaseListGroups(s).all.length,6);
 s.purchases[4].orderDate='2026-11-20';assert.equal(purchaseListGroups(s,'2026-11').defects.length,1);assert.equal(purchaseListGroups(s,'2026-12').defects.length,0);
 const g=purchaseListGroups(s);assert.equal(new Set([...g.pending,...g.defects,...g.completed].map(o=>o.id)).size,g.all.length);
});
test('returns and documented keep decisions resolve defects, while unfinished inspection stays pending',()=>{
 const s=seed(),o=s.purchases[4],r=s.purchaseReceipts[3];
 s.purchaseReturns.push({receiptId:r.id,quantity:1});assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 s.purchaseReturns.push({receiptId:r.id,quantity:1});assert.equal(purchaseAcceptanceStatus(s,o),'completed');
 s.purchaseReturns=[];r.returnDecision='留仓处理';r.decisionNote='  ';assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 r.decisionNote='工厂确认扣除瑕疵费用，留仓隔离';assert.equal(purchaseAcceptanceStatus(s,o),'completed');
 r.good=90;r.pending=8;assert.equal(purchaseAcceptanceStatus(s,o),'pending');
 r.returnDecision='需寄回';assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 s.purchaseInspections.push({receiptId:r.id,good:8,defect:0});s.purchaseReturns.push({receiptId:r.id,quantity:2});assert.equal(purchaseAcceptanceStatus(s,o),'completed');
});
test('classification follows split receipts, newly inspected defects, corrections and deletions',()=>{
 const s=seed(),o=s.purchases[4],r=s.purchaseReceipts[3];
 r.good=48;assert.equal(purchaseAcceptanceStatus(s,o),'pending');
 s.purchaseReceipts.push(receipt(o.id,{id:'second',good:48,defect:2,returnDecision:'留仓处理',decisionNote:'已确认留仓'}));assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 s.purchaseReturns.push({receiptId:r.id,quantity:2});assert.equal(purchaseAcceptanceStatus(s,o),'completed');
 s.purchaseReceipts.at(-1).decisionNote='';assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 s.purchaseReceipts.pop();assert.equal(purchaseAcceptanceStatus(s,o),'pending');
 r.good=98;r.defect=0;r.pending=2;s.purchaseReturns=[];assert.equal(purchaseAcceptanceStatus(s,o),'pending');
 s.purchaseInspections.push({receiptId:r.id,good:0,defect:2});assert.equal(purchaseAcceptanceStatus(s,o),'defects');
 r.good=100;assert.equal(purchaseAcceptanceStatus(s,o),'defects'); // Over-receipt still counts as fully received.
});
test('toolbar defaults to pending, opens completed records and retains all-batches access for warehouse',()=>{
 const previous=globalThis.document;globalThis.document={querySelectorAll:()=>[]};
 try{
  const s={...seed(),role:'warehouse',skus:[{id:'s',name:'演示商品',code:'DEMO'}],balances:[]},els=new Map(),bindings=new Map();let editor;
  const a={state:s,$:k=>{if(!els.has(k))els.set(k,{});return els.get(k);},can:(...roles)=>roles.includes('warehouse'),heading:()=>'',button:(id,label)=>`<button id="${id}">${label}</button>`,table:(h,rows,empty='')=>rows.length?rows.flat().join('|'):empty,escape:String,num:String,pill:String,bind:(id,fn)=>bindings.set(id,fn),bindAll:(id,fn)=>bindings.set(id,fn),showEditor:(title,html)=>editor={title,html},sku:()=>s.skus[0],today:()=> '2026-12-04',render:()=>renderPurchases(a)};
  preparePurchaseBoardView();a.render();assert.doesNotMatch(els.get('#content').innerHTML,/data-purchase="accepted"/);assert.match(els.get('#content').innerHTML,/data-purchase="shipped"/);assert.doesNotMatch(els.get('#content').innerHTML,/data-purchase="defect"/);
  bindings.get('purchase-defects')();let defectHtml=els.get('#content').innerHTML;assert.match(defectHtml,/class="purchase-defect-filter" aria-pressed="true"/);assert.match(defectHtml,/已收齐但有瑕疵需处理（1）/);assert.match(defectHtml,/data-purchase="defect"/);assert.doesNotMatch(defectHtml,/data-purchase="shipped"/);
  bindings.get('purchase-completed')();let html=els.get('#content').innerHTML;assert.match(html,/data-purchase="accepted"/);assert.doesNotMatch(html,/data-purchase="shipped"/);
  bindings.get('[data-purchase]')({dataset:{purchase:'accepted'}});assert.equal(editor.title,'accepted');assert.match(editor.html,/data-edit-arrival/);
  bindings.get('purchase-all')();html=els.get('#content').innerHTML;assert.match(html,/data-purchase="accepted"/);assert.match(html,/data-purchase="shipped"/);
  preparePurchaseBoardView('accepted');a.render();assert.equal(editor.title,'accepted');assert.match(els.get('#content').innerHTML,/data-purchase="accepted"/);
  preparePurchaseBoardView('defect');a.render();assert.equal(editor.title,'defect');assert.match(els.get('#content').innerHTML,/class="purchase-defect-filter" aria-pressed="true"/);
  s.purchaseReceipts[3].returnDecision='留仓处理';s.purchaseReceipts[3].decisionNote='已确认留仓';a.render();assert.doesNotMatch(els.get('#content').innerHTML,/data-purchase="defect"/);assert.match(els.get('#content').innerHTML,/暂无已收齐但有瑕疵需处理的批次/);
 }finally{preparePurchaseBoardView();globalThis.document=previous;}
});
