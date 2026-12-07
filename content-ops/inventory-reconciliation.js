import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {inventoryProducts} from '../public/stock-ops/inventory-products.js';
import {inventoryEstimate,inventoryComparison,inventoryPoint,INVENTORY_TOLERANCE} from '../public/stock-ops/inventory-estimate.js';

export const receiptRecheckActions=['purchaseReceive','purchaseReceiptUpdate','purchaseReceiptDelete','purchaseAcceptanceUpdate','purchaseAcceptanceDelete','purchaseInspect'];
export const inventoryReviewTitle='差值过大，管理员需要审核';
const facts=r=>({expected:r.expected??null,range:r.range??null,difference:r.difference??null,reviewDifference:r.reviewDifference??null,status:r.status,requiresAdminReview:Boolean(r.requiresAdminReview),baseId:r.baseId??null,baseAt:r.baseAt??null,asOf:r.asOf,totals:r.totals,pending:r.pending,complete:r.complete,tolerance:r.tolerance});
const same=isDeepStrictEqual;

// Recheck the ORIGINAL comparison interval. Never use the count under review
// (or a later count) as its own baseline; that would incorrectly erase the gap.
// Replace rows instead of mutating them: old audit results can share references.
export function reconcileInventoryCounts(state,{skuIds,catalogProducts=[],user,now,cause}){
  const groups=inventoryProducts(state.skus,state.observations,catalogProducts),selected=skuIds?new Set(skuIds):null;
  const groupBySku=new Map(groups.flatMap(g=>g.members.map(k=>[k.id,g.members.map(m=>m.id)])));
  const observations=new Map(state.observations.map(r=>[r.id,r]));
  const actor={id:user.id,name:user.name,username:user.username},report={checked:0,updated:[],issuesUpdated:[],skipped:[]};
  state.issues??=[];
  for(let i=0;i<state.observations.length;i++){
    const row=state.observations[i],old=row.reconciliation;if(!old)continue;
    const members=groupBySku.get(row.skuId)||[row.skuId];if(selected&&!members.some(id=>selected.has(id)))continue;
    report.checked++;
    if(!old.baseId){report.skipped.push({id:row.id,reason:'首次盘点没有此前基准'});continue;}
    const base=observations.get(old.baseId),asOf=row.countedAt||old.asOf;
    if(!base||base.id===row.id||!members.includes(base.skuId)||!Number.isFinite(Date.parse(asOf))||Date.parse(inventoryPoint(base))>Date.parse(asOf)){
      report.skipped.push({id:row.id,reason:'原盘点基准或截止时间需人工核对'});continue;
    }
    const estimate=inventoryEstimate({...state,observations:[base]},members,asOf),comparison=inventoryComparison(estimate,row.available);
    if(!comparison||estimate.value===null){report.skipped.push({id:row.id,reason:'无法计算原盘点差额'});continue;}
    const next={...comparison,...(old.reason!==undefined?{reason:old.reason}:{}),expected:estimate.value,range:estimate.range,baseId:base.id,baseAt:estimate.baseAt,asOf,totals:estimate.totals,pending:estimate.pending,complete:estimate.complete,tolerance:INVENTORY_TOLERANCE};
    const changed=!same(facts(old),facts(next));
    if(changed){
      next.recalculatedAt=now;next.recalculationCause=cause;
      state.observations[i]={...row,reconciliation:next,reconciliationHistory:[...(row.reconciliationHistory||[]),{at:now,actor,cause,previous:structuredClone(old)}]};
      report.updated.push({id:row.id,skuId:row.skuId,available:row.available,countedAt:asOf,before:facts(old),after:facts(next)});
    }
    const source=`库存记录 ${row.id}`,indexes=state.issues.flatMap((issue,index)=>issue.source===source&&issue.title===inventoryReviewTitle?[index]:[]);
    const review=comparison.requiresAdminReview;
    if(!changed&&indexes.length&&review)continue; // A previous administrator decision remains valid for unchanged evidence.
    if(!review&&!indexes.length)continue;
    const detail=`人工盘点 ${row.available} 件。按原盘点截止 ${asOf} 重新核对：${comparison.message}${old.reason?' 原核对说明：'+old.reason+'。':''} ${review?'差值仍超过 5 件，需管理员审核。':'差值未超过 5 件，已取消超差提醒；不代表所有出入库资料已核齐。'} 人工数量及盘点截止保持不变。`;
    if(review&&!indexes.length){
      const issue={id:randomUUID(),skuId:row.skuId,title:inventoryReviewTitle,quantity:comparison.difference??comparison.reviewDifference,status:'待核',detail,source,actor,updatedAt:now,recalculatedAt:now,recalculationCause:cause};
      state.issues.push(issue);report.issuesUpdated.push({id:issue.id,observationId:row.id,status:issue.status});
    }
    for(const index of indexes){
      const issue=state.issues[index],values={status:review?'待核':'已解决',quantity:comparison.difference??comparison.reviewDifference,detail};
      if(same({status:issue.status,quantity:issue.quantity,detail:issue.detail},values))continue;
      const {recalculationHistory=[],...previous}=issue;
      state.issues[index]={...issue,...values,updatedAt:now,recalculatedAt:now,recalculationCause:cause,resolutionType:review?null:'automatic-recalculation',recalculationHistory:[...recalculationHistory,{at:now,actor,cause,previous}]};
      report.issuesUpdated.push({id:issue.id,observationId:row.id,status:values.status});
    }
  }
  return report;
}
