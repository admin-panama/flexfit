// Quy tắc ai được dùng credit mở lead (lấy SĐT + địa chỉ), theo phương án khách chọn ở bước "Tìm người làm".
// Thuần dữ liệu, không đụng DOM/store, để khách (flows/experts.js) và Pro (pro.js) dùng chung một luật và kiểm thử được.
//
//   self  — Tự chọn đơn vị: chỉ các đơn vị khách chỉ định.
//   jega  — JEGA gợi ý 3 đơn vị (mặc định, khuyến nghị): chỉ 3 đơn vị có điểm phù hợp cao nhất (địa bàn/miền → phân khúc → phong cách, hòa điểm thì xét uy tín).
//   open  — Để đơn vị tự đăng ký: tối đa 3 đơn vị bất kỳ, ai đăng ký trước được trước (không có tiêu chí bắt buộc).
//
// Mọi Pro đều xem được lead (đã che thông tin định danh). Khách từ chối một đơn vị → slot đó mở lại cho bên khác.

export const MAX_SLOTS = 3;
// Đơn vị CÓ làm thi công / cải tạo (thiết kế thi công, nhà thầu, sửa chữa). Bỏ đơn vị chỉ thiết kế, chỉ bán đồ, chỉ bán vật liệu.
// Dùng cho hạng mục đóng tại chỗ (tủ bếp, tủ áo…) — khách bấm “Nhà thầu báo giá”.
const BUILD_ROLES = ['Nhà thầu', 'Thợ', 'Sửa chữa'], BUILD_FIELDS = ['Xây dựng - Thi công', 'Bảo trì - Sửa chữa', 'Thi công trọn gói', 'Cải tạo'];
const isPureSupplier = (p = {}) => {
  const ts = p.types?.length ? p.types : p.type ? [p.type] : [];
  return ts.length > 0 && ts.every((t) => t === 'supplier' || t === 'brand');
};
export const canBuild = (p = {}) => !isPureSupplier(p) && ((p.types || [p.type]).includes('contractor')
  || (p.roles || []).some((r) => BUILD_ROLES.includes(r)) || (p.fields || []).some((f) => BUILD_FIELDS.includes(f)));
// Mặc định + khuyến nghị: JEGA gợi ý 3 đơn vị (khảo sát 11/2026: khách muốn được gợi ý và xem hồ sơ, không muốn bị gọi lung tung).
export const DEFAULT_MODE = 'jega';
// Câu chữ cho chủ nhà: nói rõ AI sẽ gọi và bao nhiêu đơn vị, không giải thích luật.
export const LEAD_MODES = {
  self: { n: 1, label: 'Tôi tự chọn', ask: 'Chỉ đơn vị bạn chọn mới gọi.', pro: 'Khách tự chỉ định đơn vị' },
  jega: { n: 2, label: 'Flexfit gợi ý 3 đơn vị', ask: '3 đơn vị hợp nhất gọi bạn. Không ưng thì đổi.', pro: 'Flexfit chỉ định 3 đơn vị', recommended: true },
  open: { n: 3, label: 'Để đơn vị tự đăng ký', ask: 'Tối đa 3 đơn vị phù hợp gọi bạn.', pro: 'Mở đăng ký — tối đa 3 đơn vị phù hợp' },
};
export const modeOf = (m) => (LEAD_MODES[m] ? m : DEFAULT_MODE);

const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

// Khoảng ngân sách nhận làm (triệu). Hồ sơ Pro lưu budgetMin/budgetMax dạng chuỗi; hồ sơ mẫu lưu mảng budget.
export function budgetRange(p = {}) {
  if (Array.isArray(p.budget)) return p.budget;
  const lo = Number(p.budgetMin), hi = Number(p.budgetMax);
  return Number.isFinite(lo) && lo > 0 || Number.isFinite(hi) && hi > 0 ? [lo || 0, hi || 99999] : null;
}

