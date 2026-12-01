import test from 'node:test';
import assert from 'node:assert/strict';
import {shipmentFacts} from '../content-ops/inventory-shipments.js';
const rule={id:'r',channel:'淘宝',shop:'店铺',itemId:'item',platformSkuId:'sku',validFrom:'2026-01-01',components:[{skuId:'a',units:2},{skuId:'b',units:1}]};
const order={...rule,lineKind:'platform',orderId:'o',lineId:'l',paidAt:'2026-11-25T10:00:00+08:00',quantity:3,shippedAt:'2026-11-29T10:00:00+08:00',shippedQuantity:2};
test('verified shipment quantities expand bundles and duplicate exports do not double stock deductions',()=>{
 const result=shipmentFacts([order,order],[rule]);assert.deepEqual(result.shipments.map(x=>x.quantity),[4,2]);assert.equal(result.shipmentIssues.length,0);
 assert.equal(result.shipments[0].at,'2026-11-29T02:00:00.000Z');assert.equal(result.shipments[0].ref,shipmentFacts([order],[rule]).shipments[0].ref);
});
test('payment alone, unknown actual shipping quantities or ambiguous recipes never become shipped stock',()=>{
 const paid={...order};delete paid.shippedAt;delete paid.shippedQuantity;
 assert.equal(shipmentFacts([paid],[rule]).shipments.length,0);
 for(const raw of [{...order,shippedQuantity:undefined},{...order,shippedQuantity:4},{...order,shippedAt:'2026-11-29'},{...order,lineKind:'erp_child'}])assert.equal(shipmentFacts([raw],[rule]).shipments.length,0);
 assert.equal(shipmentFacts([order],[rule,{...rule,id:'other'}]).shipments.length,0);
});
test('conflicting shipment facts are withheld, exclusions are exact and customer data are discarded',()=>{
 const result=shipmentFacts([order,{...order,shippedQuantity:1}],[rule]);assert.equal(result.shipments.length,0);assert.equal(result.shipmentIssues.length,1);
 assert.equal(shipmentFacts([order],[rule],[{channel:rule.channel,shop:rule.shop,itemId:rule.itemId}]).shipments.length,0);
 assert.equal(JSON.stringify(shipmentFacts([{...order,phone:'DO NOT STORE'}],[rule])).includes('DO NOT STORE'),false);
});
