import test from 'node:test';
import assert from 'node:assert/strict';
import {monthlyReadModel,productTrend} from '../public/stock-ops/sales-ui.js';
import {createStockArchives,workspaceView} from '../content-ops/stock-archives.js';

function fixture(){
  const row={skuId:'A',month:'2026-11',channel:'淘宝',paid:10,refund:2,net:8,through:'2026-11-30',refundAsOf:'2026-12-01',calculationBasis:'components-v1'};
  const zero={...row,skuId:'B',paid:0,refund:0,net:0};
  const acceptedAt='2026-12-01T11:00:00Z';
  return {monthly:[row,zero].map(r=>({...r,collectionId:'j',updatedAt:acceptedAt})),collections:[{
    id:'j',status:'已入账',acceptedAt,results:[row,zero],previousMonthly:[{...row,paid:5,refund:1,net:4}],
    calculation:{computedAt:'2026-12-01T10:00:00Z',complete:true,coverage:[{channel:'淘宝',start:'2026-11-01',end:'2026-11-30'}],contributions:[row],exclusions:[{name:'包装'}]}
  }]};
}
test('accepted sales remain verified after later acceptance timestamp, including confirmed zeros and original history',()=>{
  const s=fixture(),before=JSON.stringify(s),rows=monthlyReadModel(s);
  assert.equal(rows.length,2);assert.ok(rows.every(r=>r.collected&&!r.partial));
  assert.equal(rows[0].net,8);assert.equal(rows[0].originalRows[0].net,4);
  assert.deepEqual(rows[0].exclusions,[{name:'包装'}]);assert.equal(rows[1].net,0);
  assert.equal(productTrend(s,'A','2026-11').at(-1).taobao.review,false);
  assert.equal(JSON.stringify(s),before);
});
test('manual changes and incomplete or unaccepted jobs never inherit accepted verification',()=>{
  for(const modify of [s=>s.monthly[0].updatedAt='2026-12-01T12:00:00Z',s=>s.monthly[0].paid=11,s=>s.collections[0].calculation.complete=false,s=>s.collections[0].status='待核对']){
    const s=fixture();modify(s);assert.ok(!monthlyReadModel(s).find(r=>r.skuId==='A').collected);
  }
});
test('workspace payload retains accepted zero evidence and archived previous monthly values',async()=>{
  const s=fixture();s.collections[0].previousMonthly[0].note='x'.repeat(70000);
  const stored=new Map(),remote=async(path,options)=>{
    if(options?.method==='POST'){const row=JSON.parse(options.body);stored.set(row.id,row);return [];}
    const key=new URL(path,'http://local').searchParams.get('id').slice(3);return [stored.get(key)];
  };
  const archives=createStockArchives({remote,stateId:'accepted-test'}),before=JSON.stringify(s);
  const packed=await archives.pack(s);
  assert.ok(packed.collections[0].previousMonthly._stockArchiveKey);
  const compact=workspaceView(await archives.unpack(packed,'workspace'));
  assert.deepEqual(monthlyReadModel(compact),monthlyReadModel(s));
  assert.equal(JSON.stringify(s),before);
  s.collections[0].status='待核对';s.collections[0].calculation.complete=false;
  const pending=workspaceView(s);
  assert.equal(pending.collections[0].results.length,1);
  assert.equal(pending.collections[0].previousMonthly,undefined);
});