// Miền của tỉnh/thành: đơn vị cùng miền được cộng điểm "gần" (tỉnh ít KTS vẫn được giới thiệu đơn vị lân cận).
const REGION_LIST = {
  bac: 'Hà Nội, Hải Phòng, Quảng Ninh, Bắc Ninh, Bắc Giang, Hải Dương, Hưng Yên, Thái Bình, Nam Định, Hà Nam, Ninh Bình, Vĩnh Phúc, Phú Thọ, Thái Nguyên, Bắc Kạn, Cao Bằng, Lạng Sơn, Tuyên Quang, Hà Giang, Lào Cai, Yên Bái, Điện Biên, Lai Châu, Sơn La, Hòa Bình, Thanh Hóa, Nghệ An, Hà Tĩnh',
  trung: 'Đà Nẵng, Quảng Bình, Quảng Trị, Thừa Thiên Huế, Huế, Quảng Nam, Quảng Ngãi, Bình Định, Phú Yên, Khánh Hòa, Ninh Thuận, Bình Thuận, Kon Tum, Gia Lai, Đắk Lắk, Đắk Nông, Lâm Đồng',
  nam: 'TP. Hồ Chí Minh, Bình Dương, Đồng Nai, Bà Rịa - Vũng Tàu, Tây Ninh, Bình Phước, Long An, Tiền Giang, Bến Tre, Trà Vinh, Vĩnh Long, Đồng Tháp, An Giang, Kiên Giang, Cần Thơ, Hậu Giang, Sóc Trăng, Bạc Liêu, Cà Mau',
};
const REGION = Object.fromEntries(Object.entries(REGION_LIST).flatMap(([r, s]) => s.split(', ').map((p) => [norm(p), r])));
export const regionOf = (city) => REGION[norm(city)] || null;

// Thành phố lớn gần mỗi tỉnh: khách tỉnh ít đơn vị vẫn được gợi ý KTS/nhà thầu ở thành phố lân cận (vd. Thái Nguyên → Hà Nội).
// Gồm cả tên tỉnh cũ và tên sau sáp nhập 2025.
const HUBS = {
  'Hà Nội': 'Bắc Ninh, Bắc Giang, Hưng Yên, Hà Nam, Vĩnh Phúc, Phú Thọ, Thái Nguyên, Bắc Kạn, Hòa Bình, Hải Dương, Nam Định, Ninh Bình, Thái Bình, Tuyên Quang, Hà Giang, Lạng Sơn, Cao Bằng, Yên Bái, Lào Cai, Sơn La, Điện Biên, Lai Châu, Thanh Hóa, Nghệ An, Hà Tĩnh, Hải Phòng, Quảng Ninh',
  'Hải Phòng': 'Quảng Ninh, Hải Dương, Thái Bình, Hưng Yên, Nam Định',
  'Đà Nẵng': 'Quảng Nam, Huế, Thừa Thiên Huế, Quảng Trị, Quảng Bình, Quảng Ngãi, Kon Tum, Gia Lai, Bình Định, Hà Tĩnh',
  'Khánh Hòa': 'Phú Yên, Ninh Thuận, Bình Định, Đắk Lắk, Gia Lai, Lâm Đồng, Bình Thuận',
  'TP. Hồ Chí Minh': 'Bình Dương, Đồng Nai, Bà Rịa - Vũng Tàu, Tây Ninh, Bình Phước, Long An, Tiền Giang, Bến Tre, Vĩnh Long, Trà Vinh, Đồng Tháp, An Giang, Kiên Giang, Cần Thơ, Hậu Giang, Sóc Trăng, Bạc Liêu, Cà Mau, Lâm Đồng, Bình Thuận, Đắk Nông, Đắk Lắk, Ninh Thuận, Khánh Hòa',
  'Cần Thơ': 'Hậu Giang, Sóc Trăng, Vĩnh Long, An Giang, Kiên Giang, Đồng Tháp, Bạc Liêu, Cà Mau, Trà Vinh',
};
const NEAR = new Map();
for (const [hub, list] of Object.entries(HUBS)) for (const prov of list.split(', ')) {
  for (const [a, b] of [[prov, hub], [hub, prov]]) { const k = norm(a); NEAR.set(k, new Set([...(NEAR.get(k) || []), norm(b)])); }
}
// Đơn vị phục vụ tỉnh lân cận của city (không tính chính tỉnh đó) → trả về tên tỉnh lân cận đầu tiên khớp.
export const nearArea = (city, areas = []) => { const n = NEAR.get(norm(city)); return n ? areas.find((a) => n.has(norm(a))) || null : null; };

