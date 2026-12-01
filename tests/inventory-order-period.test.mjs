import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {inventoryGroups,inventoryCategory} from '../public/stock-ops/inventory-order.js';
import {setProductCatalog,productCatalog,productCell} from '../public/stock-ops/sales-ui.js';
import {previousCompleteMonth} from '../public/stock-ops/collection-period.js';
import {emptyStock,transact} from '../content-ops/stock-model.js';

test('inventory follows ordering categories and positions; unmatched records stay grouped and variants remain separate',()=>{
  const products=[{id:'doll1',name:'玩偶-苹果',category:'玩偶挂件',catalogOrder:0},{id:'bag1',name:'挎包-吐司',category:'箱包',catalogOrder:1},{id:'doll2',name:'玩偶-厨师',category:'玩偶挂件',catalogOrder:2}];
  const skus=[{id:'bag',imageProductId:'bag1'},{id:'chef',imageProductId:'doll2'},{id:'unknown1',name:'未知甲',category:'杂货'},{id:'apple1',imageProductId:'doll1'},{id:'unknown2',name:'未知乙',category:'杂货'},{id:'apple2',imageProductId:'doll1'}];
  const original=structuredClone(skus),saved=productCatalog();
  try{
    setProductCatalog(products);const groups=inventoryGroups(skus);
    assert.deepEqual(groups.map(g=>g.name),['玩偶挂件','箱包','文创']);
    assert.deepEqual(groups.map(g=>g.rows.map(k=>k.id)),[['apple1','apple2','chef'],['bag'],['unknown1','unknown2']]);
    assert.deepEqual(skus,original);
    const html=productCell(skus[0]);assert.match(html,/<b>吐司<\/b>/);assert.match(html,/class="product-spec">挎包<\/span>/);
  }finally{setProductCatalog(saved);}
});

test('paper categories and stacking notes share 手帐; unmatched goods become 文创',()=>{
  for(const category of ['纸本','A6','B5','mini'])assert.equal(inventoryCategory({category}),'手帐');
  assert.equal(inventoryCategory({name:'叠叠乐'},{category:'文创'}),'手帐');
  assert.equal(inventoryCategory({category:'杂货'}),'文创');
  assert.equal(inventoryCategory({category:'包包'}),'箱包');
  const products=[{id:'paper',name:'纸本一',category:'纸本'},{id:'stationery',name:'文创一',category:'文创'},{id:'journal',name:'手帐一',category:'手帐'}];
  const groups=inventoryGroups([{id:'a',imageProductId:'paper'},{id:'b',imageProductId:'stationery'},{id:'c',imageProductId:'journal'},{id:'d',name:'叠叠乐'}],products);
  assert.deepEqual(groups.map(g=>g.name),['手帐','文创']);
  assert.deepEqual(groups[0].rows.map(k=>k.id),['a','c','d']);
});

test('complete month defaults cross year and leap-month boundaries',()=>{
  assert.deepEqual(previousCompleteMonth('2026-12-01'),{start:'2026-11-01',end:'2026-11-30',refundAsOf:'2026-12-01'});
  assert.deepEqual(previousCompleteMonth('2027-01-01'),{start:'2026-12-01',end:'2026-12-31',refundAsOf:'2027-01-01'});
  assert.equal(previousCompleteMonth('2028-03-01').end,'2028-02-29');
});

test('editing pending collection dates retains scope, history and sales; rejects results, permissions and invalid dates',()=>{
  const admin={id:'a',role:'admin',name:'管理员'},now='2026-12-01T05:00:00.000Z';
  const run=(s,action,data,user=admin)=>transact(s,{action,data,revision:s.revision,requestId:randomUUID()},user,{now}).state;
  let s=run(emptyStock(),'sku',{id:'sku',code:'TEST',name:'测试款'});
  s=run(s,'collection',{title:'淘宝与小红书月净销量',start:'2026-12-01',end:'2026-12-01',refundAsOf:'2026-12-01',skuIds:['sku'],channels:['淘宝','小红书']});
  const id=s.collections[0].id,original=structuredClone(s),data={jobId:id,...previousCompleteMonth('2026-12-01')};
  s=run(s,'collectionUpdate',data);
  assert.equal(s.collections.length,1);assert.equal(s.collections[0].id,id);assert.equal(s.collections[0].start,'2026-11-01');assert.equal(s.collections[0].end,'2026-11-30');
  assert.deepEqual(s.collections[0].skuIds,['sku']);assert.equal(s.collections[0].status,'待执行');assert.deepEqual(s.monthly,original.monthly);
  assert.equal(s.collections[0].history[0].previous.start,'2026-12-01');
  assert.throws(()=>run(s,'collectionUpdate',data,{id:'w',stockRole:'warehouse'}),/权限/);
  for(const bad of [{start:'2026-11-02'},{end:'2026-12-02'},{refundAsOf:'2026-11-29'},{end:'2026-11-31'}])assert.throws(()=>run(s,'collectionUpdate',{...data,...bad}));
  for(const change of [{status:'采集中'},{results:[{}]},{calculation:{}},{evidence:[{}]},{resultVersions:[{}]},{status:'已入账'}]){
    const locked=structuredClone(s);Object.assign(locked.collections[0],change);
    assert.throws(()=>run(locked,'collectionUpdate',data),/尚未开始/);
  }
});
