import {mkdir,writeFile,readFile,stat,statfs,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {imageMime} from './purchase-files.js';
const fail=(status,message)=>Object.assign(Error(message),{status});
const allowed=user=>user?.role==='admin'||['warehouse','finance','operations'].includes(user?.stockRole);
const validId=id=>/^[a-f0-9-]{36}$/.test(id||'');
const publicMeta=({id,name,mime,bytes})=>({id,name,mime,bytes});

// Shipment evidence has separate storage and permissions from private contracts.
export function createShipmentFiles({dir,readState}){
  const authorize=user=>{if(!allowed(user))throw fail(403,'发货凭证仅管理员、仓管、财务及经营运营可操作');};
  async function validate(user,files=[]){
    authorize(user);
    if(!Array.isArray(files)||files.length>6)throw fail(400,'每次发货最多上传6张凭证图片');
    const ids=new Set();
    for(const f of files){
      if(!validId(f?.id)||ids.has(f.id))throw fail(400,'发货凭证编号无效或重复');
      ids.add(f.id);
      let meta,info;
      try{meta=JSON.parse(await readFile(join(dir,f.id+'.json'),'utf8'));info=await stat(join(dir,f.id));}
      catch(e){if(e.code==='ENOENT')throw fail(400,'发货凭证尚未上传完成，请重新选择');throw e;}
      if(meta.uploadedBy!==user.id||meta.name!==f.name||meta.bytes!==f.bytes||meta.mime!==f.mime)throw fail(400,'发货凭证资料不一致，请重新上传');
      if(info.size!==meta.bytes)throw fail(500,'发货凭证存储不完整');
    }
  }
  async function handle(request,response,url,user,send){
    authorize(user);
    if(request.method==='POST'){
      await mkdir(dir,{recursive:true});const capacity=await statfs(dir);
      if(capacity.bavail*capacity.bsize<30*1024*1024)throw fail(507,'发货凭证空间不足，请扩容后上传');
      let size=0;const chunks=[];
      for await(const chunk of request){size+=chunk.length;if(size>10*1024*1024)throw fail(413,'每张发货凭证不能超过10MB');chunks.push(chunk);}
      const data=Buffer.concat(chunks);let mime;
      try{mime=imageMime(data);}catch{throw fail(415,'请上传 JPG、PNG 或 WebP 发货凭证');}
      const name=String(url.searchParams.get('name')||'发货凭证').replace(/[\x00-\x1f]/g,'').slice(0,200);
      const hash=createHash('sha256').update(String(user.id)).update('\0').update(name).update('\0').update(data).digest('hex');
      const id=`${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;
      const meta={id,name,mime,bytes:size,uploadedBy:user.id};
      async function atomic(target,body){const temp=target+'.'+randomUUID()+'.tmp';try{await writeFile(temp,body,{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}}
      await atomic(join(dir,id),data);await atomic(join(dir,id+'.json'),JSON.stringify(meta));
      await validate(user,[meta]);send(response,200,publicMeta(meta));return;
    }
    if(request.method==='GET'){
      const id=url.searchParams.get('id');if(!validId(id))throw fail(400,'发货凭证编号无效');
      const state=await readState();
      if(!(state.purchases||[]).some(o=>(o.shipments||[]).some(r=>(r.proofs||[]).some(f=>f.id===id))))throw fail(404,'发货凭证未关联到补货批次');
      let data;try{data=await readFile(join(dir,id));}catch(e){if(e.code==='ENOENT')throw fail(404,'发货凭证文件不存在');throw e;}
      const mime=imageMime(data);
      response.writeHead(200,{'Content-Type':mime,'Content-Length':data.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':`inline; filename="shipment.${mime==='image/png'?'png':mime==='image/webp'?'webp':'jpg'}"`});response.end(data);return;
    }
    throw fail(405,'Method not allowed');
  }
  return {handle,validate};
}
