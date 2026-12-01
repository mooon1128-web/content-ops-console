import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {emptyStock,transact} from '../content-ops/stock-model.js';
import {createStockStore} from '../content-ops/stock-store.js';
import {createSkuImageFiles} from '../content-ops/sku-image-files.js';
import {productPresentation,matchedProduct,sortMonthlyGroups,renderMonthly} from '../public/stock-ops/sales-ui.js';
import {uploadSkuImage,showSkuPicture} from '../public/stock-ops/sku-picture-ui.js';
import {weeklyRow,showWeeklyDetails} from '../public/stock-ops/weekly-card-ui.js';
const warehouse={id:'warehouse',username:'warehouse',role:'employee',stockRole:'warehouse',name:'仓管'},admin={id:'admin',role:'admin'};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVmQAAAAASUVORK5CYII=','base64');
const cmd=(s,action,data)=>({action,data,revision:s.revision,requestId:randomUUID()});
test('upload, commit, reload and restore image retain SKU identity and all inventory records',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sku-image-'));
  try{
    const file=join(dir,'state.json');let store=createStockStore({file}),s=emptyStock();
    s=(await store.commit(cmd(s,'sku',{id:'sku',name:'测试款',code:'TEST',warehouse:'主仓'}),admin)).state;
    s=(await store.commit(cmd(s,'weeklyStock',{date:'2026-11-28',rows:[{skuId:'sku',available:8}]}),warehouse)).state;
    const before=structuredClone(s.observations),files=createSkuImageFiles({dir:join(dir,'images'),readState:()=>store.read('workspace')});
    const req=(method,data=png)=>Object.assign(Readable.from([data]),{method}),res={writeHead(status,headers){this.status=status;this.headers=headers;},end(data){this.data=data;}};
    let meta;const upload=()=>files.handle(req('POST'),res,new URL('http://local/?name=sample.png'),warehouse,(_,status,r)=>{meta=r;});
    await upload();const first=meta;await upload();assert.deepEqual(meta,first);
    const url=new URL('http://local/?id='+meta.id);
    await assert.rejects(()=>files.handle(req('GET'),res,url,warehouse,()=>{}),e=>e.status===404);
    await assert.rejects(()=>files.validate(admin,meta),e=>e.status===400);
    await assert.rejects(()=>files.validate(warehouse,{...meta,bytes:1}),e=>e.status===400);
    await assert.rejects(()=>files.handle(req('POST',Buffer.from('<svg/>')),res,url,warehouse,()=>{}),e=>e.status===415);
    await assert.rejects(()=>files.handle(req('POST'),res,url,{id:'f',stockRole:'finance'},()=>{}),e=>e.status===403);
    const c=cmd(s,'skuPicture',{skuId:'sku',mode:'upload',imageFile:meta}),context={skuImage:await files.validate(warehouse,meta)};
    assert.throws(()=>transact(s,c,warehouse),/尚未上传/);
    s=(await store.commit(c,warehouse,context)).state;assert.equal((await store.commit(c,warehouse,context)).replayed,true);
    store=createStockStore({file});s=await store.read('workspace');
    assert.equal(s.skus[0].imageFile.id,meta.id);assert.match(productPresentation(s.skus[0],[]).image,/^\/api\/stock-ops\/sku-image\?id=/);
    await files.handle(req('GET'),res,url,{id:'viewer',stockRole:'viewer'},()=>{});assert.deepEqual(res.data,png);
    s=(await store.commit(cmd(s,'skuPicture',{skuId:'sku',mode:'reset'}),warehouse)).state;
    assert.equal(s.skus[0].imageFile,undefined);assert.equal(s.skus[0].name,'测试款');assert.deepEqual(s.observations,before);assert.equal(s.events.length,0);
    assert.equal(s.skus[0].imageHistory.at(-1).previousImage.id,meta.id);assert.equal(s.skus[0].imageHistory.length,2);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('mini stamps use confirmed exact variants and never select a different variant',()=>{
  const codes=['058','059','060','061','062','063','064','065','066','067'];
  const products=codes.map(code=>({id:code,code:'PUPU-'+code,name:'mini-'+code,image:'https://example.com/'+code+'.png'}));
  for(const [spec,code]of [['日期','058'],['运动','059'],['咖啡','060'],['购物','061'],['学习','062'],['奶茶','063'],['便便','064'],['例假','065'],['约会','066'],['发薪','067']])assert.equal(matchedProduct({name:'mini印章',erpSpec:spec},products).id,code);
  assert.equal(matchedProduct({name:'mini印章',erpSpec:'未知'},products),null);
});
test('net sorts use refunds, keep missing and pending last, support each platform and amounts without mutation',()=>{
  const row=(net,paid=999)=>({net,paid,payAmount:net*10,refundAmount:0});
  const groups=[{skuId:'a',channels:{淘宝:[row(2)],小红书:[row(20)]}},{skuId:'b',channels:{淘宝:[row(8,10)],小红书:[row(5)]}},{skuId:'zero',channels:{淘宝:[row(0)],小红书:[row(0)]}},{skuId:'missing',channels:{}},{skuId:'pending',channels:{淘宝:[{...row(100),refundPending:true}],小红书:[row(1)]}}];
  const before=structuredClone(groups),ids=(order,metric)=>sortMonthlyGroups(groups,order,metric).map(g=>g.skuId);
  assert.deepEqual(ids('combined-desc'),['a','b','zero','missing','pending']);assert.deepEqual(ids('combined-asc'),['zero','b','a','missing','pending']);
  assert.deepEqual(ids('taobao-desc'),['b','a','zero','missing','pending']);assert.deepEqual(ids('xhs-desc'),['a','b','pending','zero','missing']);assert.deepEqual(ids('combined-desc','amount'),['a','b','zero','missing','pending']);assert.deepEqual(groups,before);
});
test('failed uploads retain editor selection and never submit an image command',async()=>{
  const xhr={upload:{},open(method,url){this.url=url;},setRequestHeader(){},send(){this.status=413;this.responseText='{"error":"图片太大"}';this.onload();}};
  await assert.rejects(()=>uploadSkuImage({name:'photo.png'},()=>{},{xhrFactory:()=>xhr}),/图片太大/);assert.match(xhr.url,/sku-image\?name=/);
  const els=new Map(),$=key=>{if(!els.has(key))els.set(key,{value:'',files:[],addEventListener(){}});return els.get(key);};
  const commands=[];let handler;
  showSkuPicture({$,escape:String,select:()=>'',showEditor:(title,fields,fn)=>{assert.match(fields,/type="file"/);handler=fn;},command:(...args)=>commands.push(args)},{id:'sku',name:'name'});
  await handler({});assert.equal(commands.length,0);assert.equal($('#editor-fields [name="productId"]').required,false);
  $('#sku-picture-reset').onclick();await handler({});assert.deepEqual(commands[0],['skuPicture',{skuId:'sku',mode:'reset',productId:undefined}]);
});
test('table rows keep zero distinct from missing and put product name before series with a history action',()=>{
  const options={escape:String,editable:true,num:String,pill:String,textDate:String};
  const html=weeklyRow({id:'fish',code:'PUPU-TAIYAKI'},{available:0,date:'2026-11-28',updatedAt:'2026-12-01',actor:{name:'仓管'}},null,options);
  assert.match(html,/value="0"/);assert.ok(html.indexOf('<h3>稠鱼烧零钱包')<html.indexOf('inventory-series">收纳系列'));assert.match(html,/data-weekly-detail="fish"/);
  assert.match(weeklyRow({id:'blank',name:'name'},null,null,options),/value="" placeholder="待填"/);
});
test('monthly dropdown reorders visible rows by platform net and keeps combined column after month',()=>{
  const oldDocument=globalThis.document;globalThis.document={querySelectorAll:()=>[]};
  try{
    const elements=new Map(),$=key=>{if(!elements.has(key))elements.set(key,{});return elements.get(key);};
    const state={skus:[{id:'a',name:'商品甲'},{id:'b',name:'商品乙'}],monthly:[
      {skuId:'a',month:'2026-11',channel:'淘宝',paid:99,refund:97,net:2},
      {skuId:'a',month:'2026-11',channel:'小红书',paid:20,refund:0,net:20},
      {skuId:'b',month:'2026-11',channel:'淘宝',paid:10,refund:2,net:8},
      {skuId:'b',month:'2026-11',channel:'小红书',paid:5,refund:0,net:5}]};
    const api={state,filters:{month:'2026-11'},$,can:()=>false,num:String,button:()=>'',bind:()=>{},bindAll:()=>{},sku:id=>state.skus.find(k=>k.id===id)};
    renderMonthly(api);let html=$('#content').innerHTML;
    assert.ok(html.indexOf('>月份</th>')<html.indexOf('>合计净销量</th>'));assert.ok(html.indexOf('>合计净销量</th>')<html.indexOf('class="platform-heading"'));
    assert.ok(html.indexOf('data-sales-details="a"')<html.indexOf('data-sales-details="b"'));
    $('#sales-sort').onchange({target:{value:'taobao-desc'}});html=$('#content').innerHTML;
    assert.ok(html.indexOf('data-sales-details="b"')<html.indexOf('data-sales-details="a"'));
    $('#sales-sort').onchange({target:{value:'combined-desc'}});
  }finally{globalThis.document=oldDocument;}
});
test('inventory details show every prior entry for the selected SKU without rerendering the entry form',()=>{
  const oldDocument=globalThis.document,closeButton={};let closed,shown=false,removed=false;
  const dialog={querySelector:()=>closeButton,showModal:()=>{shown=true;},close:()=>closed(),addEventListener:(event,fn)=>{closed=fn;},remove:()=>{removed=true;}};
  globalThis.document={createElement:()=>dialog,body:{append(){}}};
  try{
    const state={observations:[{skuId:'a',date:'2026-11-28',available:8,updatedAt:'2026-12-01T02:00',actor:{name:'仓管'},source:'初录'},{skuId:'a',date:'2026-11-28',available:7,updatedAt:'2026-12-01T03:00',actor:{name:'仓管'},source:'修正'},{skuId:'a',date:'2026-11-21',available:15,source:'周六记录'},{skuId:'b',date:'2026-11-28',available:99}]};
    let rows;showWeeklyDetails({state,escape:String,num:String,textDate:String,table:(headers,r)=>{rows=r;return '历史';}},{id:'a',name:'测试款',code:'A'});
    assert.equal(shown,true);assert.deepEqual(rows.map(r=>r[1]),['7','8','15']);assert.equal(rows[0][3],'仓管');assert.match(dialog.innerHTML,/历次库存记录 3 条/);
    closeButton.onclick();assert.equal(removed,true);assert.equal(state.observations.length,4);
  }finally{globalThis.document=oldDocument;}
});
