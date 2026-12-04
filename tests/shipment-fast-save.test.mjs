import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyStock,transact,stockView} from '../content-ops/stock-model.js';
import {workspaceView,createStockArchives} from '../content-ops/stock-archives.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {stockCommandReceipt} from '../content-ops/stock-command-receipt.js';
import {applyShipmentReceipt} from '../public/stock-ops/shipment-receipt.js';

const now='2026-12-04T10:23:00.000Z',admin={id:'admin',role:'admin'};
const users=[admin,...['warehouse','finance','operations'].map(stockRole=>({id:stockRole,role:'employee',stockRole}))];
const proof={id:'01234567-89ab-cdef-0123-456789abcdef',name:'发货单.png',mime:'image/png',bytes:100};
const seed=()=>({...emptyStock(),skus:[{id:'sku',code:'S',name:'演示商品',warehouse:'主仓'}],
 purchases:[{id:'p',skuId:'sku',reference:'PO',quantity:200,status:'已下单',warehouse:'主仓',orderDate:'2026-12-01',expectedShipAt:'2026-12-03'}],
 purchasePrivate:{p:{balanceDue:100,contracts:[{secret:'contract'}]}},costWorkbook:{secret:'cost'}});
const command=(revision=0)=>({action:'purchaseShip',revision,requestId:'ship-1',data:{purchaseId:'p',reference:'S1',at:'2026-12-03',quantity:20,note:'',proofs:[proof]}});
const view=(state,user)=>workspaceView(stockView(state,user,new Date(now)));

test('shipment receipt matches a full refresh for every shipping role, preserving quantities and private boundaries',()=>{
 for(const user of users){
  const s=seed(),before=structuredClone(s),c=command(),result=transact(s,c,user,{now});
  const receipt=stockCommandReceipt(c,result),patched=applyShipmentReceipt(view(s,user),receipt);
  assert.deepEqual(patched,view(result.state,user));assert.deepEqual(s,before);
  assert.equal(patched.purchases[0].shipments[0].quantity,20);
  assert.deepEqual(patched.purchases[0].shipments[0].proofs,[proof]);
  assert.deepEqual(patched.events,[]);assert.deepEqual(patched.balances,view(s,user).balances);
  assert.doesNotMatch(JSON.stringify(receipt),/purchasePrivate|balanceDue|contracts|secret|costWorkbook|requests/);
  assert.equal(applyShipmentReceipt(patched,receipt),patched);
 }
});
test('shipment receipts cannot overwrite other revisions, roll over a week, or double append on a retry',()=>{
 const s=seed(),c=command(),result=transact(s,c,admin,{now}),receipt=stockCommandReceipt(c,result),current=view(s,admin);
 assert.equal(applyShipmentReceipt({...current,revision:-1},receipt),null);
 assert.equal(applyShipmentReceipt({...current,week:'2026-12-05'},receipt),null);
 assert.equal(applyShipmentReceipt({...current,purchases:[]},receipt),null);
 const newer={...current,revision:4};assert.equal(applyShipmentReceipt(newer,receipt),newer);
 const replay=stockCommandReceipt(c,transact(result.state,c,admin,{now}));
 assert.equal(replay.shipmentPatch,undefined);assert.equal(applyShipmentReceipt(current,replay),null);
 assert.equal(applyShipmentReceipt(current,{...receipt,shipmentPatch:undefined}),null);
});
test('shipment commits never hydrate archives, retain backups, reject stale writes and recover exact shipment history after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fast-shipment-'));
 try{
  const file=join(dir,'state.json'),rows=new Map(),reads=[];let conflict=false;
  const remote=async(path,options)=>{
   if(options?.method==='POST'){const row=JSON.parse(options.body);if(!rows.has(row.id))rows.set(row.id,structuredClone(row));return [];}
   const params=new URL(path,'http://local').searchParams,id=params.get('id').slice(3);
   if(options?.method==='PATCH'){
    if(conflict||params.get('updated_at')!=='eq.'+rows.get(id).updated_at)return [];
    const patch=JSON.parse(options.body);rows.set(id,{...rows.get(id),...patch});return [{updated_at:patch.updated_at}];
   }
   reads.push(id);return rows.has(id)?[structuredClone(rows.get(id))]:[];
  };
  const s=seed();s.costWorkbook={_archiveKey:'test-cost-existing'};
  const fields=['results','calculation','monthlyBaseline','resultVersions','previousMonthly'];
  s.collections=[{id:'job',...Object.fromEntries(fields.map(k=>[k,{evidence:k.repeat(70000)}]))}];
  const packed=await createStockArchives({file,remote,stateId:'test'}).pack(s);
  rows.set('test',{id:'test',state:packed,updated_at:now});rows.set('test-cost-existing',{state:{workbook:{secret:'cost'}}});
  const store=createStockStore({file,remote,stateId:'test'}),c=command();
  const result=await store.commit(c,users[1]);
  assert.deepEqual(reads,['test']);assert.deepEqual(rows.get('test-history-0').state,packed);
  assert.deepEqual(rows.get('test').state.collections,packed.collections);
  assert.deepEqual(rows.get('test').state.costWorkbook,packed.costWorkbook);
  const replay=await store.commit(c,users[1]);assert.equal(replay.replayed,true);
  assert.equal(replay.state.purchases[0].shipments.length,1);
  assert.throws(()=>transact(result.state,{...c,requestId:'over',revision:1,data:{...c.data,reference:'S2',quantity:181}},users[1]),/不能超过/);
  assert.throws(()=>transact(result.state,{...c,requestId:'stale'},users[1]),/版本/);
  conflict=true;
  const second={...c,requestId:'ship-2',revision:1,data:{...c.data,reference:'S2',quantity:180}};
  await assert.rejects(()=>store.commit(second,users[1]),e=>e.status===409);
  assert.equal(rows.get('test').state.revision,1);assert.equal(JSON.parse(await readFile(file)).revision,1);
  conflict=false;await store.commit(second,users[1]);
  const restored=await createStockStore({file,remote,stateId:'test'}).read();
  assert.deepEqual(restored.collections,s.collections);assert.deepEqual(restored.costWorkbook,{secret:'cost'});
  assert.equal(restored.purchases[0].shipments.reduce((n,r)=>n+r.quantity,0),200);
  assert.deepEqual(restored.purchases[0].shipments[0].proofs,[proof]);assert.equal(restored.events.length,0);
  assert.equal(rows.get('test-history-1').state.purchases[0].shipments.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
