import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {createMailState,createOutreachMail,providerFor,mailFailure,recordAcceptedMail} from '../content-ops/outreach-mail.js';
import {createXhsStore} from '../content-ops/xhs-store.js';
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE8sAAAAASUVORK5CYII=','base64');
const user={id:'pr-a',name:'PR A',username:'pr-a',role:'employee',stockRole:'pr',sessionVersion:1};
const other={...user,id:'pr-b',name:'PR B'};
const admin={...user,id:'admin',role:'admin'};
async function fixture(extra={}){
 const dir=await mkdtemp(join(tmpdir(),'outreach-mail-test-')),file=join(dir,'mail.json'),qr=join(dir,'qr.png');await writeFile(qr,image);
 let time=Date.parse('2026-11-29T06:00:00Z'),mode='ok',calls=[],recordCalls=[],recordError=false;
 const access={sessionSecret:'test-secret-'.repeat(6),users:[structuredClone(user),structuredClone(other),structuredClone(admin)]},creators=[{id:'c1',name:'Creator One',email:'one@example.com'},{id:'c2',name:'Creator Two',email:'two@example.com'}];
 const store=createMailState({file});
 const config={store,filesDir:join(dir,'images'),defaultQrPath:qr,readAccess:async()=>access,readCreators:async()=>creators,recordAccepted:async m=>{recordCalls.push(m);if(recordError)throw Error('sync offline');},now:()=>time,autoProcess:false,transportFactory:opts=>({verify:async()=>{assert.equal(opts.auth.pass,'abcdefghijklmnop');if(mode==='auth')throw Object.assign(Error('secret-sensitive'),{code:'EAUTH'});},sendMail:async m=>{calls.push(m);if(mode==='unknown')throw Object.assign(Error('lost reply'),{code:'ETIMEDOUT',command:'DATA'});if(mode==='reject')throw Object.assign(Error('rejected'),{responseCode:550});return {accepted:[m.to.address],messageId:m.messageId};},close(){}}),...extra};
 const mail=createOutreachMail(config);
 const bind=(who=user,changes={})=>mail.bind(who,{email:who.id==='pr-b'?'second@sina.cn':'sender@qq.com',provider:who.id==='pr-b'?'sina':'qq',displayName:who.name,authorizationCode:'abcdefghijklmnop',...changes});
 const input=async(id='c1',changes={})=>({requestId:randomUUID(),drafts:[{id,email:id==='c1'?'one@example.com':'two@example.com',subject:'邀请合作',body:'你好\n欢迎合作 <script>alert(1)</script>'}],attachmentIds:[],accountVersion:(await mail.info(user)).account.version,...changes});
 return {dir,file,store,mail,config,bind,input,access,creators,calls,recordCalls,mode:v=>mode=v,advance:n=>time+=n,recordError:v=>recordError=v,close:async()=>{mail.stop();await rm(dir,{recursive:true,force:true});}};
}
test('binding verifies without sending; secrets encrypted and scoped per user',async()=>{
 const f=await fixture();try{
 const result=await f.bind();assert.equal(f.calls.length,0);assert.equal(result.account.qr.id,'default-business-qr');
 assert.doesNotMatch(JSON.stringify(result),/abcdefghijklmnop|secret/);assert.doesNotMatch(await readFile(f.file,'utf8'),/abcdefghijklmnop/);
 assert.equal((await f.mail.info(other)).account,null);
 f.mode('auth');await assert.rejects(f.bind(user,{authorizationCode:'ponmlkjihgfedcba'}));assert.equal((await f.mail.info(user)).account.version,result.account.version);
 await assert.rejects(f.bind(user,{email:'sender@evil.test'}),{status:422});
 }finally{await f.close();}
});
test('default QR plus additional image send once; receipt replay returns same batch even if creator subsequently deleted',async()=>{
 const f=await fixture();try{
 await f.bind();const uploaded=await f.mail.upload(user,image,'产品图.png');const input=await f.input('c1',{attachmentIds:[uploaded.id]});
 await Promise.all([f.mail.enqueue(user,input),f.mail.enqueue(user,input)]);await f.mail.tick();assert.equal(f.calls.length,1);assert.equal(f.calls[0].attachments.length,2);
 assert.match(f.calls[0].html,/&lt;script&gt;/);assert.equal(f.calls[0].disableUrlAccess,true);assert.equal(f.calls[0].attachments[0].content.equals(image),true);
 f.creators.splice(0,1);const replay=await f.mail.enqueue(user,input);assert.equal(replay.batch.messages[0].status,'accepted');assert.equal(f.calls.length,1);
 assert.equal((await f.mail.history(other)).batches.length,0);assert.equal((await f.mail.history(admin)).batches.length,1);
 assert.equal(f.recordCalls.length,1);assert.equal(f.recordCalls[0].actor.id,user.id);
 }finally{await f.close();}
});
test('remove default for one send and permanently disable default both work',async()=>{
 const f=await fixture();try{
 await f.bind();await f.mail.enqueue(user,await f.input('c1',{omitDefaultQr:true}));await f.mail.tick();assert.equal(f.calls[0].attachments.length,0);
 await f.bind(user,{qrId:'',authorizationCode:''});f.advance(6000);await f.mail.enqueue(user,await f.input('c2'));await f.mail.tick();assert.equal(f.calls[1].attachments.length,0);assert.equal((await f.mail.info(user)).account.qr,null);
 }finally{await f.close();}
});
test('private pictures, blacklists, duplicate recipients, headers and account changes validated',async()=>{
 const f=await fixture();try{
 await f.bind();const imageFile=await f.mail.upload(other,image,'private.png');await assert.rejects(f.mail.file(user,imageFile.id),{status:404});
 await assert.rejects(f.mail.enqueue(user,await f.input('c1',{attachmentIds:[imageFile.id]})),{status:422});
 await assert.rejects(f.mail.upload(user,Buffer.from('<svg>not an image</svg>'),'bad.png'),{status:422});
 const i=await f.input();i.drafts[0].subject='Hi\r\nBcc: evil@example.com';await assert.rejects(f.mail.enqueue(user,i),{status:422});
 const d=await f.input();d.drafts.push({...d.drafts[0],id:'c2'});await assert.rejects(f.mail.enqueue(user,d),{status:422});
 const old=await f.input();await f.bind();await assert.rejects(f.mail.enqueue(user,old),{status:409});
 f.creators[0].isBlacklisted=true;await assert.rejects(f.mail.enqueue(user,await f.input()),{status:422});assert.equal(f.calls.length,0);
 }finally{await f.close();}
});
test('accepted receipt blocks another request across PRs; transient sync retry never sends again',async()=>{
 const f=await fixture();try{
 await f.bind();f.recordError(true);await f.mail.enqueue(user,await f.input());await f.mail.tick();assert.equal(f.calls.length,1);
 await assert.rejects(f.mail.enqueue(user,await f.input()),{status:409});f.recordError(false);await f.mail.tick();assert.equal(f.calls.length,1);assert.equal(f.recordCalls.length,2);
 const state=await f.store.read();assert.equal(state.batches[0].messages[0].synced,true);
 }finally{await f.close();}
});
test('uncertain SMTP acknowledgement and process restart never automatically resend',async()=>{
 const f=await fixture();try{
 await f.bind();f.mode('unknown');await f.mail.enqueue(user,await f.input());await f.mail.tick();assert.equal((await f.mail.history(user)).batches[0].messages[0].status,'unknown');
 await f.mail.tick();assert.equal(f.calls.length,1);assert.equal(f.recordCalls.length,0);
 await f.mail.enqueue(user,await f.input('c2'));await f.store.update(s=>{const m=s.batches[1].messages[0];m.status='sending';m.startedAt='2026-11-28T00:00:00Z';m.attemptId='old';});
 await createOutreachMail(f.config).tick();assert.equal(f.calls.length,1);assert.equal((await f.store.read()).batches[1].messages[0].status,'unknown');
 }finally{await f.close();}
});
test('failed requests can be corrected and queued mail is cancelled on revocation',async()=>{
 const f=await fixture();try{
 await f.bind();f.mode('reject');await f.mail.enqueue(user,await f.input());await f.mail.tick();assert.equal((await f.mail.history(user)).batches[0].messages[0].status,'failed');
 f.mode('ok');f.advance(6000);await f.mail.enqueue(user,await f.input());f.access.users[0].disabled=true;await f.mail.tick();assert.equal(f.calls.length,1);assert.equal((await f.store.read()).batches[1].messages[0].status,'cancelled');
 await assert.rejects(f.mail.info(user),{status:403});
 }finally{await f.close();}
});
test('recording accepted mail is idempotent, preserves unrelated data and does not downgrade replied status',async()=>{
 const f=await fixture();try{
 const file=join(f.dir,'xhs.json');await writeFile(file,JSON.stringify({creators:[{id:'c1',name:'Creator',notes:'keep',outreachStatus:'已回复',outreachEmailSentCount:2}],placements:[],customCreatorTypes:[],monthlyBudgets:{},updatedAt:'2026-01-01T00:00:00Z'}));const store=createXhsStore({file});
 const m={id:randomUUID(),creatorId:'c1',acceptedAt:'2026-11-29T06:00:00Z',subject:'Invite',from:'sender@qq.com',email:'one@example.com',actor:user};
 await recordAcceptedMail(store,m);await recordAcceptedMail(store,m);const c=(await store.read()).creators[0];assert.equal(c.outreachEmailSentCount,3);assert.equal(c.outreachStatus,'已回复');assert.equal(c.notes,'keep');assert.equal(c.outreachMailReceiptIds.length,1);
 }finally{await f.close();}
});
test('two workers with remote CAS claim a queue message exactly once',async()=>{
 let row=null;
 const remote=async(path,options={})=>{await new Promise(r=>setImmediate(r));if(!options.method)return row?[structuredClone(row)]:[];
 if(options.method==='POST'){row??=JSON.parse(options.body);return [];}
 const expected=new URL('http://local'+path).searchParams.get('updated_at').slice(3);if(row.updated_at!==expected)return [];
 row={...row,...JSON.parse(options.body)};return [structuredClone(row)];};
 const store=createMailState({remote,stateId:'private-mail'}),f=await fixture({store});try{
 await f.bind();await f.mail.enqueue(user,await f.input());const second=createOutreachMail({...f.config,store:createMailState({remote,stateId:'private-mail'})});
 await Promise.all([f.mail.tick(),second.tick()]);assert.equal(f.calls.length,1);assert.equal(row.state.batches[0].messages[0].status,'accepted');
 }finally{await f.close();}
});
test('MIME email embeds QR as an image using its original bytes',async()=>{
 const transport=nodemailer.createTransport({streamTransport:true,buffer:true});const result=await transport.sendMail({from:'sender@qq.com',to:'one@example.com',subject:'二维码',text:'你好',html:'<p>你好</p><img src="cid:qr@pupu">',attachments:[{filename:'二维码.png',content:image,contentType:'image/png',cid:'qr@pupu'}],disableFileAccess:true,disableUrlAccess:true});
 const mime=result.message.toString();assert.match(mime,/Content-ID: <qr@pupu>/);assert.match(mime,/Content-Type: image\/png/);assert.match(mime,/multipart\/related/);
 assert.equal(providerFor('sina','x@sina.cn').host,'smtp.sina.cn');assert.equal(mailFailure({code:'ETIMEDOUT',command:'DATA'}).status,'unknown');
});

