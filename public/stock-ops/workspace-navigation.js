import {canViewWholesale} from './wholesale-access.js?v=20261202-wholesale-review-access-v1';
const tabs=[['tasks','▦','任务看板'],['monthly','▤','月度销售'],['purchases','▦','补货与到货'],['warehouse','▥','每周库存'],['wholesale','▣','线下批发'],['samples','✧','推广花销'],['special','▧','售后处理'],['costs','¥','成本资料'],['settings','⚙','协作设置']];
const warehouseTabs=new Set(['tasks','monthly','purchases','warehouse','wholesale','special']);
export function visibleWorkspaceTabs(role){
  if(role==='warehouse')return tabs.filter(([id])=>warehouseTabs.has(id));
  return tabs.filter(([id])=>(id!=='tasks'||role==='admin')&&(id!=='wholesale'||canViewWholesale(role))&&(id!=='costs'||['admin','finance'].includes(role))&&(id!=='special'||['admin','operations','customer_service','pr_service'].includes(role)));
}
export function defaultWorkspaceTab(role){return ({warehouse:'tasks',pr_service:'special',customer_service:'special',finance:'purchases',pr:'samples',content:'monthly'})[role]||'monthly';}
export function workspaceSection(tab){return ({collections:'monthly',recipes:'monthly',replenishment:'purchases',erp:'settings',events:'warehouse',skus:'settings',issues:'settings',aftersales:'special'})[tab]||tab;}
