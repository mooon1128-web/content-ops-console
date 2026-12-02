import {wholesaleSummary} from '../public/stock-ops/wholesale-summary.js';
// Resolve ownership from the ordering service on every read, including transfers.
// Return only fulfillment data; never expose stock, prices or another buyer's order.
export async function orderingFulfillment({cookie,readStock,fetcher=fetch,upstream='https://mantou-cat-wholesale.mantou-cat-wholesale.workers.dev'}){
  if(!cookie)throw Object.assign(Error('请先登录订货系统'),{status:401});
  const response=await fetcher(new URL('/api/bootstrap',upstream),{headers:{Cookie:cookie},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Object.assign(Error(response.status===401?'请重新登录订货系统':'暂时无法核对订货账户'),{status:response.status===401?401:503});
  const data=await response.json();
  if(!data.account?.id||!Array.isArray(data.orders))throw Object.assign(Error('订货账户数据不完整'),{status:503});
  const allowed=new Set(data.orders.filter(o=>data.account.role==='admin'||o.buyerId===data.account.id).map(o=>o.id));
  const state=await readStock();
  return {ok:true,checkedAt:new Date().toISOString(),orders:(state.wholesaleOrders||[]).filter(o=>allowed.has(o.sourceOrderId)).map(o=>{
    const s=wholesaleSummary(o,state.events);
    return {orderId:o.sourceOrderId,status:s.remaining===0?'已完成':s.shipped?'部分已发货':'待发货',quantity:s.quantity,shipped:s.shipped,remaining:s.remaining,updatedAt:o.updatedAt,lines:s.lines.map(l=>({name:l.name,quantity:l.quantity,shipped:l.shipped,remaining:l.remaining,unit:l.unit,extra:l.kind==='extra'}))};
  })};
}
