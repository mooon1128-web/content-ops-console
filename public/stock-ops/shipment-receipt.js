// Apply a confirmed shipment only to the exact base revision. Version gaps,
// legacy responses and lost-response receipts use the existing full refresh.
export function applyShipmentReceipt(state,receipt){
  if(!state||!receipt?.ok||!Number.isSafeInteger(receipt.revision))return null;
  if(state.revision>=receipt.revision)return state;
  const patch=receipt.shipmentPatch;
  if(!patch||state.revision!==patch.baseRevision||receipt.revision!==patch.baseRevision+1||state.week!==patch.week)return null;
  if(patch.audit?.revision!==receipt.revision||patch.audit.action!=='purchaseShip'||!patch.shipment?.id)return null;
  const order=state.purchases?.find(row=>row.id===patch.purchaseId);
  if(!order||(order.shipments||[]).some(row=>row.id===patch.shipment.id))return null;
  return {...state,revision:receipt.revision,updatedAt:receipt.updatedAt,
    purchases:state.purchases.map(row=>row===order?{...row,shipments:[...(row.shipments||[]),patch.shipment],updatedAt:receipt.updatedAt}:row),
    purchaseReceipts:state.purchaseReceipts??[],purchaseInspections:state.purchaseInspections??[],purchaseReturns:state.purchaseReturns??[],forecasts:state.forecasts??[],
    audit:[patch.audit,...(state.audit||[])].slice(0,300)};
}
