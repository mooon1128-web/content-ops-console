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

// Import dated shipping evidence independently from payment-month sales reports.
// Existing monthly recipes are evidence for a physical SKU composition; importing
// a shipment does not extend those recipes' sales-accounting validity periods.
export function importPlatformShipments(state,p,user,now,{fail,required,number,instant,skuExists,stamp}){
  const from=instant(p.from),through=instant(p.through);
  if(from>=through||through>now)throw fail(400,'发货核对时段不正确');
  if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>10000)throw fail(400,'请提供1至10000条实际发货明细');
  const sources=new Map();
  for(const source of p.sources||[]){
    if(!['淘宝','小红书'].includes(source.channel)||sources.has(source.channel)||!/^[a-f0-9]{64}$/.test(source.sha256||''))throw fail(400,'平台报表来源或校验码不正确');
    sources.set(source.channel,{channel:source.channel,name:required(source.name,'报表文件名',200),sha256:source.sha256,query:required(source.query,'报表筛选范围',1000)});
  }
  const existing=new Map([...state.events,...(state.collections||[]).flatMap(j=>j.calculation?.shipments||[])].filter(e=>e.type==='sale'||e.id?.startsWith('shipment:')).map(e=>[JSON.stringify([e.skuId,e.ref||e.id]),e]));
  let inserted=0,duplicates=0;const ids=[];
  for(const raw of p.rows){
    const source=sources.get(raw.channel);if(!source)throw fail(400,'发货明细缺少原报表');
    const shop=required(raw.shop,'店铺'),orderId=required(raw.orderId,'原订单号'),lineId=required(raw.lineId,'原订单行'),itemId=required(raw.itemId,'原商品ID'),platformSkuId=required(raw.platformSkuId,'原规格ID');
    const at=instant(raw.at),quantity=number(raw.quantity,'已发货销售单位');if(!quantity||at<=from||at>through)throw fail(400,'实际发货时间或数量不在核对范围内');
    if(!Number.isSafeInteger(raw.sourceRow)||raw.sourceRow<2)throw fail(400,'缺少原表行号');
    const ruleIds=raw.mappingEvidence?.recipeIds;
    if(!Array.isArray(ruleIds)||!ruleIds.length)throw fail(400,'发货商品组成缺少核对依据');
    const rules=ruleIds.map(id=>(state.salesRecipes||[]).find(r=>r.id===id));
    const signature=components=>JSON.stringify([...components].sort((a,b)=>a.skuId.localeCompare(b.skuId)).map(c=>[c.skuId,c.units]));
    if(!Array.isArray(raw.components)||!raw.components.length||new Set(raw.components.map(c=>c.skuId)).size!==raw.components.length||rules.some(r=>!r||r.channel!==raw.channel||r.shop!==shop||r.itemId!==itemId||r.platformSkuId!==platformSkuId||signature(r.components)!==signature(raw.components)))throw fail(409,'发货组成与已核实的原平台商品不一致');
    const ref='shipment:'+JSON.stringify([raw.channel,shop,orderId,lineId,raw.shipmentId||'order-line']);
    for(const component of raw.components){
      const skuId=skuExists(state,component.skuId),units=number(component.units,'组成件数');
      const count=units*quantity;if(!units||!Number.isSafeInteger(count)||count>1e9)throw fail(400,'发货组成数量不正确');
      const key=JSON.stringify([skuId,ref]),old=existing.get(key);
      if(old){if(Date.parse(old.at)!==Date.parse(at)||(old.delta?.good??-old.quantity)!==-count)throw fail(409,'同一发货明细已有不同时间或数量，请先核对原流水');duplicates++;continue;}
      const row={...stamp({},user,now),skuId,warehouse:'主仓',at,type:'sale',quantity:count,released:0,ref,delta:{good:-count,reserved:0,hold:0},note:raw.channel+'实际发货 · '+source.name+' 第'+raw.sourceRow+'行',source:{kind:'platform-shipment',channel:raw.channel,shop,orderId,lineId,itemId,platformSkuId,shipmentId:raw.shipmentId||'order-line',report:source,sourceRow:raw.sourceRow,quantity,units,recipeIds:ruleIds,mappingBasis:required(raw.mappingEvidence.basis,'组成核对说明',2000)}};
      state.events.push(row);existing.set(key,row);ids.push(row.id);inserted++;
    }
  }
  const result={kind:'platformShipments',from,through,inserted,duplicates,ids,sources:[...sources.values()],coverageConfirmed:false};
  if(inserted)(state.shipmentImports??=[]).push({...stamp({},user,now),from,through,inserted,sources:result.sources,coverageConfirmed:false});
  return result;
}
