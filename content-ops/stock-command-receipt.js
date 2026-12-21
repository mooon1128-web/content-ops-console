import {inventoryWeek} from '../public/stock-ops/weekly-stock.js';

// Called only after the durable, authorized commit. Return only the changes
// needed by the workspace; never return unrelated private data or archive bodies.
export function stockCommandReceipt(command,result){
  const {state}=result;
  const receipt={ok:true,replayed:Boolean(result.replayed),requestId:command.requestId,revision:state.revision,updatedAt:state.updatedAt};
  if(command.action==='purchase'&&result.result?.factory)receipt.purchaseReference=result.result.reference;
  if(!['weeklyStock','purchaseShip'].includes(command.action)||result.replayed)return receipt;
  const audit=state.audit.at(-1);
  const base={baseRevision:audit.beforeRevision,week:inventoryWeek(new Date(Date.parse(state.updatedAt)+8*3600000).toISOString().slice(0,10)),audit:{...audit,result:{detailDeferred:true}}};
  if(command.action==='purchaseShip'){
    receipt.shipmentPatch={...base,purchaseId:command.data.purchaseId,shipment:result.result};
  }else{
    const sources=new Set(result.result.map(row=>'库存记录 '+row.id));
    receipt.weeklyPatch={...base,observations:result.result,issues:state.issues.filter(row=>sources.has(row.source))};
  }
  return receipt;
}
