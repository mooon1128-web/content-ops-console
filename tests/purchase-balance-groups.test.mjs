import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyStock,transact,stockView} from '../content-ops/stock-model.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {workspaceView} from '../content-ops/stock-archives.js';
import {purchaseBalanceSummary,purchaseBalanceAccount} from '../public/stock-ops/purchase-balances.js';
const now='2026-12-04T10:00:00Z',admin={id:'admin',role:'admin',name:'管理员'};
const seed=()=>({...emptyStock(),skus:['a','b','c','d'].map(id=>({id,code:id,name:'商品'+id,warehouse:'主仓'})),
 purchases:['a','b','c','d'].map(id=>({id,skuId:id,reference:'供应商',quantity:100,status:'已下单',orderDate:'2026-11-20',expectedShipAt:'2026-11-27',warehouse:'主仓'})),
 purchasePrivate:{a:{balanceDue:58608,contracts:[{id:randomUUID(),name:'合同.png',mime:'image/png',bytes:100}]},b:{balanceDue:null},c:{balanceDue:0},d:{balanceDue:37440}}});
const command=(s,action,data)=>({action,data,revision:s.revision,requestId:randomUUID()});
const data={purchaseId:'a',purchaseIds:['a','b','c'],label:'供应商整单',balanceDue:58608,dueAt:'2026-12-12'};
const run=(s,action,p,user=admin)=>transact(s,command(s,action,p),user,{now}).state;
const summary=s=>purchaseBalanceSummary(s.purchases,s.purchasePrivate,'2026-12-04');

test('one grouped balance includes all products, survives restart and settles/reopens exactly once with a frozen history',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'group-balance-'));
 try{
  const file=join(dir,'state.json'),initial=seed();await writeFile(file,JSON.stringify(initial));
  const store=createStockStore({file}),c=command(initial,'purchaseBalanceGroup',data);
  await store.commit(c,admin);assert.equal((await store.commit(c,admin)).replayed,true);
  let state=await createStockStore({file}).read(),info=summary(state),row=info.pending.find(r=>r.order.id==='a');
  assert.equal(info.pending.length,2);assert.equal(info.totalCents,9604800);
  assert.deepEqual(row.orders.map(o=>o.id),['a','b','c']);assert.equal(row.amountCents,5860800);assert.equal(row.dueAt,'2026-12-12');
  assert.deepEqual(state.purchases,initial.purchases);assert.deepEqual(state.events,initial.events);
  assert.deepEqual(state.purchasePrivate.a.contracts,initial.purchasePrivate.a.contracts);
  assert.equal(state.purchasePrivate.a.balanceGroupHistory.length,1);
  assert.equal(state.purchasePrivate.b.balanceDue,null);assert.equal(state.purchasePrivate.c.balanceDue,0);
  const settle=command(state,'purchaseSettle',{purchaseId:'a',settledAt:'2026-12-04'});
  await store.commit(settle,admin);assert.equal((await store.commit(settle,admin)).replayed,true);
  state=await store.read();info=summary(state);assert.equal(info.totalCents,3744000);assert.equal(info.settled.length,1);
  assert.deepEqual(info.settled[0].orders.map(o=>o.productName),['商品a','商品b','商品c']);
  for(const id of ['a','b','c'])assert.equal(purchaseBalanceAccount(state.purchases,state.purchasePrivate,id).priv.settlement.status,'已结清');
  assert.equal(state.purchasePrivate.a.settlementHistory.length,1);
  assert.throws(()=>run(state,'purchaseBalanceGroup',data),/先恢复/);
  state.purchases[1].quantity=150;state.purchases[1].expectedShipAt='2026-12-10';
  assert.equal(summary(state).settled[0].orders[1].quantity,100);assert.equal(summary(state).settled[0].dueAt,'2026-12-12');
  state=run(state,'purchaseReopen',{purchaseId:'a'});
  assert.equal(summary(state).totalCents,9604800);assert.equal(summary(state).pending.find(r=>r.order.id==='a').orders[1].quantity,150);
  state=run(state,'purchaseBalanceGroup',{...data,purchaseIds:['a','c']});assert.equal(purchaseBalanceAccount(state.purchases,state.purchasePrivate,'b').group,null);
  assert.equal(summary(state).totalCents,9604800);
  state=run(state,'purchaseBalanceGroup',{...data,purchaseIds:['a']});assert.equal(state.purchasePrivate.a.balanceGroup,null);assert.equal(summary(state).pending.length,2);
  assert.equal(state.purchasePrivate.a.balanceGroupHistory.length,3);assert.equal(state.purchasePrivate.a.settlementHistory.length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('explicit selection is required; overlap, duplicate money, invalid members and dates fail without mutating records',()=>{
 let s=seed();const before=structuredClone(s);
 for(const p of [
  {...data,purchaseIds:['b','c']},{...data,purchaseIds:['a','b','b']},{...data,purchaseIds:['a','missing']},
  {...data,purchaseIds:['a','d']},{...data,balanceDue:0},{...data,balanceDue:-1},{...data,balanceDue:0.001},
  {...data,dueAt:'2026-02-30'},{...data,dueAt:'2026-01-01'},{...data,label:''}
 ])assert.throws(()=>run(s,'purchaseBalanceGroup',p));
 assert.deepEqual(s,before);
 s=run(s,'purchaseBalanceGroup',data);
 assert.throws(()=>run(s,'purchaseBalanceGroup',{...data,purchaseId:'d',purchaseIds:['d','b']}),/另一笔/);
 assert.throws(()=>run(s,'purchasePrivate',{purchaseId:'b',privateDetails:{balanceDue:10}}),/不要重复填写/);
 assert.throws(()=>run(s,'purchaseSettle',{purchaseId:'b',settledAt:'2026-12-04'}),/统一登记/);
 assert.throws(()=>run(s,'purchaseReopen',{purchaseId:'b'}),/统一登记/);
 s=run(s,'purchasePrivate',{purchaseId:'b',privateDetails:{balanceDue:'',contracts:[]}});
 assert.equal(purchaseBalanceAccount(s.purchases,s.purchasePrivate,'b').ownerId,'a');
 s.purchases[1].orderDate='2026-12-03';assert.throws(()=>run(s,'purchaseSettle',{purchaseId:'a',settledAt:'2026-12-02'}),/日期/);
 const duplicate=command(s,'purchaseBalanceGroup',data);s=run(s,'purchasePrivate',{purchaseId:'a',privateDetails:{balanceDue:60000}});
 assert.throws(()=>transact(s,duplicate,admin,{now}),/版本/);
 assert.equal(summary(s).totalCents,9744000);
 const independent=seed();independent.purchasePrivate.b={balanceDue:0,settlement:{status:'已结清',amountCents:0,settledAt:'2026-12-01'}};
 assert.throws(()=>run(independent,'purchaseBalanceGroup',data),/已结清/);
});

test('group relationships and amounts are visible only to admin/finance, and only admin can change them',()=>{
 const s=run(seed(),'purchaseBalanceGroup',data);
 for(const role of ['warehouse','operations','customer_service','pr','pr_service','content','viewer','finance']){
  const user={id:role,role:'employee',stockRole:role};
  assert.throws(()=>run(s,'purchaseBalanceGroup',data,user),e=>e.status===403);
  for(const view of [stockView(s,user),workspaceView(stockView(s,user))]){
   if(role==='finance')assert.equal(view.purchasePrivate.a.balanceGroup.label,data.label);
   else assert.doesNotMatch(JSON.stringify(view),/balanceGroup|58608|供应商整单|purchasePrivate/);
  }
 }
});
