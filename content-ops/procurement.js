import {correctPurchaseReceipt} from './purchase-receipt-edit.js';
import {correctPurchaseAcceptance} from './purchase-acceptance-edit.js';
import {AUTOMATIC_ACCEPTANCE} from '../public/stock-ops/receipt-acceptance.js';
import {purchaseSummary,forecastSupply} from '../public/stock-ops/purchasing-math.js';
import {nextPurchaseReference} from '../public/stock-ops/purchase-reference.js';
import {balanceCents,paymentDueDate,purchaseBalanceAccount,purchaseBalanceOwners} from '../public/stock-ops/purchase-balances.js';
import {reconciliation,reconciliationKey,latestHandoff} from '../public/stock-ops/purchase-reconciliation.js';
import {productPresentation} from '../public/stock-ops/sales-ui.js';

export function applyProcurement(s,action,p,user,now,h,context={}){
  const {fail,required,number,date,instant,stamp,skuExists,appendEvent}=h;
  const chinaDay=v=>new Date(Date.parse(v)+8*3600000).toISOString().slice(0,10);
  function factoryName(value){
    if(typeof value!=='string'||!value.trim())throw fail(400,'请填写工厂名称');
    if(value.trim().length>80)throw fail(400,'工厂名称最多 80 个字符');
    return value.trim();
  }
  s.purchases??=[];s.purchaseReceipts??=[];s.purchaseInspections??=[];s.purchaseReturns??=[];s.forecasts??=[];
  if(action==='purchaseHandoffRead'){
    const report=s.purchaseHandoffs?.find(r=>r.id===p.reportId),recipient=report?.recipients.find(r=>r.id===user.id);
    if(!recipient)throw fail(403,'只能标记发给自己的对账资料');
    recipient.readAt??=now;return {reportId:report.id,readAt:recipient.readAt};
  }
  function savePrivate(purchaseId,details){
    if(user.role!=='admin')throw fail(403,'合同与尾款仅管理员可登记');
    const balanceDue=number(details.balanceDue,'尾款金额',{optional:true,decimal:true});
    if(balanceDue!==null&&Math.abs(balanceDue*100-Math.round(balanceDue*100))>0.00001)throw fail(400,'尾款金额最多保留两位小数');
    const contracts=details.contracts||[];
    if(!Array.isArray(contracts)||contracts.length>20)throw fail(400,'每批次最多20张合同图片');
    const files=contracts.map(f=>{if(!/^[a-f0-9-]{36}$/.test(f.id||'')||!['image/png','image/jpeg','image/webp'].includes(f.mime)||!Number.isSafeInteger(f.bytes)||f.bytes<=0||f.bytes>10*1024*1024)throw fail(400,'合同图片资料无效');return {id:f.id,name:required(f.name,'合同图片名称',200),mime:f.mime,bytes:f.bytes};});
    s.purchasePrivate??={};const previous=s.purchasePrivate[purchaseId];
    const account=purchaseBalanceAccount(s.purchases,s.purchasePrivate,purchaseId);
    if(account.ownerId!==purchaseId&&balanceDue!==null&&balanceDue!==0)throw fail(409,'该商品已关联整单尾款，请在整单尾款中修改金额，不要重复填写');
    if(previous?.settlement?.status==='已结清'&&balanceDue!==previous.balanceDue)throw fail(409,'该尾款已结清，请先恢复未结清再修改金额');
    const all=[...(previous?.contracts||[])];for(const f of files)if(!all.some(x=>x.id===f.id))all.push(f);
    if(all.length>20)throw fail(400,'每批次最多20张合同图片');
    s.purchasePrivate[purchaseId]={...previous,...stamp(previous||{},user,now),balanceDue,contracts:all,history:[...(previous?.history||[]),...(previous?[{at:previous.updatedAt,balanceDue:previous.balanceDue,contracts:previous.contracts}]:[])]};
  }
  if(action==='forecast'){
    skuExists(s,p.skuId);let result;try{result=forecastSupply(p.inputs)}catch(e){throw fail(400,e.message);}
    const record={...stamp({},user,now),skuId:p.skuId,inputs:structuredClone(p.inputs),result,basis:required(p.basis,'日均与库存假设依据',3000),status:'参考建议，未下单',salesSnapshot:s.monthly.filter(r=>r.skuId===p.skuId)};
    s.forecasts.push(record);return record;
  }
  if(action==='purchase'){
    const orderDate=date(p.orderDate);
    // Older forms supply a manual reference only. Keep their duplicate guard.
    const factory=p.factory===undefined?null:factoryName(p.factory);
    const ref=factory?nextPurchaseReference(s.purchases,factory,orderDate):required(p.reference,'补货批次号');
    if(s.purchases.some(r=>r.reference===ref&&r.skuId===p.skuId))throw fail(409,'此批次的该SKU已经登记');
    const quantity=number(p.quantity,'下单数量');if(!quantity)throw fail(400,'下单数量须大于0');
    if(!['计划','已下单'].includes(p.status))throw fail(400,'请选择计划或已下单');
    // Accept a legacy arrival-only form without silently changing its meaning.
    const expectedShipAt=p.expectedShipAt?date(p.expectedShipAt):null,expectedAt=p.expectedAt?date(p.expectedAt):null;
    if(!expectedShipAt&&!expectedAt)throw fail(400,'请填写预计出货时间');
    const row={...stamp({},user,now),reference:ref,...(factory?{factory}:{}),skuId:skuExists(s,p.skuId),quantity,status:p.status,orderDate,expectedShipAt,expectedAt,warehouse:required(p.warehouse,'仓库'),note:required(p.note,'工厂确认或计划说明',2000)};
    if(expectedShipAt&&expectedShipAt<row.orderDate)throw fail(400,'预计出货时间不能早于下单日');
    if(expectedAt&&expectedAt<(expectedShipAt||row.orderDate))throw fail(400,'预计到货日不能早于出货或下单日');
    if(row.status==='已下单'&&row.orderDate>chinaDay(now))throw fail(400,'未来计划不能标为已下单');
    s.purchases.push(row);if(p.privateDetails!==undefined)savePrivate(row.id,p.privateDetails);return row;
  }
  const order=s.purchases.find(r=>r.id===p.purchaseId);if(!order)throw fail(404,'补货批次不存在');
  if(action==='purchaseBalanceGroup'){
    if(user.role!=='admin')throw fail(403,'整单尾款仅管理员可维护');
    const ids=p.purchaseIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>200||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length||!ids.includes(order.id))throw fail(400,'请选择本笔尾款包含的商品，并保留原登记商品');
    const owners=purchaseBalanceOwners(s.purchasePrivate),members=ids.map(id=>s.purchases.find(o=>o.id===id));
    if(members.some(o=>!o))throw fail(400,'关联商品已不存在，请刷新后重选');
    for(const member of members){
      const ownerId=owners.get(member.id),priv=s.purchasePrivate?.[member.id];
      if(ownerId&&ownerId!==order.id)throw fail(409,'商品已关联另一笔整单尾款，不能重复关联');
      if(priv?.settlement?.status==='已结清')throw fail(409,'已结清的尾款须先恢复未结清，再调整关联商品');
      if(member.id!==order.id&&balanceCents(priv?.balanceDue)>0)throw fail(409,'所选商品已单独填写尾款，请先核对并清空重复金额，再关联同单商品');
    }
    const cents=balanceCents(p.balanceDue);if(cents===null||cents<=0)throw fail(400,'请填写大于 0 的整单尾款金额');
    const group=ids.length>1?{label:required(p.label,'采购单名称／编号',200),purchaseIds:[order.id,...ids.filter(id=>id!==order.id)],dueAt:date(p.dueAt)}:null;
    if(group&&members.some(o=>group.dueAt<o.orderDate))throw fail(400,'整单预计结款日期不能早于所选商品的下单日期');
    const previous=s.purchasePrivate?.[order.id]?.balanceGroup||null;
    savePrivate(order.id,{balanceDue:cents/100});
    const priv=s.purchasePrivate[order.id];priv.balanceGroup=group;
    priv.balanceGroupHistory??=[];priv.balanceGroupHistory.push({at:now,actor:stamp({},user,now).actor,previous,current:structuredClone(group)});
    return {kind:action,purchaseId:order.id,purchaseIds:ids};
  }
  if(['purchaseReceiptUpdate','purchaseReceiptDelete'].includes(action))return correctPurchaseReceipt(s,action,p,order,user,now,h);
  if(['purchaseAcceptanceUpdate','purchaseAcceptanceDelete'].includes(action))return correctPurchaseAcceptance(s,action,p,order,user,now,h);
  if(action==='purchaseComplete'){
    if(p.confirmed!==true)throw fail(400,'请确认该批次入库和售后已全部处理完毕');
    const report=reconciliation(s,order.id),reviewKey=reconciliationKey(s,order.id);
    if(p.reviewKey!==reviewKey)throw fail(409,'到货或售后数据已变化，请重新打开明细核对后发送');
    if(report.issues.length)throw fail(400,report.issues.join('；'));
    const discrepancyNote=String(p.discrepancyNote||'').trim().slice(0,2000);
    if((report.totals.shortfall||report.totals.over)&&!discrepancyNote)throw fail(400,'到货与下单数量不一致，请说明差额及不再到货的确认依据');
    const previous=latestHandoff(s,order.id);
    if(previous?.reviewKey===reviewKey)return {reportId:previous.id,alreadySent:true};
    const recipients=(context.users||[]).filter(u=>!u.disabled&&(u.role==='admin'||u.username==='bonnie')).map(u=>({id:u.id,username:u.username,name:u.name||u.username,readAt:null}));
    if(!recipients.some(u=>u.username==='bonnie')||!(context.users||[]).some(u=>!u.disabled&&u.role==='admin'))throw fail(409,'管理员或 bonnie 账号不可用，请管理员确认接收账号后再发送');
    const k=s.skus.find(k=>k.id===order.skuId);
    const saved={...stamp({},user,now),purchaseId:order.id,reviewKey,version:(previous?.version||0)+1,sentAt:now,recipients,previousReportId:previous?.id||null,snapshot:{...report,product:{name:productPresentation(k,context.catalogProducts).fullName,code:k.code},discrepancyNote,processedBy:stamp({},user,now).actor,processedAt:now}};
    s.purchaseHandoffs??=[];s.purchaseHandoffs.push(saved);
    return {reportId:saved.id,purchaseId:order.id,version:saved.version,recipients:recipients.map(({readAt,...u})=>u)};
  }
  if(action==='purchaseUpdate'){
    if(p.expectedUpdatedAt!==order.updatedAt)throw fail(409,'这批补货已被修改，请关闭编辑并重新打开最新记录后再修改');
    if(order.factory&&p.reference!==undefined&&p.reference!==order.reference)throw fail(400,'自动生成的补货批次号不能修改');
    const identity=order.factory
      ?{reference:order.reference,factory:factoryName(p.factory===undefined?order.factory:p.factory)}
      :{reference:required(p.reference,'补货批次号')};
    const next={...identity,skuId:skuExists(s,p.skuId),quantity:number(p.quantity,'下单数量'),status:p.status,orderDate:date(p.orderDate),expectedShipAt:p.expectedShipAt?date(p.expectedShipAt):null,expectedAt:p.expectedAt?date(p.expectedAt):null,warehouse:required(p.warehouse,'仓库'),note:required(p.note,'工厂确认或计划说明',2000)};
    if(!next.quantity)throw fail(400,'下单数量须大于0');
    if(!['计划','已下单'].includes(next.status))throw fail(400,'请选择计划或已下单');
    if(!next.expectedShipAt&&!next.expectedAt)throw fail(400,'请填写预计出货时间');
    if(next.expectedShipAt&&next.expectedShipAt<next.orderDate)throw fail(400,'预计出货时间不能早于下单日');
    if(next.expectedAt&&next.expectedAt<(next.expectedShipAt||next.orderDate))throw fail(400,'预计到货日不能早于出货或下单日');
    if(next.status==='已下单'&&next.orderDate>chinaDay(now))throw fail(400,'未来计划不能标为已下单');
    if(s.purchases.some(r=>r.id!==order.id&&r.reference===next.reference&&r.skuId===next.skuId))throw fail(409,'此批次的该SKU已经登记');
    const shipments=order.shipments||[],receipts=s.purchaseReceipts.filter(r=>r.purchaseId===order.id);
    const shipped=shipments.reduce((n,r)=>n+r.quantity,0),received=receipts.reduce((n,r)=>n+r.good+r.defect+r.pending,0);
    if(shipments.length||receipts.length){
      if(next.skuId!==order.skuId||next.warehouse!==order.warehouse||next.status!==order.status)throw fail(409,'已有出货或收货记录，不能更换商品、仓库或下单状态；原库存记录须保留');
      if(next.quantity!==order.quantity&&next.quantity<Math.max(shipped,received))throw fail(400,'修改后的下单数量不能少于已出货或已收货数量');
      if([...shipments.map(r=>r.at),...receipts.map(r=>chinaDay(r.at))].some(at=>next.orderDate>at))throw fail(400,'下单日不能晚于已登记的出货或收货日期');
    }
    const previous=Object.fromEntries(Object.keys(next).map(k=>[k,order[k]??null]));
    order.editHistory??=[];order.editHistory.push({...stamp({},user,now),previous,current:structuredClone(next)});
    Object.assign(order,next,{updatedAt:now,actor:stamp({},user,now).actor});
    return order;
  }
  if(action==='purchaseSettle'||action==='purchaseReopen'){
    if(user.role!=='admin')throw fail(403,'尾款结清情况仅管理员可维护');
    const account=purchaseBalanceAccount(s.purchases,s.purchasePrivate,order.id);
    if(account.ownerId!==order.id)throw fail(409,'该商品共用整单尾款，请到尾款情况统一登记');
    const priv=s.purchasePrivate?.[order.id];
    if(!priv)throw fail(400,'请先补充尾款金额');
    const previous=priv.settlement||null;
    if(action==='purchaseSettle'){
      if(previous?.status==='已结清')throw fail(409,'这笔尾款已标记结清');
      const amountCents=balanceCents(priv.balanceDue);if(amountCents===null)throw fail(400,'请先补充有效尾款金额');
      const settledAt=date(p.settledAt);if(settledAt>chinaDay(now)||account.orders.some(o=>settledAt<o.orderDate))throw fail(400,'实际结清日期须在下单日之后且不能晚于今天');
      const balanceGroup=account.group?{...structuredClone(account.group),items:account.orders.map(o=>({id:o.id,skuId:o.skuId,reference:o.reference,quantity:o.quantity,status:o.status,orderDate:o.orderDate,expectedShipAt:o.expectedShipAt,productName:productPresentation(s.skus.find(k=>k.id===o.skuId),context.catalogProducts).fullName}))}:null;
      priv.settlement={status:'已结清',amountCents,settledAt,expectedShipAt:order.expectedShipAt||null,dueAt:account.group?.dueAt||paymentDueDate(order.expectedShipAt),markedAt:now,actor:stamp({},user,now).actor,...(balanceGroup?{balanceGroup}:{})};
    }else{
      if(previous?.status!=='已结清')throw fail(409,'这笔尾款当前未结清');
      priv.settlement=null;
    }
    priv.settlementHistory??=[];priv.settlementHistory.push({action,at:now,actor:stamp({},user,now).actor,previous,current:priv.settlement});
    priv.updatedAt=now;priv.actor=stamp({},user,now).actor;
    return {kind:action,purchaseId:order.id};
  }
  if(action==='purchasePrivate'){savePrivate(order.id,p.privateDetails||{});return {kind:'purchasePrivate',purchaseId:order.id};}
  if(action==='purchaseSchedule'){
    const expectedShipAt=date(p.expectedShipAt),expectedAt=p.expectedAt?date(p.expectedAt):null,note=required(p.note,'出货时间确认依据',2000);
    if(expectedShipAt<order.orderDate)throw fail(400,'预计出货时间不能早于下单日');
    if(expectedAt&&expectedAt<expectedShipAt)throw fail(400,'预计到货日不能早于出货时间');
    order.scheduleHistory??=[];order.scheduleHistory.push({...stamp({},user,now),previous:{expectedShipAt:order.expectedShipAt||null,expectedAt:order.expectedAt||null},expectedShipAt,expectedAt,note});
    order.expectedShipAt=expectedShipAt;order.expectedAt=expectedAt;order.updatedAt=now;return order;
  }
  if(action==='purchaseShip'){
    if(order.status!=='已下单')throw fail(400,'请先确认该批次已经下单');
    const reference=required(p.reference,'出货单号或物流单号'),at=date(p.at),quantity=number(p.quantity,'本次出货数量');
    if(!Array.isArray(p.proofs??[])||(p.proofs||[]).length>6)throw fail(400,'每次发货最多上传6张凭证图片');
    const proofIds=new Set();
    const proofs=(p.proofs||[]).map(f=>{
      if(!/^[a-f0-9-]{36}$/.test(f?.id||'')||proofIds.has(f.id)||!['image/jpeg','image/png','image/webp'].includes(f.mime)||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>10*1024*1024)throw fail(400,'发货凭证资料无效或重复');
      proofIds.add(f.id);return {id:f.id,name:required(f.name,'凭证名称',200),mime:f.mime,bytes:f.bytes};
    });
    const note=proofs.length?String(p.note||'').trim().slice(0,2000):required(p.note,'出货依据（也可上传凭证图片）',2000);
    if(at<order.orderDate||at>chinaDay(now))throw fail(400,'实际出货时间须在下单后且已实际发生');
    order.shipments??=[];
    if(order.shipments.some(r=>r.reference===reference))throw fail(409,'这次出货已经登记');
    if(!quantity||quantity+order.shipments.reduce((n,r)=>n+r.quantity,0)>order.quantity)throw fail(400,'出货数量须大于0且累计不能超过下单数量');
    const row={...stamp({},user,now),reference,at,quantity,note,proofs};order.shipments.push(row);order.updatedAt=now;return row;
  }
  if(action==='purchaseConfirm'){
    if(order.status!=='计划')throw fail(409,'批次已经确认');if(order.orderDate>chinaDay(now))throw fail(400,'未来计划不能标为已下单');order.status='已下单';order.confirmedAt=now;order.confirmation=required(p.note,'工厂下单确认依据',2000);order.updatedAt=now;order.actor=stamp({},user,now).actor;return order;
  }
  if(action==='purchaseReceive'){
    if(order.status!=='已下单')throw fail(400,'请先确认该批次已经下单');
    if(p.acceptanceMode!==undefined&&p.acceptanceMode!==AUTOMATIC_ACCEPTANCE)throw fail(400,'验收方式无效');
    const automatic=p.acceptanceMode===AUTOMATIC_ACCEPTANCE;
    if(automatic){
      // Daily acceptance first classifies goods already physically received.
      // Only the remainder is a new receipt; keep the original receipt and its
      // inspection ledger so stock, factory reconciliation and retries agree.
      const reference=required(p.reference,'本次验收编号'),at=instant(p.at),note=required(p.note,'验收说明',2000);
      let good=number(p.good,'合格品'),defect=number(p.defect,'瑕疵品');
      if(at>now)throw fail(400,'尚未验收不能提前入库');
      if(chinaDay(at)<order.orderDate)throw fail(400,'验收日不能早于下单日');
      if(!good&&!defect)throw fail(400,'请填写本次实际验收的实收数量');
      const receipts=s.purchaseReceipts.filter(r=>r.purchaseId===order.id),ids=new Set(receipts.map(r=>r.id));
      if(s.purchaseInspections.some(r=>ids.has(r.receiptId)&&r.reference===reference))throw fail(409,'此次验收已登记');
      const pending=receipts.map(r=>({receipt:r,quantity:r.pending-s.purchaseInspections.filter(i=>i.receiptId===r.id).reduce((n,i)=>n+i.good+i.defect,0)}))
        .filter(r=>r.quantity>0).sort((a,b)=>a.receipt.at.localeCompare(b.receipt.at)||a.receipt.id.localeCompare(b.receipt.id));
      const allocations=[];
      for(const {receipt,quantity} of pending){
        if(!good&&!defect)break;
        const acceptedGood=Math.min(good,quantity),acceptedDefect=Math.min(defect,quantity-acceptedGood);
        const inspection=applyProcurement(s,'purchaseInspect',{purchaseId:order.id,receiptId:receipt.id,reference,at,good:acceptedGood,defect:acceptedDefect,note},user,now,h,context);
        if(acceptedDefect&&['需寄回','留仓处理'].includes(p.returnDecision)&&receipt.returnDecision!==p.returnDecision){
          receipt.decisionHistory??=[];
          receipt.decisionHistory.push({...stamp({},user,now),previous:receipt.returnDecision,current:p.returnDecision,inspectionId:inspection.id,note});
          applyProcurement(s,'purchaseDecision',{purchaseId:order.id,receiptId:receipt.id,returnDecision:p.returnDecision,note},user,now,h,context);
        }
        allocations.push({receiptId:receipt.id,inspectionId:inspection.id,good:acceptedGood,defect:acceptedDefect});
        good-=acceptedGood;defect-=acceptedDefect;
      }
      let receipt=null;
      if(good||defect){
        receipt=applyProcurement(s,'purchaseReceive',{...p,acceptanceMode:undefined,reference,at,note,good,defect,pending:0},user,now,h,context);
        receipt.acceptanceMode=AUTOMATIC_ACCEPTANCE;
      }
      if(!allocations.length)return receipt;
      return {kind:'purchaseAcceptance',purchaseId:order.id,reference,at,allocations,processedPending:allocations.reduce((n,r)=>n+r.good+r.defect,0),newReceiptQuantity:good+defect,receiptId:receipt?.id||null};
    }
    const ref=required(p.reference,'本次收货单号');if(s.purchaseReceipts.some(r=>r.purchaseId===order.id&&r.reference===ref))throw fail(409,'这次收货已经登记');
    const row={...stamp({},user,now),purchaseId:order.id,reference:ref,trackingNumber:String(p.trackingNumber||'').trim().slice(0,200),at:instant(p.at),good:number(p.good,'合格品'),defect:number(p.defect,'瑕疵品'),pending:automatic?0:number(p.pending,'待检品'),...(automatic?{acceptanceMode:AUTOMATIC_ACCEPTANCE}:{}),returnDecision:['需寄回','留仓处理'].includes(p.returnDecision)?p.returnDecision:'待确认',note:required(p.note,'验收说明',2000)};
    if(row.at>now)throw fail(400,'尚未到货不能提前入库');if(chinaDay(row.at)<order.orderDate)throw fail(400,'收货日不能早于下单日');if(!row.good&&!row.defect&&!row.pending)throw fail(400,'请填写实收数量');
    const current=purchaseSummary(order,s.purchaseReceipts,s.purchaseInspections,s.purchaseReturns);
    if(current.received+row.good+row.defect+row.pending>order.quantity&&!p.overReceiptReason?.trim())throw fail(400,'实收超过下单量，请填写超收原因');row.overReceiptReason=p.overReceiptReason||'';
    const base={skuId:order.skuId,warehouse:order.warehouse,at:row.at,ref:`purchase:${order.id}:${row.id}:v0:${ref}`,note:row.note,source:{kind:'purchase',purchaseId:order.id,receiptId:row.id}};
    if(row.good)appendEvent(s,{...base,type:'receipt',quantity:row.good},user,now,true);
    if(row.defect+row.pending)appendEvent(s,{...base,type:'purchase_hold',quantity:row.defect+row.pending},user,now,true);
    s.purchaseReceipts.push(row);return row;
  }
  const receipt=s.purchaseReceipts.find(r=>r.id===p.receiptId&&r.purchaseId===order.id);if(!receipt)throw fail(404,'收货记录不存在');
  const inspections=s.purchaseInspections.filter(r=>r.receiptId===receipt.id),returned=s.purchaseReturns.filter(r=>r.receiptId===receipt.id).reduce((n,r)=>n+r.quantity,0);
  if(action==='purchaseDecision'){receipt.returnDecision=['需寄回','留仓处理'].includes(p.returnDecision)?p.returnDecision:'待确认';receipt.decisionNote=required(p.note,'处理说明',2000);receipt.updatedAt=now;return receipt;}
  const ref=required(p.reference,'本次处理单号'),at=instant(p.at),note=required(p.note,'处理依据',2000);if(at<receipt.at||at>now)throw fail(400,'处理时间须在收货后且已实际发生');
  if([...inspections,...s.purchaseReturns.filter(r=>r.receiptId===receipt.id)].some(r=>r.at>at))throw fail(409,'请按该收货单的实际处理时间顺序登记，历史差异请交管理员核对');
  const source={kind:'purchase',purchaseId:order.id,receiptId:receipt.id};
  if(action==='purchaseInspect'){
    if(s.purchaseInspections.some(r=>r.receiptId===receipt.id&&r.reference===ref))throw fail(409,'此次验收已登记');
    const good=number(p.good,'本次转合格'),defect=number(p.defect,'本次转瑕疵'),pending=receipt.pending-inspections.reduce((n,r)=>n+r.good+r.defect,0);if(good+defect<=0||good+defect>pending)throw fail(400,'验收数量超过剩余待检数量');
    if(good)appendEvent(s,{skuId:order.skuId,warehouse:order.warehouse,at,type:'inspect_good',quantity:good,ref:`purchase-inspect:${receipt.id}:${ref}`,note,source},user,now,true);
    const row={...stamp({},user,now),receiptId:receipt.id,reference:ref,good,defect,at,note};s.purchaseInspections.push(row);return row;
  }
  if(action==='purchaseReturn'){
    if(receipt.returnDecision!=='需寄回')throw fail(400,'请先将瑕疵品处理方式确认成需寄回');
    if(s.purchaseReturns.some(r=>r.receiptId===receipt.id&&r.reference===ref))throw fail(409,'此次退厂已经登记');
    const quantity=number(p.quantity,'实际寄回数量'),remaining=receipt.defect+inspections.reduce((n,r)=>n+r.defect,0)-returned;if(quantity<=0||quantity>remaining)throw fail(400,'寄回数量超过尚在仓库的瑕疵品');
    appendEvent(s,{skuId:order.skuId,warehouse:order.warehouse,at,type:'factory_return',quantity,ref:`purchase-return:${receipt.id}:${ref}`,note,source},user,now,true);
    const row={...stamp({},user,now),receiptId:receipt.id,reference:ref,trackingNumber:String(p.trackingNumber||'').trim().slice(0,200),quantity,at,note};s.purchaseReturns.push(row);return row;
  }
  throw fail(400,'不支持的补货操作');
}
