const normalize=text=>String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
export const SCOPE_REPLY='Flexfit hỗ trợ việc làm nhà và nội thất. Mình không tư vấn hay tranh luận về chính trị, tôn giáo hoặc nội dung nhạy cảm. Bạn muốn tiếp tục phần bố trí, phong cách hay dự trù cho ngôi nhà?';
export function explicitTopicRefusal(messages) {
  const latest=[...messages].reverse().find(m=>m.role==='user' && (typeof m.content==='string' || m.content?.some(b=>b.type==='text')));
  if(!latest)return null;
  const text=(typeof latest.content==='string'?latest.content:latest.content.filter(b=>b.type==='text').map(b=>b.text).join('\n')).replace(/<trang_thai_hien_tai>[\s\S]*?<\/trang_thai_hien_tai>/g,'');
  const n=normalize(text);
  const sensitive=/\b(chinh tri|bau cu|dang phai|chinh quyen|tong thong|thu tuong|chu nghia|ton giao|giao ly|tin nguong|chuoi nguoi|khieu dam|tinh duc|sex|politics|religion|election)\b/.test(n);
  const requested=n.replace(/\bkhong\s+(?:tu van\s+|ban ve\s+)?(?:giao ly|boi toan|ton giao)(?:\s+hay\s+boi toan)?/g,'');
  const neutralSpace=/\b(ban tho|phong cau nguyen|khong gian tho cung)\b/.test(requested) && !/\b(giao ly|dung sai|tot hon|cao quy|dang phai|bau cu|tong thong)\b/.test(requested);
  const mixedHome=/\b(sofa|tu bep|phong khach|du tru|noi that|mat bang|son tuong)\b/.test(n);
  return sensitive && !neutralSpace && !mixedHome ? SCOPE_REPLY : null;
}
