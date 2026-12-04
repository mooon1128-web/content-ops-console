// Apply only a contiguous, server-confirmed revision. A gap (or an older server
// without patches) requires the existing full refresh; a newer state wins.
export function applyWeeklyReceipt(state,receipt){
  if(!state||!receipt?.ok||!Number.isSafeInteger(receipt.revision))return null;
  if(state.revision>=receipt.revision)return state;
  const patch=receipt.weeklyPatch;
  if(!patch||state.revision!==patch.baseRevision||receipt.revision!==patch.baseRevision+1||state.week!==patch.week)return null;
  if(!Array.isArray(patch.observations)||!Array.isArray(patch.issues)||patch.audit?.revision!==receipt.revision)return null;
  const reported=new Set(patch.observations.filter(r=>r.date===state.week).map(r=>r.skuId));
  return {...state,revision:receipt.revision,updatedAt:receipt.updatedAt,
    observations:[...(state.observations||[]),...patch.observations],
    issues:[...(state.issues||[]),...patch.issues],
    audit:[patch.audit,...(state.audit||[])].slice(0,300),
    balances:(state.balances||[]).map(row=>reported.has(row.skuId)?{...row,reported:true}:row)};
}
