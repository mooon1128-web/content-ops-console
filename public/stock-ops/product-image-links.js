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
  // ERP “约会” = ordering “下午茶”, confirmed by the owner on 2026-12-01.
  'mini印章':{'日期':'PUPU-058','运动':'PUPU-059','咖啡':'PUPU-060','购物':'PUPU-061','学习':'PUPU-062','看书学习':'PUPU-062','奶茶':'PUPU-063','便便':'PUPU-064','例假':'PUPU-065','约会':'PUPU-066','下午茶':'PUPU-066','发薪':'PUPU-067','发薪日':'PUPU-067'},
  '迷你挂件':{'小桔子橘子':'NEW-876778','小橘子':'NEW-876778','小猴子':'NEW-841697','小草莓':'NEW-807703','小青蛙':'NEW-936316','山竹':'NEW-911819','蛋包饭':'NEW-038809'},
  '法棍痛包':{'石墨黑':'BG0019','珍珠白':'BG0020','大象灰':'BG0021','冰川蓝':'BG0022','浆果红':'BG0023','坚果棕':'BG0024','丁香灰紫':'BG0025','月白粉':'NEW-295274'},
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
