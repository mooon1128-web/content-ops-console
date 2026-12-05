import {inventoryPoint} from './inventory-estimate.js?v=20261205-inventory-cutoff-v1';
import {matchCatalogProduct} from './catalog-match.js';

// The ordering catalog defines physical products. Source archives and observations
// remain untouched; shared photographs alone never establish product identity.
export function inventoryProducts(skus,observations=[],products=[]){
  const groups=new Map(),recorded=new Set(observations.map(r=>r.skuId));
  for(const sku of skus){
    const product=matchCatalogProduct(sku,products),key=product?'product:'+product.id:'sku:'+sku.id;
    if(!groups.has(key))groups.set(key,{product,members:[]});
    groups.get(key).members.push(sku);
  }
  return [...groups.values()].map(group=>({...group,sku:group.members.find(k=>recorded.has(k.id))||group.members[0]}));
}

// A weekly count is a point-in-time observation, never a sum of archived SKUs.
export function productInventory(group,records){
  const values=group.members.map(k=>records.get(k.id)).filter(Boolean).sort((a,b)=>
    Date.parse(inventoryPoint(b))-Date.parse(inventoryPoint(a))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||Number(b.skuId===group.sku.id)-Number(a.skuId===group.sku.id));
  const record=values[0];
  return {record,conflict:record&&values.some(r=>r.date===record.date&&r.available!==record.available)};
}
