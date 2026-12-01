import {mkdir,writeFile,readFile,stat,statfs,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {imageMime} from './purchase-files.js';
import {roleOf} from './stock-model.js';
const fail=(status,message)=>Object.assign(Error(message),{status});
const validId=id=>/^[a-f0-9-]{36}$/.test(id||'');
const publicMeta=({id,name,mime,bytes})=>({id,name,mime,bytes});
const authorize=user=>{if(!user||!['admin','warehouse','operations'].includes(roleOf(user)))throw fail(403,'商品图片仅管理员、仓管及经营运营可更换');};

// Dedicated image storage: never expose contracts or accept client-provided paths.
export function createSkuImageFiles({dir,readState}){
  async function validate(user,f){
    authorize(user);if(!validId(f?.id))throw fail(400,'商品图片编号无效');
    let meta,info;
    try{meta=JSON.parse(await readFile(join(dir,f.id+'.json'),'utf8'));info=await stat(join(dir,f.id));}
    catch(e){if(e.code==='ENOENT')throw fail(400,'商品图片尚未上传完成，请重新选择');throw e;}
    if(meta.uploadedBy!==user.id||meta.name!==f.name||meta.bytes!==f.bytes||meta.mime!==f.mime)throw fail(400,'商品图片资料不一致，请重新上传');
    if(info.size!==meta.bytes)throw fail(500,'商品图片存储不完整');
    return publicMeta(meta);
  }
  async function handle(request,response,url,user,send){
    if(request.method==='POST'){
      authorize(user);await mkdir(dir,{recursive:true});const capacity=await statfs(dir);
      if(capacity.bavail*capacity.bsize<50*1024*1024)throw fail(507,'图片空间不足，请扩容后上传');
      let size=0;const chunks=[];
      for await(const chunk of request){size+=chunk.length;if(size>20*1024*1024)throw fail(413,'每张商品图片不能超过20MB');chunks.push(chunk);}
      const data=Buffer.concat(chunks);let mime;
      try{mime=imageMime(data);}catch{throw fail(415,'请上传 JPG、PNG 或 WebP 图片');}
      const name=String(url.searchParams.get('name')||'商品图片').replace(/[\x00-\x1f]/g,'').slice(0,200);
      const hash=createHash('sha256').update(String(user.id)).update('\0').update(name).update('\0').update(data).digest('hex');
      const id=`${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;
      const meta={id,name,mime,bytes:size,uploadedBy:user.id};
      async function atomic(target,body){const temp=target+'.'+randomUUID()+'.tmp';try{await writeFile(temp,body,{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}}
      await atomic(join(dir,id),data);await atomic(join(dir,id+'.json'),JSON.stringify(meta));
      send(response,200,await validate(user,meta));return;
    }
    if(request.method==='GET'){
      if(!user||roleOf(user)==='none')throw fail(403,'请先登录经营协作系统');
      const id=url.searchParams.get('id');if(!validId(id))throw fail(400,'商品图片编号无效');
      const state=await readState();
      if(!(state.skus||[]).some(k=>k.imageFile?.id===id))throw fail(404,'图片未关联到商品');
      let data;try{data=await readFile(join(dir,id));}catch(e){if(e.code==='ENOENT')throw fail(404,'商品图片文件不存在');throw e;}
      response.writeHead(200,{'Content-Type':imageMime(data),'Content-Length':data.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});response.end(data);return;
    }
    throw fail(405,'Method not allowed');
  }
  return {handle,validate};
}
