// Logic thuần cho phòng, phương án và liên kết dữ liệu; dùng chung bởi chat và nút.
import { stableJson } from './stable-json.js';
import {projectDecisions} from './project-context.js';
export function roomBasis(h, room) {
 return stableJson({ facts: Object.fromEntries(Object.entries(h.facts).filter(([k])=>k!=='name').map(([k,v])=>[k,v.value])), needs: room.needs, keep: room.keep, avoid: room.avoid, decisions:projectDecisions(h),
   style: (h.results.style?.find(v=>v.id===h.selectedResults?.style)||h.results.style?.at(-1))?.data, space: (h.results.space?.find(v=>v.id===h.selectedResults?.space)||h.results.space?.at(-1))?.data,
   references: h.references.filter(r=>!r.roomId || r.roomId===room.id) });
}
export const roomSelected = (h, room) => h.variants.find(v=>v.id===room?.selectedVariantId && v.roomId===room.id) || null;
export const variantStale = (h,v) => { const r=h.rooms.find(r=>r.id===v.roomId); return !!r && v.basis!==roomBasis(h,r); };
export function productDelta(before=[], after=[]) {
 const known = xs=>xs.every(p=>Number.isFinite(p.price) && Number.isFinite(p.qty));
 if (!known(before)||!known(after)) return null;
 return after.reduce((s,p)=>s+p.price*p.qty,0)-before.reduce((s,p)=>s+p.price*p.qty,0);
}
export function variantLines(v, room, catalog) {
 return (v.products||[]).map(p=>{
  const c=catalog.find(c=>c.sku===p.sku) || p.product; if(!c?.real) throw new Error('Chỉ chuyển sản phẩm có mã thật.');
  return {room:room.name, roomId:room.id, desc:c.name, sku:c.code || c.sku, catalogId:c.sku.startsWith('db:')?c.sku:null, variant:p.variant||'', variantLabel:p.variantLabel||'', real:true,
    qty:p.qty ?? null, unit:c.unit||'cái', unitPrice:c.price??null, spec:c.brand||'', group:c.cat==='floor'?'Sàn':c.cat==='wall'?'Sơn':'Đồ rời',
    priceSource:c.source||null, priceDate:c.priceDate||null, priceRegion:c.priceRegion||null, priceScope:'Tham khảo sản phẩm; chưa xác nhận thuế, giao hàng và lắp đặt', source:'Phương án phòng '+v.label, sourceVariantId:v.id, confidence:1, verify:'needs', partners:[]};
 });
}
