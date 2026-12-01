import {matchedProduct,productCatalog} from './sales-ui.js';
import {stampImageReference} from './product-image-links.js';

// Owner's weekly-list grouping: paper goods belong to 手帐; unmatched goods to 文创.
// Preserve ordering-catalog positions inside each category and keep records untouched.
const paperCategory=value=>/^(纸本|纸本类|A6|B5|mini|手帐|手账)$/i.test(String(value||''));
export function inventoryCategory(k={},p=null){
  if([k.name,k.erpName,p?.name].some(n=>String(n||'').includes('叠叠乐'))||paperCategory(k.category)||paperCategory(p?.category))return '手帐';
  if(p?.category)return p.category;
  if(/^(包包|箱包)$/.test(k.category||''))return '箱包';
  return '文创';
}
export function inventoryGroups(skus,products=productCatalog()){
  const categories=[...new Set(products.filter(p=>p.category).map(p=>inventoryCategory({},p)))];
  const ordered=products.map((p,i)=>({p,index:Number.isFinite(p.catalogOrder)?p.catalogOrder:i}))
    .sort((a,b)=>a.index-b.index);
  const position=new Map(ordered.map(({p},i)=>[p.id,i]));
  const matches=new Map(skus.map(k=>{
    const reference=stampImageReference(k);
    return [k.id,matchedProduct(k,products)||(reference?products.find(p=>p.code===reference.catalogCode):null)];
  }));
  const groups=new Map(categories.map(c=>[c,[]]));
  for(const k of skus){
    const p=matches.get(k.id);
    const category=inventoryCategory(k,p);
    if(!groups.has(category))groups.set(category,[]);
    groups.get(category).push(k);
  }
  const rank=k=>position.get(matches.get(k.id)?.id)??Number.MAX_SAFE_INTEGER;
  return [...groups].filter(([,rows])=>rows.length).map(([name,rows])=>({name,rows:rows.sort((a,b)=>rank(a)-rank(b))}));
}
