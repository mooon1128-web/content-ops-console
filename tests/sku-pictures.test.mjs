import test from 'node:test';
import assert from 'node:assert/strict';
import {matchedProduct,productPresentation} from '../public/stock-ops/sales-ui.js';
import {inventoryProducts} from '../public/stock-ops/inventory-products.js';
import {inventoryGroups} from '../public/stock-ops/inventory-order.js';
import {stampImageReference} from '../public/stock-ops/product-image-links.js';
import {wholesaleProducts} from '../public/stock-ops/wholesale-products.js';

test('confirmed bag aliases match only their exact colours',()=>{
  const products=[...wholesaleProducts,{id:'pink',code:'NEW-349559',name:'法棍包系列-蜜桃粉（仿牛仔皮革）',category:'箱包',image:'https://example.com/pink.jpg'}];
  const pink={id:'pink-source',name:'法棍痛包',erpSpec:'牛仔粉'},white={id:'white-source',name:'单肩小金貂大包包',erpSpec:'白色：现货'};
  assert.equal(matchedProduct(pink,products).code,'NEW-349559');
  assert.equal(matchedProduct(white,products).code,'BG0011');
  assert.equal(matchedProduct({...white,erpSpec:'黑色：现货'},products),null);
  assert.equal(matchedProduct({...pink,erpSpec:'粉色'},products),null);
  assert.deepEqual(inventoryGroups([pink,white],products).map(g=>g.name),['箱包']);
  assert.ok(productPresentation(white,products).image);assert.ok(productPresentation(pink,products).image);
});

test('all 21 mini notes and 10 mini stamp styles have exact pictures',()=>{
  const families={
    mini美食:['汉堡','便当','气泡水','布丁','舒芙蕾','曲奇饼干'],
    mini灰色日常:['餐具','黑板','书本','照相机'],
    长条板砖:['春游','居家','面包店','下午茶'],
    mini生活组:['粉色书本','蓝色被子','灰色冰淇淋','巧克力水杯'],
    mini灰色:['摆烂','播放器','对话框'],
    mini印章:['日期','运动','咖啡','购物','学习','奶茶','便便','例假','约会','发薪'],
  };
  const skus=Object.entries(families).flatMap(([name,specs])=>specs.map(erpSpec=>({id:name+erpSpec,name,erpSpec})));
  const images=skus.map(k=>productPresentation(k).image);
  assert.equal(images.length,31);assert.equal(new Set(images).size,31);
  assert.ok(images.every(url=>url.startsWith('https://')&&!/placeholder/.test(url)));
  assert.equal(matchedProduct({name:'mini美食',erpSpec:'气泡水'}).code,'PUPU-004');
  assert.equal(matchedProduct({name:'mini美食',erpSpec:'未确认款'}),null);
});

test('20 coloured stamp SKUs keep separate inventory while sharing catalog category/order',()=>{
  const skus=Object.entries({中文印章:['太棒了','请注意','完成','要努力','叉叉','加油'],英文印章:['notice','perfect','come on','check']})
    .flatMap(([name,styles])=>styles.flatMap(style=>['黑色','红色'].map(colour=>({id:name+colour+style,name,erpSpec:colour+'：'+style}))));
  const before=structuredClone(skus),images=skus.map(k=>productPresentation(k).image);
  assert.equal(new Set(images).size,20);assert.ok(images.every(url=>url.startsWith('https://gw.alicdn.com/')));
  assert.equal(inventoryProducts(skus,[],wholesaleProducts).length,20);
  assert.deepEqual(inventoryGroups(skus,wholesaleProducts).map(g=>g.name),['手帐']);
  assert.deepEqual(skus,before);
  assert.equal(stampImageReference({name:'中文印章',erpSpec:'蓝色：完成'}),null);
  assert.equal(stampImageReference({name:'中文印章',erpSpec:'黑色：太棒了'}).image,stampImageReference({name:'中文印章',erpSpec:'黑色：太棒啦'}).image);
  const upload={...skus[0],imageFile:{id:'11111111-1111-4111-8111-111111111111'}};
  assert.match(productPresentation(upload).image,/^\/api\/stock-ops\/sku-image/);
});
