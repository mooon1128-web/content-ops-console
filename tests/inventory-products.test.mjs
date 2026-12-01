import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {inventoryProducts,productInventory} from '../public/stock-ops/inventory-products.js';
import {weeklyInventory,inventoryChanges} from '../public/stock-ops/weekly-stock.js';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {productPresentation,productCatalog,setProductCatalog} from '../public/stock-ops/sales-ui.js';
import {showWeeklyDetails} from '../public/stock-ops/weekly-card-ui.js';

const products=[{id:'chef',code:'PPDL0001',name:'主题娃娃-面包大厨',category:'玩偶挂件',image:'https://example.com/shared.jpg'},
  {id:'coffee',code:'PPDL0002',name:'主题娃娃-咖啡师',category:'玩偶挂件',image:'https://example.com/shared.jpg'}];
const skus=Array.from({length:5},(_,i)=>({id:'chef'+i,code:'OLD'+i,name:'面包大厨挂件',erpSpec:i?'第'+i+'批预售':'现货'}));
const observation={id:'r',skuId:'chef0',date:'2026-11-28',available:302,updatedAt:'2026-12-01T01:55:11Z'};

test('ordering identity collapses archives while shared pictures, unknowns and different products stay distinct',()=>{
  const input=[...skus,{id:'coffee',name:'咖啡师娃娃'},{id:'unknown1',name:'未匹配'},{id:'unknown2',name:'未匹配'}];
  const before=structuredClone(input),groups=inventoryProducts(input,[observation],products);
  assert.equal(groups.length,4);assert.equal(groups[0].members.length,5);assert.equal(groups[0].sku.id,'chef0');
  const maps=weeklyInventory({observations:[observation]},'2026-11-28');
  assert.equal(productInventory(groups[0],maps.current).record.available,302);
  assert.deepEqual(inventoryChanges(groups.map(g=>g.sku),new Map([['chef0',observation]]),id=>id==='chef0'?'301':''),[{skuId:'chef0',available:301}]);
  assert.deepEqual(input,before);
});

test('latest weekly observation is retained without summing; differing archive counts remain flagged',()=>{
  const group=inventoryProducts(skus,[observation],products)[0];
  const rows=[observation,{...observation,id:'r2',skuId:'chef1',available:20,updatedAt:'2026-12-01T02:00:00Z'}];
  const result=productInventory(group,weeklyInventory({observations:rows},'2026-11-28').current);
  assert.equal(result.record.available,20);assert.equal(result.conflict,true);
  assert.deepEqual(productInventory(group,new Map()),{record:undefined,conflict:undefined});
});

test('remove and restore the catalog product atomically without losing inventory or other business data',()=>{
  const admin={id:'a',role:'admin'},now='2026-12-01T05:00:00Z';
  const s={...emptyStock(),skus:[...structuredClone(skus),{id:'coffee',name:'咖啡师娃娃'}],observations:[observation]};
  const run=(state,data,user=admin)=>transact(state,{action:'weeklyList',data,revision:state.revision,requestId:randomUUID()},user,{now,catalogProducts:products}).state;
  let after=run(s,{skuId:'chef0',productId:'chef',hidden:true});
  assert.equal(after.skus.filter(k=>k.weeklyHidden).length,5);assert.deepEqual(after.observations,s.observations);assert.deepEqual(after.events,s.events);
  after=run(after,{skuId:'chef0',productId:'chef',hidden:false});
  assert.equal(after.skus.filter(k=>k.weeklyHidden).length,0);assert.equal(after.skus[4].weeklyListHistory.length,2);
  assert.throws(()=>run(s,{skuId:'chef0',productId:'coffee',hidden:true}),/对应已变化/);
  assert.throws(()=>run(s,{skuId:'chef0',productId:'chef',hidden:true},{id:'v',stockRole:'viewer'}),/权限/);
  const single=run(s,{skuId:'chef0',hidden:true});assert.equal(single.skus.filter(k=>k.weeklyHidden).length,1);
});

test('inventory detail keeps each source observation under the ordering product',()=>{
  const oldDocument=globalThis.document,saved=productCatalog(),tables=[];
  const dialog={querySelector:()=>({}),showModal(){},addEventListener(){}};
  globalThis.document={createElement:()=>dialog,body:{append(){}}};
  try{
    setProductCatalog(products);
    const state={skus,observations:[observation,{...observation,id:'prev',skuId:'chef2',date:'2026-11-21',available:400}]};
    showWeeklyDetails({state,escape:String,num:String,textDate:String,table:(headers,rows)=>{tables.push({headers,rows});return '';}},skus[0]);
    assert.match(dialog.innerHTML,/关联的历史档案（5）/);assert.match(dialog.innerHTML,/SKU：PPDL0001/);
    assert.equal(tables[0].rows.length,5);assert.deepEqual(tables[1].rows.map(r=>r[1]),['302','400']);
  }finally{globalThis.document=oldDocument;setProductCatalog(saved);}
});

test('verified period-day SKU picture is exact and a user upload still wins',()=>{
  const k={name:'mini印章',erpSpec:'例假'};
  assert.match(productPresentation(k).image,/O1CN018JmNVC1PSlhckDo2P/);
  assert.doesNotMatch(productPresentation({name:'mini印章',erpSpec:'约会'}).image,/O1CN018JmNVC1PSlhckDo2P/);
  assert.match(productPresentation({...k,imageFile:{id:randomUUID()}}).image,/^\/api\/stock-ops\/sku-image/);
});