// Chấm điểm phù hợp giữa lead và đơn vị — KHÔNG có tiêu chí bắt buộc, chỉ cộng điểm:
//   cùng tỉnh +4 · thành phố lân cận +3 · cùng miền +2 · đúng tầm tiền +2 · hợp phong cách +1. Thiếu dữ liệu ở bên nào thì tiêu chí đó trung tính (0 cho mọi đơn vị).
// lead: { city, budget:[min,max] triệu, style:'Japandi & Tối giản' }.
export function fitOf(lead, p) {
  const areas = p.areas || [];
  const area = !!lead.city && areas.includes(lead.city);
  const reg = regionOf(lead.city);
  const hub = !area && !!lead.city && !!nearArea(lead.city, areas);
  const near = !area && (hub || (!!reg && areas.some((a) => regionOf(a) === reg)));
  const r = budgetRange(p), b = lead.budget;
  const segment = !!(r && b && b[1] >= r[0] && b[0] <= r[1]);
  const ls = norm(lead.style);
  const style = !!ls && (p.styles || []).some((s) => ls.includes(norm(s)));
  return { area, near, hub, segment, style, score: (area ? 4 : hub ? 3 : near ? 2 : 0) + (segment ? 2 : 0) + (style ? 1 : 0), all: area && segment && style };
}
// Lý do ngắn hiện cho khách/đối tác.
export const fitReasons = (lead, fit) => [fit.area ? `Ở ${lead.city}` : fit.near ? `Gần ${lead.city}` : null, fit.segment ? 'Đúng tầm tiền' : null, fit.style ? 'Hợp gu' : null].filter(Boolean);

// Điểm uy tín: sao khách đánh giá, số công trình đã hoàn thành, ít vi phạm SLA phản hồi tư vấn.
export function reputation(p = {}) {
  const rating = Number(p.rating) || 0, done = Number(p.projectsDone ?? p.projects) || 0, sla = Number(p.slaMisses) || 0;
  return Math.round((rating * 10 + Math.min(done, 40) * 0.5 - sla * 3) * 10) / 10;
}

// Xếp hạng cho "JEGA chọn giúp": tiêu chí khớp trước, uy tín phân định khi tiêu chí như nhau. Bỏ qua đơn vị khách đã từ chối.
export function jegaRank(lead, partners, { exclude = [], n = MAX_SLOTS } = {}) {
  return partners
    .filter((p) => !exclude.includes(p.id) && (lead.partnerType === 'supplier' || !isPureSupplier(p)) && (!lead.partnerType || (lead.partnerType === 'build' ? (p.build ?? canBuild(p)) : lead.partnerType === 'any' ? (p.types || [p.type]).some((t) => t === 'architect' || t === 'contractor') : (p.types || [p.type]).includes(lead.partnerType))))
    .map((p) => {
      const fit = fitOf(lead, p), rep = reputation(p);
      return { ...p, fit, rep, reasons: fitReasons(lead, fit) };
    })
    .sort((a, b) => Number(!!b.verified) - Number(!!a.verified) || b.fit.score - a.fit.score || b.rep - a.rep || String(a.id).localeCompare(String(b.id)))
    .slice(0, n);
}

