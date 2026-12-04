import {reconciliation,latestHandoff,handoffCurrent} from './purchase-reconciliation.js';

export function purchaseAcceptanceComplete(state,order){
  const report=reconciliation(state,order.id);
  // Shipping alone is not acceptance. Receipt evidence can prove the factory has
  // shipped everything even when its separate shipping log has not been entered.
  if(!report.rows.length||report.issues.length||report.totals.pending!==0)return false;
  // A signed-off shortage explicitly confirms there will be no later arrivals.
  return report.totals.shortfall===0||handoffCurrent(state,latestHandoff(state,order.id));
}

export function purchaseListGroups(state,month=''){
  const all=(state.purchases||[]).filter(o=>!month||o.orderDate.startsWith(month)).slice().reverse();
  const completed=[],pending=[];
  for(const order of all)(purchaseAcceptanceComplete(state,order)?completed:pending).push(order);
  return {all,completed,pending};
}
