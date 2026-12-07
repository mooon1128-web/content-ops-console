import {receiptRevisionKey} from '../public/stock-ops/receipt-revision.js';
import {correctPurchaseReceipt,activePurchaseReceiptEvents,validatePurchaseTimeline} from './purchase-receipt-edit.js';

export function correctPurchaseAcceptance(s,action,p,order,user,now,h){
  const {fail,required,number,instant,stamp}=h,deleting=action==='purchaseAcceptanceDelete';
  if(!['receipt','inspection'].includes(p.entryKind))throw fail(400,'请选择要更正的验收记录');
  const receipt=s.purchaseReceipts.find(r=>r.id===p.receiptId&&r.purchaseId===order.id);
  const entry=p.entryKind==='receipt'?receipt:s.purchaseInspections.find(r=>r.id===p.entryId&&r.receiptId===receipt?.id);
  if(!receipt||!entry||entry.id!==p.entryId)throw fail(404,'这条验收记录不存在或已删除，请刷新列表');
  if(p.expectedKey!==receiptRevisionKey(s,receipt.id))throw fail(409,'到货或验收、寄回记录已变化，请重新打开后核对');
  const reason=required(p.reason,deleting?'删除原因':'修改原因',2000);
  if(deleting&&p.confirmed!==true)throw fail(400,'请确认只删除这一笔验收');
  if(deleting&&!entry.good&&!entry.defect)throw fail(400,'这条记录没有已验收数量，无需删除');
  const {history=[],...before}=structuredClone(entry);
  const next=deleting?{at:entry.at,reference:entry.reference,good:0,defect:0,note:entry.note}:{
    at:instant(p.at),reference:required(p.reference,'验收编号'),good:number(p.good,'本次合格数量'),defect:number(p.defect,'本次瑕疵数量'),note:required(p.note,'验收说明',2000)};
  if(!deleting&&!next.good&&!next.defect)throw fail(400,'请填写本次验收数量；整笔误录请使用删除');
  let result;
  if(p.entryKind==='receipt'){
    // Cancel/reclassify only the initial acceptance, never the physical receipt
    // or subsequent inspections. The original received quantity stays fixed.
    const received=receipt.good+receipt.defect+receipt.pending,pending=received-next.good-next.defect;
    if(pending<0)throw fail(400,'本次验收数量不能超过这张到货单的实收数量');
    result=correctPurchaseReceipt(s,'purchaseReceiptUpdate',{...receipt,...next,pending,receiptId:receipt.id,expectedKey:p.expectedKey,reason},order,user,now,h,{reclassify:true});
  }else{
    if(next.at<receipt.at||next.at>now)throw fail(400,'实际验收时间须在收货后且已实际发生');
    const others=s.purchaseInspections.filter(r=>r.receiptId===receipt.id&&r.id!==entry.id);
    if(others.some(r=>r.reference===next.reference))throw fail(409,'这张到货单已有相同验收编号');
    const planned=deleting?others:[...others,{...entry,...next}];
    if(planned.reduce((n,r)=>n+r.good+r.defect,0)>receipt.pending)throw fail(400,'修改后的累计验收数量超过这张到货单的实收待检数量');
    const returns=s.purchaseReturns.filter(r=>r.receiptId===receipt.id);
    for(const out of returns){
      const defects=receipt.defect+planned.filter(r=>r.at<=out.at).reduce((n,r)=>n+r.defect,0);
      const returned=returns.filter(r=>r.at<=out.at).reduce((n,r)=>n+r.quantity,0);
      if(defects<returned)throw fail(400,'更正后的瑕疵数量不足以覆盖当时已寄回数量，请先核对寄回记录');
    }
    const events=activePurchaseReceiptEvents(s,order,receipt,h);
    const originals=events.filter(e=>e.type==='inspect_good'&&(e.source?.inspectionId===entry.id||entry.eventIds?.includes(e.id)||e.ref===`purchase-inspect:${receipt.id}:${entry.reference}`));
    if(originals.reduce((n,e)=>n+e.quantity,0)!==entry.good)throw fail(409,'这笔验收的库存流水与登记数量不一致，请管理员核对');
    for(const e of originals)s.events.push({...e,...stamp({},user,now),at:e.at,type:'reverse',reverses:e.id,ref:`验收更正:${e.id}`,note:reason,
      quantity:-e.quantity,delta:Object.fromEntries(Object.entries(e.delta).map(([k,v])=>[k,-v]))});
    const version=(entry.version||0)+1,added=[];
    if(!deleting&&next.good){
      const event={...stamp({},user,now),skuId:order.skuId,warehouse:order.warehouse,at:next.at,type:'inspect_good',quantity:next.good,released:0,
        ref:`purchase-inspect:${receipt.id}:${entry.id}:v${version}:${next.reference}`,note:next.note,delta:{good:next.good,reserved:0,hold:-next.good},
        source:{kind:'purchase',purchaseId:order.id,receiptId:receipt.id,inspectionId:entry.id,version}};
      s.events.push(event);added.push(event.id);
    }
    validatePurchaseTimeline(s,order,h);
    if(deleting)s.purchaseInspections=s.purchaseInspections.filter(r=>r.id!==entry.id);
    else Object.assign(entry,next,{createdAt:entry.createdAt||entry.updatedAt,version,updatedAt:now,editedBy:stamp({},user,now).actor,eventIds:added,
      history:[...history,{...stamp({},user,now),reason,before,eventIds:originals.map(e=>e.id)}]});
    result={before,current:deleting?null:structuredClone(entry)};
  }
  if(deleting){
    s.deletedPurchaseAcceptances??=[];
    s.deletedPurchaseAcceptances.push({...before,history,entryKind:p.entryKind,receiptId:receipt.id,purchaseId:order.id,
      deletedAt:now,deletedBy:stamp({},user,now).actor,deleteReason:reason});
  }
  order.updatedAt=now;
  return {action,purchaseId:order.id,receiptId:receipt.id,entryKind:p.entryKind,entryId:p.entryId,reason,before:result.before,current:result.current};
}
