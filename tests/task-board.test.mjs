import test from 'node:test';
import assert from 'node:assert/strict';
import {warehouseTasks,renderTaskBoard} from '../public/stock-ops/task-board.js';
import {visibleWorkspaceTabs,defaultWorkspaceTab} from '../public/stock-ops/workspace-navigation.js';
import {reconciliationKey} from '../public/stock-ops/purchase-reconciliation.js';
import {preparePurchaseBoardView,renderPurchases} from '../public/stock-ops/purchasing-ui.js';
const day='2026-12-02',week='2026-11-28';
const state=()=>({skus:[{id:'a',code:'A',name:'款式A'},{id:'b',code:'B',name:'款式B'},{id:'hidden',weeklyHidden:true},{id:'off',status:'停用'}],week,observations:[{id:'one',skuId:'a',date:week,available:0,updatedAt:day}],events:[],monthly:[],cases:[],specialCases:[],purchases:[],wholesaleOrders:[]});
test('warehouse has only the requested business sections and defaults to task board',()=>{
 assert.deepEqual(visibleWorkspaceTabs('warehouse').map(t=>t[0]),['tasks','monthly','purchases','warehouse','wholesale','special']);
 assert.equal(defaultWorkspaceTab('warehouse'),'tasks');assert.equal(defaultWorkspaceTab('admin'),'monthly');assert.equal(defaultWorkspaceTab('customer_service'),'special');
 assert.ok(!visibleWorkspaceTabs('operations').some(t=>t[0]==='wholesale'));
});
test('zero is a recorded count; hidden products stay excluded and next Saturday requires a new count',()=>{
 const s=state(),b=warehouseTasks(s,[],day);assert.equal(b.inventory.recorded,1);assert.equal(b.inventory.total,2);assert.deepEqual(b.inventory.pending.map(g=>g.sku.id),['b']);
 s.week='2026-12-05';assert.equal(warehouseTasks(s,[],'2026-12-05').inventory.pending.length,2);assert.equal(s.observations[0].available,0);
});
test('open aftersales from both workflows are visible; completed work removes itself',()=>{
 const s=state();s.specialCases=[{id:'sp',reference:'SP',dueDate:'2026-12-01',summary:{status:'待补发',stockReady:true}},{id:'done',closedAt:day}];
 s.cases=[{id:'ordinary',reference:'O',replacementQty:3,returnQty:2},{id:'refund-only',replacementQty:0,returnQty:0}];
 let b=warehouseTasks(s,[],day);assert.equal(b.aftersales.length,2);assert.equal(b.aftersales[0].overdue,true);assert.equal(b.aftersales[1].target,'aftersales');
 s.events=[{id:'send',type:'replacement',quantity:3,source:{caseId:'ordinary'}},{id:'return',type:'return_hold',quantity:2,source:{caseId:'ordinary'}}];s.specialCases[0].closedAt=day;
 assert.equal(warehouseTasks(s,[],day).counts.special,0);
});
test('pending receipts and inspections are tracked; signed off short delivery stops reminding',()=>{
 const s=state();s.purchases=[{id:'p',skuId:'a',reference:'PO',quantity:10,status:'已下单',orderDate:week},{id:'plan',status:'计划'}];
 s.purchaseReceipts=[{id:'r',purchaseId:'p',good:5,defect:0,pending:2,returnDecision:'待确认',at:day}];
 let b=warehouseTasks(s,[],day);assert.equal(b.purchases.length,1);assert.equal(b.purchases[0].pending,2);assert.equal(b.purchases[0].waiting,3);
 s.purchaseInspections=[{receiptId:'r',good:2,defect:0,at:day}];s.purchaseHandoffs=[{purchaseId:'p',reviewKey:reconciliationKey(s,'p')}];
 assert.equal(warehouseTasks(s,[],day).purchases.length,0);
 s.purchaseReceipts[0].good=6;assert.equal(warehouseTasks(s,[],day).purchases.length,1);
});
test('non-stock packing items keep a wholesale reminder until actually sent',()=>{
 const s=state();s.wholesaleOrders=[{id:'o',sourceOrderId:'SOURCE',buyerName:'买家',lines:[{id:'product',quantity:10},{id:'box',kind:'extra',quantity:2}],shipments:[{id:'ship',lines:[{lineId:'product',quantity:10}]}]}];
 s.events=[{id:'e',type:'offline',quantity:10,source:{kind:'wholesale',orderId:'o',lineId:'product'}}];
 let b=warehouseTasks(s,[],day);assert.equal(b.wholesale[0].remaining,2);assert.equal(b.wholesale[0].id,'SOURCE');
 s.wholesaleOrders[0].shipments.push({id:'box-send',lines:[{lineId:'box',quantity:2}]});assert.equal(warehouseTasks(s,[],day).counts.wholesale,0);
});
test('board buttons target their exact case and escape text',()=>{
 const s=state();s.specialCases=[{id:'sp',reference:'<bad>',summary:{}}];const el={},targets=[];
 renderTaskBoard({$:()=>el,escape:v=>String(v??'').replaceAll('<','&lt;'),heading:()=>'',skuLabel:String,bindAll:(selector,fn)=>{for(let i=0;i<20;i++)fn({dataset:{taskTarget:String(i)}});},open:t=>targets.push(t)},warehouseTasks(s,[],day));
 assert.match(el.innerHTML,/&lt;bad>/);assert.ok(!el.innerHTML.includes('<bad>'));assert.ok(targets.some(t=>t?.id==='sp'&&t.target==='special'));
});
test('clicking purchase task opens the matching detail after resetting stale view filters',()=>{
 const previous=globalThis.document;globalThis.document={querySelectorAll:()=>[]};
 try{
 const s=state();s.role='warehouse';s.balances=[];s.purchases=[{id:'p',skuId:'a',reference:'BOARD-PO',quantity:10,status:'已下单',orderDate:week,warehouse:'主仓'}];
 const els=new Map(),bindings=new Map();let editor;
 const a={state:s,$:k=>{if(!els.has(k))els.set(k,{});return els.get(k);},can:()=>true,heading:()=>'',button:(id,label)=>label,table:()=>'',escape:String,num:String,pill:String,bind:(id,fn)=>bindings.set(id,fn),bindAll(){},showEditor:(title,html)=>editor={title,html},sku:id=>s.skus.find(k=>k.id===id),today:()=>day,render(){}};
 preparePurchaseBoardView();renderPurchases(a);bindings.get('view-forecast')();
 preparePurchaseBoardView('p');renderPurchases(a);assert.equal(editor.title,'BOARD-PO');assert.match(editor.html,/下单 10 件/);
 }finally{globalThis.document=previous;}
});

