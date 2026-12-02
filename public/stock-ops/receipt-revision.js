// Include subsequent processing so an old edit form cannot overwrite a new inspection.
export function receiptRevisionKey(state, receiptId) {
  const {history, ...receipt} = (state.purchaseReceipts || []).find(r => r.id === receiptId) || {};
  return JSON.stringify({receipt,
    inspections:(state.purchaseInspections || []).filter(r => r.receiptId === receiptId),
    returns:(state.purchaseReturns || []).filter(r => r.receiptId === receiptId)});
}