test('lost result persistence never retries SMTP after restart',async()=>{
 const f=await fixture();try{
 await f.bind();await f.mail.enqueue(user,await f.input());let writes=0;const original=f.config.store;
 const flaky={read:original.read,update:fn=>{writes++;if(writes===2)throw Error('database disconnected after SMTP acceptance');return original.update(fn);}};
 await assert.rejects(createOutreachMail({...f.config,store:flaky}).tick());assert.equal(f.calls.length,1);assert.equal((await original.read()).batches[0].messages[0].status,'sending');
 f.advance(121000);await createOutreachMail(f.config).tick();assert.equal(f.calls.length,1);assert.equal((await original.read()).batches[0].messages[0].status,'unknown');
 }finally{await f.close();}
});
test('QQ/Sina bind supports PR service accounts and disallows unrelated roles',async()=>{
 const f=await fixture();try{
 f.access.users[0].stockRole='pr_service';await f.bind();
 f.access.users[0].stockRole='warehouse';await assert.rejects(f.mail.info(user),{status:403});
 assert.deepEqual(providerFor('qq','a@foxmail.com'),{host:'smtp.qq.com',port:465,secure:true});assert.throws(()=>providerFor('qq','a@example.com'));
 }finally{await f.close();}
});
test('opening a system mail draft never records an accepted email or a send count',async()=>{
 const {default:vm}=await import('node:vm'),source=await readFile(new URL('../public/xhs-media/app.js',import.meta.url),'utf8');
 const updates=[],messages=[],ctx=vm.createContext({console,window:{location:{}},setTimeout:fn=>fn(),document:{},crypto:{randomUUID}});
 vm.runInContext(source.slice(0,source.lastIndexOf('  startSharedApp().catch('))+`globalThis.setup=(update,notice)=>{outreachDraftsFromDialog=()=>[{id:'c1',email:'one@example.com',subject:'Invite',body:'Body'}];updateCreatorsFromOutreachDrafts=update;toast=notice;};globalThis.openDrafts=openCreatorMailDrafts;})();`,ctx);
 ctx.setup((...args)=>updates.push(args),m=>messages.push(m));ctx.openDrafts();assert.equal(updates[0][1],'草稿已生成');assert.equal(updates[0][2],undefined);assert.match(messages[0],/尚未记录为已发送/);
});
