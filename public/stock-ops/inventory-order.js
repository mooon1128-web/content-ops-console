import {matchedProduct,productCatalog} from './sales-ui.js';

// Match the ordering portal: category first occurrence, then original catalog position.
// This view never merges SKU records, even when several variants share a catalog photo.
export function inventoryGroups(skus,products=productCatalog()){
  const categories=[...new Set(products.map(p=>p.category).filter(Boolean))];
  const ordered=products.map((p,i)=>({p,index:Number.isFinite(p.catalogOrder)?p.catalogOrder:i}))
    .sort((a,b)=>a.index-b.index);
  const position=new Map(ordered.map(({p},i)=>[p.id,i]));
  const matches=new Map(skus.map(k=>[k.id,matchedProduct(k,products)]));
  const groups=new Map(categories.map(c=>[c,[]])),unmatched=new Map();
  for(const k of skus){
    const p=matches.get(k.id);
    if(p?.category){
      if(!groups.has(p.category))groups.set(p.category,[]);
      groups.get(p.category).push(k);
    }else{
      const category=String(k.category||'未分类');
      if(!unmatched.has(category))unmatched.set(category,[]);
      unmatched.get(category).push(k);
    }
  }
  return [
    ...[...groups].filter(([,rows])=>rows.length).map(([name,rows])=>({name,rows:rows.sort((a,b)=>position.get(matches.get(a.id).id)-position.get(matches.get(b.id).id))})),
    ...[...unmatched].map(([category,rows])=>({name:'待归类 · '+category,rows}))
  ];
}
