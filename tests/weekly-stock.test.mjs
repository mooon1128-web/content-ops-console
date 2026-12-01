import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {emptyStock,transact,stockView,balance} from '../content-ops/stock-model.js';
import {inventoryWeek,weeklyInventory,inventoryChanges} from '../public/stock-ops/weekly-stock.js';
import {matchedProduct,productPresentation} from '../public/stock-ops/sales-ui.js';
const admin={id:'admin',role:'admin',name:'管理员'},warehouse={id:'warehouse',role:'employee',stockRole:'warehouse',name:'仓管'};
const now='2026-12-01T02:00:00.000Z';
const command=(s,action,data)=>({action,data,revision:s.revision,requestId:randomUUID()});
const run=(s,action,data,user=admin,time=now)=>transact(s,command(s,action,data),user,{now:time}).state;
const seed=()=>run(emptyStock(),'sku',{id:'sku',code:'TEST',name:'测试款',warehouse:'主仓'});

test('Saturday inventory retains imported date and entry time without inventing quality counts',()=>{
  let s=run(seed(),'observation',{skuId:'sku',date:'2026-11-28',available:68,source:'11月28日库存表'});
  const record=s.observations[0];
  assert.equal(weeklyInventory(s,'2026-11-28').current.get('sku').available,68);
  assert.equal(stockView(s,warehouse,new Date(now)).balances[0].reported,true);
  assert.equal(record.date,'2026-11-28');assert.equal(record.updatedAt,now);assert.equal(record.actor.id,'admin');
  assert.equal(balance(s,'sku','主仓'),null);assert.equal(s.snapshots.length,0);assert.equal(s.events.length,0);
  s=run(s,'weeklyStock',{date:'2026-11-28',rows:[{skuId:'sku',available:0}]},warehouse,'2026-12-01T02:01:00.000Z');
  const view=weeklyInventory(s,'2026-11-28');
  assert.equal(view.current.get('sku').available,0);assert.equal(view.current.get('sku').actor.id,'warehouse');
  assert.equal(view.history.length,2);assert.equal(view.history[1].available,68);
  assert.equal(weeklyInventory(s,'2026-12-05').previous.get('sku').available,0);
  assert.equal(stockView(s,warehouse,new Date('2026-12-05T00:00:00Z')).balances[0].reported,false);
});
test('weekly quantity validation is atomic, dates must be past Saturdays and finance stays read-only',()=>{
  const s=seed(),before=structuredClone(s),data={date:'2026-11-28',rows:[{skuId:'sku',available:3}]};
  for(const rows of [[{skuId:'sku',available:''}],[{skuId:'sku',available:-1}],[{skuId:'sku',available:1.2}],[...data.rows,{skuId:'missing',available:4}],[...data.rows,...data.rows]])assert.throws(()=>run(s,'weeklyStock',{...data,rows},warehouse));
  for(const date of ['2026-12-01','2026-12-05','2026-02-30'])assert.throws(()=>run(s,'weeklyStock',{...data,date},warehouse));
  assert.throws(()=>run(s,'weeklyStock',data,{id:'f',role:'employee',stockRole:'finance'}),/权限/);
  assert.deepEqual(s,before);
  const c=command(s,'weeklyStock',data),saved=transact(s,c,warehouse,{now});
  assert.equal(transact(saved.state,c,warehouse,{now}).replayed,true);
  assert.throws(()=>transact(saved.state,command(s,'weeklyStock',data),warehouse,{now}),e=>e.status===409);
});
test('blank and unchanged rows are skipped while explicit zero remains a real inventory entry',()=>{
  const skus=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}],current=new Map([['a',{available:5}]]);
  assert.deepEqual(inventoryChanges(skus,current,id=>({a:'5',b:'',c:'0'})[id]),[{skuId:'c',available:0}]);
  assert.throws(()=>inventoryChanges(skus,current,()=>''),/请填写/);
  assert.equal(inventoryWeek('2026-12-01'),'2026-11-28');assert.equal(inventoryWeek('2028-01-01'),'2028-01-01');assert.equal(inventoryWeek('2026-02-30'),'');
});
test('removing and restoring a SKU changes only the weekly list, preserving stock and purchase history',()=>{
  let s=run(seed(),'weeklyStock',{date:'2026-11-28',rows:[{skuId:'sku',available:68}]},warehouse);
  const before=structuredClone(s.observations);
  s=run(s,'weeklyList',{skuId:'sku',hidden:true},warehouse);
  assert.equal(s.skus[0].weeklyHidden,true);assert.equal(s.skus[0].status,'在售');assert.deepEqual(s.observations,before);
  assert.equal(s.skus[0].weeklyListHistory[0].actor.id,'warehouse');
  assert.throws(()=>run(s,'weeklyList',{skuId:'sku',hidden:true},warehouse),/已移除/);
  assert.throws(()=>run(s,'weeklyList',{skuId:'sku',hidden:false},{id:'f',role:'employee',stockRole:'finance'}),/权限/);
  s=run(s,'weeklyList',{skuId:'sku',hidden:false},warehouse);
  assert.equal(s.skus[0].weeklyHidden,false);assert.equal(s.skus[0].weeklyListHistory.length,2);assert.deepEqual(s.observations,before);
});
test('photo associations are exact, reversible by reassignment, and never merge SKU identities or quantities',()=>{
  const products=[{id:'student',code:'NEW-007717',name:'馒头猫主题娃娃10cm系列-小学生',image:'https://example.com/student.jpg'},{id:'frog',code:'NEW-936316',name:'手机链/迷你挂件-小青蛙',image:'https://example.com/frog.jpg'}];
  assert.equal(matchedProduct({name:'学生娃',erpSpec:'蓝色'},products).id,'student');
  assert.equal(matchedProduct({name:'迷你挂件',erpSpec:'小青蛙'},products).id,'frog');
  assert.equal(matchedProduct({name:'GIFT',erpSpec:'黑白'},products),null);
  assert.equal(matchedProduct({name:'法棍痛包',erpSpec:'牛仔粉'},products),null);
  assert.equal(matchedProduct({name:'学生娃'},[...products,{...products[0],id:'ambiguous'}]),null);
  let s=seed();const command1=command(s,'skuPicture',{skuId:'sku',productId:'student'});
  assert.throws(()=>transact(s,command1,warehouse,{now}),/已同步/);
  s=transact(s,command1,warehouse,{now,catalogProducts:products}).state;
  assert.equal(s.skus[0].imageProductId,'student');assert.equal(s.skus[0].name,'测试款');assert.equal(s.events.length,0);
  assert.equal(productPresentation(s.skus[0],products).image,products[0].image);
  s=transact(s,command(s,'skuPicture',{skuId:'sku',productId:'frog'}),warehouse,{now,catalogProducts:products}).state;
  assert.equal(s.skus[0].imageHistory[1].previous,'student');
});