// Trạng thái slot của một lead. state: { mode, chosen:[id] (PA1), registered:[id] (đã mở), declined:[id] }.
export function slots(lead, state = {}, partners = []) {
  const mode = modeOf(state.mode || lead.mode), declined = state.declined || [];
  const active = (state.registered || []).filter((id) => !declined.includes(id));
  let eligible;
  if (mode === 'self') eligible = (state.chosen || []).filter((id) => !declined.includes(id));
  else if (mode === 'jega') eligible = jegaRank(lead, partners, { exclude: declined }).map((p) => p.id);
  else eligible = null; // open: ai khớp đủ 3 tiêu chí, còn slot
  const cap = mode === 'self' ? Math.max(eligible.length, 1) : MAX_SLOTS;
  return { mode, active, declined, eligible, cap, free: Math.max(0, cap - active.length) };
}

// Đơn vị proId có được dùng credit mở lead không, kèm lý do để hiện cho Pro.
export function canUnlock(lead, state = {}, pro, partners = []) {
  if (!pro?.id) return { ok: false, code: 'no_profile', reason: 'Xuất bản hồ sơ đối tác để đăng ký tư vấn.' };
  const s = slots(lead, state, partners);
  if (s.declined.includes(pro.id)) return { ok: false, code: 'declined', reason: 'Khách đã chọn đơn vị khác cho lead này.', s };
  if (s.active.includes(pro.id)) return { ok: true, code: 'opened', reason: 'Bạn đã mở lead này.', s };
  if (s.mode === 'self') return s.eligible.includes(pro.id) ? { ok: true, code: 'chosen', reason: 'Khách chỉ định bạn.', s } : { ok: false, code: 'not_chosen', reason: 'Khách tự chọn đơn vị — chỉ đơn vị được khách chỉ định mới mở được.', s };
  if (s.mode === 'jega') return s.eligible.includes(pro.id) ? { ok: true, code: 'picked', reason: 'Flexfit chỉ định bạn trong 3 đơn vị phù hợp nhất.', s } : { ok: false, code: 'not_picked', reason: 'Flexfit đã chỉ định 3 đơn vị khác phù hợp hơn với lead này.', s };
  // PA3 không loại ai theo tiêu chí: mọi đối tác đều đăng ký được khi còn slot; mức khớp chỉ để đối tác tự cân nhắc.
  // Ngoại lệ: khách cần đơn vị thi công (hạng mục đóng tại chỗ) → đơn vị chỉ thiết kế / chỉ bán hàng không đăng ký được.
  if (lead.partnerType === 'build' && !(pro.build ?? canBuild(pro))) return { ok: false, code: 'not_build', reason: 'Khách cần đơn vị có thi công / cải tạo.', s };
  const fit = fitOf(lead, pro), why = fitReasons(lead, fit);
  if (!s.free) return { ok: false, code: 'full', reason: `Đã đủ ${MAX_SLOTS} đơn vị đăng ký. Slot mở lại nếu khách từ chối một bên.`, s, fit };
  return { ok: true, code: 'open_slot', reason: `Còn ${s.free}/${MAX_SLOTS} slot đăng ký tư vấn.${why.length ? ' Khớp: ' + why.join(', ') + '.' : ''}`, s, fit };
}

// Khách từ chối một đơn vị: ghi vào declined, slot tự mở lại (jega: đơn vị kế tiếp được chỉ định; self: khách chọn bên khác).
export function decline(state = {}, id) {
  return { ...state, declined: [...new Set([...(state.declined || []), id])], registered: (state.registered || []).filter((x) => x !== id), chosen: (state.chosen || []).filter((x) => x !== id) };
}

// Che thông tin định danh: tên còn danh xưng + chữ cái đầu, không lộ SĐT/địa chỉ chi tiết.
export function maskName(name = '') {
  const parts = String(name).trim().split(/\s+/);
  if (!parts[0]) return 'Khách hàng';
  const title = /^(anh|chị|chi|cô|chú|bác|ông|bà|em)$/i.test(parts[0]) ? parts.shift() : 'Khách';
  return `${title} ${parts.length ? parts.at(-1)[0].toUpperCase() + '•••' : '•••'}`;
}
