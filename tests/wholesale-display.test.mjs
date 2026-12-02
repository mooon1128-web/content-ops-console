import test from 'node:test';
import assert from 'node:assert/strict';
import {extrasFirst,wholesaleLineLabel} from '../public/stock-ops/wholesale-display.js';
import {renderWholesale,prepareWholesaleBoardView,openWholesaleOrder} from '../public/stock-ops/wholesale-ui.js';
import {shipmentHistory,shipAll,editWholesaleShipment} from '../public/stock-ops/wholesale-shipment-edit.js';
const escape=v=>String(v??'').replaceAll('<','&lt;');
const products=Array.from({length:8},(_,i)=>({id:'p'+i,name:'商品'+i,quantity:10}));
const extras=Array.from({length:7},(_,i)=>({id:'x'+i,name:'吊牌'+i,kind:'extra',quantity:2}));
const order={id:'o',sourceOrderId:'DEMO',buyerName:'测试',paidAt:'2026-12-01T00:00:00Z',lines:[...products,...extras],shipments:[]};
function fixture(){
 const nodes=new Map(),bindings=new Map(),a={state:{role:'warehouse',wholesaleOrders:[structuredClone(order)],events:[]},$:k=>{if(!nodes.has(k))nodes.set(k,{setCustomValidity(){}});return nodes.get(k);},escape,table:(head,rows)=>rows.map(r=>r.join('|')).join('\n'),heading:()=>'',button:(id,label)=>label,pill:String,bind:(id,fn)=>bindings.set(id,fn),bindAll:(id,fn)=>bindings.set(id,fn),showEditor:(title,html)=>{a.html=html;},field:()=>'',area:()=>'',localNow:()=>'',command(){},notice(){}};
 return {a,bindings};
}
test('extra ordering is stable and never changes stored lines or quantities',()=>{
 const before=structuredClone(order.lines),sorted=extrasFirst(order.lines);
 assert.deepEqual(sorted.map(l=>l.id),[...extras,...products].map(l=>l.id));assert.deepEqual(order.lines,before);
 assert.match(wholesaleLineLabel({kind:'extra',name:'<tag>'},escape),/wholesale-extra-badge/);assert.match(wholesaleLineLabel({kind:'extra',name:'<tag>'},escape),/&lt;tag>/);
});
test('all extras stay before products and outside the collapsed remainder in the order list',()=>{
 const {a}=fixture();prepareWholesaleBoardView();renderWholesale(a);const html=a.$('#content').innerHTML;
 assert.ok(html.indexOf('吊牌6')<html.indexOf('商品0'));assert.ok(html.indexOf('吊牌6')<html.indexOf('展开详情'));
 assert.equal((html.match(/wholesale-extra-badge/g)||[]).length,7);
});
test('shipment entry, ship-all, detail, history and correction keep extras first and red',async()=>{
 const {a,bindings}=fixture(),o=a.state.wholesaleOrders[0];renderWholesale(a);
 bindings.get('[data-wholesale-ship]')({dataset:{wholesaleShip:'o'}});
 assert.ok(a.html.indexOf('吊牌0')<a.html.indexOf('商品0'));assert.match(a.html,/wholesale-extra-badge/);
 shipAll(a,o);assert.ok(a.html.indexOf('吊牌0')<a.html.indexOf('商品0'));
 o.shipments=[{id:'ship',at:'2026-12-01T01:00:00Z',lines:[{lineId:'p0',quantity:1},{lineId:'x0',quantity:1}]}];
 const history=shipmentHistory(a,o);assert.ok(history.indexOf('吊牌0')<history.indexOf('商品0'));assert.match(history,/wholesale-extra-badge/);
 editWholesaleShipment(a,o,o.shipments[0]);assert.ok(a.html.indexOf('吊牌0')<a.html.indexOf('商品0'));assert.match(a.html,/wholesale-extra-badge/);
 await openWholesaleOrder(a,'DEMO');const details=a.html.slice(a.html.indexOf('查看订单商品明细'));assert.ok(details.indexOf('吊牌0')<details.indexOf('商品0'));
});
