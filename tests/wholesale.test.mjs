import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {emptyStock,transact,stockView,balance} from '../content-ops/stock-model.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {wholesaleQuote} from '../content-ops/wholesale-orders.js';
import {wholesaleSummary,pendingWholesale} from '../public/stock-ops/wholesale-summary.js';
import {inventoryEstimate} from '../public/stock-ops/inventory-estimate.js';
import {renderWholesaleBanner,renderWholesale} from '../public/stock-ops/wholesale-ui.js';

const admin={id:'admin',role:'admin',name:'测试管理员'},warehouse={id:'warehouse',role:'employee',stockRole:'warehouse',name:'测试仓管'},ops={id:'ops',role:'employee',stockRole:'operations'};
const now='2026-12-01T11:00:00.000Z',paidAt='2026-12-01T09:00:00.000Z';
const order={id:'TEST-1',buyerId:'b',buyerName:'测试客户',contact:'测试联系人',phone:'TEST-PHONE',date:'2026-12-01',status:'待确认',totalAmount:300,payNowAmount:150,items:[{id:'p',code:'A',name:'测试款',quantity:10,unit:'个',discountedPrice:30,amount:300}]};
const seed=()=>({...emptyStock(),skus:[{id:'s',code:'A',name:'测试款',warehouse:'主仓'}],observations:[{id:'base',skuId:'s',date:'2026-11-28',countedAt:'2026-11-28T10:00:00Z',available:20}]});
const command=(s,action,data,id=randomUUID())=>({revision:s.revision,action,data,requestId:id});
const run=(s,action,data,user=admin,context={})=>transact(s,command(s,action,data),user,{now,...context}).state;
const quote=s=>wholesaleQuote(order,s,[{id:'p',code:'A',name:'测试款'}]);
const data=s=>({orderId:order.id,fingerprint:quote(s).fingerprint,receivedAmount:150,paidAt,confirmed:true,lines:[{lineId:'0',skuId:'s'}]});
const confirm=s=>run(s,'wholesaleConfirm',data(s),admin,{wholesaleOrder:quote(s)});
const shipment=(s,quantity=4)=>({orderId:s.wholesaleOrders[0].id,shipmentId:randomUUID(),at:'2026-12-01T10:00:00Z',warehouse:'主仓',reference:'',lines:[{lineId:'0',quantity}]});

