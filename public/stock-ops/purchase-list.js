import {reconciliation,latestHandoff,handoffCurrent} from './purchase-reconciliation.js';

export function purchaseAcceptanceStatus(state,order){
  const report=reconciliation(state,order.id);
  const unresolvedDefect=report.rows.some(r=>r.remainingDefect>0&&(r.returnDecision!=='留仓处理'||!r.decisionNote.trim()));
  // Once every unit has arrived, unresolved defects get their own work queue.
  // Returned defects and documented keep-in-warehouse decisions are resolved.
  if(order.status==='已下单'&&report.rows.length&&report.totals.shortfall===0&&unresolvedDefect)return 'defects';
  // Shipping alone is not acceptance. Receipt evidence can prove the factory has
  // shipped everything even when its separate shipping log has not been entered.
  if(!report.rows.length||report.issues.length||report.totals.pending!==0)return 'pending';
  // A signed-off shortage explicitly confirms there will be no later arrivals.
  return report.totals.shortfall===0||handoffCurrent(state,latestHandoff(state,order.id))?'completed':'pending';
}

export function purchaseAcceptanceComplete(state,order){return purchaseAcceptanceStatus(state,order)==='completed';}

export function purchaseListGroups(state,month=''){
  const all=(state.purchases||[]).filter(o=>!month||o.orderDate.startsWith(month)).slice().reverse();
  const groups={all,completed:[],pending:[],defects:[]};
  for(const order of all)groups[purchaseAcceptanceStatus(state,order)].push(order);
  return groups;
}
