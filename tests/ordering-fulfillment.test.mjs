import test from 'node:test';import assert from 'node:assert/strict';
import {orderingFulfillment} from '../content-ops/ordering-fulfillment.js';
const stock={wholesaleOrders:[{id:'w',sourceOrderId:'A',buyerId:'old',lines:[{id:'l',name:'杯子',quantity:2}],shipments:[]},{id:'w2',sourceOrderId:'B',lines:[],shipments:[]}],events:[]};
const call=(account,orders)=>orderingFulfillment({cookie:'fake-test-session',readStock:async()=>stock,fetcher:async()=>({ok:true,json:async()=>({account,orders})})});
test('buyer ownership comes from current ordering account, not stale stock buyerId',async()=>{
 let r=await call({id:'new',role:'partner'},[{id:'A',buyerId:'new'},{id:'B',buyerId:'other'}]);assert.deepEqual(r.orders.map(o=>o.orderId),['A']);assert.equal(r.orders[0].status,'待发货');
 r=await call({id:'old',role:'partner'},[]);assert.equal(r.orders.length,0);
 stock.events=[{id:'e',type:'offline',quantity:2,source:{kind:'wholesale',orderId:'w',lineId:'l'}}];r=await call({id:'new',role:'partner'},[{id:'A',buyerId:'new'}]);assert.equal(r.orders[0].status,'已完成');
 stock.events.push({id:'r',reverses:'e'});r=await call({id:'new',role:'partner'},[{id:'A',buyerId:'new'}]);assert.equal(r.orders[0].remaining,2);
 assert.equal(JSON.stringify(r).includes('buyerId'),false);
});
test('no anonymous fulfillment reads',async()=>{await assert.rejects(()=>orderingFulfillment({cookie:'',readStock:async()=>stock}),{status:401});});
