import {pendingAcceptance} from './receipt-acceptance.js?v=20261207-auto-acceptance-v1';

export const pendingAcceptanceField=()=>'<label>待验收数量（自动）<input type="text" data-pending-acceptance readonly aria-readonly="true" value="自动计算"><small data-pending-acceptance-detail role="status"></small></label>';
export function bindPendingAcceptance(root,{state,order,excludeReceiptId,goodSelector='[name="good"]',defectSelector='[name="defect"]'}){
  if(!root?.querySelector)return;
  const good=root.querySelector(goodSelector),defect=root.querySelector(defectSelector),output=root.querySelector('[data-pending-acceptance]'),detail=root.querySelector('[data-pending-acceptance-detail]');
  if(!good||!defect||!output||!detail)return;
  function update(){
    const s=typeof state==='function'?state():state,o=s.purchases?.find(p=>p.id===order.id)||order;
    const r=pendingAcceptance(s,o,{good:good.value,defect:defect.value,excludeReceiptId});
    output.value=r.remaining===null?r.valid?'待补发货记录':'请核对验收数量':String(r.remaining);
    detail.textContent=`已发货 ${r.shipped} 件 − 原已验收 ${r.accepted} 件 − 本次合格及瑕疵 ${r.entered??'待填'} 件。`+(r.remaining===null&&r.valid?'发货记录缺失或少于验收数量，请补齐后核对。':'待验收包括尚未到货部分，不计入库存。')+(r.receivedPending>0?` 已实收待检 ${r.receivedPending} 件请在原收货单继续验收，避免重复登记到货。`:'');
  }
  good.addEventListener('input',update);defect.addEventListener('input',update);update();return update;
}
