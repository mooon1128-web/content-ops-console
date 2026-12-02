// Presentation only: keep stored order/line identities and shipment quantities intact.
export const extrasFirst=lines=>[...lines.filter(l=>l.kind==='extra'),...lines.filter(l=>l.kind!=='extra')];
export function wholesaleLineLabel(line,escape){
  return line.kind==='extra'?`<span class="wholesale-extra-label"><b class="wholesale-extra-badge">附加项</b> ${escape(line.name)}<small>不扣商品库存</small></span>`:escape(line.name);
}
