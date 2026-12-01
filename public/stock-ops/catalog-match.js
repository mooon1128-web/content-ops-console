import {imageAliasCode} from './product-image-links.js';

const aliases={'PUPU-TAIYAKI':'qp-35','PUPU-TOAST-BAG':'qp-43','PUPU-DONUT-BAG':'qp-44','PUPU-PENCIL':'qp-34','PUPU-SANFEN-COIN':'qp-37'};
const normalize=v=>String(v||'').normalize('NFKC').replace(/\s|[（）()／/·—-]/g,'').toLowerCase();
export function matchCatalogProduct(k={},products=[]){
  const catalog=products;
  const explicit=k.imageProductId||aliases[k.code]||String(k.influencerProductId||'').replace(/^wholesale-/,'');
  let candidates=catalog.filter(p=>p.id===explicit);
  if(!candidates.length){const codes=new Set([k.code,k.barcode,k.erpBarcode,k.costSkuId?.replace(/^SKU-/,'' )].filter(Boolean));candidates=catalog.filter(p=>p.code&&codes.has(p.code));}
  if(!candidates.length){const names=new Set([k.name,k.erpName,[k.erpName,k.erpSpec].filter(Boolean).join('-')].map(normalize).filter(Boolean));candidates=catalog.filter(p=>names.has(normalize(p.name)));}
  // User-confirmed family alias; exact colour only. XC remains a separate ERP SKU.
  if(!candidates.length&&[k.name,k.erpName].some(n=>normalize(n)==='痛包xc')){
    const colour=k.erpSpec||String(k.spec||'').replace(/^颜色\s*[／/]\s*/,''),wanted=normalize('肥士顿痛包系列-'+colour);
    if(colour)candidates=catalog.filter(p=>normalize(p.name)===wanted);
  }
  if(!candidates.length){
    const verified={'场景贴纸甜品屋':'NEW-361615','场景贴纸巧克力屋':'NEW-466774','场景贴纸面包工坊':'NEW-512919','山竹迷你挂件':'NEW-911819','迷你挂件山竹':'NEW-911819'};
    const codes=new Set([k.name,k.erpName,[k.erpName,k.erpSpec].filter(Boolean).join('-')].map(n=>verified[normalize(n)]).filter(Boolean));
    candidates=catalog.filter(p=>codes.has(p.code));
  }
  if(!candidates.length){const code=imageAliasCode(k);if(code)candidates=catalog.filter(p=>p.code===code);}
  return candidates.length===1?candidates[0]:null;
}
