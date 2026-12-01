export function uploadShipmentProof(file,onProgress,{xhrFactory=()=>new XMLHttpRequest()}={}){
  return new Promise((resolve,reject)=>{
    const xhr=xhrFactory();xhr.open('POST','/api/stock-ops/shipment-proof?name='+encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');xhr.timeout=60000;
    xhr.upload.onprogress=e=>onProgress(e.lengthComputable?Math.round(e.loaded/e.total*100):null);
    xhr.onload=()=>{let result;try{result=JSON.parse(xhr.responseText);}catch{return reject(Error('发货凭证上传响应异常，请重试'));}
      if(xhr.status<200||xhr.status>=300)return reject(Error(result.error||'发货凭证上传失败'));
      onProgress(100);resolve(result);
    };
    xhr.onerror=()=>reject(Error('发货凭证上传连接中断，填写内容已保留，请重试'));
    xhr.ontimeout=()=>reject(Error('发货凭证上传超时，填写内容已保留，请重试'));
    xhr.onabort=()=>reject(Error('发货凭证上传已中断'));
    xhr.send(file);
  });
}
