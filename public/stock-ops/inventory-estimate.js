// Weekly observations are physical-count baselines, not sales totals. Only dated
// shipment/warehouse movements after the baseline can change an estimate.
export const INVENTORY_TOLERANCE = 5;
export const INVENTORY_REVIEW_LABEL = '【差值过大，管理员需要审核】';
export const movementLabels = {sale:'线上已发货',offline:'线下批发出库',sample:'博主寄样出库',receipt:'补货入库',return_good:'退货回仓合格',inspect_good:'待检转合格',replacement:'换货／补发',damage:'转坏品',adjust:'其他调整'};
const time = value => Date.parse(value || '');
export const inventoryCoverageTypes=Object.keys(movementLabels);
export function inventoryCoverageStatus(state,memberIds,from,asOf){
  const start=time(from),end=time(asOf);
  return inventoryCoverageTypes.map(type=>{
    const spans=(state.inventoryCoverage||[]).filter(c=>c.type===type&&c.complete===true&&c.source&&(!c.skuIds||memberIds.every(id=>c.skuIds.includes(id))))
      .map(c=>[time(c.from),time(c.through)]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>=a).sort((a,b)=>a[0]-b[0]);
    let cursor=start;for(const [a,b]of spans){if(a>cursor)break;cursor=Math.max(cursor,b);}
    return {type,from,through:cursor>start?new Date(Math.min(cursor,end)).toISOString():null,complete:cursor>=end};
  });
}
export function inventoryPoint(record) {
  if (record?.countedAt && Number.isFinite(time(record.countedAt))) return record.countedAt;
  return /^\d{4}-\d{2}-\d{2}$/.test(record?.date||'') ? record.date+'T23:59:59.999+08:00' : null;
}
const shipmentEvents=state=>(state.collections||[]).flatMap(j=>j.calculation?.shipments||[]).map(r=>({...r,type:'sale',quantity:r.quantity,delta:{good:-r.quantity},ref:r.ref||r.id}));
// Reuse immutable input indexes for a whole table/batch. Preserve source order so
// duplicate evidence and alias conflicts resolve exactly as in a single estimate.
export function createInventoryEstimator(state){
  const index=rows=>{const map=new Map();rows.forEach((row,position)=>{if(!map.has(row.skuId))map.set(row.skuId,[]);map.get(row.skuId).push({row,position});});return map;};
  const select=(map,ids)=>[...new Set(ids)].flatMap(id=>map.get(id)||[]).sort((a,b)=>a.position-b.position).map(x=>x.row);
  const observations=index(state.observations||[]),events=index([...(state.events||[]),...shipmentEvents(state)]),original=new Map((state.events||[]).map(e=>[e.id,e]));
  return (ids,asOf)=>inventoryEstimate(state,ids,asOf,{observations:select(observations,ids),events:select(events,ids),original});
}
export function inventoryEstimate(state, memberIds, asOf, prepared) {
  const ids=new Set(memberIds), end=time(asOf);
  const records=(prepared?.observations||state.observations||[]).filter(r=>ids.has(r.skuId)&&Number.isSafeInteger(r.available)&&time(inventoryPoint(r))<=end)
    .sort((a,b)=>time(inventoryPoint(b))-time(inventoryPoint(a))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  const base=records[0], totals=Object.fromEntries(Object.keys(movementLabels).map(k=>[k,0]));
  if(!base)return {value:null,base:null,asOf,totals,movements:[],pending:['尚无人工库存基准'],complete:false};
  const start=time(inventoryPoint(base)), movements=[],uncertainMovements=[],seen=new Map(),pending=[];
  if(!base.countedAt)pending.push('旧库存只有日期，暂按当天结束计算');
  if(records.some(r=>time(inventoryPoint(r))===start&&r.skuId!==base.skuId&&r.available!==base.available))pending.push('同款历史档案数量冲突');
  const original=prepared?.original||new Map((state.events||[]).map(e=>[e.id,e]));
  // A collection may provide exact shipment evidence, independently of net sales.
  for(const e of prepared?.events||[...(state.events||[]),...shipmentEvents(state)]){
    const at=time(e.at),dayOnly=e.timePrecision==='day'&&/^\d{4}-\d{2}-\d{2}$/.test(e.occurredOn||'');
    const earliest=dayOnly?time(e.occurredOn+'T00:00:00+08:00'):at;
    const latest=dayOnly?Math.min(time(e.occurredOn+'T23:59:59.999+08:00'),time(e.updatedAt)||Infinity):at;
    if(!ids.has(e.skuId)||latest<=start||earliest>end||!Number.isFinite(earliest)||!Number.isFinite(latest))continue;
    if(e.type==='reverse'&&(!original.has(e.reverses)||time(original.get(e.reverses).at)<=start)){pending.push('基准之前的流水冲正需复核，未自动重复调整库存');continue;}
    const type=e.type==='reverse'?original.get(e.reverses)?.type:e.type;
    const delta=e.delta?.good;
    if(!Number.isSafeInteger(delta)){pending.push('出入库数量尚未核实');continue;}
    if(!delta)continue; // Reservations, refunds and goods awaiting inspection are not sellable stock.
    const key=e.reverses?'reverse:'+e.reverses:JSON.stringify([e.warehouse||'主仓',type,e.ref||e.id]);
    const fingerprint=JSON.stringify([earliest,latest,delta]);
    if(seen.has(key)){if(seen.get(key)!==fingerprint)pending.push('同一出入库单据数据冲突');continue;}
    seen.set(key,fingerprint);
    const bucket=Object.hasOwn(totals,type)?type:'adjust';
    const movement={id:e.id,at:e.at,occurredOn:e.occurredOn,timePrecision:e.timePrecision,type:bucket,delta,ref:e.ref||'',note:e.note||e.source?.name||''};
    if(earliest<=start||latest>end){
      uncertainMovements.push(movement);
      pending.push(`${e.occurredOn} 的${movementLabels[bucket]} ${Math.abs(delta)} 件只有日期，与盘点或计算截止同日，先后待核`);
      continue;
    }
    totals[bucket]+=delta;movements.push(movement);
  }
  if(base.available+Object.values(totals).reduce((a,b)=>a+b,0)<0)pending.push('估算库存为负数，请复盘出入库与盘点基准');
  // Absence of a movement is not proof of zero sales. Coverage is optional and
  // must be explicitly verified for the whole interval; month totals never qualify.
  const coverage=inventoryCoverageStatus(state,memberIds,inventoryPoint(base),asOf);
  for(const c of coverage)if(!c.complete)pending.push(movementLabels[c.type]+'数据待补／核对');
  const value=base.available+Object.values(totals).reduce((a,b)=>a+b,0);
  const range=uncertainMovements.length?{min:value+uncertainMovements.reduce((n,m)=>n+Math.min(0,m.delta),0),max:value+uncertainMovements.reduce((n,m)=>n+Math.max(0,m.delta),0)}:null;
  return {value,range,uncertainMovements,base,baseAt:inventoryPoint(base),asOf,totals,coverage,movements:movements.sort((a,b)=>time(a.at)-time(b.at)),pending:[...new Set(pending)],complete:pending.length===0};
}
export function inventoryComparison(estimate,actual){
  if(actual===''||actual===null||actual===undefined||!Number.isSafeInteger(Number(actual))||Number(actual)<0)return null;
  if(estimate.value===null)return {status:'no-baseline',difference:null,withinTolerance:null,requiresAdminReview:false,message:'首次人工盘点，保存后作为计算起点'};
  if(estimate.range){
    const {min,max}=estimate.range;
    // A date-only movement gives a range, not an exact discrepancy. Flag only
    // when the count is more than five units outside every possible estimate.
    const reviewDifference=Number(actual)<min?Number(actual)-min:Number(actual)>max?Number(actual)-max:0;
    const requiresAdminReview=Math.abs(reviewDifference)>INVENTORY_TOLERANCE;
    return {status:requiresAdminReview?'review':'pending-data',difference:null,reviewDifference,withinTolerance:null,requiresAdminReview,message:`${requiresAdminReview?INVENTORY_REVIEW_LABEL+' ':''}已登记流水推算为 ${min} 至 ${max} 件；${requiresAdminReview?`人工盘点至少相差 ${Math.abs(reviewDifference)} 件，可正常保存。`:''}同日出库与盘点先后待核，暂不判定盘盈盘亏`};
  }
  const difference=Number(actual)-estimate.value,withinTolerance=Math.abs(difference)<=INVENTORY_TOLERANCE;
  if(!withinTolerance)return {status:'review',difference,withinTolerance,requiresAdminReview:true,message:`${INVENTORY_REVIEW_LABEL} 人工比估算${difference>0?'多':'少'} ${Math.abs(difference)} 件，可正常保存。${estimate.complete===false?'数据未齐，差额仅供核查，暂不判定盘盈盘亏。':''}`};
  if(estimate.complete===false)return {status:'pending-data',difference,withinTolerance:null,requiresAdminReview:false,message:`与已登记流水暂差 ${difference} 件；数据未齐，暂不判定盘盈盘亏`};
  return {status:'within-tolerance',difference,withinTolerance,requiresAdminReview:false,message:`相差 ${Math.abs(difference)} 件，保存后以人工数量为准`};
}
