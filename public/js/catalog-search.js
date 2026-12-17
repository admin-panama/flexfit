import * as S from './store.js';
const normalize=s=>String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
export function productConstraints(product,{max_price_vnd,max_width_cm,include_terms=[],exclude_terms=[]}={}) {
  const name=normalize(product.name),text=normalize([product.name,product.size].join(' '));
  if(include_terms.some(term=>!name.includes(normalize(term))) || exclude_terms.some(term=>name.includes(normalize(term))))return {match:false};
  const knownWidth=product.width_cm ?? Number(text.match(/(?:\br|\bw|rong|width)\s*[:=]?\s*(\d+(?:[.,]\d+)?)(?:\s*(mm|cm|m)\b)?/i)?.[1]?.replace(',','.'));
  const unit=text.match(/(?:\br|\bw|rong|width)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(mm|cm|m)\b/i)?.[1];
  const width=knownWidth?(unit==='mm'?knownWidth/10:unit==='m'?knownWidth*100:knownWidth):null;
  if(max_price_vnd!=null && product.price!=null && product.price>max_price_vnd)return {match:false};
  if(max_width_cm!=null && width!=null && width>max_width_cm)return {match:false};
  const missing=[];if(max_price_vnd!=null && product.price==null)missing.push('giá');if(max_width_cm!=null && width==null)missing.push('chiều rộng');
  return {match:true,width_cm:width,missing,verified:missing.length===0};
}
export async function searchCatalog({query='',max_price_vnd=null,max_width_cm=null,include_terms=[],exclude_terms=[]}) {
  if(query.length>200 || [...include_terms,...exclude_terms].some(t=>typeof t!=='string'||t.length>80) || [max_price_vnd,max_width_cm].some(n=>n!=null && (!Number.isFinite(n)||n<=0)))return {ok:false,message:'Điều kiện tìm sản phẩm chưa hợp lệ.'};
  const url='/api/catalog?q='+encodeURIComponent(query);
  const response=await fetch(url);if(!response.ok)return {ok:false,message:'Chưa tải được catalog. Bạn có thể thử lại sau.'};
  const data=await response.json(),constraints={max_price_vnd,max_width_cm,include_terms,exclude_terms};
  const products=(data.items || []).map(p=>({sku:'db:'+p.id,code:p.code,name:p.name,brand:p.brand,cat:p.cat,price:p.priceValue ?? (typeof p.price==='number'?p.price:null),priceLabel:p.price,size:p.size,img:p.img,source:p.url,real:true})).map(p=>({...p,constraintCheck:productConstraints(p,constraints)})).filter(p=>p.constraintCheck.match).sort((a,b)=>Number(b.constraintCheck.verified)-Number(a.constraintCheck.verified)).slice(0,6);
  const h=S.home();h.catalogProducts=[...(h.catalogProducts || []).filter(p=>!products.some(x=>x.sku===p.sku)),...products].slice(-60);S.touch('state',h);
  return {ok:true,status:'done',message:products.length?'Ứng viên catalog. Chỉ mục constraintCheck.verified=true mới đủ dữ liệu khớp các điều kiện đã kiểm tra; các mục còn lại cần xác minh.':'Chưa tìm được sản phẩm khớp trong trang kết quả đã kiểm tra. Có thể đổi từ khóa hoặc nới điều kiện, không tự coi hàng sai tiêu chí là phù hợp.',products,constraints,totalCatalog:data.total};
}
