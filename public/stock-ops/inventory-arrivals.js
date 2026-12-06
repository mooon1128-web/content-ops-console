// Supplier shipping is not proof of warehouse receipt. Check all aliases of the
// physical product; a later recorded receipt already explains goods in transit.
export function pendingInventoryArrivals(state,memberIds,countedAt){
  const ids=new Set(memberIds),day=new Date(Date.parse(countedAt)+8*3600000).toISOString().slice(0,10);
  return (state.purchases||[]).filter(o=>ids.has(o.skuId)&&o.status==='已下单').flatMap(o=>{
    const shipments=(o.shipments||[]).filter(r=>r.at<=day);
    const receipts=(state.purchaseReceipts||[]).filter(r=>r.purchaseId===o.id);
    const shipped=shipments.reduce((n,r)=>n+r.quantity,0),received=receipts.reduce((n,r)=>n+r.good+r.defect+r.pending,0);
    if(shipped<=received)return [];
    const facts=rows=>rows.map(r=>[r.id,r.at,r.quantity??null,r.good??null,r.defect??null,r.pending??null]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    const key=JSON.stringify([o.id,o.skuId,o.warehouse,o.quantity,facts(shipments),facts(receipts)]);
    return [{purchaseId:o.id,skuId:o.skuId,reference:o.reference,warehouse:o.warehouse,shipped,received,outstanding:shipped-received,key}];
  });
}
