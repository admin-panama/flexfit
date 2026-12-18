// Cơ sở đơn giá tham chiếu cho module Tính giá sơ bộ từ 3D.
// Đồng bộ trực tiếp từ bảng giá module Dự toán ngân sách (RATE_REF, RATE_MARKET, LEVELS trong data.js và RATE_FACTOR trong engines.js).
import { LEVELS, RATE_REF, RATE_MARKET, RATE_SOURCE } from './data.js';
import { RATE_FACTOR, round } from './engines.js';

const scale = (v) => round(v * RATE_FACTOR, 4);
const fromRef = (id, mult = 1) => {
  const r = RATE_REF[id];
  return { save: scale(r.save * mult), balance: scale(r.balance * mult), premium: scale(r.premium * mult) };
};
const fromMarket = (id, mult = 1) => {
  const m = RATE_MARKET[id];
  return {
    save: scale(m.p25 * mult),
    balance: scale(m.median * mult),
    premium: scale(round(m.median * LEVELS.premium.k, 2) * mult),
  };
};
const fromRates = (r) => ({ save: scale(r.save), balance: scale(r.balance), premium: scale(r.premium) });
const fromBase = (rate) => ({
  save: scale(round(rate * LEVELS.save.k, 2)),
  balance: scale(round(rate * LEVELS.balance.k, 2)),
  premium: scale(round(rate * LEVELS.premium.k, 2)),
});
const sumRates = (a, b) => ({
  save: round(a.save + b.save, 4),
  balance: round(a.balance + b.balance, 4),
  premium: round(a.premium + b.premium, 4),
});

