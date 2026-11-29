import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,statfs} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import nodemailer from 'nodemailer';
import {hasStockRole} from './stock-model.js';
import RecordOps from '../public/content-ops/ops-core.cjs';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const hash=v=>createHash('sha256').update(v).digest('hex');
const active=u=>u&&!u.disabled&&hasStockRole(u,'admin','pr');
const terminal=new Set(['accepted','failed','unknown','cancelled']);
const blank=()=>({accounts:{},files:{},batches:[],updatedAt:'1970-01-01T00:00:00.000Z'});
const text=(v,max)=>typeof v==='string'&&v.length<=max?v.trim():'';
export function emailAddress(value){
  const s=text(value,254).toLowerCase();
  if(!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(s)||s.includes('..'))throw fail(422,'请填写单个有效邮箱地址');
  return s;
}
export function providerFor(provider,email){
  const domain=emailAddress(email).split('@')[1];
  const host=provider==='qq'&&['qq.com','foxmail.com'].includes(domain)?'smtp.qq.com':provider==='sina'&&['sina.com','sina.cn'].includes(domain)?`smtp.${domain}`:null;
  if(!host)throw fail(422,'请选择对应的QQ／Foxmail或新浪个人邮箱');
  return {host,port:465,secure:true};
}
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function imageType(b){
  if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if(['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()))return 'image/gif';
  if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'image/webp';
  throw fail(422,'只支持PNG、JPG、GIF或WebP图片');
}
export function mailFailure(error){
  if(error.code==='EAUTH')return {status:'failed',message:'邮箱授权验证失败，请重新绑定授权码'};
  if(error.responseCode>=400&&error.responseCode<600)return {status:'failed',message:`邮箱服务拒绝发送（${error.responseCode}），请核对地址、发信限制及邮箱提示`};
  if(['CONN','EHLO','HELO','AUTH','MAIL FROM','RCPT TO'].includes(error.command)||['EDNS','ECONNECTION'].includes(error.code))return {status:'failed',message:'尚未提交邮件，邮箱连接失败，请核对邮箱服务设置后重试'};
  return {status:'unknown',message:'发送结果未确认，请核对邮箱或联系收件人确认，系统不会自动重发'};
}

// Separate private state: credentials are never part of shared PR data or exports.
export function createMailState({file,remote,stateId}){
  let queue=Promise.resolve();
  async function read(){
    if(remote){const rows=await remote(`/content_ops_state?id=eq.${encodeURIComponent(stateId)}&select=state,updated_at`);return rows?.[0]?{state:rows[0].state,version:rows[0].updated_at}:{state:blank(),version:null};}
    try{return {state:JSON.parse(await readFile(file,'utf8'))};}catch(e){if(e.code==='ENOENT')return {state:blank()};throw e;}
  }
  async function update(fn){
    for(let i=0;i<6;i++){
      const {state,version}=await read(),next=structuredClone(state);
      const result=fn(next);
      next.updatedAt=new Date(Math.max(Date.now(),Date.parse(state.updatedAt)+1)).toISOString();
      if(remote){
        if(!version){await remote('/content_ops_state?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({id:stateId,state:blank(),updated_at:'1970-01-01T00:00:00.000Z'})});continue;}
        const rows=await remote(`/content_ops_state?id=eq.${encodeURIComponent(stateId)}&updated_at=eq.${encodeURIComponent(version)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({state:next,updated_at:next.updatedAt})});
        if(!rows?.length)continue;
      }else{await mkdir(dirname(file),{recursive:true,mode:0o700});const tmp=`${file}.${randomUUID()}.tmp`;await writeFile(tmp,JSON.stringify(next),{mode:0o600});await rename(tmp,file);}
      return result;
    }
    throw fail(409,'邮件记录正在更新，请稍后再试');
  }
  return {read:async()=>(await read()).state,update:fn=>{const work=queue.then(()=>update(fn));queue=work.catch(()=>{});return work;}};
}

export async function recordAcceptedMail(xhsStore,message){
  for(let attempt=0;attempt<4;attempt++){
    const base=await xhsStore.read(),next=structuredClone(base),c=next.creators.find(c=>c.id===message.creatorId);
    if(!c||(c.outreachMailReceiptIds||[]).includes(message.id))return;
    c.outreachMailReceiptIds=[...(c.outreachMailReceiptIds||[]),message.id];
    c.outreachEmailSentAt=message.acceptedAt;c.lastOutreachAt=message.acceptedAt;
    c.outreachEmailSentCount=(Number(c.outreachEmailSentCount)||0)+1;c.outreachEmailSubject=message.subject;
    c.outreachLastMail={id:message.id,from:message.from,to:message.email,at:message.acceptedAt,actor:message.actor,status:'accepted'};
    if(!c.wechat&&['','待建联','草稿已生成','已发出'].includes(c.outreachStatus||''))c.outreachStatus='已发出';
    try{await xhsStore.commit({requestId:`mail-record-${message.id}-${attempt}`,operations:RecordOps.diff(base,next,{creators:'rows'})},message.actor);return;}
    catch(e){if(e.status!==409||attempt===3)throw e;}
  }
}

export function createOutreachMail({store,filesDir,defaultQrPath,readAccess,readCreators,recordAccepted,transportFactory=nodemailer.createTransport,now=()=>Date.now(),intervalMs=5000,autoProcess=true}){
  let running=false,timer;
  let defaultFile;
  const DEFAULT_QR='default-business-qr';
  async function defaultQr(){if(!defaultQrPath)return null;if(!defaultFile){const bytes=await readFile(defaultQrPath);defaultFile={id:DEFAULT_QR,name:'小可-商务对接二维码.jpg',type:imageType(bytes),size:bytes.length,sha256:hash(bytes),shared:true};}return defaultFile;}
  const fileMeta=(s,id)=>id===DEFAULT_QR?defaultFile:s.files[id];
  const filePath=f=>f.id===DEFAULT_QR?defaultQrPath:join(filesDir,f.id);
  const userInfo=u=>({id:u.id,name:u.name,username:u.username});
  async function accessFor(user){const a=await readAccess(),u=a?.users?.find(u=>u.id===user.id);if(!active(u)||u.sessionVersion!==user.sessionVersion)throw fail(403,'当前账号已无发信权限');return a;}
  function encryptionKey(a){if(typeof a?.sessionSecret!=='string'||a.sessionSecret.length<32)throw fail(503,'邮箱加密配置尚未就绪');return Buffer.from(hkdfSync('sha256',Buffer.from(a.sessionSecret),Buffer.from('pupuhome-mail-v1'),Buffer.from('smtp-credentials'),32));}
  function encrypt(secret,a,id){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',encryptionKey(a),iv);c.setAAD(Buffer.from(id));return {iv:iv.toString('base64'),data:Buffer.concat([c.update(secret,'utf8'),c.final()]).toString('base64'),tag:c.getAuthTag().toString('base64')};}
  function decrypt(record,a,id){try{const d=createDecipheriv('aes-256-gcm',encryptionKey(a),Buffer.from(record.iv,'base64'));d.setAAD(Buffer.from(id));d.setAuthTag(Buffer.from(record.tag,'base64'));return Buffer.concat([d.update(Buffer.from(record.data,'base64')),d.final()]).toString('utf8');}catch{throw fail(409,'邮箱授权已失效，请重新绑定');}}
  function transport(account,a,id){return transportFactory({...providerFor(account.provider,account.email),auth:{user:account.email,pass:decrypt(account.secret,a,id)},connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000,tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},logger:false,debug:false});}
  const publicFile=f=>f?{id:f.id,name:f.name,type:f.type,size:f.size,url:`/api/xhs-media/mail/files/${f.id}`} : null;
  const publicAccount=(a,s)=>a?{email:a.email,provider:a.provider,displayName:a.displayName,verifiedAt:a.verifiedAt,version:a.version,qr:publicFile(fileMeta(s,a.qrId)),enabled:a.enabled}:null;
  async function info(user){await accessFor(user);await defaultQr();const s=await store.read();return {account:publicAccount(s.accounts[user.id],s),defaultQr:publicFile(defaultFile),limits:{batch:50,imageBytes:5*1024*1024,images:6,totalBytes:20*1024*1024}};}
  async function bind(user,input){
    const a=await accessFor(user);await defaultQr();const s=await store.read(),old=s.accounts[user.id],email=emailAddress(input.email),provider=input.provider;
    providerFor(provider,email);
    const displayName=text(input.displayName,60)||user.name||user.username;
    if(/[\r\n]/.test(displayName))throw fail(422,'发件人名称不能换行');
    let secret;
    if(input.authorizationCode){if(!/^[a-z0-9]{16}$/i.test(input.authorizationCode))throw fail(422,'请填写邮箱生成的16位授权码');secret=encrypt(input.authorizationCode,a,user.id);}
    else if(old?.email===email&&old.provider===provider)secret=old.secret;
    else throw fail(422,'首次绑定或更换邮箱时需要填写授权码');
    const qrId=input.qrId===undefined?(old?.qrId??defaultFile?.id??''):input.qrId||'';if(qrId&&!(qrId===DEFAULT_QR&&defaultFile)&&s.files[qrId]?.ownerId!==user.id)throw fail(422,'请重新上传当前账号的二维码图片');
    const account={email,provider,displayName,secret,qrId,enabled:true,version:randomUUID(),verifiedAt:new Date(now()).toISOString()};
    const t=transport(account,a,user.id);
    try{await t.verify();}catch(e){throw fail(422,e.code==='EAUTH'?'授权码验证失败，请确认已开启SMTP服务并使用授权码':'暂时无法连接邮箱服务，请确认SMTP已开启后重试');}finally{t.close?.();}
    await store.update(next=>{if((next.accounts[user.id]?.version||'')!==(old?.version||''))throw fail(409,'邮箱设置已在其他页面更新，请刷新后再保存');next.accounts[user.id]=account;});
    return info(user);
  }
  async function disconnect(user){await accessFor(user);await store.update(s=>{delete s.accounts[user.id];for(const b of s.batches.filter(b=>b.actor.id===user.id))for(const m of b.messages)if(m.status==='queued'){m.status='cancelled';m.error='发件邮箱已解绑';}});return {ok:true};}
  async function upload(user,bytes,name){
    await accessFor(user);if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>5*1024*1024)throw fail(413,'每张图片不能超过5MB');const type=imageType(bytes),id=randomUUID();
    await mkdir(filesDir,{recursive:true,mode:0o700});const space=await statfs(filesDir);if(space.bavail*space.bsize<100*1024*1024)throw fail(507,'图片空间不足，请联系管理员');
    const s=await store.read(),used=Object.values(s.files).filter(f=>f.ownerId===user.id).reduce((sum,f)=>sum+f.size,0);if(used+bytes.length>150*1024*1024)throw fail(413,'此账号图片存储已达150MB，请联系管理员扩容');
    const extension={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'}[type];
    const cleanName=(text(name,120)||'图片').replace(/[\\/\r\n\x00-\x1f]/g,'_').replace(/\.[^.]*$/,'');
    const f={id,ownerId:user.id,name:`${cleanName}.${extension}`,type,size:bytes.length,sha256:hash(bytes),at:new Date(now()).toISOString()};
    await writeFile(join(filesDir,id),bytes,{flag:'wx',mode:0o600});await store.update(s=>{s.files[id]=f;});return publicFile(f);
  }
  async function file(user,id){await accessFor(user);await defaultQr();const s=await store.read(),f=fileMeta(s,id);if(!f||!f.shared&&f.ownerId!==user.id&&user.role!=='admin')throw fail(404,'图片不存在或没有权限');const bytes=await readFile(filePath(f));if(hash(bytes)!==f.sha256)throw fail(503,'图片校验失败，请重新上传');return {bytes,type:f.type};}
  const publicBatch=b=>({...b,messages:b.messages.map(({body,...m})=>m)});
  async function history(user){await accessFor(user);const s=await store.read();return {batches:s.batches.filter(b=>b.actor.id===user.id||user.role==='admin').slice(-100).reverse().map(publicBatch)};}
  async function enqueue(user,input){
    await accessFor(user);const requestId=text(input.requestId,100);if(!/^[a-z0-9-]{16,100}$/i.test(requestId))throw fail(422,'缺少有效发送编号');
    if(!Array.isArray(input.drafts)||!input.drafts.length||input.drafts.length>50)throw fail(422,'每批请选择1至50位博主');
    if(!Array.isArray(input.attachmentIds)||input.attachmentIds.some(id=>typeof id!=='string')||input.attachmentIds.length>6)throw fail(422,'图片数量不正确');
    await defaultQr();
    const digest=hash(JSON.stringify({drafts:input.drafts,attachmentIds:input.attachmentIds,accountVersion:input.accountVersion,omitDefaultQr:input.omitDefaultQr===true}));
    const replay=(await store.read()).batches.find(b=>b.id===requestId);
    if(replay){if(replay.actor.id!==user.id||replay.digest!==digest)throw fail(409,'发送编号已用于不同内容');return {batch:publicBatch(replay)};}
    const creators=await readCreators(),selected=new Set(),emails=new Set();
    const messages=input.drafts.map(d=>{
      const c=creators.find(c=>c.id===d.id);if(!c||c.isBlacklisted||c.outreachStatus==='不合适')throw fail(422,'包含已删除、黑名单或不适合建联的达人，请重新选择');
      const email=emailAddress(d.email),subject=text(d.subject,200),body=text(d.body,12000);
      if(!subject||/[\r\n]/.test(subject)||!body)throw fail(422,'请填写完整的邮件标题与正文，标题不能换行');
      if(selected.has(d.id)||emails.has(email))throw fail(422,'本批包含重复博主或重复邮箱，请合并后发送');selected.add(d.id);emails.add(email);
      return {id:randomUUID(),creatorId:c.id,creatorName:c.name,email,subject,body,status:'queued'};
    });
    const result=await store.update(s=>{
      const prior=s.batches.find(b=>b.id===requestId);if(prior){if(prior.actor.id!==user.id||prior.digest!==digest)throw fail(409,'发送编号已用于不同内容');return publicBatch(prior);}
      const account=s.accounts[user.id];if(!account?.enabled||account.version!==input.accountVersion)throw fail(409,'发件邮箱已变化，请重新预览后发送');
      const attachmentIds=[...new Set([input.omitDefaultQr===true?'':account.qrId,...input.attachmentIds].filter(Boolean))];if(attachmentIds.length>6)throw fail(422,'包含固定二维码在内，每封最多6张图片');
      let total=0;for(const id of attachmentIds){const f=fileMeta(s,id);if(!f||!f.shared&&f.ownerId!==user.id)throw fail(422,'图片不存在或不属于当前账号');total+=f.size;}if(total>20*1024*1024)throw fail(413,'单封邮件图片合计不能超过20MB');
      const since=now()-86400000,recent=s.batches.filter(b=>b.actor.id===user.id&&Date.parse(b.createdAt)>since).reduce((n,b)=>n+b.messages.length,0);if(recent+messages.length>200)throw fail(429,'本账号24小时内已提交200封，请稍后发送');
      for(const m of messages){
        const previous=s.batches.flatMap(b=>b.messages).find(x=>(x.creatorId===m.creatorId||x.email===m.email)&&['queued','sending','unknown','accepted'].includes(x.status));
        if(previous)throw fail(409,`${m.creatorName} 已有发送或待核查记录，请先查看发送记录，避免重复邀约`);
      }
      const batch={id:requestId,digest,actor:userInfo(user),sessionVersion:user.sessionVersion,from:{email:account.email,name:account.displayName},accountVersion:account.version,attachmentIds,attachments:attachmentIds.map(id=>publicFile(fileMeta(s,id))),createdAt:new Date(now()).toISOString(),messages};
      s.batches.push(batch);return publicBatch(batch);
    });
    kick();return {batch:result};
  }
  async function cancel(user,id){await accessFor(user);await store.update(s=>{const b=s.batches.find(b=>b.id===id);if(!b||b.actor.id!==user.id&&user.role!=='admin')throw fail(404,'发送批次不存在');for(const m of b.messages)if(m.status==='queued'){m.status='cancelled';m.error='已取消排队';}});return {ok:true};}
  async function recordPending(){
    const s=await store.read();
    for(const b of s.batches)for(const m of b.messages.filter(m=>m.status==='accepted'&&!m.synced)){
      try{await recordAccepted({...m,actor:b.actor,from:b.from.email,batchId:b.id});await store.update(s=>{const current=s.batches.find(x=>x.id===b.id)?.messages.find(x=>x.id===m.id);if(current)current.synced=true;});}
      catch{ /* Retry only the local record update, never an SMTP submission. */ }
    }
  }
  async function tick(){
    if(running)return;running=true;
    try{
      const snapshot=await store.read();
      if(!snapshot.batches.some(b=>b.messages.some(m=>!terminal.has(m.status)))&&!snapshot.batches.some(b=>b.messages.some(m=>m.status==='accepted'&&!m.synced)))return;
      await defaultQr();const a=await readAccess(),creators=await readCreators();let claimed;
      await store.update(s=>{
        claimed=undefined;
        for(const b of s.batches)for(const m of b.messages)if(m.status==='sending'&&now()-Date.parse(m.startedAt)>120000){m.status='unknown';m.error='发送过程曾中断，请核对邮箱或联系收件人确认，系统不会自动重发';}
        outer:for(const b of s.batches)for(const m of b.messages){
          if(m.status!=='queued')continue;
          const u=a?.users?.find(u=>u.id===b.actor.id),account=s.accounts[b.actor.id],c=creators.find(c=>c.id===m.creatorId);
          if(!active(u)||u.sessionVersion!==b.sessionVersion||!account?.enabled||account.version!==b.accountVersion||!c||c.isBlacklisted||c.outreachStatus==='不合适'){
            m.status='cancelled';m.error='账号权限、发件邮箱或达人状态已变化，请重新核对';continue;
          }
          if(account.nextSendAt>now())continue;
          m.status='sending';m.startedAt=new Date(now()).toISOString();m.attemptId=randomUUID();account.nextSendAt=now()+intervalMs;
          claimed={batch:structuredClone(b),message:structuredClone(m),account:structuredClone(account),files:b.attachmentIds.map(id=>fileMeta(s,id))};break outer;
        }
      });
      if(claimed){
        const {batch:b,message:m,account,files}=claimed;let outcome,t,submitted=false;
        try{
          const attachments=[];for(const f of files){if(!f)throw fail(422,'图片已不可用');const content=await readFile(filePath(f));if(hash(content)!==f.sha256)throw fail(422,'图片校验失败');attachments.push({filename:f.name,content,contentType:f.type,cid:`${f.id}@pupu`,contentDisposition:'inline'});}
          t=transport(account,a,b.actor.id);submitted=true;
          const response=await t.sendMail({from:{name:b.from.name,address:b.from.email},to:{name:m.creatorName,address:m.email},subject:m.subject,text:m.body,
            html:`<div style="font-family:sans-serif;line-height:1.7">${escape(m.body).replace(/\n/g,'<br>')}</div>${attachments.map(f=>`<p><img src="cid:${f.cid}" alt="${escape(f.filename)}" style="max-width:600px;width:100%;height:auto"></p>`).join('')}`,
            attachments,messageId:`<${m.id}@${b.from.email.split('@')[1]}>`,disableFileAccess:true,disableUrlAccess:true});
          if(!response.accepted?.some(x=>String(x).toLowerCase()===m.email))outcome={status:'failed',error:'邮箱服务未接受此收件地址'};
          else outcome={status:'accepted',acceptedAt:new Date(now()).toISOString(),messageId:response.messageId||`<${m.id}@${b.from.email.split('@')[1]}>`,error:''};
        }catch(e){const f=submitted?mailFailure(e):{status:'failed',message:'发送前校验失败，请核对邮箱设置与图片'};outcome={status:f.status,error:f.message};}finally{t?.close?.();}
        // A failed result write leaves 'sending'; never resubmit on a lost acknowledgement.
        await store.update(s=>{const current=s.batches.find(x=>x.id===b.id)?.messages.find(x=>x.id===m.id);if(current?.attemptId===m.attemptId)Object.assign(current,outcome);});
      }
      await recordPending();
    }finally{running=false;}
  }
  function kick(){if(autoProcess)void tick().catch(()=>console.warn('Outreach mail processing deferred; no automatic resubmission'));}
  return {info,bind,disconnect,upload,file,history,enqueue,cancel,tick,
    start(){timer=setInterval(kick,intervalMs);timer.unref?.();kick();},stop(){clearInterval(timer);}};
}
