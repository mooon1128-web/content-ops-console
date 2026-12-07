import test from 'node:test';
import assert from 'node:assert/strict';
import {reconciliation,reconciliationKey,handoffCurrent} from '../public/stock-ops/purchase-reconciliation.js';
import {reportAcceptanceEntries} from '../public/stock-ops/acceptance-history.js';
import {reconciliationHtml,acceptanceHistoryHtml} from '../public/stock-ops/purchase-handoff-ui.js';
import {reconciliationCard} from '../public/stock-ops/record-image.js';
const seed=()=>({purchases:[{id:'p',quantity:300,reference:'鑫浩',skuId:'k',warehouse:'主仓',status:'已下单',orderDate:'2026-11-27'}],purchaseReceipts:[{id:'r',purchaseId:'p',reference:'0',at:'2026-11-30T02:05:00.000Z',updatedAt:'2026-12-05T03:00:00.000Z',actor:{name:'仓管'},good:99,defect:1,pending:180,returnDecision:'待确认',note:'分批验收'}],purchaseInspections:[{id:'i',receiptId:'r',reference:'YS-3f20be49',at:'2026-12-07T04:47:00.000Z',updatedAt:'2026-12-07T04:47:51.468Z',actor:{name:'管理员'},good:20,defect:1,note:'1'}],purchaseReturns:[]});
const ui={escape:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),num:String,table:(headers,rows)=>JSON.stringify({headers,rows})};

test('original 99+1 and daily 20+1 are separate entries, with exact times and per-receipt remainder',()=>{
 const s=seed(),before=structuredClone(s),report=reconciliation(s,'p'),rows=reportAcceptanceEntries(report);
 assert.equal(rows.length,2);assert.deepEqual(rows.map(r=>[r.kind,r.good,r.defect,r.pendingAfter]),[['inspection',20,1,159],['receipt',99,1,180]]);
 assert.equal(rows[0].at,'2026-12-07T04:47:00.000Z');assert.equal(rows[0].recordedAt,'2026-12-07T04:47:51.468Z');assert.equal(rows[0].actorName,'管理员');
 assert.equal(rows.reduce((n,r)=>n+r.good,0),report.totals.good);assert.equal(report.totals.good,119);assert.equal(report.totals.received,280);
 const html=reconciliationHtml(report,ui);assert.match(html,/逐笔验收明细（2 条）/);assert.match(html,/2026\/12\/7 12:47:00/);assert.match(html,/2026\/12\/7 12:47:51/);assert.match(html,/YS-3f20be49/);
 assert.deepEqual(s,before);
});

test('multiple inspections on the same day stay separate and each receipt has its own remainder',()=>{
 const s=seed();s.purchaseInspections.push({id:'i2',receiptId:'r',reference:'NEXT',at:'2026-12-07T05:30:00.000Z',good:10,defect:2,note:'第二次'});
 s.purchaseReceipts.push({...s.purchaseReceipts[0],id:'r2',reference:'R2',at:'2026-12-06T00:00:00.000Z',good:0,defect:0,pending:5});
 s.purchaseInspections.push({id:'other',receiptId:'r2',reference:'OTHER',at:'2026-12-07T05:45:00.000Z',good:2,defect:0});
 const report=reconciliation(s,'p'),rows=reportAcceptanceEntries(report);assert.deepEqual(rows.filter(r=>r.kind==='inspection').map(r=>[r.reference,r.pendingAfter]),[['OTHER',3],['NEXT',147],['YS-3f20be49',159]]);
 const html=acceptanceHistoryHtml(report,ui,'r');assert.match(html,/NEXT/);assert.match(html,/YS-3f20be49/);assert.doesNotMatch(html,/OTHER|R2/);
});

test('older frozen reports reconstruct initial quantities, remain frozen, and do not invalidate signoff',()=>{
 const s=seed(),report=reconciliation(s,'p'),legacy=structuredClone(report);delete legacy.acceptanceEntries;
 const rows=reportAcceptanceEntries(legacy);assert.deepEqual(rows.map(r=>[r.good,r.defect,r.pendingAfter]),[[20,1,159],[99,1,180]]);
 assert.equal(rows[0].actorName,'未记录');assert.equal(rows[0].recordedAt,null);
 const oldKey=JSON.stringify({reference:legacy.reference,skuId:legacy.skuId,warehouse:legacy.warehouse,quantity:legacy.ordered,status:s.purchases[0].status,orderDate:s.purchases[0].orderDate,rows:legacy.rows});
 assert.equal(reconciliationKey(s,'p'),oldKey);assert.equal(handoffCurrent(s,{purchaseId:'p',reviewKey:oldKey}),true);
 s.purchaseInspections.push({id:'later',receiptId:'r',reference:'LATER',at:'2026-12-07T06:00:00.000Z',good:1,defect:0});
 assert.equal(reportAcceptanceEntries(report).length,2);assert.equal(reportAcceptanceEntries(legacy).length,2);
 const notes=reconciliationCard(legacy).notes.join('\n');assert.match(notes,/本次合格 20 件、瑕疵 1 件/);assert.match(notes,/2026\/12\/7 12:47:00/);assert.doesNotMatch(notes,/LATER/);
});

test('rendering escapes notes/operators/references and marks edited originals without fabricating a new inspection',()=>{
 const s=seed();s.purchaseInspections[0].note='<script>alert(1)</script>';s.purchaseInspections[0].actor.name='<img src=x>';s.purchaseInspections[0].reference='<unsafe>';
 const r=s.purchaseReceipts[0];r.history=[{before:structuredClone(r),reason:'更正原到货'}];r.good=100;r.pending=179;
 const report=reconciliation(s,'p'),html=reconciliationHtml(report,ui);assert.match(html,/已更正/);assert.doesNotMatch(html,/<script>|<img src=x>|<unsafe>/);assert.match(html,/&lt;script&gt;/);
 assert.equal(report.acceptanceEntries.length,2);assert.equal(report.acceptanceEntries[1].good,100);assert.equal(report.acceptanceEntries[0].pendingAfter,158);
});
