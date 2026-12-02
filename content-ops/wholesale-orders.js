import {createHash} from 'node:crypto';
import {inventoryProducts} from '../public/stock-ops/inventory-products.js';
import {wholesaleSummary} from '../public/stock-ops/wholesale-summary.js';
import {canReviewWholesale,canViewWholesale} from '../public/stock-ops/wholesale-access.js';

const clean=v=>String(v??'').trim().slice(0,300);
const money=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)>=0?Math.round(Number(v)*100)/100:null;
// Explicit order-product identity, never a photograph or a guessed colour.
export function wholesaleQuote(order,state,products=[]){
  if(!order?.id||!Array.isArray(order.items)||!order.items.length)throw Error('订货单资料不完整');
  const groups=inventoryProducts(state.skus,state.observations,products);
  const lines=order.items.map((item,index)=>{
    if(!item?.id||!Number.isSafeInteger(Number(item.quantity))||Number(item.quantity)<=0)throw Error('订货单含无效商品数量，请先在订货系统核对');
    const product=products.find(p=>String(p.id)===String(item.id));
    const group=product&&groups.find(g=>g.product?.id===product.id);
    const exact=state.skus.filter(k=>k.code&&k.code===item.code);
    const skuId=group?.sku.id||(exact.length===1?exact[0].id:null);
    return {id:String(index),productId:clean(item.id),code:clean(item.code),name:clean(item.name),unit:clean(item.unit)||'件',quantity:Number(item.quantity),skuId,unitPrice:money(item.discountedPrice),amount:money(item.amount)};
  });
  const quote={sourceOrderId:clean(order.id),buyerId:clean(order.buyerId),buyerName:clean(order.buyerCompanyName||order.buyerName||order.buyerAccountName),contact:clean(order.contact),phone:clean(order.phone),date:clean(order.date),sourceStatus:clean(order.status),totalAmount:money(order.totalAmount),payNowAmount:money(order.payNowAmount??order.totalAmount),lines};
  // SKU mappings can change separately; the fingerprint protects the actual customer order.
  const fingerprint=createHash('sha256').update(JSON.stringify({...quote,lines:lines.map(({skuId,...l})=>l)})).digest('hex');
  return {...quote,fingerprint};
}
export function applyWholesale(s,action,p,user,now,h,context){
  const {fail,required,number,instant,stamp,skuExists,appendEvent}=h;
  s.wholesaleOrders??=[];
  if(action==='wholesaleConfirm'){
    const q=context.wholesaleOrder;
    if(!q||q.sourceOrderId!==p.orderId)throw fail(400,'请从订货后台重新读取此订单');
    const existing=s.wholesaleOrders.find(o=>o.sourceOrderId===q.sourceOrderId);
    if(existing)return {orderId:existing.id,alreadyConfirmed:true};
    if(p.fingerprint!==q.fingerprint)throw fail(409,'订货单已变化，请重新打开审核页核对');
    if(p.confirmed!==true)throw fail(400,'请确认已经核实收款');
    const receivedAmount=number(p.receivedAmount,'本次实收金额',{decimal:true});
    if(receivedAmount<=0)throw fail(400,'实收金额须大于0');
    const paidAt=instant(p.paidAt);if(paidAt>now)throw fail(400,'收款时间不能晚于当前时间');
    const mappings=p.lines;if(!Array.isArray(mappings)||mappings.length!==q.lines.length||new Set(mappings.map(l=>l.lineId)).size!==q.lines.length)throw fail(400,'请核对每款商品的库存对应');
    const lines=q.lines.map(l=>{const m=mappings.find(m=>m.lineId===l.id);return {...l,skuId:skuExists(s,m?.skuId)};});
    const row={...q,...stamp({},user,now),lines,paidAt,receivedAmount,paymentNote:clean(p.note),shipments:[]};
    s.wholesaleOrders.push(row);return row;
  }
  const order=s.wholesaleOrders.find(o=>o.id===p.orderId);if(!order)throw fail(404,'已收款的批发订单不存在');
  if(action==='wholesaleExtraAdd'){
    const name=required(p.name,'备注发货项名称',200),quantity=number(p.quantity,'数量');
    if(quantity<=0)throw fail(400,'数量须大于0');
    const added=stamp({},user,now),line={id:`extra-${added.id}`,kind:'extra',skuId:null,productId:'',code:'附加项 · 不扣库存',name,unit:clean(p.unit)||'件',quantity,note:clean(p.note),...added};
    // The generated line ID is used by subsequent shipments and their history.
    line.id=`extra-${added.id}`;order.lines.push(line);order.updatedAt=now;return {orderId:order.id,line};
  }
  if(action==='wholesaleShipmentUpdate'){
    const shipment=order.shipments.find(x=>x.id===p.shipmentId);
    if(!shipment)throw fail(404,'找不到这次发货记录');
    if(p.version!==(shipment.version||0))throw fail(409,'这次发货记录已被修改，请重新打开后核对');
    const reason=required(p.reason,'修改原因',2000),reference=clean(p.reference),warehouse=required(p.warehouse,'发货仓库'),at=instant(p.at);
    if(at>now||at<order.paidAt)throw fail(400,'实际发货时间须在收款之后、当前时间之前');
    if(reference&&order.shipments.some(x=>x.id!==shipment.id&&x.reference===reference))throw fail(409,'此物流／出库单号已用于其他发货记录');
    if(!Array.isArray(p.lines)||p.lines.length>order.lines.length||new Set(p.lines.map(l=>l.lineId)).size!==p.lines.length)throw fail(400,'请核对商品，商品不能重复');
    const originals=(shipment.eventIds||[]).map(id=>s.events.find(e=>e.id===id));
    if(originals.length!==shipment.lines.filter(l=>order.lines.find(o=>o.id===l.lineId)?.kind!=='extra').length||originals.some(e=>!e||e.type!=='offline'||e.source?.orderId!==order.id||e.source?.shipmentId!==shipment.id||s.events.some(r=>r.reverses===e.id)))throw fail(409,'发货流水已变化，请刷新后核对');
    const without=wholesaleSummary({...order,shipments:order.shipments.filter(x=>x.id!==shipment.id)},s.events.filter(e=>!originals.some(o=>o.id===e.id)));
    const lines=p.lines.map(entry=>{
      const line=without.lines.find(l=>l.id===entry.lineId),quantity=number(entry.quantity,'修改后的发货数量');
      if(!line||quantity<=0||quantity>line.remaining)throw fail(400,'修改后的发货数量须大于0，且连同其他批次不能超过下单数量');
      return {lineId:line.id,quantity};
    });
    const {history:oldHistory=[],...before}=structuredClone(shipment),version=(shipment.version||0)+1;
    // Correct the original occurrence, not today's stock: later physical counts
    // remain authoritative. Original movements and every revision stay auditable.
    for(const original of originals)s.events.push({...original,...stamp({},user,now),at:original.at,type:'reverse',ref:`批发更正:${original.id}`,reverses:original.id,note:reason,quantity:-original.quantity,delta:Object.fromEntries(Object.entries(original.delta).map(([k,v])=>[k,-v]))});
    const events=lines.filter(entry=>order.lines.find(l=>l.id===entry.lineId)?.kind!=='extra').map(entry=>{
      const line=order.lines.find(l=>l.id===entry.lineId);
      return appendEvent(s,{skuId:line.skuId,type:'offline',quantity:entry.quantity,warehouse,at,ref:`wholesale:${order.sourceOrderId}:${shipment.id}:v${version}:${line.id}`,note:clean(p.note)||`批发发货更正：${reason}`,source:{kind:'wholesale',orderId:order.id,lineId:line.id,shipmentId:shipment.id,reference,version}},user,now,true,{allowBeforeSnapshot:true});
    });
    const change={...stamp({},user,now),reason,before};
    const updated={...shipment,at,warehouse,reference,note:clean(p.note),lines,eventIds:events.map(e=>e.id),version,updatedAt:now,editedBy:change.actor,history:[...oldHistory,change]};
    order.shipments[order.shipments.findIndex(x=>x.id===shipment.id)]=updated;order.updatedAt=now;
    return {orderId:order.id,shipment:updated,reason};
  }
  if(action==='wholesaleShip'){
    const shipmentId=required(p.shipmentId,'本次发货编号'),reference=clean(p.reference);
    if(order.shipments.some(x=>x.id===shipmentId||reference&&x.reference===reference))throw fail(409,'这次发货已经登记，请勿重复扣库存');
    if(!Array.isArray(p.lines)||!p.lines.length||p.lines.length>order.lines.length||new Set(p.lines.map(l=>l.lineId)).size!==p.lines.length)throw fail(400,'请选择本次发货商品，商品不能重复');
    const at=instant(p.at);if(at>now||at<order.paidAt)throw fail(400,'实际发货时间须在收款之后、当前时间之前');
    const warehouse=required(p.warehouse,'发货仓库'),summary=wholesaleSummary(order,s.events),events=[];
    for(const entry of p.lines){
      const line=summary.lines.find(l=>l.id===entry.lineId),quantity=number(entry.quantity,'本次发货数量');
      if(!line||quantity<=0||quantity>line.remaining)throw fail(400,'本次发货数量必须大于0，且不能超过剩余未发数量');
      if(line.kind==='extra')continue;
      events.push(appendEvent(s,{skuId:line.skuId,type:'offline',quantity,warehouse,at,ref:`wholesale:${order.sourceOrderId}:${shipmentId}:${line.id}`,note:clean(p.note)||`批发订单 ${order.sourceOrderId} 实际发货`,source:{kind:'wholesale',orderId:order.id,lineId:line.id,shipmentId,reference}},user,now,true));
    }
    const shipment={...stamp({},user,now),id:shipmentId,at,warehouse,reference,note:clean(p.note),lines:p.lines.map(l=>({lineId:l.lineId,quantity:Number(l.quantity)})),eventIds:events.map(e=>e.id)};
    order.shipments.push(shipment);order.updatedAt=now;return {orderId:order.id,shipment};
  }
  throw fail(400,'不支持的批发操作');
}
export function wholesaleView(orders,role){
  if(!canViewWholesale(role))return [];
  if(canReviewWholesale(role))return orders||[];
  return (orders||[]).map(({totalAmount,payNowAmount,receivedAmount,paymentNote,fingerprint,...o})=>({...o,lines:o.lines.map(({unitPrice,amount,...l})=>l)}));
}