test('current counting time follows now while an explicitly chosen historical time stays fixed',async()=>{
 const {bindWeeklyEstimates,beijingInput}=await import('../public/stock-ops/weekly-estimate-ui.js');
 const {inventoryWeek}=await import('../public/stock-ops/weekly-stock.js');
 const oldSet=globalThis.setInterval,oldClear=globalThis.clearInterval;let tick,cleared=false;
 globalThis.setInterval=fn=>{tick=fn;return 123;};globalThis.clearInterval=id=>{cleared=id===123;};
 try{
 const date=beijingInput(new Date().toISOString()),field={dataset:{followNow:'true'},value:'2000-01-01T00:00:00'},week={value:inventoryWeek(date.slice(0,10))};
 const form={isConnected:true,querySelectorAll:()=>[],addEventListener(){}};
 const controls={'#weekly-counted-at':field,'#inventory-week':week};
 const view=bindWeeklyEstimates({$:s=>controls[s],state:{},escape:String,num:String,textDate:String,table:()=>''},{form,entries:[],displayed:new Map()});
 assert.ok(Date.now()-Date.parse(view.getMetadata().countedAt)<2000);
 field.value=week.value+'T00:00:00';field.onchange();assert.equal(view.getMetadata().countedAt,new Date(field.value+'+08:00').toISOString());
 const chosen=field.value;tick();assert.equal(field.value,chosen);
 form.isConnected=false;tick();assert.equal(cleared,true);
 }finally{globalThis.setInterval=oldSet;globalThis.clearInterval=oldClear;}
});
