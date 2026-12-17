// Luật dùng chung cho nhánh "Trọn gói, dọn vào ngay" (combo nội thất) — chạy được ở cả trình duyệt và server.
// Không phụ thuộc DOM hay mạng để kiểm thử đơn vị độc lập.

export const UNIT_TYPES = [
  { id: 'studio', label: 'Studio', short: 'Studio', bedrooms: 0, rooms: ['khach', 'ngu'], photo: '/assets/collections/moho-1051227059.jpg' },
  { id: '1pn', label: '1 phòng ngủ', short: '1PN', bedrooms: 1, rooms: ['khach', 'ngu', 'an'], photo: '/assets/collections/moho-1052215152.jpg' },
  { id: '2pn', label: '2 phòng ngủ', short: '2PN', bedrooms: 2, rooms: ['khach', 'ngu', 'ngu', 'an'], photo: '/assets/collections/moho-1052215375.jpg' },
  { id: '3pn', label: '3 phòng ngủ', short: '3PN', bedrooms: 3, rooms: ['khach', 'ngu', 'ngu', 'ngu', 'an'], photo: '/assets/collections/moho-1067512205.jpg' },
  { id: 'nhapho', label: 'Nhà phố / nhà tầng', short: 'Nhà phố', bedrooms: 4, rooms: ['khach', 'ngu', 'ngu', 'ngu', 'ngu', 'an'], photo: '/assets/collections/moho-1056008838.jpg' },
];
// Loại nhà trong hồ sơ (data.js TIERED_TYPES) ứng với combo nhà phố
const TIERED_HOME = ['Nhà tầng', 'Nhà phố', 'Shophouse', 'Biệt thự'];
export const UNIT_TYPE_IDS = UNIT_TYPES.map((u) => u.id);
export const UNIT_MAP = Object.fromEntries(UNIT_TYPES.map((u) => [u.id, u]));

export const ROOMS = [
  { id: 'khach', label: 'Phòng khách' },
  { id: 'ngu', label: 'Phòng ngủ' },
  { id: 'an', label: 'Phòng ăn' },
  { id: 'tam', label: 'Nhà tắm' },
];
export const ROOM_IDS = ROOMS.map((r) => r.id);
export const ROOM_LABEL = Object.fromEntries(ROOMS.map((r) => [r.id, r.label]));

export const TIERS = [
  { id: 'tiet_kiem', label: 'Tiết kiệm', short: 'Tiết kiệm', color: '#286447' },
  { id: 'tieu_chuan', label: 'Tiêu chuẩn', short: 'Tiêu chuẩn', color: '#2e5f80' },
  { id: 'thoai_mai', label: 'Thoải mái', short: 'Thoải mái', color: '#ce244c' },
];
export const TIER_IDS = TIERS.map((t) => t.id);
export const TIER_LABEL = Object.fromEntries(TIERS.map((t) => [t.id, t.label]));

// Luật xếp mức mặc định (mục 4):
// - Phòng khách / Phòng ngủ / Phòng ăn: < 11 tr = Tiết kiệm · 11–15 tr = Tiêu chuẩn · > 15 tr = Thoải mái
// - Nhà tắm: chia 3 phần đều theo phân vị giá SHOME (admin sửa được)
export const DEFAULT_THRESHOLDS = {
  room: { lowMax: 11_000_000, midMax: 15_000_000 },
  bath: { lowMax: 14_000_000, midMax: 22_000_000 },
};

export const COMBO_LEAD_CREDITS = 8;
export const VOUCHER_DEDUP_DAYS = 30;
export const DELIVERY_OPTIONS = [3, 7, 15, 30];