test('only explicit admin receipt with live matching source creates one frozen order and no stock deduction',()=>{
 let s=seed(),q=quote(s),d=data(s),c=command(s,'wholesaleConfirm',d);
 assert.throws(()=>transact(s,c,warehouse,{now,wholesaleOrder:q}),/权限/);
 assert.throws(()=>transact(s,c,admin,{now}),/重新读取/);
 assert.throws(()=>run(s,'wholesaleConfirm',{...d,confirmed:false},admin,{wholesaleOrder:q}),/核实收款/);
 assert.throws(()=>run(s,'wholesaleConfirm',{...d,fingerprint:'old'},admin,{wholesaleOrder:q}),/已变化/);
 s=transact(s,c,admin,{now,wholesaleOrder:q}).state;
 assert.equal(s.wholesaleOrders.length,1);assert.equal(s.events.length,0);assert.equal(s.wholesaleOrders[0].receivedAmount,150);
 assert.equal(transact(s,c,admin,{now,wholesaleOrder:q}).replayed,true);
 s=run(s,'wholesaleConfirm',d,admin,{wholesaleOrder:q});assert.equal(s.wholesaleOrders.length,1);
 order.items[0].quantity=11;assert.notEqual(quote(s).fingerprint,q.fingerprint);assert.equal(s.wholesaleOrders[0].lines[0].quantity,10);order.items[0].quantity=10;
});
test('partial shipments deduct actual units once; remainder and banner disappear exactly at completion',()=>{
 let s=confirm(seed()),p=shipment(s),c=command(s,'wholesaleShip',p);
 s=transact(s,c,warehouse,{now}).state;
 assert.equal(s.events[0].type,'offline');assert.equal(s.events[0].quantity,4);assert.equal(s.events[0].actor.id,warehouse.id);
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).remaining,6);
 assert.equal(inventoryEstimate(s,['s'],now).value,16);
 assert.equal(transact(s,c,warehouse,{now}).replayed,true);
 assert.throws(()=>run(s,'wholesaleShip',p,warehouse),/已经登记/);
 s=run(s,'wholesaleShip',shipment(s,6),admin);
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).status,'已发完');assert.equal(pendingWholesale(s).length,0);
 assert.equal(inventoryEstimate(s,['s'],now).value,10);assert.equal(s.wholesaleOrders[0].shipments.length,2);
});
test('invalid, excessive, stale or unauthorized shipment never changes stock',()=>{
 const s=confirm(seed()),before=JSON.stringify(s),p=shipment(s);
 for(const q of [-1,0,1.5,11])assert.throws(()=>run(s,'wholesaleShip',{...p,lines:[{lineId:'0',quantity:q}]},warehouse));
 assert.throws(()=>run(s,'wholesaleShip',p,ops),/权限/);
 assert.throws(()=>run(s,'wholesaleShip',{...p,at:'2026-12-02T00:00:00Z'},warehouse),/发货时间/);
 assert.throws(()=>run(s,'wholesaleShip',{...p,lines:[...p.lines,...p.lines]},warehouse),/不能重复/);
 assert.equal(JSON.stringify(s),before);
});
test('a failed second line rolls back the first line and concurrent shipments cannot overship',async()=>{
 let s=confirm(seed());s.wholesaleOrders[0].lines.push({...s.wholesaleOrders[0].lines[0],id:'1',quantity:2});
 const p=shipment(s),before=JSON.stringify(s);
 assert.throws(()=>run(s,'wholesaleShip',{...p,lines:[{lineId:'0',quantity:4},{lineId:'1',quantity:3}]},warehouse),/剩余/);assert.equal(JSON.stringify(s),before);
 const dir=await mkdtemp(join(tmpdir(),'wholesale-test-'));try{
  const file=join(dir,'state.json');await writeFile(file,JSON.stringify(s));const store=createStockStore({file});
  const results=await Promise.allSettled([store.commit(command(s,'wholesaleShip',shipment(s,7)),warehouse),store.commit(command(s,'wholesaleShip',shipment(s,7)),warehouse)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const loaded=await createStockStore({file}).read();assert.equal(wholesaleSummary(loaded.wholesaleOrders[0],loaded.events).shipped,7);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('warehouse sees fulfillment details without amounts; other roles cannot see customer orders or payment audit',()=>{
 const s=confirm(seed()),w=stockView(s,warehouse),o=stockView(s,ops);
 assert.equal(w.wholesaleOrders[0].phone,'TEST-PHONE');assert.equal(w.wholesaleOrders[0].receivedAmount,undefined);assert.equal(w.wholesaleOrders[0].lines[0].amount,undefined);
 assert.equal(w.audit.some(a=>a.action==='wholesaleConfirm'),false);assert.equal(o.wholesaleOrders.length,0);assert.ok(!JSON.stringify(o).includes('TEST-PHONE'));
 assert.equal(stockView(s,admin).wholesaleOrders[0].receivedAmount,150);
});
test('banner and order rows render actual remaining quantities and clear after full shipment',()=>{
 let s=confirm(seed()),nodes=new Map();const $=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',hidden:false});return nodes.get(id);};
 const a={state:{...s,role:'admin'},$,can:()=>true,escape:String,bind(){},bindAll(){},openWholesale(){},heading:()=>'',button:(id,label)=>label,table:(head,rows)=>JSON.stringify(rows),pill:String};
 renderWholesaleBanner(a);assert.match($('#wholesale-banner').innerHTML,/剩余 <b>10<\/b>/);
 s=run(s,'wholesaleShip',shipment(s,10),warehouse);a.state={...s,role:'admin'};renderWholesaleBanner(a);assert.equal($('#wholesale-banner').hidden,true);assert.equal($('#wholesale-banner').innerHTML,'');
 renderWholesale(a);assert.match($('#content').innerHTML,/待发货（0）/);assert.match($('#content').innerHTML,/已发完（1）/);
});

const edit=(s,quantity,overrides={})=>{const o=s.wholesaleOrders[0],x=o.shipments[0];return {orderId:o.id,shipmentId:x.id,version:x.version||0,at:x.at,warehouse:x.warehouse,reference:x.reference,note:x.note,reason:'核对出库单后更正数量',lines:quantity?[{lineId:'0',quantity}]:[],...overrides};};
test('editing a completed shipment reopens remaining stock, preserves revisions and can correct to zero',()=>{
 let s=confirm(seed());s=run(s,'wholesaleShip',shipment(s,10));
 const original=structuredClone(s.wholesaleOrders[0].shipments[0]),d=edit(s,8),c=command(s,'wholesaleShipmentUpdate',d);
 s=transact(s,c,warehouse,{now}).state;
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).remaining,2);
 assert.equal(pendingWholesale(s).length,1);assert.equal(inventoryEstimate(s,['s'],now).value,12);
 const x=s.wholesaleOrders[0].shipments[0];assert.equal(x.version,1);assert.deepEqual(x.history[0].before,original);assert.equal(x.editedBy.id,warehouse.id);
 assert.equal(transact(s,c,warehouse,{now}).replayed,true);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',d),/已被修改/);
 s=run(s,'wholesaleShipmentUpdate',edit(s,0));
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).remaining,10);assert.equal(inventoryEstimate(s,['s'],now).value,20);
 assert.equal(s.wholesaleOrders[0].shipments[0].history[1].before.lines[0].quantity,8);
 s=run(s,'wholesaleShipmentUpdate',edit(s,3));
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).shipped,3);assert.equal(inventoryEstimate(s,['s'],now).value,17);
 assert.equal(s.wholesaleOrders[0].shipments[0].history.length,3);
});
test('shipment edits respect other batches, permissions and atomic validation',()=>{
 let s=confirm(seed());s=run(s,'wholesaleShip',shipment(s,4));s=run(s,'wholesaleShip',{...shipment(s,3),reference:'SECOND'});
 const before=JSON.stringify(s);
 for(const quantity of [-1,1.5,8])assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,quantity)));
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,5),ops),/权限/);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,5,{reference:'SECOND'})),/其他发货/);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,5,{reason:''})),/修改原因/);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,5,{lines:[{lineId:'0',quantity:5},{lineId:'bad',quantity:1}]})));
 assert.equal(JSON.stringify(s),before);
 s=run(s,'wholesaleShipmentUpdate',edit(s,5));
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).remaining,2);
 assert.equal(s.wholesaleOrders[0].shipments[1].lines[0].quantity,3);
});
test('historical shipment corrections preserve later physical counts and respect changed occurrence times',()=>{
 let s=confirm(seed());s.snapshots=[{id:'initial',skuId:'s',warehouse:'主仓',at:'2026-12-01T08:00:00Z',good:20,reserved:0,hold:0}];
 s=run(s,'wholesaleShip',shipment(s,10));
 s.snapshots.push({id:'later',skuId:'s',warehouse:'主仓',at:'2026-12-01T10:30:00Z',good:50,reserved:0,hold:0});
 s.observations.push({id:'later-count',skuId:'s',date:'2026-12-01',countedAt:'2026-12-01T10:30:00Z',available:50});
 s=run(s,'wholesaleShipmentUpdate',edit(s,8));
 assert.equal(balance(s,'s','主仓',now).available,50);assert.equal(inventoryEstimate(s,['s'],now).value,50);
 assert.equal(balance(s,'s','主仓','2026-12-01T10:10:00Z').available,12);
 s=run(s,'wholesaleShipmentUpdate',edit(s,8,{at:'2026-12-01T10:45:00Z'}));
 assert.equal(balance(s,'s','主仓',now).available,42);assert.equal(inventoryEstimate(s,['s'],now).value,42);
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).remaining,2);
});
test('invalid corrected movements roll back reversals and a warehouse change only affects the right warehouses',()=>{
 let s=confirm(seed());s.snapshots=[{id:'a',skuId:'s',warehouse:'主仓',at:'2026-12-01T08:00:00Z',good:20,reserved:0,hold:0},{id:'b',skuId:'s',warehouse:'副仓',at:'2026-12-01T08:00:00Z',good:5,reserved:0,hold:0}];
 s=run(s,'wholesaleShip',shipment(s,4));
 s=run(s,'event',{skuId:'s',warehouse:'主仓',type:'sale',quantity:12,at:'2026-12-01T10:10:00Z',ref:'SALE',note:'其他出库'});
 const before=JSON.stringify(s);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,9)),/负库存/);
 assert.throws(()=>run(s,'wholesaleShipmentUpdate',edit(s,6,{warehouse:'副仓'})),/负库存/);
 assert.equal(JSON.stringify(s),before);
 s=run(s,'wholesaleShipmentUpdate',edit(s,3,{warehouse:'副仓'}));
 assert.equal(balance(s,'s','主仓',now).available,8);assert.equal(balance(s,'s','副仓',now).available,2);
 assert.equal(wholesaleSummary(s.wholesaleOrders[0],s.events).shipped,3);
});

