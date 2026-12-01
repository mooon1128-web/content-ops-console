// Payment-month collections may carry exact shipping evidence. A payment or
// refund total alone never establishes a physical stock movement or coverage.
export function shipmentFacts(orders,rules,exclusions=[]){
  const facts=new Map(),conflicts=new Set(),issues=[];
  for(const raw of orders){
    if(raw.shippedAt===undefined&&raw.shippedQuantity===undefined)continue;
    const key=JSON.stringify([raw.channel,raw.shop,raw.orderId,raw.lineId,raw.shipmentId||'order-line']);
    try{
      if(raw.lineKind!=='platform'||![raw.channel,raw.shop,raw.orderId,raw.lineId,raw.itemId,raw.platformSkuId].every(v=>typeof v==='string'&&v.trim()))throw Error('发货明细缺少原平台标识');
      if(typeof raw.shippedAt!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(raw.shippedAt)||!Number.isFinite(Date.parse(raw.shippedAt)))throw Error('发货须有带时区的实际时间');
      if(!Number.isSafeInteger(raw.shippedQuantity)||raw.shippedQuantity<1||raw.shippedQuantity>raw.quantity)throw Error('请核实实际发货件数／套数，不能用支付数量代替');
      const paidDay=new Date(Date.parse(raw.paidAt)+8*3600000).toISOString().slice(0,10);
      if(Date.parse(raw.shippedAt)<Date.parse(raw.paidAt))throw Error('发货时间早于付款时间');
      if(exclusions.some(e=>e.channel===raw.channel&&e.shop===raw.shop&&e.itemId===raw.itemId&&(!e.platformSkuId||e.platformSkuId===raw.platformSkuId)))continue;
      const matches=rules.filter(r=>r.channel===raw.channel&&r.shop===raw.shop&&r.itemId===raw.itemId&&r.platformSkuId===raw.platformSkuId&&r.validFrom<=paidDay&&(!r.validTo||r.validTo>=paidDay));
      if(matches.length!==1)throw Error('发货商品组成尚未核实');
      const at=new Date(raw.shippedAt).toISOString();
      const rows=matches[0].components.map(c=>({id:'shipment:'+key+':'+c.skuId,ref:'shipment:'+key,skuId:c.skuId,warehouse:'主仓',at,quantity:c.units*raw.shippedQuantity,source:{kind:'platform-shipment',name:raw.channel+'实际发货',recipeId:matches[0].id}}));
      if(rows.some(r=>!Number.isSafeInteger(r.quantity)||r.quantity>1e9))throw Error('发货组成数量不正确');
      const old=facts.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(rows)){conflicts.add(key);throw Error('同一发货明细的时间、数量或组成冲突');}facts.set(key,rows);
    }catch(e){conflicts.add(key);issues.push({kind:'发货待核',key,detail:e.message});}
  }
  return {shipments:[...facts].filter(([key])=>!conflicts.has(key)).flatMap(([,rows])=>rows),shipmentIssues:issues};
}
