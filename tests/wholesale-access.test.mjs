import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {initialAccess} from '../content-ops/access.js';
import {emptyStock,transact,stockView,roles} from '../content-ops/stock-model.js';
import {wholesaleQuote} from '../content-ops/wholesale-orders.js';
import {renderWholesale,openWholesaleOrder} from '../public/stock-ops/wholesale-ui.js';
import {visibleWorkspaceTabs} from '../public/stock-ops/workspace-navigation.js';
const user=role=>({id:role,name:role,role:role==='admin'?'admin':'employee',stockRole:role});
const product={id:'p',code:'TEST',name:'测试款'};
const order={id:'REVIEW-TEST',buyerId:'buyer',buyerName:'测试客户',status:'待确认',date:'2026-12-02',totalAmount:123.45,payNowAmount:123.45,items:[{...product,unit:'件',quantity:5,discountedPrice:24.69,amount:123.45}]};
const now='2026-12-02T02:00:00.000Z';
const seed=()=>({...emptyStock(),skus:[{id:'sku',code:'TEST',name:'测试款',warehouse:'主仓'}]});
const cmd=(s,action,data)=>({revision:s.revision,requestId:randomUUID(),action,data});
const payload=q=>({orderId:q.sourceOrderId,fingerprint:q.fingerprint,receivedAmount:123.45,paidAt:'2026-12-02T01:00:00.000Z',confirmed:true,lines:[{lineId:'0',skuId:'sku'}]});
test('only administrator and finance can confirm receipts and read payment amounts or receipt audit',()=>{
 for(const role of ['admin',...roles]){
  const s=seed(),q=wholesaleQuote(order,s,[product]),actor=user(role),request=cmd(s,'wholesaleConfirm',payload(q));
  if(['admin','finance'].includes(role)){
   const next=transact(s,request,actor,{now,wholesaleOrder:q}).state;
   assert.equal(next.wholesaleOrders[0].actor.id,role);assert.equal(next.events.length,0);
   assert.equal(stockView(next,actor).wholesaleOrders[0].receivedAmount,123.45);
   assert.equal(stockView(next,actor).audit[0].action,'wholesaleConfirm');
   if(role==='finance')for(const action of ['wholesaleShip','wholesaleShipmentUpdate','wholesaleExtraAdd'])assert.throws(()=>transact(next,cmd(next,action,{}),actor,{now}),e=>e.status===403);
   for(const other of roles.filter(r=>!['finance','none'].includes(r))){
    const view=stockView(next,user(other));assert.ok(!JSON.stringify(view).includes('123.45'),other+' leaked a payment amount');
    assert.equal(view.audit.some(a=>a.action==='wholesaleConfirm'),false);
    assert.equal(view.wholesaleOrders.length,other==='warehouse'?1:0);
   }
  }else assert.throws(()=>transact(s,request,actor,{now,wholesaleOrder:q}),e=>e.status===403,role);
 }
});
function ui(state){
 const nodes=new Map(),bindings=new Map();
 const a={state,$:key=>{if(!nodes.has(key))nodes.set(key,{});return nodes.get(key);},escape:String,heading:()=>'',button:(id,label)=>`<button id="${id}">${label}</button>`,table:(headers,rows)=>rows.flat().join('|'),pill:String,
  bind:(id,fn)=>bindings.set(id,fn),bindAll:(id,fn)=>bindings.set(id,fn),render:()=>renderWholesale(a),notice:message=>a.message=message,
  request:async()=>{a.reads=(a.reads||0)+1;return {orders:[wholesaleQuote(order,seed(),[product])]};},showEditor:(title,html)=>a.editor={title,html},field:()=>'',area:()=>'',localNow:()=>now,skuLabel:String};
 return {a,bindings};
}
test('review area and direct review entry are limited to admin/finance; warehouse keeps shipment controls',async()=>{
 for(const role of ['admin','finance','warehouse','operations','customer_service','viewer']){
  const {a,bindings}=ui({...seed(),role});a.render();
  const allowed=['admin','finance'].includes(role);
  assert.equal(a.$('#content').innerHTML.includes('订货单审核'),allowed);
  await openWholesaleOrder(a,order.id);
  assert.equal(Boolean(a.reads),allowed);
  assert.equal(Boolean(a.editor),allowed);
  assert.equal(visibleWorkspaceTabs(role).some(t=>t[0]==='wholesale'),['admin','finance','warehouse'].includes(role));
 }
 const s=seed(),q=wholesaleQuote(order,s,[product]);
 const saved=transact(s,cmd(s,'wholesaleConfirm',payload(q)),user('finance'),{now,wholesaleOrder:q}).state;
 for(const role of ['finance','warehouse']){
  const {a}=ui(stockView(saved,user(role)));a.render();
  assert.equal(a.$('#content').innerHTML.includes('data-wholesale-ship='),role==='warehouse');
  await openWholesaleOrder(a,order.id);
  assert.equal(a.editor.html.includes('本次实收'),role==='finance');
  assert.equal(a.editor.html.includes('wholesale-detail-ship-all'),role==='warehouse');
  assert.equal(a.editor.html.includes('wholesale-detail-extra'),role==='warehouse');
 }
});
test('HTTP endpoints use authenticated roles, deny warehouse review, and permit finance receipt confirmation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wholesale-access-')),probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const content=join(dir,'content.json'),stock=join(dir,'stock.json'),xhs=join(dir,'xhs.json'),preload=join(dir,'mock-upstream.mjs');
 await writeFile(content,JSON.stringify({accounts:[],titles:[],posts:[],products:[],updatedAt:now,_access:await initialAccess(['admin','finance','warehouse','operations'].map(role=>({...user(role),username:role,password:'TestOnly123'})))}));
 await writeFile(stock,JSON.stringify(seed()));await writeFile(xhs,JSON.stringify({creators:[],placements:[],customCreatorTypes:[],monthlyBudgets:{}}));
 // Synthetic upstream, confined to this child process. The test never contacts a real ordering account.
 await writeFile(preload,`const data=${JSON.stringify({orders:[order],state:{},costSeeds:{}})},products=${JSON.stringify([product])};globalThis.fetch=async url=>{const path=new URL(url).pathname;if(path==='/api/login')return new Response('{}',{headers:{'Set-Cookie':'demo=test'}});if(path==='/api/bootstrap')return Response.json(data);if(path==='/data/products.js')return new Response('window.PRODUCTS='+JSON.stringify(products)+';');throw Error('Unexpected upstream URL');};`);
 const child=spawn(process.execPath,['--import',preload,'content-ops/server.js','--host','127.0.0.1','--port',String(port)],{cwd:new URL('..',import.meta.url),env:{...process.env,CONTENT_OPS_DATA:content,STOCK_OPS_DATA:stock,XHS_MEDIA_DATA:xhs,SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',WHOLESALE_ADMIN_USERNAME:'test-only',WHOLESALE_ADMIN_PASSWORD:'test-only'},stdio:'pipe'});
 const base=`http://127.0.0.1:${port}`;
 try{
  let ready=false;for(let i=0;i<80;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,30));}assert.ok(ready);
  const cookies={};for(const role of ['admin','finance','warehouse','operations']){const r=await fetch(base+'/api/content-ops/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:role,password:'TestOnly123'})});assert.equal(r.status,200);cookies[role]=r.headers.get('set-cookie').split(';')[0];}
  let q;for(const role of Object.keys(cookies)){const r=await fetch(base+'/api/stock-ops/wholesale-orders',{headers:{Cookie:cookies[role]}});assert.equal(r.status,['admin','finance'].includes(role)?200:403);if(role==='finance')q=(await r.json()).orders[0];}
  const post=(role,command)=>fetch(base+'/api/stock-ops/command',{method:'POST',headers:{Cookie:cookies[role],'Content-Type':'application/json'},body:JSON.stringify(command)});
  const request=cmd(seed(),'wholesaleConfirm',payload(q));
  assert.equal((await post('warehouse',{...request,role:'admin',stockRole:'finance'})).status,403);
  assert.equal((await post('finance',request)).status,200);
  for(const role of ['warehouse','finance']){const data=await (await fetch(base+'/api/stock-ops/state?view=workspace',{headers:{Cookie:cookies[role]}})).json();assert.equal(data.wholesaleOrders.length,1);assert.equal('receivedAmount' in data.wholesaleOrders[0],role==='finance');assert.equal(JSON.stringify(data).includes('123.45'),role==='finance');}
  assert.equal((await post('finance',cmd({revision:1},'wholesaleShip',{}))).status,403);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