// Danh mục chuẩn các hạng mục có thể nhận diện từ phối cảnh / PDF 3D.
// Mỗi mục gắn trực tiếp với đơn giá 3 dòng Lite (save), Standard (balance), Premium (premium) — đơn vị: triệu đồng.
export const ESTIMATE3D_CATALOG = [
  // Đồ gỗ đóng (Flexfit 2026)
  { key: 'f-kitchen', label: 'Tủ bếp trên + dưới, mặt đá', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'md', defaultQty: 3.6, rates: fromRef('f-kitchen') },
  { key: 'f-kitchen-top', label: 'Tủ bếp trên sát trần', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'md', defaultQty: 3.6, rates: fromRef('f-kitchen-top') },
  { key: 'f-kitchen-island', label: 'Bàn đảo bếp / quầy bar', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'md', defaultQty: 1.8, rates: fromRef('f-kitchen', 0.6) },
  { key: 'f-fridge', label: 'Khoang tủ lạnh kịch trần', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-fridge') },
  { key: 'f-kitchen-acc', label: 'Phụ kiện bếp (giá bát, xoong, gia vị)', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRates({ save: 8.2, balance: 15.5, premium: 15.5 }) },
  { key: 'f-wardrobe', label: 'Tủ áo kịch trần', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'm² mặt tủ', defaultQty: 4.5, rates: fromRef('f-wardrobe') },
  { key: 'f-entry', label: 'Tủ giày + kệ TV', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-entry') },
  { key: 'f-shoe', label: 'Tủ giày', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-entry', 0.45) },
  { key: 'f-tv-console', label: 'Kệ TV', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-entry', 0.55) },
  { key: 'f-wallpanel', label: 'Vách ốp trang trí / lam gỗ', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'm²', defaultQty: 5, rates: fromRef('f-wallpanel') },
  { key: 'f-vanity', label: 'Tủ lavabo + mặt đá', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-vanity') },
  { key: 'f-laundry', label: 'Tủ máy giặt / lô gia', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-laundry') },
  { key: 'f-builtin-desk', label: 'Bàn phấn / bàn làm việc đóng', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRates({ save: 3.1, balance: 3.3, premium: 3.9 }) },
  { key: 'f-bookshelf', label: 'Kệ sách / kệ trang trí', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRates({ save: 3.1, balance: 3.4, premium: 5.0 }) },
  { key: 'f-display', label: 'Tủ rượu / tủ trang trí cánh kính', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRates({ save: 9.3, balance: 10.3, premium: 14.9 }) },
  { key: 'f-altar', label: 'Bàn thờ / tủ thờ', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRates({ save: 3.3, balance: 3.3, premium: 3.3 }) },
  { key: 'f-beds', label: 'Giường ngủ + tab đầu giường', scope: 'furniture', group: 'Đồ gỗ đóng', unit: 'bộ', defaultQty: 1, rates: fromRef('f-beds') },

  // Đồ rời
  { key: 'f-sofa', label: 'Sofa + bàn trà', scope: 'furniture', group: 'Đồ rời', unit: 'bộ', defaultQty: 1, rates: fromMarket('f-sofa') },
  { key: 'f-armchair', label: 'Ghế thư giãn / armchair', scope: 'furniture', group: 'Đồ rời', unit: 'chiếc', defaultQty: 1, rates: fromMarket('f-sofa', 0.35) },
  { key: 'f-dining', label: 'Bộ bàn ăn + ghế', scope: 'furniture', group: 'Đồ rời', unit: 'bộ', defaultQty: 1, rates: fromMarket('f-dining') },
  { key: 'f-desk', label: 'Bàn làm việc + ghế rời', scope: 'furniture', group: 'Đồ rời', unit: 'bộ', defaultQty: 1, rates: fromMarket('f-desk') },

  // Hoàn thiện
  { key: 'n-floor', label: 'Sàn gỗ công nghiệp', scope: 'finishing', group: 'Hoàn thiện', unit: 'm²', defaultQty: 20, rates: fromBase(0.48) },
  { key: 'n-paint', label: 'Sơn tường hoàn thiện', scope: 'finishing', group: 'Hoàn thiện', unit: 'm²', defaultQty: 50, rates: fromRef('n-paint') },
  { key: 'n-ceiling', label: 'Trần thạch cao + sơn bả', scope: 'finishing', group: 'Hoàn thiện', unit: 'm²', defaultQty: 20, rates: sumRates(fromRef('n-ceiling'), fromRef('n-paint-raw')) },
  { key: 'n-light', label: 'Đèn & thiết bị chiếu sáng', scope: 'finishing', group: 'Hoàn thiện', unit: 'm² sàn', defaultQty: 20, rates: fromBase(0.22) },
  { key: 'n-curtain', label: 'Rèm cửa 2 lớp', scope: 'finishing', group: 'Hoàn thiện', unit: 'bộ', defaultQty: 1, rates: fromBase(4.5) },
  { key: 'n-ac', label: 'Điều hòa (máy + lắp)', scope: 'finishing', group: 'Hoàn thiện', unit: 'bộ', defaultQty: 1, rates: fromBase(13) },
  { key: 'n-wc', label: 'Thiết bị vệ sinh', scope: 'finishing', group: 'Hoàn thiện', unit: 'phòng', defaultQty: 1, rates: fromBase(20) },
  { key: 'n-stairs', label: 'Ốp bậc cầu thang', scope: 'finishing', group: 'Hoàn thiện', unit: 'm²', defaultQty: 9, rates: fromRates({ save: 1.1, balance: 2.2, premium: 3.1 }) },
  { key: 'n-railing', label: 'Lan can + tay vịn cầu thang', scope: 'finishing', group: 'Hoàn thiện', unit: 'md', defaultQty: 6.5, rates: fromRates({ save: 1.2, balance: 1.5, premium: 2.5 }) },

  // Cải tạo nhẹ (BENCO 2026)
  { key: 'r-tile-removal', label: 'Phá dỡ gạch ốp, lát cũ', scope: 'renovation', group: 'Cải tạo', unit: 'm²', defaultQty: 15, rates: fromRef('r-tile-removal') },
  { key: 'r-wall-removal-110', label: 'Phá dỡ tường dày 110 mm', scope: 'renovation', group: 'Cải tạo', unit: 'm²', defaultQty: 8, rates: fromRef('r-wall-removal-110') },
  { key: 'r-partition', label: 'Di dời / dựng vách ngăn nhẹ', scope: 'renovation', group: 'Cải tạo', unit: 'm²', defaultQty: 8, rates: fromRates({ save: 0.4104, balance: 0.54, premium: 0.648 }) },
  { key: 'r-waterproof', label: 'Chống thấm lại WC', scope: 'renovation', group: 'Cải tạo', unit: 'phòng', defaultQty: 1, rates: fromBase(4.5) },
  { key: 'r-electric', label: 'Bổ sung ổ cắm, đường điện', scope: 'renovation', group: 'Cải tạo', unit: 'điểm', defaultQty: 10, rates: fromBase(0.6) },
];

export const ESTIMATE3D_KEYS = ESTIMATE3D_CATALOG.map((c) => c.key);
export const catalogByKey = (key) => ESTIMATE3D_CATALOG.find((c) => c.key === key) || null;

// Tính giá cho danh sách hạng mục đã bóc tách từ 3D ở một dòng vật liệu (save | balance | premium).
export function computeEstimate3D(rawItems = [], level = 'balance') {
  const lv = LEVELS[level] ? level : 'balance';
  const items = rawItems.map((raw, idx) => {
    const cat = catalogByKey(raw.rateKey) || catalogByKey('f-bookshelf');
    const qty = raw.qty != null && Number.isFinite(Number(raw.qty)) && Number(raw.qty) >= 0 ? Number(raw.qty) : cat.defaultQty;
    const rateK = cat.rates[lv];
    const on = raw.on !== false;
    const mid = round(qty * rateK, 1);
    return {
      id: raw.id || `e3d-${idx + 1}`,
      room: raw.room || 'Toàn nhà',
      rateKey: cat.key,
      refLabel: cat.label,
      scope: cat.scope,
      group: cat.group,
      name: raw.name || cat.label,
      spec: raw.spec || '',
      unit: raw.unit || cat.unit,
      qty,
      qtyBasis: raw.qtyBasis || 'Ước lượng theo phối cảnh 3D',
      confidence: typeof raw.confidence === 'number' ? raw.confidence : 0.7,
      on,
      rateK,
      mid,
    };
  });
  const totalFor = (targetLv) => round(items.filter((i) => i.on).reduce((s, i) => {
    const cat = catalogByKey(i.rateKey) || catalogByKey('f-bookshelf');
    return s + round(i.qty * cat.rates[targetLv], 1);
  }, 0), 1);
  const levels = Object.fromEntries(Object.keys(LEVELS).map((k) => [k, { mid: totalFor(k) }]));
  const total = levels[lv].mid;
  const activeCount = items.filter((i) => i.on).length;
  const rooms = [...new Set(items.map((i) => i.room))];
  const excluded = [
    'Thiết bị điện tử, gia dụng (TV, tủ lạnh, máy giặt, bếp từ, hút mùi)',
    'Đồ trang trí nhỏ (tranh, thảm, cây cảnh, phụ kiện decor)',
    'Vận chuyển đồ rời & lắp đặt ngoại tỉnh',
    'Phần xây dựng, kết cấu, phá dỡ cải tạo',
  ];
  return { items, level: lv, total, levels, activeCount, rooms, source: RATE_SOURCE, excluded };
}
