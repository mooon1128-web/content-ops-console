import {uploadShipmentProof} from './shipment-proof.js';

export function shipmentStatus(order,received,shipped,pending){
  if(order.status==='计划')return '计划未下单';
  if(pending)return '待验收';
  if(received>=order.quantity)return '已收齐';
  if(received>0)return '部分到货';
  if(shipped>=order.quantity)return '已发货待到货';
  return shipped>0?'部分发货':'待发货';
}

export function shipmentProofGallery(proofs,escape){
  return `<div class="shipment-gallery">${(proofs||[]).map(f=>`<a href="/api/stock-ops/shipment-proof?id=${encodeURIComponent(f.id)}" target="_blank" rel="noopener"><img loading="lazy" src="/api/stock-ops/shipment-proof?id=${encodeURIComponent(f.id)}" alt="${escape(f.name)}"><span>${escape(f.name)}</span></a>`).join('')}</div>`;
}

export function showShipmentForm(a,order,shipped){
  const {$,field,area,showEditor,command,today,escape}=a,key=crypto.randomUUID(),files=[],uploaded=new Map();
  const reference='SHIP-'+key;
  showEditor('发货登记 · '+order.reference,
    `<p class="wide hint">下单 ${order.quantity} 件 · 已登记发货 ${shipped} 件 · 尚可登记 ${order.quantity-shipped} 件</p>`+
    field('at','实际发货日期',today(),'date')+field('quantity','本次已发货数量','','number')+
    field('reference','发货单号／物流单号（选填）','','text',false)+
    `<label class="wide">上传发货凭证图片<input id="shipment-proof-files" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="wide muted">可添加工厂发货截图、发货单或物流凭证；最多6张，每张10MB。没有单号时自动生成登记编号。</p><div id="shipment-proof-preview" class="wide shipment-gallery"></div><p id="shipment-upload-progress" class="wide" role="status"></p>`+
    area('note','发货说明（已上传图片可不填）','',false),
    async d=>{
      if(!files.length&&!d.note.trim())throw Error('请上传发货凭证图片或填写发货依据');
      const quantity=Number(d.quantity);
      if(!Number.isSafeInteger(quantity)||quantity<=0||quantity>order.quantity-shipped)throw Error('请填写有效的本次发货数量，累计不能超过下单数量');
      const proofs=[],progress=$('#shipment-upload-progress');
      for(const [i,{file}] of files.entries()){
        if(!uploaded.has(file))uploaded.set(file,await uploadShipmentProof(file,percent=>{progress.textContent=`正在上传凭证 ${i+1} / ${files.length} · ${percent===null?'传输中':percent+'%'}`;}));
        proofs.push(uploaded.get(file));
      }
      progress.textContent=proofs.length?'凭证已就绪，正在保存发货记录…':'正在保存发货记录…';
      return command('purchaseShip',{purchaseId:order.id,at:d.at,quantity,reference:d.reference.trim()||reference,note:d.note,proofs},key);
    },'仓管、财务可登记已发货数量；到货后由仓管另行登记实收。分批发货逐次保存，剩余未发数量继续提醒。');
  const input=$('#shipment-proof-files'),preview=$('#shipment-proof-preview'),progress=$('#shipment-upload-progress');
  function paint(){
    preview.innerHTML=files.map(({file,url},i)=>`<div><img src="${url}" alt="${escape(file.name)}"><small>${escape(file.name)}</small><button type="button" data-remove-proof="${i}">移除</button></div>`).join('');
    preview.querySelectorAll('[data-remove-proof]').forEach(el=>el.onclick=()=>{const [removed]=files.splice(Number(el.dataset.removeProof),1);URL.revokeObjectURL(removed.url);paint();});
  }
  input.onchange=()=>{
    const additions=Array.from(input.files||[]);
    if(files.length+additions.length>6){progress.textContent='每次最多6张凭证，请先移除不需要的图片';input.value='';return;}
    if(additions.some(f=>f.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))){progress.textContent='请选择每张不超过10MB的 JPG、PNG 或 WebP 图片';input.value='';return;}
    files.push(...additions.map(file=>({file,url:URL.createObjectURL(file)})));input.value='';progress.textContent=`已选择 ${files.length} 张凭证，保存记录时上传`;paint();
  };
  $('#editor').addEventListener('close',()=>files.forEach(({url})=>URL.revokeObjectURL(url)),{once:true});
}
