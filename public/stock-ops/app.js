import {initSidebar} from './sidebar.js?v=20261202-sidebar-collapse-v1';
import {visibleWorkspaceTabs,defaultWorkspaceTab,workspaceSection} from './workspace-navigation.js?v=20261202-wholesale-review-access-v1';
import {warehouseTasks,renderTaskBoard} from './task-board.js?v=20261202-task-board-v1';
import {renderWholesale,renderWholesaleBanner,openWholesaleOrder,prepareWholesaleBoardView} from './wholesale-ui.js?v=20261204-stock-fast-v1';
import {previousCompleteMonth,canEditCollectionPeriod} from './collection-period.js';
import {inventoryWeek} from './weekly-stock.js?v=20261206-arrival-check-v1';
import {applyWeeklyReceipt} from './weekly-receipt.js?v=20261204-stock-fast-v1';
import {applyShipmentReceipt} from './shipment-receipt.js?v=20261204-shipment-fast-v1';
import {renderWeeklyStock,prepareWeeklyBoardView} from './weekly-stock-ui.js?v=20261207-daily-acceptance-v1';
import {createCommandClient,acceptNewerState} from './reliable-save.js?v=20261123-purchase-reliable-v1';
import {renderSalesRecipes,collectionInstructions as componentInstructions} from './sales-recipes-ui.js';
import {renderPurchases,renderReplenishment,preparePurchaseBoardView} from './purchasing-ui.js?v=20261221-purchase-batch-v1';
import {renderPromotions} from './promotion-ui.js';
import {showHandoffInbox} from './purchase-handoff-ui.js?v=20261207-acceptance-edit-v1';
import {handoffInbox} from './purchase-reconciliation.js?v=20261207-acceptance-edit-v1';
import {renderSpecial,prepareSpecialBoardView} from './special-ui.js?v=20261208-special-sku-default-v1';
import {renderCatalog} from './catalog-ui.js';
import {renderMonthly,productCell,bindImageFallback,sampleMonthData,productPresentation,setProductCatalog,productCatalog} from './sales-ui.js';
const $=s=>document.querySelector(s);
initSidebar();
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v===null||v===undefined?'<span class="missing">待核</span>':Number(v).toLocaleString('zh-CN');
const textDate=v=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const localNow=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,16);
const iso=v=>v?new Date(v+':00+08:00').toISOString():null;
let wholesaleLinkOpened=false;
let user=null,state=null,tab='monthly',samples=[],sampleError='',editorHandler=null;
let catalogStatus='正在读取订货商品名称和图片…',catalogBusy=false;
let editorBusy=false,costLoading=false;const commandClient=createCommandClient({request,getState:()=>state,refresh,userId:()=>user?.id,storage:globalThis.sessionStorage,progress:message=>{if(editorBusy)$('#form-message').textContent=message;}});const pendingCommands=commandClient.pending;let refreshing=false;const editing=()=>Boolean(document.querySelector('dialog[open]'))||document.activeElement?.matches('input,textarea,select')||document.querySelector('#weekly-form[data-dirty="true"],[data-weekly-select]:checked');
let filters={month:today().slice(0,7),sku:'',channel:''};
let sampleFilters={month:today().slice(0,7),mode:'registered',search:'',status:'all'};
let promotionData={placements:[]},promotionLoading=false,promotionFetchedAt=0;

