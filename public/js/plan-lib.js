// Đọc mặt bằng thư viện (dùng chung cho màn Mặt bằng và hành động chọn mặt bằng).
import { PLANS } from './plans-index.js';
import { readPlanName } from './engines.js';

export const typeOf = (p) => p.homeType || 'Căn hộ';
export const bedsOf = (p) => p.bedrooms ?? readPlanName(p.name).bedrooms;

// Tên căn dễ đọc: tên tệp gốc kiểu “CH02.FLOOR 1ST APARTMENT” → “Căn CH02”; “Căn 1PN – 1BR-1” → “1BR-1”.
export function planLabel(p) {
  const n = String(p.name || '');
  const ch = n.match(/\bCH\d+[A-Z]?\b/);
  if (ch) return `Căn ${ch[0]}${/duplex/i.test(n) ? ' · Duplex' : ''}`;
  const code = (n.split('– ')[1] || '').trim();
  if (code) return code;
  if (/^[^a-zà-ỹ]+$/.test(n)) return n.charAt(0) + n.slice(1).toLowerCase();
  return n;
}

// Diện tích: số chủ đầu tư công bố; thiếu thì ước tính theo các căn cùng dự án + cùng số PN, rồi theo trung vị
// căn hộ cùng số PN trong thư viện. Ảnh mặt bằng thư viện phần lớn không in m² nên không đọc được từ ảnh.
// Ước tính luôn gắn “~”, độ tin cậy thấp, khách sửa được; AI đọc lại bản vẽ khi phân tích.
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const cache = new Map();
export function planArea(p) {
  if (p.area) return { value: p.area, est: false };
  if (cache.has(p.id)) return cache.get(p.id);
  const b = bedsOf(p);
  let v = null, how = '';
  if (b != null) {
    const same = PLANS.filter((q) => q.area && q.project === p.project && bedsOf(q) === b).map((q) => q.area);
    const kind = b === 0 ? 'studio' : `${b} PN`;
    if (same.length) { v = median(same); how = `Ước tính theo các căn ${kind} cùng dự án`; }
    else if (typeOf(p) === 'Căn hộ') {
      const all = PLANS.filter((q) => q.area && bedsOf(q) === b && typeOf(q) === 'Căn hộ').map((q) => q.area);
      if (all.length >= 5) { v = median(all); how = `Ước tính theo căn hộ ${kind} phổ biến`; }
    }
  }
  const r = v ? { value: Math.round(v), est: true, how } : null;
  cache.set(p.id, r);
  return r;
}

// Khu vực tính giá/ghép đối tác theo tỉnh của dự án (Ocean Park 2/3 ở Hưng Yên thuộc vùng Hà Nội).
const REGION = { 'Hà Nội': 'Hà Nội', 'Hưng Yên': 'Hà Nội', 'TP. Hồ Chí Minh': 'TP. Hồ Chí Minh', 'Tây Ninh (Long An)': 'TP. Hồ Chí Minh', 'Đà Nẵng': 'Đà Nẵng', 'Hải Phòng': 'Hải Phòng' };
export const regionOf = (city) => (city ? REGION[city] || 'Tỉnh/thành khác' : null);
