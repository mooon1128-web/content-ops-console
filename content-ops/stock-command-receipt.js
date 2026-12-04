import {inventoryWeek} from '../public/stock-ops/weekly-stock.js';

// Called only after the durable, authorized commit. A weekly count only appends
// observations, review issues and one audit row; never return unrelated private data.
export function stockCommandReceipt(command,result){
  const {state}=result;
  const receipt={ok:true,replayed:Boolean(result.replayed),requestId:command.requestId,revision:state.revision,updatedAt:state.updatedAt};
  if(command.action!=='weeklyStock'||result.replayed)return receipt;
  const sources=new Set(result.result.map(row=>'库存记录 '+row.id));
  const audit=state.audit.at(-1);
  receipt.weeklyPatch={baseRevision:audit.beforeRevision,week:inventoryWeek(new Date(Date.parse(state.updatedAt)+8*3600000).toISOString().slice(0,10)),observations:result.result,issues:state.issues.filter(row=>sources.has(row.source)),audit:{...audit,result:{detailDeferred:true}}};
  return receipt;
}