const roleLabels={finance:'财务',pr_service:'PR＋客服',admin:'管理员',warehouse:'仓管',customer_service:'客服',pr:'PR',content:'新媒体运营',operations:'经营数据运营',marketing:'推广查阅（原权限）',viewer:'只读',none:'未分配'};
const roleTasks={finance:'审核订货单、核实收款；登记工厂已发货数量与凭证，查看成本、合同、尾款及收退货记录。',pr_service:'负责博主合作与客服售后；库存实际扣减由仓管确认。',customer_service:'登记特殊售后、认领来件、确认处理要求并跟进结案。',warehouse:'先看任务看板，处理到货、发货与售后；库存随时更新，每周六核对。',pr:'查看寄样和可售库存；合作需求继续在博主推广系统登记。',content:'查看各款净销量与库存，结合售后缺货情况安排内容；内容账号沿用原分配。'};
const typeNames={purchase_hold:'采购瑕疵／待检入库',receipt:'合格采购入库',sale:'销售出库',offline:'线下出库',sample:'博主寄样出库',replacement:'换货／补发出库',reserve:'预留库存',release:'释放预留',return_hold:'退回待检入库',return_good:'退回验收合格',inspect_good:'待检转合格',damage:'合格转坏品',factory_return:'坏品退厂',adjust:'盘点调整',reverse:'冲正'};
const can=(...roles)=>state?.role==='admin'||roles.includes(state?.role)||(state?.role==='pr_service'&&roles.some(r=>['pr','customer_service'].includes(r)));
const sku=id=>state.skus.find(x=>x.id===id);
const skuLabel=id=>sku(id)?productPresentation(sku(id)).fullName:id;
const pill=(label,kind='')=>`<span class="pill ${kind}">${escape(label)}</span>`;
function notice(message,error=false){$('#notice').textContent=message;$('#notice').hidden=!message;$('#notice').className=error?'error':'';}
async function request(path,options={}) {
  const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(60000),...options,headers:{'Content-Type':'application/json',...options.headers}});
  let result;try{result=await response.json()}catch{throw Error('服务器响应异常，请稍后重试')}
  if(!response.ok){if(response.status===401){liveSource?.close();user=null;$('#login').hidden=false;$('#workspace').hidden=true;}throw Object.assign(Error(result.error||'请求失败'),{status:response.status,code:result.code});}return result;
}
async function syncProductCatalog(force=false){
  if(catalogBusy)return;
  catalogBusy=true;catalogStatus='正在同步商品名称和图片…';
  const label=$('#product-catalog-status'),button=$('#sync-purchase-products');if(label)label.textContent=catalogStatus;if(button)button.disabled=true;
  try{const result=await request('/api/stock-ops/product-catalog'+(force?'?refresh=1':''));if(!setProductCatalog(result.products))throw Error('商品目录为空');catalogStatus=result.catalogConnected?'商品名称与图片已同步 · '+textDate(result.syncedAt):'已读取订货基础目录；后台自定义商品暂未连接，未匹配项保留待配图。';}
  catch(error){catalogStatus='商品同步未完成，现有资料保留：'+error.message;}
  finally{catalogBusy=false;if(button)button.disabled=false;if(!editing())render();else if(label)label.textContent=catalogStatus;}
}
function updateHandoffNotice(){const el=$('#handoff-inbox');el.hidden=!can('finance');if(el.hidden)return;const unread=handoffInbox(state,user?.id).filter(r=>!r.recipients.find(u=>u.id===user?.id)?.readAt).length;el.textContent='仓库对账资料'+(unread?` · ${unread} 未读`:'');el.classList.toggle('has-unread',unread>0);}
async function refresh(renderPage=true){const incoming=await request('/api/stock-ops/state?view=workspace');state=acceptNewerState(state,incoming);$('#sync-status').innerHTML=`<i class="live-dot"></i>已同步 · ${state.updatedAt?textDate(state.updatedAt):'尚未登记'}`;updateHandoffNotice();renderWholesaleBanner(wholesaleApi());if(tab==='tasks')$('#wholesale-banner').hidden=true;if(renderPage&&!editing())render();}
async function command(action,data,key){
  const result=await commandClient.send(action,data);
  $('#sync-status').textContent='服务器已确认保存';
  if(action==='weeklyStock'){
    const updated=applyWeeklyReceipt(state,result);
    if(updated){state=updated;notice('服务器已确认保存，库存记录已更新。');return result;}
  }
  if(action==='purchaseShip'){
    const updated=applyShipmentReceipt(state,result);
    if(updated){state=updated;notice('服务器已确认保存，发货数量已更新。');return result;}
  }
  const batch=result.purchaseReference?'补货批次 '+result.purchaseReference+' 已登记。':'';
  try{await refresh(false);notice(batch||(action==='purchaseComplete'?'批次已处理完毕，对账资料已发送给管理员和 bonnie。':action==='purchaseHandoffRead'?'已标记为已阅。':'服务器已确认保存，列表已更新。'));}
  catch(error){notice((batch||'记录已保存。')+'列表尚未刷新成功，请点刷新查看，不要重新登记。',true);}
  return result;
}
async function activate(){const session=await request('/api/content-ops/session');user=session.user;await refresh(false);$('#login').hidden=true;$('#workspace').hidden=false;$('#identity').innerHTML=`${escape(user.name)}<br>${escape(roleLabels[state.role]||state.role)}`;tab=defaultWorkspaceTab(state.role);render();void syncProductCatalog();startLiveSync();const orderId=new URLSearchParams(location.search).get('wholesaleOrder');if(orderId&&!wholesaleLinkOpened){wholesaleLinkOpened=true;tab='wholesale';render();void openWholesaleOrder(wholesaleApi(),orderId);}}
$('#login-form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await request('/api/content-ops/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();await activate();}catch(err){$('#login-message').textContent=err.message}finally{b.disabled=false}};
$('#logout').onclick=async()=>{await request('/api/content-ops/logout',{method:'POST',body:'{}'});location.reload()};
$('#refresh').onclick=()=>refresh().catch(e=>notice(e.message,true));
$('#handoff-inbox').onclick=()=>showHandoffInbox(purchaseApi());
$('#backup').onclick=async()=>{const b=$('#backup');b.disabled=true;try{const full=await request('/api/stock-ops/state');download(`经营协作备份_${today()}.json`,JSON.stringify(full,null,2),'application/json');}catch(e){notice('备份未完成：'+e.message,true);}finally{b.disabled=false;}};
const closeEditor=()=>{if(editorBusy){$('#form-message').textContent='正在上传或确认保存结果，请稍候；填写内容保留中。';return;}$('#editor').close();render();};
$('#close-editor').onclick=$('#cancel-editor').onclick=closeEditor;
$('#editor').addEventListener('cancel',e=>{if(editorBusy){e.preventDefault();closeEditor();}});
$('#editor-form').onsubmit=async e=>{
 e.preventDefault();if(editorBusy)return;
 const handler=editorHandler,data=Object.fromEntries(new FormData(e.target)),controls=[...e.target.querySelectorAll('input,textarea,select,button')].map(el=>[el,el.disabled]);
 editorBusy=true;controls.forEach(([el])=>el.disabled=true);$('#form-message').textContent='正在处理，请稍候…';
 try{await handler(data);$('#editor').close();render();}
 catch(err){$('#form-message').textContent=err.message;}
 finally{editorBusy=false;controls.forEach(([el,disabled])=>el.disabled=disabled);}
};
function showEditor(title,fields,handler,hint='') {if(editorBusy)return;$('#save-editor').disabled=false;$('#editor').classList.remove('purchase-dialog');$('#save-editor').textContent='保存记录';$('#editor-title').textContent=title;$('#editor-hint').textContent=hint;$('#editor-hint').hidden=!hint;$('#editor-fields').innerHTML=fields;$('#form-message').textContent='';editorHandler=handler;$('#editor').showModal();$('#editor').scrollTop=0;}
function field(name,label,value='',type='text',required=true,wide=false){return `<label class="${wide?'wide':''}">${escape(label)}<input name="${name}" type="${type}" value="${escape(value??'')}" ${required?'required':''} ${type==='number'?'step="any"':''}></label>`;}
function area(name,label,value='',required=true){return `<label class="wide">${escape(label)}<textarea name="${name}" ${required?'required':''}>${escape(value)}</textarea></label>`;}
function select(name,label,options,value=''){return `<label>${escape(label)}<select name="${name}" required>${options.map(o=>{const [v,l]=Array.isArray(o)?o:[o,o];return `<option value="${escape(v)}" ${String(value)===String(v)?'selected':''}>${escape(l)}</option>`}).join('')}</select></label>`;}
function skuSelect(name='skuId',value=''){return select(name,'款式 / SKU',state.skus.map(k=>[k.id,`${productPresentation(k).fullName} · ${k.code}`]),value);}
function table(headers,rows,empty='暂无记录。填写后会保存在共享台。'){return rows.length?`<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:`<div class="empty">${empty}</div>`;}
function heading(title,sub,actions='',eyebrow='PUPUHOME / OPERATIONS'){return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="subtitle">${sub}</p></div><div class="actions">${actions}</div></div>`;}
const button=(id,label,primary=false)=>`<button type="button" id="${id}" class="${primary?'primary':''}">${label}</button>`;
function bind(id,fn){const el=$('#'+id);if(el)el.onclick=()=>Promise.resolve().then(fn).catch(e=>notice(e.message,true));}
function bindAll(selector,fn){document.querySelectorAll(selector).forEach(el=>el.onclick=()=>Promise.resolve().then(()=>fn(el)).catch(e=>notice(e.message,true)));}
function render(){
  const visibleTabs=visibleWorkspaceTabs(state.role),board=['admin','warehouse'].includes(state.role)?warehouseTasks(state,productCatalog(),today()):null;
  const internalTabs={collections:'月度销售',recipes:'月度销售',erp:'核账工具',events:'核账工具',skus:'商品档案',issues:'待核记录',aftersales:'售后处理'};
  if(!visibleTabs.some(t=>t[0]===workspaceSection(tab)))tab=defaultWorkspaceTab(state.role);
  $('#nav').innerHTML=visibleTabs.map(([key,symbol,label])=>`<button data-nav="${key}" title="${label}${board?.counts[key]?` · ${board.counts[key]} 项待处理`:''}" aria-label="${label}${board?.counts[key]?`，${board.counts[key]} 项待处理`:''}" class="${workspaceSection(tab)===key?'active':''}"><span class="nav-symbol" aria-hidden="true">${symbol}</span><span class="nav-label">${label}</span>${board?.counts[key]?`<span class="nav-task-count" aria-label="${board.counts[key]} 项待处理">${board.counts[key]}</span>`:''}</button>`).join('');
  bindAll('[data-nav]',el=>{tab=el.dataset.nav;notice('');render()});$('#breadcrumb').textContent=internalTabs[tab]||visibleTabs.find(t=>t[0]===workspaceSection(tab))?.[2]||'任务看板';
  ({tasks:()=>renderTaskBoard({$,heading,escape,skuLabel,bindAll,open:openBoardTask},board),monthly,wholesale:()=>renderWholesale(wholesaleApi()),purchases,replenishment,collections,recipes,erp,warehouse,events,samples:renderSamples,special,aftersales,skus,costs,issues,settings})[tab]();
  if(roleTasks[state.role])$('#content').insertAdjacentHTML('afterbegin',`<p class="role-guide"><strong>${escape(roleLabels[state.role])}</strong> · ${escape(roleTasks[state.role])}</p>`);
  renderWholesaleBanner(wholesaleApi());
  const orderLink=$('#ordering-link');if(orderLink)orderLink.hidden=state.role!=='admin';
  for(const id of ['promotion-link','content-link','backup'])if($('#'+id))$('#'+id).hidden=state.role==='warehouse';
  if(tab==='tasks')$('#wholesale-banner').hidden=true;
  bindImageFallback();
  if(state.demo)$('#content').insertAdjacentHTML('afterbegin','<p class="hint"><strong>演示环境</strong> · 以下均为虚构的测试工单和库存，与真实业务数据隔离。</p>');
}
function openBoardTask(task){
  const target=task.target;
  if(!visibleWorkspaceTabs(state.role).some(t=>t[0]===workspaceSection(target)))return;
  notice('');
  if(target==='monthly'){filters={month:task.month||today().slice(0,7),sku:'',channel:''};}
  if(target==='special')prepareSpecialBoardView(task.id);
  if(target==='purchases')preparePurchaseBoardView(task.id);
  if(target==='warehouse')prepareWeeklyBoardView();
  if(target==='wholesale')prepareWholesaleBoardView();
  tab=target;render();
  if(target==='wholesale'&&task.id)return openWholesaleOrder(wholesaleApi(),task.id);
  if(target==='special'&&task.id)$('#special-detail')?.scrollIntoView({block:'start'});
  if(target==='warehouse'&&task.id){const row=[...document.querySelectorAll('[data-weekly-row]')].find(el=>el.dataset.weeklyRow===task.id);row?.scrollIntoView({block:'center'});row?.classList.add('task-target-highlight');}
  if(target==='aftersales'&&task.id){const row=[...document.querySelectorAll('[data-case-reference]')].find(el=>el.dataset.caseReference===task.id)?.closest('tr');row?.scrollIntoView({block:'center'});row?.classList.add('task-target-highlight');}
}
function wholesaleApi(){return {...purchaseApi(),request,notice,skuLabel,openWholesale:()=>{tab='wholesale';render();}};}
function purchaseApi(){return {state,getState:()=>state,userId:user?.id,productName:id=>productPresentation(sku(id)).fullName,$,can,heading,button,table,escape,num,pill,bind,bindAll,showEditor,field,area,select,skuSelect,command,localNow,iso,today,sku,render,syncProductCatalog,catalogStatus};}
function purchases(){renderPurchases(purchaseApi());}
function replenishment(){renderReplenishment(purchaseApi());}
function special(){renderSpecial({state,can,$,escape,num,textDate,today,localNow,iso,skuLabel,sku,heading,button,table,pill,field,area,select,showEditor,command,bind,bindAll,csv,render});$('#content').insertAdjacentHTML('beforeend',button('ordinary-aftersales','普通退款／换货出入库（'+warehouseTasks(state,productCatalog(),today()).aftersales.filter(c=>c.target==='aftersales').length+' 单待处理）'));bind('ordinary-aftersales',()=>{tab='aftersales';render()});}
function erp(){renderCatalog({state,can,$,escape,num,textDate,skuLabel,heading,button,table,pill,showEditor,command,bind,bindAll,csv,render});}
function overview(){
  const active=state.skus.filter(k=>k.status!=='停用'),unreported=active.filter(k=>!state.balances.find(b=>b.skuId===k.id)?.reported),pending=state.issues.filter(i=>i.status!=='已解决');
  const current=state.monthly.filter(r=>r.month===filters.month),net=current.filter(r=>r.net!==null).reduce((a,r)=>a+r.net,0);
  const latest=id=>state.observations.filter(o=>o.skuId===id).sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt.localeCompare(a.updatedAt))[0];
  const ranking=active.map(k=>({k,total:current.filter(r=>r.skuId===k.id&&r.net!==null).reduce((a,r)=>a+r.net,0)})).filter(x=>x.total).sort((a,b)=>b.total-a.total).slice(0,6);
  $('#content').innerHTML=heading('每一件，都有去向。',`销售、仓库、推广与售后，在这里对上同一本账。 ${today()}`,button('go-report','填写本周库存',true))+`
    <div class="metrics"><div class="metric"><span>统一 SKU 档案</span><strong>${active.length}</strong><small>未停用档案（含待核规格）</small></div><div class="metric accent"><span>${escape(filters.month)} 已录净销量</span><strong>${num(net)}</strong><small>${current.length} 条平台记录 · 不代表全店完整月销</small></div><div class="metric"><span>本周待记录库存</span><strong>${unreported.length}</strong><small>${escape(state.week)} 周六起 · 默认仓库</small></div><div class="metric"><span>待核对事项</span><strong>${pending.length}</strong><small>差额保留，核实后处理</small></div></div>
    <div class="split"><div class="card"><div class="section-heading"><h2>款式库存一览</h2><span>实物、预留与参考值分别保留</span></div>${table(['款式','可售数量','依据','本周盘点'],active.map(k=>{const b=state.balances.find(x=>x.skuId===k.id),o=latest(k.id);return [productCell(k,k.code),num(b?.available??o?.available),b?.baseAt?`流水推算<small>盘点基准 ${textDate(b.baseAt)}</small>`:o?`用户库存参考<small>${escape(o.date)} · 尚未实物盘点</small>`:'待仓库建立基准',pill(b?.reported?'已提交':'待填写',b?.reported?'':'warn')]}),'先在统一SKU档案建档，再开始记录每一款。')}</div><div class="card"><div class="section-heading"><h2>协作待办</h2><span>当前需要跟进</span></div><div class="task"><span class="dot"></span><div><strong>仓库 · 周六盘点</strong><p>${unreported.length} 款尚未提交本周默认仓库盘点。每款填写一个库存数量。</p></div></div>${pending.slice(0,3).map(i=>`<div class="task"><span class="dot"></span><div><strong>${escape(skuLabel(i.skuId))} · ${escape(i.title)}</strong><p>${escape(i.detail.slice(0,100))}</p></div></div>`).join('')}<div class="task"><span class="dot"></span><div><strong>推广 · 寄样数量与实物核对</strong><p>原推广系统负责合作进度，仓库确认实际寄出后才登记库存。</p></div></div></div></div>
    <div class="split"><div class="card"><div class="section-heading"><h2>${escape(filters.month)} 已录净销量</h2><span>已录平台合计 · 缺少数据不按零销售</span></div>${ranking.length?ranking.map(x=>`<div class="bar-row"><span>${escape(x.k.name)}</span><div class="bar-track"><div class="bar" style="width:${100*x.total/ranking[0].total}%"></div></div><span>${num(x.total)}</span></div>`).join(''):'<p class="empty">本月尚无完整支付与退款件数。</p>'}</div><div class="card"><h2>一套清楚的库存口径</h2><div class="task"><div><strong>可售 = 合格实物 − 已预留</strong><p>博主样品、线下拿货、换货补发都需要自己的出库记录。</p></div></div><div class="task"><div><strong>退款成功 ≠ 商品已经回库</strong><p>已发货退款只有收货验收后才增库存；未发货退款应释放原预留。</p></div></div><div class="task"><div><strong>月销售不重复扣库存</strong><p>月报追踪支付和退款；库存由实际出入库流水和盘点解释。</p></div></div></div></div>`;
  bind('go-report',()=>{tab='warehouse';render()});
}
function monthly(){renderMonthly({state,filters,$,can,num,button,bind,bindAll,editMonthly,showEditor,csv,sku,openCollections:()=>{tab='collections';render();}});}
function editMonthly(row={}) {if(!state.skus.length)throw Error('请先建立SKU档案');const key=crypto.randomUUID();showEditor(row.id?'更新月销售':'登记月销售',skuSelect('skuId',row.skuId)+select('channel','销售平台',['淘宝','小红书','线下'],row.channel)+field('month','支付月份',row.month||filters.month,'month')+field('through','销售截止日期',row.through||today(),'date')+field('paid','支付件数',row.paid,'number',false)+field('refund','成功整件退款件数',row.refund,'number',false)+field('payAmount','支付金额（元）',row.payAmount,'number',false)+field('refundAmount','成功退款金额（元）',row.refundAmount,'number',false)+field('refundAsOf','退款核对截止',row.refundAsOf||today(),'date')+area('source','数据来源 / 报表名',row.source)+area('note','备注 / 口径差异',row.note,false),data=>command('monthly',{...data,...(row.id?{id:row.id}:{})},key),'未知留空；明确没有退款才填0。历史月份也可更新后续退款，保留修改记录。');}
function warehouse(){renderWeeklyStock({state,getState:()=>state,refreshState:()=>refresh(false),user,$,can,escape,num,textDate,heading,button,table,pill,productCell,skuLabel,csv,command,render,notice,showEditor,select,bindImageFallback,openEvents:()=>{tab='events';render();}});}
function events(){
  $('#content').innerHTML=heading('库存流水','按实际业务记账。补录早于最新盘点的历史记录时，先列待核，避免重复扣减。',`${button('events-export','导出 CSV')}${can('warehouse')?button('new-event','＋ 登记出入库',true):''}`)+`<div class="card">${table(['发生时间','款式 / 仓库','业务','数量','释放预留','业务编号','来源 / 原因','记录人',''],state.events.slice().sort((a,b)=>b.at.localeCompare(a.at)).map(e=>[e.timePrecision==='day'?escape(e.occurredOn+'（时分未知）'):textDate(e.at),`${escape(skuLabel(e.skuId))}<small>${escape(e.warehouse)}</small>`,pill(typeNames[e.type]||e.type),num(e.quantity),num(e.released),escape(e.ref),escape(e.note),escape(e.actor.name),can()&&!e.source&&!e.reverses&&!state.events.some(r=>r.reverses===e.id)?`<button data-reverse="${e.id}">冲正</button>`:'']))}</div><p class="hint">销售出库、博主寄样和换货补发，均减少合格实物；如此前已预留，还要填写本次释放的预留数量。预留本身不减少实物。退回待检与验收合格分开记。</p>`;
  bind('new-event',()=>editEvent());bindAll('[data-reverse]',el=>{const key=crypto.randomUUID();showEditor('冲正错误流水',field('at','冲正时间',localNow(),'datetime-local')+area('note','冲正原因'),d=>command('reverse',{...d,eventId:el.dataset.reverse,at:iso(d.at)},key),'保留原流水并添加反向记录；已进入后续盘点基准的流水不直接冲正。')});
  bind('events-export',()=>csv('库存流水',['时间','SKU','名称','仓库','类型','数量','释放预留','业务编号','说明','记录人'],state.events.map(e=>[e.timePrecision==='day'?escape(e.occurredOn+'（时分未知）'):textDate(e.at),sku(e.skuId)?.code,skuLabel(e.skuId),e.warehouse,typeNames[e.type],e.quantity,e.released,e.ref,e.note,e.actor.name])));
}
function editEvent(){const key=crypto.randomUUID();const options=Object.entries(typeNames).filter(([k])=>!['sample','replacement','return_hold','return_good','purchase_hold','reverse'].includes(k)&&(k!=='adjust'||state.role==='admin'));showEditor('登记库存流水',skuSelect()+select('type','业务类型',options)+field('warehouse','仓库','主仓')+field('at','实际发生时间',localNow(),'datetime-local')+field('quantity','数量','','number')+field('released','出库同时释放的预留',0,'number')+field('ref','出入库 / 业务单据编号')+area('note','来源和原因'),d=>command('event',{...d,at:iso(d.at)},key),'同一单据、SKU与业务类型不能重复登记。寄样、换货补发与退件请从对应页面登记。');}
async function loadSamples(force=false){
  if(promotionLoading)return;
  promotionLoading=true;const button=$('#refresh-samples');if(button){button.disabled=true;button.textContent='正在同步…';}
  const prior=JSON.stringify(promotionData);
  try{const result=await request('/api/stock-ops/promotions'+(force?'?refresh=1':''));promotionData=result;samples=result.placements;sampleError='';promotionFetchedAt=Date.now();}
  catch(e){sampleError='同步未完成，保留最近确认数据：'+e.message;}
  finally{promotionLoading=false;if(button){button.disabled=false;button.textContent='同步最新数据';}}
  if(tab==='samples'&&!editing()&&(force||sampleError||prior!==JSON.stringify(promotionData)))renderSamples(false);
}
function renderSamples(load=true){
  renderPromotions({data:promotionData,filters:sampleFilters,state,$,heading,button,table,bind,bindAll,can,load:loadSamples,editSample,showEditor,render:()=>renderSamples(false),error:sampleError,loading:promotionLoading});
  if(load)void loadSamples();
}
function editSample(p){const key=crypto.randomUUID(),match=state.skus.find(k=>k.influencerProductId&&p.productIds?.map(v=>String(v).replace(/^wholesale-/,'' )).includes(String(k.influencerProductId).replace(/^wholesale-/,'')));showEditor(`寄样出库 · ${p.creator}`,skuSelect('skuId',match?.id)+field('quantity','实际寄出件数','','number')+field('warehouse','仓库',match?.warehouse||'主仓')+field('at','实际出库时间',localNow(),'datetime-local')+field('released','同时释放已预留数量',0,'number')+field('shipment','本次出库单号')+area('note','实际出库依据'),d=>command('sample',{...d,placementId:p.id,at:iso(d.at)},key),`原推广商品：${p.product||'未填写'}。推广记录数量仅供核对，实际寄样数量需仓库确认。`);}
function aftersales(){
  const used=(c,types)=>state.events.filter(e=>e.source?.caseId===c.id&&types.includes(e.type)).reduce((a,e)=>a+e.quantity,0);
  $('#content').innerHTML=heading('售后与换货','记录原单号即可，不收集消费者姓名、电话或地址。换货的两个物流方向分别入账。',can('operations','warehouse','customer_service')?button('new-case','＋ 登记售后',true):'')+`<div class="hint">未发货退款：释放原订单预留。已发货仅退款：只记退款，不凭退款增加库存。换货或补发：新品寄出记出库，旧件收回并检验后记合格或待检入库。售后数量不自动改写月销报表。</div><div class="card">${table(['售后 / 原订单','平台 / 款式','补发进度','退回进度','状态 / 原因','仓库操作'],state.cases.slice().reverse().map(c=>{const a=used(c,['replacement']),b=used(c,['return_good','return_hold']);return [`<b data-case-reference="${escape(c.id)}">${escape(c.reference)}</b><small>${escape(c.order)}</small>`,`${escape(c.channel)}<small>原款：${escape(skuLabel(c.skuId))}</small><small>补发：${escape(skuLabel(c.replacementSkuId))}</small>`,`${a} / ${c.replacementQty}`,`${b} / ${c.returnQty}`,`${pill(c.status)}<small>${escape(c.reason)}</small>`,can('warehouse')?`${a<c.replacementQty?`<button data-case="${c.id}" data-stage="replacement">补发出库</button> `:''}${b<c.returnQty?`<button data-case="${c.id}" data-stage="return_good">退回合格</button> <button data-case="${c.id}" data-stage="return_hold">退回待检</button>`:''}`:'']}))}</div>`;
  bind('new-case',()=>{const key=crypto.randomUUID();showEditor('登记售后 / 换货',field('reference','售后单号')+field('order','原订单号')+select('channel','平台',['淘宝','小红书','线下'])+skuSelect()+skuSelect('replacementSkuId')+field('replacementQty','需补发数量（无则0）','','number')+field('returnQty','应退回数量（无则0）','','number')+area('reason','售后类型 / 原因'),d=>command('case',d,key),'可记录换货、补发、退货、仅退款。金额退款另从月报统计，不能因为建售后单就恢复库存。')});
  bindAll('[data-case]',el=>{const c=state.cases.find(c=>c.id===el.dataset.case),stage=el.dataset.stage,key=crypto.randomUUID();showEditor(`${typeNames[stage]} · ${c.reference}`,field('quantity','本次实际数量','','number')+field('warehouse','仓库','主仓')+field('at','出入库时间',localNow(),'datetime-local')+(stage==='replacement'?field('released','同时释放预留',0,'number'):'')+field('ref','本次出入库单号')+area('note',stage==='return_good'?'实物收回及验收合格依据':'出入库 / 收回依据'),d=>command('caseAction',{...d,caseId:c.id,stage,at:iso(d.at)},key),stage==='return_good'?'只有实际收回且验收合格，才能增加可售库存。未收回的退款不能选此项。':'按实物动作登记，保留单据依据。')});
}
function skus(){
  $('#content').innerHTML=heading('统一 SKU 档案','一个实际规格对应一个统一编码，连接淘宝、小红书、仓库和博主推广商品。',`${button('sku-export','导出 SKU CSV')}${can('operations')?button('new-sku','＋ 新建 SKU',true):''}`)+`<div class="card">${table(['款式 / 编码','规格 / 分类','淘宝','小红书','博主商品映射','默认仓库','工期 / 起订','状态',''],state.skus.map(k=>[productCell(k,k.code),`${escape(k.spec||'—')}<small>${escape(k.category)}</small>`,`${escape(k.taobaoItemId||'待匹配')}<small>SKU ${escape(k.taobaoSkuId||'待匹配')}</small>`,`${escape(k.xhsProductId||'待匹配')}<small>SKU ${escape(k.xhsSkuId||'待匹配')}</small>`,escape(k.influencerProductId||'待匹配'),escape(k.warehouse),`${num(k.leadDays)} 天 / ${num(k.moq)} 件`,pill(k.status),can('operations')?`<button data-sku="${k.id}">编辑</button>`:'']))}</div><p class="hint">已有成本资料在管理员“成本资料”中查看。成本档案关联不代表合同价格已完成SKU匹配；未知成本不按0计算。</p>`;
  bind('new-sku',()=>editSku());bindAll('[data-sku]',el=>editSku(sku(el.dataset.sku)));bind('sku-export',()=>csv('统一SKU清单',['统一SKU编码','名称','规格','条码','分类','状态','默认仓库','淘宝商品ID','淘宝SKU ID','小红书商品ID','小红书SKU ID','推广商品ID','工期天数','最低起订','备注'],state.skus.map(k=>[k.code,k.name,k.spec,k.barcode,k.category,k.status,k.warehouse,k.taobaoItemId,k.taobaoSkuId,k.xhsProductId,k.xhsSkuId,k.influencerProductId,k.leadDays,k.moq,k.note])));
}
function editSku(k={}){const key=crypto.randomUUID();showEditor(k.id?'编辑SKU':'新建SKU',field('code','统一SKU编码',k.code)+field('name','款式名称',k.name)+field('spec','规格',k.spec,'text',false)+field('category','分类',k.category,'text',false)+field('barcode','条码',k.barcode,'text',false)+field('warehouse','默认仓库',k.warehouse||'主仓')+select('status','状态',['在售','停用','待核'],k.status)+field('taobaoItemId','淘宝商品ID',k.taobaoItemId,'text',false)+field('taobaoSkuId','淘宝SKU ID',k.taobaoSkuId,'text',false)+field('xhsProductId','小红书商品ID',k.xhsProductId,'text',false)+field('xhsSkuId','小红书规格ID',k.xhsSkuId,'text',false)+field('influencerProductId','博主系统商品ID',k.influencerProductId,'text',false)+field('costSkuId','关联成本档案内部SKU',k.costSkuId,'text',false)+field('costLinkStatus','成本档案关联说明',k.costLinkStatus,'text',false)+field('leadDays','生产工期（天）',k.leadDays,'number',false)+field('moq','最低起订量',k.moq,'number',false)+area('note','来源 / 备注',k.note,false),d=>command('sku',{...d,...(k.id?{id:k.id}:{})},key));}
function issues(){
  if(state.audit.some(a=>a.result?.detailDeferred)){request('/api/stock-ops/state').then(full=>{if(full.revision>=state.revision){state=full;if(tab==='issues')issues();}}).catch(e=>notice(e.message,true));$('#content').innerHTML=heading('待核与操作记录','正在读取完整历史…');return;}
  const actions={sku:'SKU建档 / 更新',monthly:'月销售更新',snapshot:'单款盘点',week:'周报盘点',observation:'库存记录',weeklyStock:'每周库存记录',inventoryReconcile:'补录后库存差额重新核对',weeklyList:'库存清单移除／恢复',skuPicture:'商品配图',event:'库存流水',sample:'寄样出库',case:'售后登记',caseAction:'售后出入库',issue:'待核事项',import:'初始资料导入',reverse:'流水冲正'};
  $('#content').innerHTML=heading('待核与操作记录','差额保留证据与处理状态；每次提交保留填写人和结果。',can('operations','warehouse','customer_service')?button('new-issue','＋ 记录待核事项',true):'')+`<div class="card"><div class="section-heading"><h2>待核事项</h2><span>超过 5 件须管理员审核；重算与处理记录保留</span></div>${table(['款式 / 事项','数量','依据与说明','状态',''],state.issues.map(i=>[`${escape(skuLabel(i.skuId))}<small>${escape(i.title)}</small>`,num(i.quantity),`<div class="wrap">${escape(i.detail)}<small>${escape(i.source)}</small></div>`,pill(i.status,i.status==='待核'?'warn':''),can('operations','warehouse','customer_service')&&(state.role==='admin'||i.title!=='差值过大，管理员需要审核'||!i.source?.startsWith('库存记录 '))?`<button data-issue="${i.id}">更新</button>`:'']))}</div><div class="card"><div class="section-heading"><h2>最近操作记录</h2><span>最近300次；完整历史保留在服务器</span></div>${table(['时间','填写人','动作','版本','内容'],state.audit.map(a=>[textDate(a.at),escape(a.actor.name),escape(actions[a.action]||a.action),String(a.revision),`<details><summary>查看本次记录</summary><pre>${escape(JSON.stringify(a.result,null,2))}</pre></details>`]))}</div>`;
  bind('new-issue',()=>editIssue());bindAll('[data-issue]',el=>editIssue(state.issues.find(i=>i.id===el.dataset.issue)));
}
function editIssue(i={}){const key=crypto.randomUUID();showEditor('记录待核事项',skuSelect('skuId',i.skuId)+field('title','事项',i.title)+field('quantity','待核数量（未知留空）',i.quantity,'number',false)+select('status','状态',['待核','已解决'],i.status)+area('detail','依据 / 处理说明',i.detail)+area('source','来源',i.source,false),d=>command('issue',{...d,...(i.id?{id:i.id}:{})},key));}
let costSheet='SKU成本主表',costSearch='',costRaw=false;
function collectionInstructions(job){return componentInstructions(state,job);}
function recipes(){renderSalesRecipes({state,$,escape,heading,button,table,bind,bindAll,showEditor,command,field,area,select,skuSelect,can,render,download,back:()=>{tab='collections';render();},setEditorHandler:fn=>{editorHandler=fn;}});}
function collections(){
  const jobs=(state.collections||[]).slice().reverse();
  $('#content').innerHTML=heading('月度销售','采集销售数据',button('back-monthly','返回销售表')+button('sales-recipes','商品对应与套餐')+(can('operations')?button('new-collection','新建采集任务',true):''))+`<div class="hint">当前接入方式：对话触发。将任务交给Codex后执行，平台本身尚未部署无人值守浏览器服务。验证码由你完成；无法取得的资料标为待补。没有完成采集就不会显示为已登记。</div><div class="card">${table(['任务 / 范围','销售期间','退款截止','状态','操作'],jobs.map(j=>[`<b>${escape(j.title)}</b><small>${escape(j.channels.join('、'))} · ${j.skuIds.length}款</small>`,`${escape(j.start)} 至 ${escape(j.end)}`,escape(j.refundAsOf),`${pill(j.status,j.status==='已入账'?'':'warn')}<small>${escape(j.note||'')}</small>`,`<button data-job="${j.id}">任务与结果</button>${can('operations')&&canEditCollectionPeriod(j)?`<button data-job-period="${j.id}">修改日期</button>`:''}`]))}</div>`;
  bind('back-monthly',()=>{tab='monthly';render();});bind('sales-recipes',()=>{tab='recipes';render();});
  bind('new-collection',()=>{if(!state.skus.length)throw Error('请先建SKU档案');const key=crypto.randomUUID(),period=previousCompleteMonth(today());showEditor('新建净销量采集任务',field('title','任务名称','淘宝与小红书月净销量')+field('start','支付起始（月初）',period.start,'date')+field('end','支付截止',period.end,'date')+field('refundAsOf','成功退款核对截止',today(),'date')+`<fieldset class="wide"><legend>采集款式</legend>${state.skus.filter(k=>k.status!=='停用').map(k=>`<label class="check-label"><input type="checkbox" name="sku-${escape(k.id)}" value="${escape(k.id)}" checked>${escape(k.name)}</label>`).join('')}</fieldset><fieldset class="wide"><legend>销售平台</legend><label class="check-label"><input type="checkbox" name="channel-tb" value="淘宝" checked>淘宝</label><label class="check-label"><input type="checkbox" name="channel-xhs" value="小红书" checked>小红书</label></fieldset>`+area('note','补充要求','检查所有链接及套餐中的实际商品，退款按组成核对；无法确认的保留待补。',false),d=>command('collection',{...d,skuIds:Object.keys(d).filter(k=>k.startsWith('sku-')).map(k=>d[k]),channels:Object.keys(d).filter(k=>k.startsWith('channel-')).map(k=>d[k])},key));});
  bindAll('[data-job-period]',el=>{const j=jobs.find(j=>j.id===el.dataset.jobPeriod);showEditor('修改采集日期',field('start','支付起始（月初）',j.start,'date')+field('end','支付截止',j.end,'date')+field('refundAsOf','成功退款核对截止',j.refundAsOf,'date')+`<div class="wide"><button type="button" id="job-previous-month">选择上一个完整月</button><p class="hint">销售期间按支付日期统计，退款按核对截止日期回溯对应订单。</p></div>`,d=>command('collectionUpdate',{jobId:j.id,...d}));bind('job-previous-month',()=>{const period=previousCompleteMonth(today());for(const [name,value]of Object.entries(period))$(`[name="${name}"]`).value=value;});});
  bindAll('[data-job]',el=>openCollection(jobs.find(j=>j.id===el.dataset.job)));
}
async function openCollection(j){
  if(j.detailDeferred){const full=await request('/api/stock-ops/state');j=full.collections.find(x=>x.id===j.id);}
  showEditor(j.title,`<div class="wide"><p>${pill(j.status)} 支付 ${escape(j.start)}—${escape(j.end)}</p><details><summary>给采集助手的完整任务</summary><pre>${escape(collectionInstructions(j))}</pre></details><div class="actions">${button('copy-job','复制任务指令')}${button('download-job','下载任务 JSON')}</div>${can('operations')&&j.status!=='已入账'?`<label>上传采集结果 JSON<input id="job-result" type="file" accept=".json,application/json"></label><p class="muted" id="job-result-status">上传原平台订单行与退款行，系统按已核实组成重新计算；有缺失不能入账。</p><label>标记进度<select id="job-status"><option>待执行</option><option>采集中</option><option>需登录验证</option><option>待补资料</option></select></label><label>进度说明<input id="job-note" value="${escape(j.note)}"></label><br>${button('update-job','保存进度')}`:''}${j.calculation?`<p class="hint">订单行 ${j.calculation.summary.orderLines} 条；去重 ${j.calculation.summary.duplicateOrders} 条；待核 ${j.calculation.issueCount} 项。${j.calculation.complete?'组成拆分已通过校验。':'以下仅为可确认部分，不能作为完整净销量入账。'}</p>${table(['待核类型','对应订单／规格','原因'],(j.calculation.issues||[]).map(x=>[escape(x.kind),escape(x.key),escape(x.detail)]))}`:'<p class="hint">此任务尚未完成跨链接与套餐拆分核对。</p>'}<h3 style="margin-top:22px">暂存结果（未核验不入月报）</h3>${table(['款式','月份','平台','支付','退款扣件','净量'],(j.results||[]).map(r=>[escape(skuLabel(r.skuId)),escape(r.month),escape(r.channel),num(r.paid),num(r.refund),num(r.net)]))}${(j.evidence||[]).map(e=>`<p class="muted">${escape(e.name)} · ${escape(e.source)}</p>`).join('')}${can('operations')&&j.status==='待核对'?`<h3>与已录月销售对比</h3>${table(['款式 / 平台 / 月份','原支付 / 退款','本次支付 / 退款'],(j.results||[]).flatMap(r=>{const old=state.monthly.find(x=>x.skuId===r.skuId&&x.channel===r.channel&&x.month===r.month);return old?[[escape(skuLabel(r.skuId)+' / '+r.channel+' / '+r.month),num(old.paid)+' / '+num(old.refund),num(r.paid)+' / '+num(r.refund)]]:[]}))}<label class="check-label"><input name="replaceExisting" type="checkbox" value="yes">确认更新涉及的已有月销售（旧值留档；本次金额未分摊，显示待补）</label>${area('note','核验说明','已核对全链接覆盖、组成、退款扣件、去重及原报表控制合计。')}`:''}</div>`,async d=>{if(j.status==='待核对'&&can('operations'))await command('collectionAccept',{jobId:j.id,note:d.note,replaceExisting:d.replaceExisting==='yes'});},'按实际商品拆分统计；未确认的对应和退款不会按0入账。');
  $('#save-editor').hidden=j.status!=='待核对'||!can('operations');$('#save-editor').textContent='核验并写入月报';
  $('#editor').addEventListener('close',()=>{$('#save-editor').hidden=false;$('#save-editor').textContent='保存记录'},{once:true});
  bind('copy-job',async()=>{await navigator.clipboard.writeText(collectionInstructions(j));$('#form-message').textContent='已复制，可粘贴到当前Codex对话让我执行。'});
  bind('download-job',()=>download(`净销量采集任务_${j.id}.json`,JSON.stringify({...j,salesRecipes:state.salesRecipes||[],skuMappings:state.skus.map(k=>({id:k.id,code:k.code,name:k.name,spec:k.spec,barcode:k.barcode})),instructions:collectionInstructions(j)},null,2),'application/json'));
  bind('update-job',async()=>{await command('collectionStatus',{jobId:j.id,status:$('#job-status').value,note:$('#job-note').value});$('#editor').close();render()});
  if($('#job-result'))$('#job-result').onchange=async e=>{try{if(e.target.files[0].size>4.8*1024*1024)throw Error('文件较大，请按月拆分任务，不要截断订单。');const result=JSON.parse(await e.target.files[0].text());if(result.jobId&&result.jobId!==j.id)throw Error('结果所属任务与当前任务不一致');await command('collectionResult',{...result,jobId:j.id});$('#editor').close();render();openCollection(state.collections.find(x=>x.id===j.id));}catch(err){$('#job-result-status').textContent=err.message}};
}
function costs(){
  if(!can('finance')){$('#content').innerHTML='<div class="empty">成本资料仅管理员及财务可见。</div>';return;}
  if(state.costWorkbookDeferred&&!state.costWorkbook){$('#content').innerHTML=heading('成本资料','正在读取完整成本资料…');if(!costLoading){costLoading=true;request('/api/stock-ops/state').then(full=>{if(full.revision>=state.revision){state=full;if(tab==='costs')costs();}}).catch(e=>notice(e.message,true)).finally(()=>costLoading=false);}return;}
  const book=state.costWorkbook;
  if(!book){$('#content').innerHTML=heading('成本资料','保留完整成本主表、价格历史、包装、运费与平台映射。')+'<div class="card empty">尚未导入成本资料。请在协作设置导入包含成本原表的数据包。</div>';return;}
  const sheet=book.sheets.find(s=>s.name===costSheet)||book.sheets[0];costSheet=sheet.name;
  const header=sheet.rows.find(r=>r.row===4)?.values||[];
  let rows=sheet.rows.filter(r=>r.row>4&&r.values.some(v=>v!==null&&v!==''));
  if(costSearch)rows=rows.filter(r=>r.values.some(v=>String(v??'').toLowerCase().includes(costSearch.toLowerCase())));
  const main=sheet.name==='SKU成本主表'&&!costRaw;
  const cols=main?[0,4,11,12,14,17,20,21,22,24]:header.map((_,i)=>i);
  const statuses=(book.sheets.find(s=>s.name==='SKU成本主表')?.rows||[]).filter(r=>r.row>4&&r.values[0]);
  const display=(r,i)=>{const v=r.values[i];return `<span>${v===null||v===undefined||v===''?'—':escape(v)}</span>${r.formulas?.[i]?`<details class="formula"><summary>公式</summary><pre>${escape(r.formulas[i])}</pre></details>`:''}`};
  $('#content').innerHTML=heading('成本资料','保留原主表全部工作表与核对状态。这里展示导入时的计算结果，新增成本或改价继续维护原Excel再更新。',button('cost-export','导出当前表 CSV'))+`
    <div class="metrics"><div class="metric"><span>成本主表条目</span><strong>${statuses.length}</strong><small>不等于已核实的独立款数</small></div><div class="metric"><span>原工作表</span><strong>${book.sheets.length}</strong><small>采购、包装、运输与原始档案</small></div><div class="metric"><span>有商品核算成本</span><strong>${statuses.filter(r=>typeof r.values[14]==='number').length}</strong><small>不代表包含包装与运费</small></div><div class="metric accent"><span>有完整单位成本</span><strong>${statuses.filter(r=>typeof r.values[21]==='number').length}</strong><small>缺失保持空白，不视为0</small></div></div>
    <div class="hint">来源：${escape(book.source.name)} · 文件版本 ${escape(book.source.modifiedAt||'待核')} · 导入 ${textDate(book.importedAt)}。成本映射“待核对”、近似名称合同款、估算运费均沿用原状态。当前采购价格不自动应用于7—9月历史销售成本，也不自动用于计算利润。</div>
    <div class="filterbar">${select('costSheet','原工作表',book.sheets.map(s=>s.name),costSheet)}<label>查找款式 / 编码 / 凭证<input id="cost-search" value="${escape(costSearch)}" placeholder="按原表内容搜索"></label><button id="cost-search-go">查找</button>${sheet.name==='SKU成本主表'?button('cost-toggle',costRaw?'显示成本摘要':'显示全部原字段'):''}</div>
    <div class="card"><div class="section-heading"><h2>${escape(sheet.name)}</h2><span>${rows.length} 条非空数据行 · 公式可展开追溯</span></div>${table(['原行号',...cols.map(i=>escape(header[i]??`列${i+1}`))],rows.map(r=>[String(r.row),...cols.map(i=>display(r,i))]),'此筛选下没有记录。')}</div>
    <div class="card"><h2>完整Excel原件</h2><p class="muted">产品图片、原图核对、格式及全部公式保留在原文件。共享原件使用登录保护，不公开成本数据。</p><div class="actions"><a class="pill" href="/api/stock-ops/cost-file?sha=${encodeURIComponent(book.source.sha256)}">下载已上传的完整原件 ↗</a></div>${can()?'<label>上传与当前资料一致的Excel原件<input id="cost-original" type="file" accept=".xlsx"></label>':''}<p class="muted" id="cost-upload-status">文件校验码 ${escape(book.source.sha256)}</p></div>`;
  $('[name="costSheet"]').onchange=e=>{costSheet=e.target.value;costSearch='';costs()};
  bind('cost-search-go',()=>{costSearch=$('#cost-search').value;costs()});$('#cost-search').onkeydown=e=>{if(e.key==='Enter'){costSearch=e.target.value;costs()}};
  bind('cost-toggle',()=>{costRaw=!costRaw;costs()});
  bind('cost-export',()=>csv(sheet.name,['原行号',...header],rows.map(r=>[r.row,...r.values])));
  if($('#cost-original'))$('#cost-original').onchange=async e=>{const file=e.target.files[0];if(!file)return;const status=$('#cost-upload-status');status.textContent='正在上传并校验原文件，请保持页面打开…';try{const r=await fetch('/api/stock-ops/cost-file?sha='+encodeURIComponent(book.source.sha256),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});const result=await r.json();if(!r.ok)throw Error(result.error);status.textContent='完整Excel原件已保存，可供管理员下载。';}catch(error){status.textContent=error.message}};
}
function settings(){
  $('#content').innerHTML=heading('协作设置','经营协作沿用内容运营管理台的个人登录。权限由管理员分配，仓库可以只负责库存相关工作。')+`<div class="split"><div class="card"><h2>每周怎么协作</h2><div class="task"><div><strong>经营数据运营 · 月销与SKU</strong><p>每月导入或填录各平台支付与成功退款，跨月退款回溯修订原月份。</p></div></div><div class="task"><div><strong>仓管 · 收货、特殊件与周六库存</strong><p>每周六填写各款库存数量，自动保留录入时间和填写人。到货数量及验收明细在补货与到货环节登记。</p></div></div><div class="task"><div><strong>PR · 合作与寄样核对</strong><p>继续在原博主系统维护合作；这里查看寄样是否已由仓库记账。</p></div></div><div class="task"><div><strong>客服 · 特殊售后工单</strong><p>登记原订单、处理要求和跟进日；来件认领、等货补发及维修寄回全程保留交接记录，数量核清后结案。</p></div></div><div class="task"><div><strong>新媒体运营 · 内容安排</strong><p>查看款式净销量、可售库存与寄样进度，继续在内容运营管理台维护获分配的账号。</p></div></div><div class="task"><div><strong>负责人 · 处理差额</strong><p>核对差异及来源后处理，不把未知入库量、退回状态或成本视为0。</p></div></div></div><div class="card"><h2>数据导入与备份</h2><p class="muted">支持管理员导入经过整理的初始JSON资料。写入SKU、月销售、库存参考、待核事项及成本原表，不直接扣库存。成本资料默认仅管理员可见。</p>${can()?'<input id="import-file" type="file" accept="application/json,.json"><div id="import-preview"></div>':'<p class="hint">请管理员导入初始资料。</p>'}<p class="muted">月销、盘点、流水与SKU可导出CSV，用Excel打开；右上角可导出全部当前资料备份。CSV已防止公式执行，长编码按文本保存。</p></div></div>${can()?'<div class="card"><div class="section-heading"><h2>成员与权限</h2><button id="add-member" class="primary">＋ 添加成员</button></div><div id="members">读取中…</div></div>':''}`;
  if(can()){
    $('#content').insertAdjacentHTML('beforeend','<details class="internal-tools"><summary>核账工具</summary><div class="actions"><button id="internal-erp">ERP对应与资料导入</button><button id="internal-events">出入库核对</button><button id="internal-skus">商品档案</button><button id="internal-issues">待核记录</button></div></details>');
    bind('internal-erp',()=>{tab='erp';render()});bind('internal-events',()=>{tab='events';render()});bind('internal-skus',()=>{tab='skus';render()});bind('internal-issues',()=>{tab='issues';render()});
    loadMembers();bind('add-member',()=>editMember());
    const storage=document.createElement('p');storage.id='storage-capacity';storage.className='hint';storage.textContent='正在检查附件存储容量…';$('#content').append(storage);
    request('/api/stock-ops/storage').then(v=>{if(!$('#storage-capacity'))return;storage.textContent=`附件剩余 ${(v.availableBytes/1024**3).toFixed(2)} GB / 总容量 ${(v.totalBytes/1024**3).toFixed(2)} GB。销售与库存记录保存在 ${v.structuredData}。`+(v.warning?' 空间低于20%，请安排扩容。':'');if(v.warning)storage.classList.add('error');}).catch(e=>{if($('#storage-capacity'))storage.textContent='容量检查未完成：'+e.message});
    $('#import-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const bundle=JSON.parse(await f.text());if(!Array.isArray(bundle.operations))throw Error('请选择整理后的导入包（operations数组）');const counts={};bundle.operations.forEach(o=>counts[o.action]=(counts[o.action]||0)+1);$('#import-preview').innerHTML=`<p class="hint">${escape(f.name)}<br>将导入 ${bundle.operations.length} 条：${escape(JSON.stringify(counts))}</p><details><summary>查看导入内容</summary><pre>${escape(JSON.stringify(bundle,null,2))}</pre></details><br><button id="confirm-import" class="primary">确认导入这些记录</button>`;const key=crypto.randomUUID();bind('confirm-import',async()=>{await command('import',bundle,key);render()});}catch(err){notice(err.message,true)}};
  }
}
let members=[];
async function loadMembers(){try{members=(await request('/api/content-ops/users')).users;if(tab!=='settings')return;$('#members').innerHTML=table(['姓名 / 登录名','内容权限','经营权限','状态',''],members.map(u=>[`${escape(u.name)}<small>${escape(u.username)}</small>`,u.role==='admin'?'管理员':'员工',escape(roleLabels[u.stockRole]||'未分配'),u.disabled?'停用':'启用',`<button data-member="${u.id}">编辑</button>`]));bindAll('[data-member]',el=>editMember(members.find(u=>u.id===el.dataset.member)));}catch(e){if($('#members'))$('#members').textContent=e.message}}
function editMember(u={}){showEditor(u.id?'更新协作成员':'添加协作成员',field('username','登录名（英文/数字/下划线）',u.username)+field('name','显示姓名',u.name)+field('password',u.id?'新密码（留空不变）':'初始密码',undefined,'password',!u.id)+select('role','系统角色',[['employee','员工'],['admin','管理员']],u.role)+select('stockRole','经营协作权限',[['none','未分配'],['customer_service','客服：售后方案、认领与结案'],['warehouse','仓管：实物交接、盘点与出入库'],['pr','PR：博主合作、寄样与库存'],['pr_service','PR＋客服：博主合作与售后'],['content','新媒体运营：销量与库存查阅'],['operations','经营数据运营：SKU、月销与核对'],['marketing','推广查阅（原权限）'],['finance','财务：订货审核收款、工厂发货登记、成本及对账查阅'],['viewer','只读']],u.stockRole)+select('disabled','账号状态',[['false','启用'],['true','停用']],String(!!u.disabled)),async d=>{await request('/api/content-ops/users',{method:'POST',body:JSON.stringify({...d,id:u.id,accountIds:u.accountIds||[],disabled:d.disabled==='true'})});notice('成员已保存。权限变更后需重新登录。')},'这里分配经营岗位；保留原有内容账号分配。PR及PR＋客服使用此个人账号进入博主推广系统。新媒体运营不默认获得库存写入或成本权限。');}
function download(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function csv(name,headers,rows){const cell=v=>{let s=v===null||v===undefined?'':String(v);if(/^[\s]*[=+@-]/.test(s)||/^\d{12,}$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};download(`${name}_${today()}.csv`,'\uFEFF'+[headers,...rows].map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8')}
activate().catch(e=>{$('#login').hidden=false;$('#workspace').hidden=true;$('#login-message').textContent=e.message==='请先登录'?'请输入个人账号和密码。':e.message});

let lastRenderedDay=today();
async function pollShared(){
 if(!user||!state||refreshing||document.hidden||pendingCommands.size)return;
 refreshing=true;
 try{const v=await request('/api/stock-ops/version');if((v.updatedAt!==state.updatedAt||state.week!==inventoryWeek(today()))&&!pendingCommands.size)await refresh();else if(!pendingCommands.size)$('#sync-status').innerHTML=`<i class="live-dot"></i>已同步 · ${state.updatedAt?textDate(state.updatedAt):'尚未登记'}`;if(lastRenderedDay!==today()&&!editing()){lastRenderedDay=today();render();}}
 catch(e){$('#sync-status').textContent='连接未完成，显示最近确认数据；'+e.message;}
 finally{refreshing=false;}
 if(tab==='samples'&&!promotionLoading){try{const v=await request('/api/stock-ops/promotions/version');if(v.updatedAt!==promotionData.updatedAt||Date.now()-promotionFetchedAt>=60000)await loadSamples();}catch(e){const label=$('#promotion-sync-status');if(label)label.textContent='推广同步暂未完成，保留最近确认数据：'+e.message;}}
}
let liveSource=null;
function startLiveSync(){
 liveSource?.close();if(!globalThis.EventSource)return;
 liveSource=new EventSource('/api/stock-ops/stream');
 liveSource.addEventListener('revision',()=>{void pollShared();});
 liveSource.onerror=()=>{if(user)$('#sync-status').textContent='正在恢复实时连接，保留最近确认数据';};
}
setInterval(pollShared,5000);window.addEventListener('focus',pollShared);window.addEventListener('online',pollShared);document.addEventListener('visibilitychange',pollShared);
window.addEventListener('beforeunload',e=>{if(editorBusy||pendingCommands.size){e.preventDefault();e.returnValue='';}});
