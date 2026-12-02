export function wholesaleSummary(order,events=[]){
  const reversed=new Set(events.filter(e=>e.reverses).map(e=>e.reverses));
  const shipped=events.filter(e=>e.type==='offline'&&e.source?.kind==='wholesale'&&e.source.orderId===order.id&&!reversed.has(e.id));
  const lines=order.lines.map(line=>{const sent=line.kind==='extra'?(order.shipments||[]).flatMap(x=>x.lines).filter(l=>l.lineId===line.id).reduce((n,l)=>n+l.quantity,0):shipped.filter(e=>e.source.lineId===line.id).reduce((n,e)=>n+e.quantity,0);return {...line,shipped:sent,remaining:Math.max(0,line.quantity-sent)};});
  const quantity=lines.reduce((n,l)=>n+l.quantity,0),sent=lines.reduce((n,l)=>n+l.shipped,0),remaining=lines.reduce((n,l)=>n+l.remaining,0);
  return {order,lines,quantity,shipped:sent,remaining,status:remaining===0?'已发完':sent?'部分已发':'待发货'};
}
export function pendingWholesale(state){return (state.wholesaleOrders||[]).map(o=>wholesaleSummary(o,state.events)).filter(r=>r.remaining>0);}
