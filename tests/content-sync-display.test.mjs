import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import RecordOps from '../public/content-ops/ops-core.cjs';
const app=await readFile(new URL('../public/content-ops/app.js',import.meta.url),'utf8');
const oldAppPath=process.env.CONTENT_SYNC_BEFORE_APP;
const source=oldAppPath?await readFile(oldAppPath,'utf8'):app;
const sync=await readFile(new URL('../public/content-ops/sync-core.js',import.meta.url),'utf8');
const seed={accounts:[{id:'a',name:'工作室'}],posts:[{id:'one',accountId:'a',headline:'选题一',scheduledAt:'2026-11-23T20:30'},{id:'two',accountId:'a',headline:'选题二',scheduledAt:'2026-11-29T20:30'}],titles:[],products:[],updatedAt:'2026-12-05T08:00:00.000Z'};
const reply=(data,status=200)=>({ok:status===200,status,json:async()=>structuredClone(data)});
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:v=>resolve(v)}};
function client(network){
 let visible=structuredClone(seed),dialog=false,stats=false,next=0;
 const timers=new Map(),listeners=new Map(),notices=[],store=new Map();
 const c=vm.createContext({structuredClone,AbortSignal,RecordOps,fetch:network,
   localStorage:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)},
   setTimeout:(f,ms)=>{timers.set(++next,{f,ms});return next},clearTimeout:id=>timers.delete(id),setInterval:()=>1,clearInterval(){},
   $:sel=>sel==='dialog[open]'&&dialog?{}:sel==='.stats-inline-input'&&stats?{}:null,
   hydrateControls(){},renderAll(){visible=structuredClone(c.inspect().state)},toast:m=>notices.push(m),
   window:{addEventListener(){}},document:{hidden:false,addEventListener:(k,fn)=>listeners.set(k,fn)},ContentOpsAccess:{expired(){}}
 });
 vm.runInContext(sync,c);
 vm.runInContext(`const STORAGE_KEY='state',PENDING_KEY='pending',API_URL='/state',isFileMode=false,deviceId='test',STATE_REFRESH_INTERVAL_MS=5000;
 let sessionUser={id:'user'},sessionEpoch=0,refreshListenersBound=false,refreshTimer=null,refreshInFlight=null,remoteRenderPending=false;
 let state=${JSON.stringify(seed)},syncedState=${JSON.stringify(seed)},lastSyncedStateAt=state.updatedAt;
 let saveTimer=null,saveInFlight=false,hasPendingChanges=false,syncConflict=false,editVersion=0,apiOnline=true,hasLoadedRemoteState=true,syncFailureCount=0,localCacheUnavailable=false,pendingBackupUnavailable=false;
 const normalizeState=s=>s;function updateStorageStatus(){}
 ${source.slice(source.indexOf('  function keepPendingChanges()'),source.indexOf('  let refreshTimer'))}
 ${source.slice(source.indexOf('  function queueSave('),source.indexOf('  async function resolveSyncConflict()'))}
 ${source.slice(source.indexOf('  function startRemoteRefresh()'),source.indexOf('  async function migrateFileData()'))}
 globalThis.inspect=()=>({state,lastSyncedStateAt,hasPendingChanges,saveInFlight,syncConflict,remoteRenderPending});
 globalThis.edit=fn=>{fn(state);scheduleSave()};globalThis.flush=()=>{clearTimeout(saveTimer);saveTimer=null;return saveState()};globalThis.refresh=refreshRemoteState;globalThis.start=startRemoteRefresh;
 globalThis.markConflict=()=>{syncConflict=true};globalThis.switchSession=()=>{sessionEpoch++;state={posts:[]};syncedState=null;lastSyncedStateAt='';refreshInFlight=null};`,c);
 return {c,notices,get visible(){return visible},setDialog:v=>dialog=v,setStats:v=>stats=v,close:()=>{dialog=false;listeners.get('close')?.({})},tick:async()=>{for(const [id,t] of [...timers]){timers.delete(id);await t.f();}await new Promise(r=>setImmediate(r));}};
}

test('save acknowledgment redraws independent remote edits, even when later version polls are unchanged',async()=>{
 let shared=structuredClone(seed);shared.posts[1].scheduledAt='2026-12-04T20:30';shared.updatedAt='2026-12-05T08:31:00.000Z';
 const a=client(async(url,o={})=>{if(o.method==='PATCH'){shared={...RecordOps.apply(shared,JSON.parse(o.body).operations,{posts:'rows'}),updatedAt:'2026-12-05T08:32:00.000Z'};return reply({state:shared,updatedAt:shared.updatedAt})}return reply(url==='/state'?shared:{updatedAt:shared.updatedAt})});
 a.c.edit(s=>s.posts[0].scheduledAt='2026-12-02T20:30');await a.c.flush();
 assert.equal(a.c.inspect().state.posts[1].scheduledAt,'2026-12-04T20:30');assert.equal(a.visible.posts[1].scheduledAt,'2026-12-04T20:30');
 await a.c.refresh();assert.equal(a.visible.posts[0].scheduledAt,'2026-12-02T20:30');assert.equal(a.c.inspect().hasPendingChanges,false);
});