test('packaging extra is a shipment line, never a stock movement, and can be corrected',()=>{
 let s=confirm(seed());s=run(s,'wholesaleShip',shipment(s,10));const before=s.events.length;
 s=run(s,'wholesaleExtraAdd',{orderId:s.wholesaleOrders[0].id,name:'包装盒',quantity:20,unit:'个'},warehouse);
 const extra=s.wholesaleOrders[0].lines.at(-1);assert.equal(extra.kind,'extra');assert.equal(s.events.length,before);assert.equal(pendingWholesale(s)[0].remaining,20);
 const p={...shipment(s),lines:[{lineId:extra.id,quantity:20}]};s=run(s,'wholesaleShip',p,warehouse);
 assert.equal(s.events.length,before);assert.equal(pendingWholesale(s).length,0);assert.equal(inventoryEstimate(s,['s'],now).value,10);
 s=run(s,'wholesaleShipmentUpdate',{...p,version:0,reason:'盒子实际只发18个',lines:[{lineId:extra.id,quantity:18}]},warehouse);
 assert.equal(s.events.length,before);assert.equal(pendingWholesale(s)[0].remaining,2);assert.equal(inventoryEstimate(s,['s'],now).value,10);
 assert.throws(()=>run(s,'wholesaleExtraAdd',{orderId:s.wholesaleOrders[0].id,name:'吊牌',quantity:2},ops),/权限/);
});
