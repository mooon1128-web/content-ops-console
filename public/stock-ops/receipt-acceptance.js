// Awaiting acceptance is a batch work count, not proof of warehouse arrival.
// Only explicitly received good/defective units create inventory movements.
export const AUTOMATIC_ACCEPTANCE='shipped-minus-accepted';
export function pendingAcceptance(state,order,{good=0,defect=0,excludeReceiptId}={}){
  const receipts=(state.purchaseReceipts||[]).filter(r=>r.purchaseId===order.id),ids=new Set(receipts.map(r=>r.id));
  const inspections=(state.purchaseInspections||[]).filter(r=>ids.has(r.receiptId));
  const sum=(rows,key)=>rows.reduce((n,r)=>n+(Number(r[key])||0),0);
  const other=receipts.filter(r=>r.id!==excludeReceiptId),shipped=sum(order.shipments||[],'quantity');
  // Editing initial receipt quantities retains its later inspections.
  const accepted=sum(other,'good')+sum(other,'defect')+sum(inspections,'good')+sum(inspections,'defect');
  const goodQty=Number(good),defectQty=Number(defect),valid=[goodQty,defectQty].every(n=>Number.isSafeInteger(n)&&n>=0);
  const entered=valid?goodQty+defectQty:null,total=valid?accepted+entered:null;
  const shippingKnown=Boolean(order.shipments?.length),remaining=valid&&shippingKnown&&shipped>=total?shipped-total:null;
  const receivedPending=sum(receipts,'pending')-sum(inspections,'good')-sum(inspections,'defect');
  return {shipped,accepted,good:goodQty,defect:defectQty,entered,remaining,valid,shippingKnown,receivedPending};
}
