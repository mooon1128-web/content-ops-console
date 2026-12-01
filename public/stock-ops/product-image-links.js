// Exact ERP name/spec aliases to ordering catalog codes; never fuzzy-match colours.
const names={
  '学生娃':'NEW-007717','咖啡师':'PPDL0002','咖啡师娃娃':'PPDL0002',
  '奥利奥耳机包':'QP-036','汉堡包挂件':'QP-013','布丁双肩包痛包':'BG0012',
  '45cm睡衣大娃娃':'GJ0004','大头眼罩':'GJ0003','毛绒头箍':'TS0003',
  '迷你pupu小鼻嘎':'PPDL0008','布丁猫挂件':'PPDL0006','雪人兔':'BBDL0003','宝宝兔':'BBDL0004',
  '七夕兔子':'BBDL0002','小兔子挂件':'BBDL0001','小面包挂件':'PPDL0007',
  '爱心娃娃':'PPDL0005','小苹果娃娃':'PPDL0003','睡衣娃娃':'PPDL0004','面包大厨挂件':'PPDL0001',
  '化妆包':'BG0006','手提包':'BG0007','面包大厨斜跨包':'BG0008',
  '牛仔护照包活页夹':'PUPU-093','小卡包配件':'PUPU-094',
};
const specs={
  // Bag identities confirmed by the owner on 2026-12-01; colour variants stay exact.
  '单肩小金貂大包包':{'白色:现货':'BG0011'},
  'mini美食':{'汉堡':'PUPU-006','便当':'PUPU-009','气泡水':'PUPU-004','布丁':'PUPU-007','舒芙蕾':'PUPU-005','曲奇饼干':'PUPU-008'},
  'mini灰色日常':{'餐具':'PUPU-013','黑板':'PUPU-011','书本':'PUPU-012','照相机':'PUPU-010'},
  '长条板砖':{'春游':'PUPU-021','居家':'PUPU-032','面包店':'PUPU-035','下午茶':'PUPU-033'},
  // ERP “约会” = ordering “下午茶”, confirmed by the owner on 2026-12-01.
  'mini印章':{'日期':'PUPU-058','运动':'PUPU-059','咖啡':'PUPU-060','购物':'PUPU-061','学习':'PUPU-062','看书学习':'PUPU-062','奶茶':'PUPU-063','便便':'PUPU-064','例假':'PUPU-065','约会':'PUPU-066','下午茶':'PUPU-066','发薪':'PUPU-067','发薪日':'PUPU-067'},
  '迷你挂件':{'小桔子橘子':'NEW-876778','小橘子':'NEW-876778','小猴子':'NEW-841697','小草莓':'NEW-807703','小青蛙':'NEW-936316','山竹':'NEW-911819','蛋包饭':'NEW-038809'},
  '法棍痛包':{'石墨黑':'BG0019','珍珠白':'BG0020','大象灰':'BG0021','冰川蓝':'BG0022','浆果红':'BG0023','坚果棕':'BG0024','丁香灰紫':'BG0025','月白粉':'NEW-295274','牛仔粉':'NEW-349559'},
  '毛绒卡套':{'常规款':'KT0001','小苹果':'KT0002','晚安':'KT0003'},
  '卡包':{'小方':'BG0003','大头':'BG0004'},
  '痛包':{'白色':'BG0013','黑色':'BG0014','蓝色':'BG0015','粉色':'BG0016'},
  '冰箱贴相框':{'圣诞款':'PUPU-098','备忘录款':'PUPU-100'},
  'mini生活组':{'粉色书本':'PUPU-017','蓝色被子':'PUPU-018','灰色冰淇淋':'PUPU-019','巧克力水杯':'PUPU-020'},
  'mini灰色':{'摆烂':'PUPU-014','对话框':'PUPU-015','播放器':'PUPU-016'},
  'home胶带':{'pet':'PUPU-054','和纸':'PUPU-055'},
};
const normalize=v=>String(v||'').normalize('NFKC').replace(/\s|[（）()／/·—-]/g,'').toLowerCase();
export function imageAliasCode(k){
  const name=normalize(k.erpName||k.name),spec=normalize(k.erpSpec||String(k.spec||'').replace(/^(颜色|类型)\s*[／/]\s*/,''));
  return specs[name]?.[spec]||names[name]||'';
}

// Colour-specific SKU photographs verified on Taobao items 753955253142 and
// 723744006129 on 2026-12-01. These are display references, NOT product identities:
// black and red ink must retain separate inventory and sales records.
const stampPhotos={
  '中文印章':{
    '黑色:太棒啦':'O1CN0171PxD81PSlfMbOrhR', '黑色:请注意':'O1CN01g4PVsU1PSlfNchkMN',
    '黑色:完成':'O1CN01kTbuxC1PSlfSZUPzG', '黑色:要努力':'O1CN01FyEMkH1PSlfNaiDj8',
    '黑色:叉叉':'O1CN0130vy7g1PSlfNaffX0', '黑色:加油':'O1CN01k6TE6i1PSlfJ7CjT1',
    '红色:太棒啦':'O1CN0176Ky1Q1PSlfNcictM', '红色:请注意':'O1CN01MXi0Ut1PSlfMhYifL',
    '红色:完成':'O1CN0135PiRX1PSlfSRFbO1', '红色:要努力':'O1CN01BvfQfX1PSlfQqS3DH',
    '红色:叉叉':'O1CN01rYrBto1PSlfKj3wIT', '红色:加油':'O1CN01gYp4hV1PSlfEW2DYy',
  },
  '英文印章':{
    '黑色:perfect':'O1CN01x1hlX71PSlbtuy0GG', '黑色:notice':'O1CN01B23uFP1PSlbuylhBJ',
    '黑色:check':'O1CN01jMdMS31PSlbrcWzyM', '黑色:comeon':'O1CN01fg9sry1PSlbm3JG4o',
    '红色:check':'O1CN01w6AnNq1PSleFi9EZi', '红色:notice':'O1CN01ab2UxF1PSleHv26qA',
    '红色:comeon':'O1CN01DJfve51PSleFlKsgk', '红色:perfect':'O1CN01Kd1frG1PSle7MWZK9',
  },
};
const stampCodes={'check':'PUPU-068','notice':'PUPU-069','comeon':'PUPU-070','perfect':'PUPU-071','太棒啦':'PUPU-072','完成':'PUPU-073','叉叉':'PUPU-074','加油':'PUPU-075','要努力':'PUPU-076','请注意':'PUPU-077'};
export function stampImageReference(k={}){
  const name=normalize(k.erpName||k.name),spec=normalize(k.erpSpec||String(k.spec||'').split(/[／/]/).at(-1)).replace('太棒了','太棒啦');
  const file=stampPhotos[name]?.[spec];
  return file?{image:`https://gw.alicdn.com/bao/uploaded/i1/2783811840/${file}_!!2783811840.jpg_.webp`,catalogCode:stampCodes[spec.split(':')[1]]}:null;
}