test('an older refresh response cannot roll back a completed save',async()=>{
 const held=deferred(),started=deferred();let shared={...structuredClone(seed),updatedAt:'2026-12-05T08:01:00.000Z'};
 const a=client(async(url,o={})=>{if(o.method==='PATCH'){shared={...RecordOps.apply(shared,JSON.parse(o.body).operations,{posts:'rows'}),updatedAt:'2026-12-05T08:32:00.000Z'};return reply({state:shared,updatedAt:shared.updatedAt})}if(url==='/state'){const snapshot=structuredClone(shared);started.resolve();await held.promise;return reply(snapshot)}return reply({updatedAt:shared.updatedAt})});
 const loading=a.c.refresh();await started.promise;a.c.edit(s=>s.posts[0].scheduledAt='2026-12-02T20:30');await a.c.flush();held.resolve();await loading;
 assert.equal(a.c.inspect().state.posts[0].scheduledAt,'2026-12-02T20:30');assert.equal(a.c.inspect().lastSyncedStateAt,'2026-12-05T08:32:00.000Z');assert.equal(a.visible.posts[0].scheduledAt,'2026-12-02T20:30');
});

test('save replies never overwrite an open editor, and closing it immediately redraws the new list',async()=>{
 const held=deferred();const a=client(async(url,o={})=>{if(o.method==='PATCH'){await held.promise;const shared=RecordOps.apply(seed,JSON.parse(o.body).operations,{posts:'rows'});shared.posts[1].scheduledAt='2026-12-04T20:30';shared.updatedAt='2026-12-05T08:32:00.000Z';return reply({state:shared,updatedAt:shared.updatedAt})}return reply({updatedAt:'2026-12-05T08:32:00.000Z'})});
 a.c.start();a.c.edit(s=>s.posts[0].scheduledAt='2026-12-02T20:30');const saving=a.c.flush();a.setDialog(true);held.resolve();await saving;
 assert.equal(a.visible.posts[1].scheduledAt,seed.posts[1].scheduledAt);assert.equal(a.c.inspect().remoteRenderPending,true);
 a.close();assert.equal(a.visible.posts[1].scheduledAt,'2026-12-04T20:30');assert.equal(a.c.inspect().remoteRenderPending,false);
});

test('an editor opened during a network read keeps its draft; closing triggers a fresh read',async()=>{
 const held=deferred(),started=deferred();const remote={...structuredClone(seed),updatedAt:'2026-12-05T08:32:00.000Z'};remote.posts[1].scheduledAt='2026-12-04T20:30';let reads=0;
 const a=client(async url=>{if(url==='/state'){reads++;started.resolve();await held.promise;return reply(remote)}return reply({updatedAt:remote.updatedAt})});
 a.c.start();const loading=a.c.refresh();await started.promise;a.setDialog(true);held.resolve();await loading;assert.equal(a.c.inspect().state.posts[1].scheduledAt,seed.posts[1].scheduledAt);
 a.close();await a.c.refresh();assert.equal(reads,2);assert.equal(a.visible.posts[1].scheduledAt,'2026-12-04T20:30');
});

test('focus, timer and manual refresh share one request; manual refresh can redraw the same revision',async()=>{
 const held=deferred();let calls=0;const a=client(async url=>{calls++;await held.promise;return reply(url==='/state'?seed:{updatedAt:seed.updatedAt})});
 const p=a.c.refresh(),q=a.c.refresh(),r=a.c.refresh();held.resolve();await Promise.all([p,q,r]);assert.equal(calls,1);
 await a.c.refresh({force:true});assert.equal(calls,3);assert.equal(a.visible.posts[0].scheduledAt,seed.posts[0].scheduledAt);
});

test('refresh does not discard unsent or conflicting work, and old sessions cannot replace a new login',async()=>{
 let calls=0;const a=client(async()=>{calls++;return reply(seed)});a.c.edit(s=>s.posts[0].headline='保留本机');await a.c.refresh({force:true});assert.equal(calls,0);assert.equal(a.c.inspect().state.posts[0].headline,'保留本机');
 a.c.markConflict();await a.c.refresh({force:true});assert.equal(calls,0);assert.match(a.notices.at(-1),/冲突/);
 const held=deferred();const b=client(async()=>{await held.promise;return reply({updatedAt:'2026-12-05T08:32:00.000Z'})});const loading=b.c.refresh();b.c.switchSession();held.resolve();await loading;assert.equal(b.c.inspect().state.posts.length,0);
});
