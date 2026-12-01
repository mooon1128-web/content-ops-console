import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {createShipmentFiles} from '../content-ops/shipment-files.js';
import {shippingSummary} from '../public/stock-ops/purchasing-math.js';
import {shipmentStatus} from '../public/stock-ops/shipment-ui.js';
import {uploadShipmentProof} from '../public/stock-ops/shipment-proof.js';
const admin={id:'admin',role:'admin',name:'管理员'},employee=stockRole=>({id:stockRole,role:'employee',stockRole,name:stockRole});
const now='2026-12-01T02:00:00.000Z';
const cmd=(s,action,data)=>({action,data,revision:s.revision,requestId:randomUUID()});
const run=(s,action,data,user=admin)=>transact(s,cmd(s,action,data),user,{now}).state;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVmQAAAAASUVORK5CYII=','base64');

test('finance uploads proof and records partial shipment; warehouse alone receives; retries and history stay intact',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'shipment-proof-'));
  try{
    let s=run(emptyStock(),'sku',{id:'sku',code:'TEST',name:'Synthetic',warehouse:'主仓'});
    s=run(s,'purchase',{skuId:'sku',reference:'PO',quantity:100,status:'已下单',orderDate:'2026-11-20',expectedShipAt:'2026-11-27',warehouse:'主仓',note:'test'});
    const files=createShipmentFiles({dir,readState:async()=>s}),user=employee('finance'),response={writeHead(status,headers){this.status=status;this.headers=headers;},end(data){this.data=data;}};
    const request=(method,data=png)=>Object.assign(Readable.from([data]),{method});
    const upload=async()=>{let meta;await files.handle(request('POST'),response,new URL('http://local/?name=proof.png'),user,(r,status,data)=>{meta=data;});return meta;};
    const proof=await upload();assert.deepEqual(await upload(),proof);await files.validate(user,[proof]);
    const url=new URL('http://local/?id='+proof.id);
    await assert.rejects(()=>files.handle(request('GET'),response,url,user,()=>{}),e=>e.status===404);
    await assert.rejects(()=>files.validate(employee('warehouse'),[proof]),e=>e.status===400);
    await assert.rejects(()=>files.validate(user,[{...proof,bytes:1}]),e=>e.status===400);
    await assert.rejects(()=>files.validate(user,[proof,proof]),e=>e.status===400);
    await assert.rejects(()=>files.handle(request('POST',Buffer.from('<svg/>')),response,url,user,()=>{}),e=>e.status===415);
    for(const role of ['viewer','pr','content','customer_service'])for(const method of ['GET','POST'])await assert.rejects(()=>files.handle(request(method),response,url,employee(role),()=>{}),e=>e.status===403);
    const purchaseId=s.purchases[0].id,c=cmd(s,'purchaseShip',{purchaseId,reference:'S1',at:'2026-11-30',quantity:40,proofs:[proof]});
    s=transact(s,c,user,{now}).state;assert.equal(transact(s,c,user,{now}).replayed,true);
    assert.equal(s.purchases[0].shipments[0].actor.id,'finance');assert.equal(s.events.length,0);
    assert.equal(shippingSummary(s.purchases[0],[],now.slice(0,10)).outstanding,60);
    assert.equal(shippingSummary(s.purchases[0],[],now.slice(0,10)).overdueDays,4);
    await files.handle(request('GET'),response,url,employee('warehouse'),()=>{});assert.deepEqual(response.data,png);assert.match(response.headers['Cache-Control'],/no-store/);
    assert.deepEqual(await readFile(join(dir,proof.id)),png);
    assert.throws(()=>run(s,'purchaseShip',{...c.data,reference:'S2',quantity:61},user),/不能超过/);
    assert.throws(()=>run(s,'purchaseShip',{...c.data,proofs:[{...proof,mime:'text/html'}]},user),/凭证/);
    const receive={purchaseId,reference:'R1',at:'2026-12-01T01:00:00Z',good:30,defect:2,pending:8,returnDecision:'待确认',note:'test'};
    assert.throws(()=>run(s,'purchaseReceive',receive,user),/权限/);
    s=run(s,'purchaseReceive',receive,employee('warehouse'));assert.equal(s.purchaseReceipts[0].good,30);assert.equal(s.purchases[0].shipments.length,1);
    s=run(s,'purchaseShip',{purchaseId,reference:'S2',at:'2026-12-01',quantity:60,note:'工厂发货单'},employee('warehouse'));
    assert.equal(s.purchases[0].shipments.length,2);assert.deepEqual(s.purchases[0].shipments[0].proofs,[proof]);assert.equal(shippingSummary(s.purchases[0],s.purchaseReceipts,'2026-12-02').overdueDays,0);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('list distinguishes unshipped, partial shipments, in transit and arrival inspection',()=>{
  const order={status:'已下单',quantity:100};
  assert.equal(shipmentStatus(order,0,0,0),'待发货');assert.equal(shipmentStatus(order,0,40,0),'部分发货');assert.equal(shipmentStatus(order,0,100,0),'已发货待到货');assert.equal(shipmentStatus(order,40,100,0),'部分到货');assert.equal(shipmentStatus(order,100,100,20),'待验收');assert.equal(shipmentStatus(order,100,100,0),'已收齐');
});
test('proof upload uses authenticated endpoint and surfaces upload failures without submitting a shipment',async()=>{
  const xhr={upload:{},open(method,url){this.url=url;},setRequestHeader(){},send(){this.status=200;this.responseText='{"id":"saved"}';this.onload();}};
  assert.deepEqual(await uploadShipmentProof({name:'发货.png',type:'image/png'},()=>{},{xhrFactory:()=>xhr}),{id:'saved'});assert.match(xhr.url,/shipment-proof\?name=/);
  xhr.send=function(){this.status=403;this.responseText='{"error":"没有权限"}';this.onload();};
  await assert.rejects(()=>uploadShipmentProof({name:'proof.png'},()=>{},{xhrFactory:()=>xhr}),/没有权限/);
});
