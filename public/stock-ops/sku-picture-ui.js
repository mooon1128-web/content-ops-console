import {productCatalog,productImage,matchedProduct} from './sales-ui.js';

export function uploadSkuImage(file,onProgress,{xhrFactory=()=>new XMLHttpRequest()}={}){
  return new Promise((resolve,reject)=>{
    const xhr=xhrFactory();xhr.open('POST','/api/stock-ops/sku-image?name='+encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');xhr.timeout=90000;
    xhr.upload.onprogress=e=>onProgress(e.lengthComputable?Math.round(e.loaded/e.total*100):null);
    xhr.onload=()=>{let result;try{result=JSON.parse(xhr.responseText);}catch{return reject(Error('图片上传响应异常，请重试'));}
      if(xhr.status<200||xhr.status>=300)return reject(Error(result.error||'图片上传失败'));
      onProgress(100);resolve(result);
    };
    xhr.onerror=()=>reject(Error('图片上传连接中断，所选图片已保留，请重试'));
    xhr.ontimeout=()=>reject(Error('图片上传超时，所选图片已保留，请重试'));
    xhr.onabort=()=>reject(Error('图片上传已中断'));xhr.send(file);
  });
}

export function showSkuPicture(api,k){
  const {$,escape,showEditor,select,command}=api,products=productCatalog().filter(p=>p.image);
  let mode='keep',file=null,uploaded=null,blobUrl='';
  const release=()=>{if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl='';};
  const defaultSku={...k};delete defaultSku.imageFile;delete defaultSku.imageProductId;
  const preview=(image,label)=>{
    $('#sku-picture-preview').innerHTML=image?`<img class="sku-picture-preview" src="${escape(image)}" alt="${escape(label)}">`:'<p class="hint">当前款式尚未匹配到订货图片，可上传本地图片。</p>';
    $('#sku-picture-status').textContent=label;
  };
  showEditor('更换商品图片',`<label class="wide">上传本地图片<input id="sku-picture-file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG、PNG、WebP，每张最多 20MB；选好后预览，保存才会更换。</small></label>`+
    select('productId','或选择订货系统图片',[['','选择商品／款式'],...products.map(p=>[p.id,p.name+' · '+p.code])],k.imageProductId||matchedProduct(k)?.id||'')+
    '<div class="wide"><button id="sku-picture-reset" type="button">恢复默认图</button><p id="sku-picture-status" role="status"></p><div id="sku-picture-preview"></div></div>',async d=>{
      if(mode==='keep')return;
      if(mode==='upload'){
        if(!file)throw Error('请先选择图片');
        uploaded??=await uploadSkuImage(file,n=>{$('#form-message').textContent=n===null?'正在上传图片…':`正在上传图片 ${n}%…`;});
        await command('skuPicture',{skuId:k.id,mode,imageFile:uploaded});
      }else await command('skuPicture',{skuId:k.id,mode,productId:d.productId});
    },'为当前款式选择图片；库存数量和历史记录继续保留。');
  $('#save-editor').textContent='保存图片';
  const catalogInput=$('#editor-fields [name="productId"]'),fileInput=$('#sku-picture-file');catalogInput.required=false;
  $('#editor').addEventListener('close',release,{once:true});
  preview(productImage(k),'当前图片 · '+(k.imageFile?.name||matchedProduct(k)?.name||k.name));
  fileInput.onchange=()=>{
    const next=fileInput.files?.[0];if(!next)return;
    if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>20*1024*1024||!next.size){fileInput.value='';$('#form-message').textContent='请选择不超过20MB的 JPG、PNG 或 WebP 图片。';return;}
    release();mode='upload';file=next;uploaded=null;blobUrl=URL.createObjectURL(next);catalogInput.value='';
    $('#form-message').textContent='';preview(blobUrl,'待保存 · '+next.name);
  };
  catalogInput.onchange=()=>{
    release();file=null;uploaded=null;fileInput.value='';mode=catalogInput.value?'catalog':'keep';
    preview(catalogInput.value?productImage({...defaultSku,imageProductId:catalogInput.value}):productImage(k),catalogInput.value?'待保存 · 订货系统图片':'当前图片');
  };
  $('#sku-picture-reset').onclick=()=>{
    release();mode='reset';file=null;uploaded=null;fileInput.value='';catalogInput.value=matchedProduct(defaultSku)?.id||'';
    preview(productImage(defaultSku),'待保存 · 默认订货图片');
  };
}