// Chuẩn hóa tên phòng (tiếng Việt có dấu / không dấu / slug) → 'khach' | 'ngu' | 'an' | 'tam'
export function normalizeRoom(input, fallbackName = '') {
  const s = `${input || ''} ${fallbackName || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  if (ROOM_IDS.includes(String(input || '').toLowerCase())) return String(input).toLowerCase();
  if (/nha tam|phong tam|ve sinh|tbvs|bon cau|lavabo|sen tam|shome/.test(s)) return 'tam';
  if (/phong an|ban an|ghe an|bep/.test(s)) return 'an';
  if (/phong ngu|giuong|tu dau giuong|tu quan ao|tu ao/.test(s)) return 'ngu';
  if (/phong khach|sofa|ban tra|ban cafe|ke tivi|tu tv|ke tv/.test(s)) return 'khach';
  return 'khach';
}

// Đoán loại căn từ số phòng ngủ trong hồ sơ nhà
export function unitFromBedrooms(bedrooms, homeType = '') {
  if (TIERED_HOME.includes(homeType)) return 'nhapho';
  const n = Number(bedrooms);
  if (!Number.isFinite(n) || bedrooms === '' || bedrooms == null) return null;
  if (n <= 0) return 'studio';
  if (n === 1) return '1pn';
  if (n === 2) return '2pn';
  return '3pn';
}

// ---------- Nhà phố / nhà tầng: số phòng do khách khai trên trang chi tiết ----------
export const HOUSE_DEFAULT = { bedrooms: 4, living: 1, baths: 3 };
export const HOUSE_LIMITS = { bedrooms: [1, 8], living: [1, 3], baths: [1, 6] };
export function cleanHouse(h = {}) {
  const out = {};
  for (const k of Object.keys(HOUSE_DEFAULT)) {
    const [lo, hi] = HOUSE_LIMITS[k];
    const n = Math.round(Number(h?.[k]));
    out[k] = Number.isFinite(n) && n >= lo ? Math.min(hi, n) : HOUSE_DEFAULT[k];
  }
  return out;
}
const sumBy = (arr, f) => arr.reduce((t, x) => t + (Number(f(x)) || 0), 0);
// Dựng lại combo nhà phố theo số phòng: khách × living, ngủ × bedrooms (xoay vòng các bộ ngủ của combo), ăn giữ 1.
export function composeHouse(bundle, house) {
  const h = cleanHouse(house);
  const sets = bundle?.sets || [];
  const of = (r) => sets.filter((x) => x.room === r);
  const cycle = (arr, n) => (arr.length ? Array.from({ length: n }, (_, i) => arr[i % arr.length]) : []);
  const out = [...cycle(of('khach'), h.living), ...cycle(of('ngu'), h.bedrooms), ...of('an'), ...sets.filter((x) => !['khach', 'ngu', 'an'].includes(x.room))];
  const priceVnd = sumBy(out, (x) => x.priceVnd);
  const listVnd = sumBy(out, (x) => x.listPriceVnd || x.priceVnd);
  const baseName = String(bundle?.name || '').replace(/\s*4PN\b/, '');
  return {
    ...bundle, sets: out, house: h,
    name: `${baseName} · ${h.bedrooms}PN`,
    priceVnd: priceVnd || null, listPriceVnd: listVnd > priceVnd ? listVnd : null,
    itemCount: sumBy(out, (x) => x.itemCount),
  };
}
// Bộ nhà tắm cộng thêm nhân theo số phòng tắm
export function scaleBath(addon, baths) {
  const n = cleanHouse({ baths }).baths;
  if (!addon || n <= 1) return addon;
  return {
    ...addon, qty: n, name: `${addon.name} ×${n}`,
    priceVnd: addon.priceVnd != null ? Number(addon.priceVnd) * n : null,
    listPriceVnd: addon.listPriceVnd != null ? Number(addon.listPriceVnd) * n : null,
    itemCount: (Number(addon.itemCount) || 0) * n,
    items: (addon.items || []).map((it) => ({ ...it, qty: Math.max(1, Number(it.qty) || 1) * n })),
  };
}

// Tính ngưỡng phân vị 3 phần đều cho bộ Nhà tắm (SHOME)
export function bathThresholdsFromPrices(prices = []) {
  const valid = prices.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (valid.length < 3) return { ...DEFAULT_THRESHOLDS.bath };
  const q1 = valid[Math.floor(valid.length / 3)];
  const q2 = valid[Math.floor((valid.length * 2) / 3)];
  return { lowMax: q1, midMax: Math.max(q1 + 1, q2) };
}

// Xếp mức cho 1 bộ theo phòng. override hợp lệ thì ưu tiên ghi đè.
export function tierOfSet(priceVnd, room = 'khach', thresholds = DEFAULT_THRESHOLDS, override = null) {
  if (override && TIER_IDS.includes(override)) return override;
  const p = Number(priceVnd);
  if (!Number.isFinite(p) || p <= 0) return 'tieu_chuan';
  const r = room === 'tam' ? 'bath' : 'room';
  const cfg = (thresholds && thresholds[r]) || DEFAULT_THRESHOLDS[r];
  if (p < cfg.lowMax) return 'tiet_kiem';
  if (p <= cfg.midMax) return 'tieu_chuan';
  return 'thoai_mai';
}

// Mức của combo theo căn = mức của đa số các bộ trong combo. Hòa thì lấy mức của bộ phòng khách.
export function tierOfBundle(sets = [], override = null) {
  if (override && TIER_IDS.includes(override)) return override;
  const valid = (sets || []).filter((s) => s && TIER_IDS.includes(s.tier));
  if (!valid.length) return 'tieu_chuan';
  const counts = { tiet_kiem: 0, tieu_chuan: 0, thoai_mai: 0 };
  for (const s of valid) counts[s.tier]++;
  const max = Math.max(counts.tiet_kiem, counts.tieu_chuan, counts.thoai_mai);
  const winners = TIER_IDS.filter((t) => counts[t] === max);
  if (winners.length === 1) return winners[0];
  const living = valid.find((s) => s.room === 'khach');
  if (living && winners.includes(living.tier)) return living.tier;
  if (living) return living.tier;
  return winners[0];
}

// Định dạng tiền VNĐ
export function formatVnd(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return 'Đang cập nhật';
  return Math.round(v).toLocaleString('vi-VN') + 'đ';
}

export function formatMillions(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '—';
  const m = v / 1_000_000;
  return (m >= 100 ? Math.round(m) : Math.round(m * 10) / 10).toLocaleString('vi-VN') + ' triệu';
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  if (m) return `${m[3]}/${m[2]}`;
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatVoucherValue(v) {
  if (!v || v.kind === 'pending') return 'Ưu đãi riêng cho khách Flexfit';
  if (v.kind === 'percent' && Number(v.value) > 0) return `Giảm ${Number(v.value)}%`;
  if (v.kind === 'amount' && Number(v.value) > 0) return `Giảm ${formatVnd(v.value)}`;
  return 'Ưu đãi riêng cho khách Flexfit';
}

// Chuyển đường dẫn ảnh gốc nặng sang bản WebP nhẹ cho thẻ/ô nhỏ (600px/480px) và ảnh lớn chi tiết (1280px).
// Ảnh tải lên của NCC (/api/v1/media/...) hoặc URL ngoài giữ nguyên.
export function comboThumb(src) {
  const s = String(src || '');
  const mCol = /^\/?assets\/collections\/([^/?#]+)\.(?:jpe?g|png|webp)$/i.exec(s);
  if (mCol) return `/assets/combo-thumbs/collections/${mCol[1]}.webp`;
  const mRoom = /^\/?assets\/combo-rooms\/([^/?#]+)\.(?:jpe?g|png|webp)$/i.exec(s);
  if (mRoom) return `/assets/combo-thumbs/rooms/${mRoom[1]}.webp`;
  return s;
}

export function comboStageImg(src) {
  const s = String(src || '');
  const mCol = /^\/?assets\/collections\/([^/?#]+)\.(?:jpe?g|png|webp)$/i.exec(s);
  if (mCol) return `/assets/combo-thumbs/stage/${mCol[1]}.webp`;
  return s;
}

// Trích danh sách món cơ bản từ tên/mô tả sản phẩm (dùng khi seed hoặc nhập từ link)
export function parseItemsFromText(name = '', description = '', room = 'khach') {
  const text = `${name} ${description}`.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const items = [];
  const add = (label, qty = 1, size = '', material = '') => {
    if (!label) return;
    const norm = label.toLowerCase();
    if (items.some((x) => x.name.toLowerCase() === norm)) return;
    items.push({ name: label, qty, size, material, color: '' });
  };
  const dimNear = (kw) => {
    const re = new RegExp(kw + '[^.]{0,80}?([WRDC]?\\s*\\d{3,4}\\s*[x×]\\s*[DRWC]?\\s*\\d{3,4}(?:\\s*[x×]\\s*[HC]?\\s*\\d{3,4})?\\s*(?:mm|cm)?)', 'i');
    const m = re.exec(text);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  };
  const low = text.toLowerCase();
  if (room === 'ngu') {
    const bedSize = /(\d+m\d)/i.exec(name)?.[1] || '';
    add(`Giường ngủ${bedSize ? ' ' + bedSize : ''}`, 1, dimNear('giường') || bedSize);
    if (/tủ đầu giường|tab đầu giường/i.test(text)) add('Tủ đầu giường', 1, dimNear('tủ đầu giường'));
    if (/tủ quần áo|tủ áo/i.test(text)) add('Tủ quần áo', 1, dimNear('tủ (?:quần )?áo'));
    if (/bàn trang điểm/i.test(text)) add('Bàn trang điểm', 1, dimNear('bàn trang điểm'));
  } else if (room === 'khach') {
    if (/sofa/i.test(text)) add(/chữ l|góc/i.test(text) ? 'Sofa góc chữ L' : 'Ghế sofa', 1, dimNear('sofa'));
    if (/ghế đôn|đôn/i.test(text)) add('Ghế đôn', 1, dimNear('đôn'));
    if (/bàn trà|bàn cafe|bàn sofa/i.test(text)) add('Bàn sofa / bàn trà', 1, dimNear('bàn (?:sofa|trà|cafe)'));
    if (/tủ tv|kệ tv|tủ kệ tivi|kệ tivi/i.test(text)) add('Tủ kệ tivi', 1, dimNear('(?:tủ|kệ) (?:tv|tivi)'));
  } else if (room === 'an') {
    const tableSize = /(\d+m\d)/i.exec(name)?.[1] || '';
    const chairs = Number(/(\d+)\s*ghế/i.exec(name)?.[1] || /(\d+)\s*ghế/i.exec(description)?.[1] || 4);
    add(`Bàn ăn${tableSize ? ' ' + tableSize : ''}`, 1, tableSize || dimNear('bàn ăn'));
    add('Ghế ăn', Math.min(12, Math.max(2, chairs)), dimNear('ghế ăn'));
  } else if (room === 'tam') {
    add('Bồn cầu', 1);
    if (/tủ lavabo|tủ chậu|tủ morris/i.test(low)) add('Tủ chậu lavabo', 1);
    else add('Chậu lavabo', 1);
    add('Vòi lavabo', 1);
    add('Sen tắm', 1);
    if (/gương/i.test(low)) add('Gương phòng tắm', 1);
    if (/phụ kiện|xịt/i.test(low)) add('Vòi xịt & phụ kiện', 1);
  }
  if (!items.length && name) add(name, 1);
  return items;
}

// Tính lợi nhuận cho thuê so sánh 3 mức combo trong 36 tháng (mục 7).
// bundlesByTier: { tiet_kiem: { priceVnd, id, name }, tieu_chuan: ..., thoai_mai: ... }
export function calcRentRoi({ emptyRent = 0, furnishedRent = 0, vacantMonths = 1, bundlesByTier = {} } = {}) {
  const empty = Math.max(0, Number(emptyRent) || 0);
  const furn = Math.max(0, Number(furnishedRent) || 0);
  const vacant = Math.max(0, Math.min(11, Number(vacantMonths) || 0));
  const extraPerMonth = Math.max(0, furn - empty);
  const occupiedRatio = (12 - vacant) / 12;
  const effectiveMonthlyGain = extraPerMonth * occupiedRatio;
  const stressVacant = Math.min(11, vacant + 1);
  const stressMonthlyGain = extraPerMonth * ((12 - stressVacant) / 12);
  const totalEmpty3y = Math.round(empty * occupiedRatio * 36);
  const totalFurnishedGross3y = Math.round(furn * occupiedRatio * 36);

  const tiers = TIERS.map((t) => {
    const b = bundlesByTier[t.id];
    const cost = Number(b?.priceVnd) || 0;
    const series = [];
    for (let m = 0; m <= 36; m++) {
      series.push(Math.round(effectiveMonthlyGain * m - cost));
    }
    const paybackMonths = cost > 0 && effectiveMonthlyGain > 0 ? Math.ceil(cost / effectiveMonthlyGain) : null;
    const paybackStressMonths = cost > 0 && stressMonthlyGain > 0 ? Math.ceil(cost / stressMonthlyGain) : null;
    const breakEvenExact = cost > 0 && effectiveMonthlyGain > 0 ? cost / effectiveMonthlyGain : null;
    const profit3y = cost > 0 ? Math.round(effectiveMonthlyGain * 36 - cost) : null;
    const annualGain = Math.round(effectiveMonthlyGain * 12);
    const annualRoiPct = cost > 0 && annualGain > 0 ? Math.round((annualGain / cost) * 100) : null;
    const multiple3y = cost > 0 && profit3y != null ? Math.round((profit3y / cost) * 10) / 10 : null;
    const profitMonths36 = paybackMonths != null ? Math.max(0, 36 - paybackMonths) : 0;
    const yearly = [1, 2, 3].map((year) => ({
      year,
      cumNet: Math.round(effectiveMonthlyGain * (year * 12) - cost),
      annualCash: year === 1 ? Math.round(effectiveMonthlyGain * 12 - cost) : annualGain,
    }));
    return {
      tier: t.id,
      label: t.label,
      color: t.color,
      bundleId: b?.id || null,
      bundleName: b?.name || null,
      cost,
      extraPerMonth,
      effectiveMonthlyGain: Math.round(effectiveMonthlyGain),
      annualGain,
      annualRoiPct,
      multiple3y,
      paybackMonths,
      paybackStressMonths,
      breakEvenExact,
      profitMonths36,
      profit3y,
      totalNet3y: cost > 0 ? totalFurnishedGross3y - cost : null,
      yearly,
      series,
      best: false,
    };
  });

  const candidates = tiers.filter((x) => x.cost > 0 && x.profit3y != null);
  if (candidates.length && extraPerMonth > 0) {
    const top = candidates.slice().sort((a, b) => b.profit3y - a.profit3y)[0];
    if (top.profit3y > 0) top.best = true;
  }

  return {
    emptyRent: empty,
    furnishedRent: furn,
    vacantMonths: vacant,
    stressVacantMonths: stressVacant,
    extraPerMonth,
    effectiveMonthlyGain: Math.round(effectiveMonthlyGain),
    annualGain: Math.round(effectiveMonthlyGain * 12),
    totalEmpty3y,
    totalFurnishedGross3y,
    tiers,
    bestTier: tiers.find((x) => x.best)?.tier || null,
  };
}

// Phân tích đầu tư chuyên sâu cho CHÍNH combo đang xem (Phương án B):
// mốc hoàn vốn, ngưỡng tăng giá thuê cần thiết, đường dòng tiền 36 tháng và ma trận độ nhạy 3×3.
export function calcComboRoi({ cost = 0, emptyRent = 0, furnishedRent = 0, vacantMonths = 1 } = {}) {
  const cap = Math.max(0, Number(cost) || 0);
  const empty = Math.max(0, Number(emptyRent) || 0);
  const furn = Math.max(0, Number(furnishedRent) || 0);
  const vacant = Math.max(0, Math.min(6, Number(vacantMonths) || 0));
  const occMonths = Math.max(1, 12 - vacant);
  const occRatio = occMonths / 12;
  const extraPerMonth = Math.max(0, furn - empty);
  const effectiveMonthlyGain = extraPerMonth * occRatio;
  const annualExtraNet = effectiveMonthlyGain * 12;

  const breakEvenExact = cap > 0 && effectiveMonthlyGain > 0 ? cap / effectiveMonthlyGain : null;
  const paybackMonths = breakEvenExact != null ? Math.ceil(breakEvenExact) : null;
  const profitMonths36 = paybackMonths != null ? Math.max(0, 36 - paybackMonths) : 0;
  const profit1y = cap > 0 ? Math.round(annualExtraNet - cap) : null;
  const profit2y = cap > 0 ? Math.round(annualExtraNet * 2 - cap) : null;
  const profit3y = cap > 0 ? Math.round(annualExtraNet * 3 - cap) : null;
  const annualRoiPct = cap > 0 && annualExtraNet > 0 ? Math.round((annualExtraNet / cap) * 100) : null;
  const multiple3y = cap > 0 && profit3y != null ? Math.round((profit3y / cap) * 10) / 10 : null;

  const totalEmpty3y = Math.round(empty * occMonths * 3);
  const totalFurnishedGross3y = Math.round(furn * occMonths * 3);
  const totalFurnishedNet3y = Math.round(totalFurnishedGross3y - cap);

  // Ngưỡng tăng giá thuê tối thiểu để hoàn vốn trong 12 tháng / 18 tháng
  const needExtraFor12m = cap > 0 ? Math.ceil((cap / occMonths) / 100_000) * 100_000 : 0;
  const needExtraFor18m = cap > 0 ? Math.ceil((cap / (occMonths * 1.5)) / 100_000) * 100_000 : 0;
  const safetyMarginPct = needExtraFor12m > 0 && extraPerMonth > 0
    ? Math.round(((extraPerMonth - needExtraFor12m) / needExtraFor12m) * 100)
    : null;

  const series = [];
  for (let m = 0; m <= 36; m++) series.push(Math.round(effectiveMonthlyGain * m - cap));

  // Ma trận độ nhạy 3×3: (Thận trọng / Dự kiến / Tích cực) × 3 mức trống phòng
  const vacCols = vacant <= 2 ? [0, 1, 2] : [vacant - 1, vacant, Math.min(6, vacant + 1)];
  const stepDown = extraPerMonth > 1_000_000 ? 500_000 : Math.round(extraPerMonth * 0.25 / 100_000) * 100_000;
  const stepUp = 500_000;
  const rowDefs = extraPerMonth > 0 ? [
    { key: 'low', label: 'Thận trọng', extra: Math.max(500_000, extraPerMonth - stepDown) },
    { key: 'base', label: 'Dự kiến của bạn', extra: extraPerMonth },
    { key: 'high', label: 'Tích cực', extra: extraPerMonth + stepUp },
  ] : [];

  const matrix = rowDefs.map((rd) => ({
    ...rd,
    cells: vacCols.map((vc) => {
      const mGain = rd.extra * ((12 - vc) / 12);
      const pb = cap > 0 && mGain > 0 ? Math.ceil(cap / mGain) : null;
      const p3 = cap > 0 ? Math.round(mGain * 36 - cap) : null;
      const roi = cap > 0 && mGain > 0 ? Math.round(((mGain * 12) / cap) * 100) : null;
      const grade = pb && pb <= 9 ? 'great' : pb && pb <= 14 ? 'good' : pb && pb <= 24 ? 'ok' : 'warn';
      return { vacant: vc, paybackMonths: pb, profit3y: p3, roiPct: roi, isCurrent: rd.key === 'base' && vc === vacant, grade };
    }),
  }));

  const worstCell = matrix[0]?.cells.at(-1) || null;
  const bestCell = matrix.at(-1)?.cells[0] || null;

  return {
    cost: cap, emptyRent: empty, furnishedRent: furn, vacantMonths: vacant, occMonths,
    extraPerMonth, effectiveMonthlyGain: Math.round(effectiveMonthlyGain),
    annualExtraNet: Math.round(annualExtraNet),
    breakEvenExact, paybackMonths, profitMonths36,
    profit1y, profit2y, profit3y, annualRoiPct, multiple3y,
    totalEmpty3y, totalFurnishedGross3y, totalFurnishedNet3y,
    needExtraFor12m, needExtraFor18m, safetyMarginPct,
    series, vacCols, matrix, worstCell, bestCell,
  };
}
