const actorName = actor => actor?.name || actor?.username || '未记录';
const chronological = (a,b) => Date.parse(a.at)-Date.parse(b.at);
const changes=row=>(row.history||[]).map(h=>({at:h.updatedAt,actorName:actorName(h.actor),reason:h.reason,before:{at:h.before.at,reference:h.before.reference,good:h.before.good,defect:h.before.defect,note:h.before.note}}));

// Initial receipt quantities and later inspections are separate increments.
export function acceptanceEntries(receipts,inspections=[]){
  const entries=[];
  for(const receipt of receipts){
    let pending=receipt.pending;
    const common={receiptId:receipt.id,receiptReference:receipt.reference};
    const initial=receipt.history?.[0]?.before;
    entries.push({...common,id:receipt.id,kind:'receipt',reference:receipt.reference,at:receipt.at,
      good:receipt.good,defect:receipt.defect,pendingAfter:pending,note:receipt.note||'',
      actorName:actorName(initial?.actor||receipt.actor),
      recordedAt:initial?.updatedAt||(!receipt.decisionNote&&!receipt.decisionHistory?.length?receipt.updatedAt:null)||null,
      corrected:Boolean(receipt.history?.length),changes:changes(receipt)});
    for(const row of inspections.filter(r=>r.receiptId===receipt.id).slice().sort(chronological)){
      pending-=row.good+row.defect;
      entries.push({...common,id:row.id,kind:'inspection',reference:row.reference,at:row.at,
        good:row.good,defect:row.defect,pendingAfter:pending,note:row.note||'',
        actorName:actorName(row.actor),recordedAt:row.createdAt||row.history?.[0]?.before.updatedAt||row.updatedAt||null,
        corrected:Boolean(row.history?.length),changes:changes(row)});
    }
  }
  // Most recent actual acceptance first, retaining separate entries on one day.
  return entries.reverse().sort((a,b)=>chronological(b,a));
}

export function reportAcceptanceEntries(report){
  if(Array.isArray(report.acceptanceEntries))return report.acceptanceEntries;
  // Frozen older reports have inspection facts but no operator/save metadata.
  const receipts=[],inspections=[];
  for(const [index,row] of (report.rows||[]).entries()){
    const id=row.id||`legacy-${index}`,later=row.inspections||[];
    const good=row.good-later.reduce((n,r)=>n+r.good,0),defect=row.defect-later.reduce((n,r)=>n+r.defect,0);
    receipts.push({id,reference:row.reference,at:row.at,good,defect,pending:row.received-good-defect,note:row.note});
    inspections.push(...later.map(r=>({...r,receiptId:id})));
  }
  return acceptanceEntries(receipts,inspections);
}
