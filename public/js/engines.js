// Engine nghiệp vụ thuần (không chạm DOM/lưu trữ) — dùng chung cho nút, chat và kiểm thử.
// Đây là luật xác định (rule-based) thay cho dịch vụ AI chưa kết nối; mọi đầu ra đều mang giả định đi kèm.
import { destiny, destinyNote } from './destiny.js';
import { FLEXFIT_PROJECTS, flexfitName, STYLES, STYLE_DETAIL, STYLE_QUESTIONS, PALETTES, INSPIRATION, LEVELS, RATE_SOURCE, RATE_MARKET, RATE_REF, BOQ_GROUPS, catOfGroup, ROOM_TYPES, roomBase, isTiered } from './data.js';
import { productProfile } from './product-types.js';
import { stableJson } from './stable-json.js';
import { nearArea } from './lead-access.js';

export const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
export const hashOf = (o) => stableJson(o ?? null);

// ---------- Diện tích áp dụng ----------
// Trả về giá trị đang áp dụng và xung đột (nếu diện tích đọc từ mặt bằng khác diện tích khách nhập).
export function appliedArea(facts) {
  const user = facts.areaApartment?.value ?? null;
  // "Diện tích cần làm" chỉ hỏi ở nhánh nhà tầng; căn hộ thì bỏ qua số cũ còn lưu.
  const ht = facts.homeType?.value;
  const work = !ht || isTiered(ht) ? facts.areaWork?.value ?? null : null;
  const fromDoc = facts.areaFromPlan?.value ?? null;
  const choice = facts.areaChoice?.value; // 'user' | 'doc'
  let value = work || user || fromDoc || null;
  let basis = work ? 'Diện tích sàn thi công' : user ? 'Diện tích căn hộ khách nhập' : fromDoc ? 'Diện tích đọc từ mặt bằng' : null;
  // Số ước tính (độ tin cậy thấp, chưa xác nhận) không tranh chấp với số khách tự nhập: số của khách thắng.
  const est = facts.areaFromPlan && !facts.areaFromPlan.confirmed && (facts.areaFromPlan.confidence ?? 1) < 0.5;
  const conflict = user && fromDoc && !est && Math.abs(user - fromDoc) / user > 0.05 && !choice;
  if (!work && user && fromDoc && choice === 'doc') { value = fromDoc; basis = 'Diện tích đọc từ mặt bằng (khách chọn)'; }
  return { value, basis, conflict: conflict ? { user, fromDoc } : null };
}

export function guessBedrooms(area) { return area < 55 ? 1 : area < 85 ? 2 : 3; }

// Khách chưa nhập diện tích: ước theo loại nhà + số phòng ngủ để vẫn có con số, luôn ghi rõ là giả định.
// Diện tích sử dụng (m²): căn hộ 30 + 20/phòng ngủ (2PN ≈ 70 m²), nhà phố/shophouse/biệt thự tính tổng sàn.
const AREA_GUESS = { 'Studio': [30, 0], 'Căn hộ': [30, 20], 'Nhà phố': [60, 30], 'Shophouse': [100, 30], 'Biệt thự': [150, 40] };
// Nhà tầng: ước theo sàn điển hình × số tầng (nhà phố 4 × 15 m ≈ 60 m²/sàn, 4 tầng ≈ 240 m²).
const FLOOR_GUESS = { 'Nhà tầng': [60, 4], 'Nhà phố': [60, 4], 'Shophouse': [90, 4], 'Biệt thự': [120, 3] };
export function guessFloors(total) { return Math.min(6, Math.max(2, Math.round(total / 60))); }
export function estimateArea(facts) {
  const ht = facts.homeType?.value;
  if (isTiered(ht)) {
    const [per, n0] = FLOOR_GUESS[ht];
    const n = Number(facts.floors?.value) || n0;
    return { value: per * n, basis: `giả định nhà tầng ~${per} m²/sàn × ${n} tầng` };
  }
  const type = AREA_GUESS[ht] ? ht : 'Căn hộ';
  const beds = Number(facts.bedrooms?.value) || (type === 'Studio' ? 0 : type === 'Căn hộ' ? 2 : 3);
  const [base, per] = AREA_GUESS[type];
  return { value: base + per * beds, basis: `giả định theo ${type.toLowerCase()}${type === 'Studio' ? '' : ` ${beds} phòng ngủ`}` };
}
// Diện tích dùng cho khái toán: số khách nhập / đọc từ mặt bằng; không có thì ước tính (assumed = true).
export function budgetArea(facts) {
  const a = appliedArea(facts);
  if (a.value) return { value: a.value, assumed: false, fromDoc: !facts.areaApartment?.value && !facts.areaWork?.value, basis: a.basis };
  const e = estimateArea(facts);
  return { value: e.value, assumed: true, fromDoc: false, basis: e.basis };
}

// ---------- Dự toán sơ bộ ----------
const SPREAD = [0.9, 1.1];
export const RATE_FACTOR = 0.8; // Giảm 20% đơn giá tất cả các mục
export function budgetItems(facts, b, areaOverride = null) {
  const area = areaOverride ?? appliedArea(facts).value;
  const assumptions = [];
  const tiered = isTiered(facts.homeType?.value);
  // Nhà tầng: tổng sàn (areaApartment) dùng cho số tầng, sân thượng; diện tích cần làm (areaWork) dùng cho sàn, sơn, trần, đèn.
  const total = tiered ? (facts.areaApartment?.value || area) : area;
  const floorFact = Number(facts.floors?.value) || null;
  const floors = tiered ? (floorFact ?? (total ? guessFloors(total) : 4)) : 1;
  if (tiered && !floorFact) assumptions.push(`Giả định nhà ${floors} tầng (chưa xác nhận).`);
  const bedFact = facts.bedrooms?.value;
  const beds = bedFact ?? (area ? guessBedrooms(area) : 2);
  if (!bedFact) assumptions.push(`Giả định ${beds} phòng ngủ theo diện tích (chưa xác nhận).`);
  const baths = facts.bathrooms?.value ?? (tiered ? floors : beds >= 2 ? 2 : 1);
  if (!facts.bathrooms?.value) assumptions.push(`Giả định ${baths} phòng tắm${tiered ? ' (mỗi tầng một WC)' : ''}.`);
  const handover = facts.handover?.value;
  if (!handover) assumptions.push('Chưa rõ hiện trạng nhà: tạm tính như “Hoàn thiện cơ bản”.');
  const raw = handover === 'Bàn giao thô' || handover === 'Mới xây xong phần thô';
  const old = handover === 'Nhà cũ, cần sửa nhiều';
  // Hệ số theo loại nhà: nhà tầng trần cao hơn (tường nhiều hơn), sàn lát ít hơn vì trừ cầu thang.
  const floorK = tiered ? 0.6 : 0.68, wallK = tiered ? 2.9 : 2.6;
  const acGuess = beds + 1;
  const needs = facts.needs?.value || [];
  const kitchenMd = !area ? 3.6 : area < 60 ? 3 : area < 90 ? 3.6 : 4.5;
  const L = [];
  const add = (o) => L.push({ on: true, ...o });
  // Nội thất
  add({ id: 'f-kitchen', scope: 'furniture', room: 'Bếp', group: 'Đồ gỗ đóng', name: 'Tủ bếp trên + dưới, mặt đá', qty: kitchenMd, unit: 'mét dài', assume: `Chiều dài tủ ${kitchenMd} mét giả định theo diện tích` });
  add({ id: 'f-kitchen-top', scope: 'furniture', room: 'Bếp', group: 'Đồ gỗ đóng', name: 'Tủ bếp trên sát trần', qty: kitchenMd, unit: 'mét dài', on: false, offNote: 'Bật nếu làm tủ bếp trên sát trần', assume: `Chiều dài tủ ${kitchenMd} mét giả định theo diện tích` });
  add({ id: 'f-fridge', scope: 'furniture', room: 'Bếp', group: 'Đồ gỗ đóng', name: 'Khoang tủ lạnh kịch trần', qty: 1, unit: 'bộ' });
  add({ id: 'f-wardrobe', scope: 'furniture', room: 'Phòng ngủ', group: 'Đồ gỗ đóng', name: 'Tủ áo kịch trần', qty: beds ? round(5.8 + (beds - 1) * 3.6) : 0, unit: 'm² mặt tủ', assume: 'Phòng ngủ chính ~5,8 m² mặt tủ, mỗi phòng phụ ~3,6 m²' });
  add({ id: 'f-entry', scope: 'furniture', room: 'Phòng khách', group: 'Đồ gỗ đóng', name: 'Tủ giày + kệ TV', qty: 1, unit: 'bộ' });
  add({ id: 'f-wallpanel', scope: 'furniture', room: 'Phòng khách', group: 'Đồ gỗ đóng', name: 'Vách ốp sau TV, đầu giường', qty: 4 + beds * 3, unit: 'm²', offNote: 'Bật nếu làm vách ốp', assume: '~4 m² sau TV, ~3 m² mỗi đầu giường' });
  add({ id: 'f-vanity', scope: 'furniture', room: 'Phòng tắm', group: 'Đồ gỗ đóng', name: 'Tủ lavabo + mặt đá', qty: baths, unit: 'phòng', offNote: 'Bật nếu làm tủ lavabo' });
  add({ id: 'f-laundry', scope: 'furniture', room: 'Lô gia', group: 'Đồ gỗ đóng', name: 'Tủ máy giặt', qty: 1, unit: 'bộ', on: false, offNote: 'Bật nếu làm tủ máy giặt' });
  // Đơn giá theo 3 bảng giá PDF Flexfit 2026 đã gồm VAT (Lite, Standard, Premium).
  add({ id: 'f-kitchen-acc', scope: 'furniture', room: 'Bếp', group: 'Đồ gỗ đóng', name: 'Phụ kiện bếp (giá bát, giá xoong, kệ gia vị)', qty: 1, unit: 'bộ', rates: { save: 8.2, balance: 15.5, premium: 15.5 }, offNote: 'Bật nếu lắp phụ kiện' });
  add({ id: 'f-builtin-desk', scope: 'furniture', room: 'Phòng ngủ', group: 'Đồ gỗ đóng', name: 'Bàn phấn / bàn làm việc treo', qty: 1, unit: 'bộ', rates: { save: 3.1, balance: 3.3, premium: 3.9 }, offNote: 'Bật nếu làm' });
  add({ id: 'f-bookshelf', scope: 'furniture', room: 'Phòng khách', group: 'Đồ gỗ đóng', name: 'Kệ sách', qty: 1, unit: 'bộ', rates: { save: 3.1, balance: 3.4, premium: 5.0 }, on: false, offNote: 'Bật nếu làm' });
  add({ id: 'f-display', scope: 'furniture', room: 'Phòng khách', group: 'Đồ gỗ đóng', name: 'Tủ rượu / tủ trang trí', qty: 1, unit: 'bộ', rates: { save: 9.3, balance: 10.3, premium: 14.9 }, on: false, offNote: 'Bật nếu làm' });
  add({ id: 'f-altar', scope: 'furniture', room: 'Phòng khách', group: 'Đồ gỗ đóng', name: 'Bàn thờ treo', qty: 1, unit: 'bộ', rates: { save: 3.3, balance: 3.3, premium: 3.3 }, on: false, offNote: 'Bật nếu làm' });
  add({ id: 'f-beds', scope: 'furniture', room: 'Phòng ngủ', group: 'Đồ gỗ đóng', name: 'Giường + tab đầu giường', qty: beds, unit: 'bộ', rate: 13 });
  add({ id: 'f-sofa', scope: 'furniture', room: 'Phòng khách', group: 'Đồ rời', name: 'Sofa + bàn trà', qty: 1, unit: 'bộ', rate: 22 });
  add({ id: 'f-dining', scope: 'furniture', room: 'Bếp', group: 'Đồ rời', name: 'Bàn ăn + ghế', qty: 1, unit: 'bộ', rate: 14 });
  if (needs.includes('Cần góc làm việc')) add({ id: 'f-desk', scope: 'furniture', room: 'Góc làm việc', group: 'Đồ rời', name: 'Bàn làm việc + ghế công thái học', qty: 1, unit: 'bộ', rate: 8, assume: 'Thêm vì bạn cần góc làm việc' });
  // Hoàn thiện
  const dry = area ? round(area * floorK) : null;
  add({ id: 'n-floor', scope: 'finishing', room: 'Toàn nhà', group: 'Sàn', name: 'Sàn gỗ công nghiệp (vật tư + lắp)', qty: dry, unit: 'm²', rate: 0.48, on: raw, assume: tiered ? 'Diện tích lát ~60% diện tích cần làm (trừ cầu thang, WC, ban công)' : 'Diện tích lát ~68% diện tích áp dụng (trừ bếp, WC, ban công)', offNote: raw ? null : 'Nhà đã có sàn — bật nếu muốn thay' });
  add({ id: 'n-paint', scope: 'finishing', room: 'Toàn nhà', group: 'Sơn', name: raw ? 'Sơn bả hoàn thiện' : 'Sơn lại tường', qty: area ? round(area * wallK) : null, unit: 'm² tường', rate: raw ? 0.12 : 0.08, assume: `Diện tích tường ≈ ${String(wallK).replace('.', ',')} × diện tích sàn` });
  add({ id: 'n-ceiling', scope: 'finishing', room: 'Toàn nhà', group: 'Trần', name: 'Trần thạch cao', qty: area ? round(area * 0.85) : null, unit: 'm²', rate: 0.25, on: raw, offNote: raw ? null : 'Bàn giao đã có trần — bật nếu làm trần trang trí' });
  // Giá trần BENCO chưa gồm sơn bả: dòng này đi theo dòng trần (bật/tắt, khối lượng).
  add({ id: 'n-ceiling-paint', scope: 'finishing', room: 'Toàn nhà', group: 'Trần', name: 'Sơn bả trần', qty: null, unit: 'm²', on: raw, offNote: 'Đi theo dòng trần thạch cao' });
  add({ id: 'n-light', scope: 'finishing', room: 'Toàn nhà', group: 'Điện chiếu sáng', name: 'Đèn & thiết bị chiếu sáng', qty: area, unit: 'm² sàn', rate: 0.22 });
  const curtains = beds + (tiered ? floors : 1);
  add({ id: 'n-curtain', scope: 'finishing', room: 'Toàn nhà', group: 'Rèm', name: 'Rèm 2 lớp', qty: curtains, unit: 'bộ', rate: 4.5, assume: `Giả định ${curtains} cửa sổ/cửa ban công${tiered ? ' (mỗi tầng thêm một cửa mặt tiền)' : ''}` });
  add({ id: 'n-ac', scope: 'finishing', room: 'Toàn nhà', group: 'Điện lạnh', name: 'Điều hòa (máy + lắp)', qty: b.acCount ?? acGuess, unit: 'bộ', rate: 13, assume: b.acCount == null ? `Giả định ${acGuess} máy: mỗi phòng ngủ + phòng khách` : null });
  add({ id: 'n-wc', scope: 'finishing', room: 'Phòng tắm', group: 'Thiết bị vệ sinh', name: 'Thiết bị vệ sinh', qty: baths, unit: 'phòng', rate: 20, on: raw, offNote: raw ? null : 'Nhà đã có thiết bị — bật nếu thay mới' });
  // Chỉ nhà tầng mới có.
  if (tiered) {
    // Cầu thang (17/12/2026, giá thị trường HN/HP): mỗi vế ~20 bậc rộng 0,9 m → ~9 m² ốp (mặt + cổ bậc + chiếu nghỉ), lan can ~6,5 m dài.
    // Ốp bậc: granite phổ thông trọn gói 1,1 / gỗ sồi 2,2 / gỗ lim Nam Phi 3,1 tr/m². Lan can: kính hoặc sắt tay vịn gỗ phổ thông 1,2 / kính 10 ly tay vịn lim 1,5 / kính tay vịn gỗ quý 2,5 tr/m dài.
    const flights = Math.max(0, floors - 1);
    add({ id: 'n-stairs', scope: 'finishing', room: 'Cầu thang', group: 'Cầu thang', name: 'Ốp bậc cầu thang', qty: round(flights * 9), unit: 'm²', rates: { save: 1.1, balance: 2.2, premium: 3.1 }, on: raw, offNote: raw ? null : 'Bật nếu làm lại cầu thang', assume: `${flights} vế thang, mỗi vế ~9 m² ốp (Lite: đá granite; Standard: gỗ sồi; Premium: gỗ lim)` });
    add({ id: 'n-railing', scope: 'finishing', room: 'Cầu thang', group: 'Cầu thang', name: 'Lan can + tay vịn cầu thang', qty: round(flights * 6.5), unit: 'mét dài', rates: { save: 1.2, balance: 1.5, premium: 2.5 }, on: raw, offNote: raw ? null : 'Bật nếu làm lại lan can', assume: `${flights} vế thang, mỗi vế ~6,5 m lan can (Lite: sắt/kính phổ thông; Standard: kính tay vịn gỗ lim; Premium: kính tay vịn gỗ quý)` });
    // Sơn ngoài nhà theo BENCO 2026 (+8% VAT): nhà thô bả + 1 lót 2 phủ, nhà cũ chỉ 1 lót 2 phủ. Chưa gồm giàn giáo.
    add({ id: 'n-exterior', scope: 'finishing', room: 'Mặt ngoài', group: 'Sơn', name: raw ? 'Bả + sơn ngoài nhà' : 'Sơn lại ngoài nhà', qty: round(2 * 5 * 3.5 * floors), unit: 'm²', rates: raw ? { save: 0.1674, balance: 0.1836, premium: 0.2117 } : { save: 0.0972, balance: 0.1134, premium: 0.1328 }, on: raw || old, offNote: raw || old ? null : 'Bật nếu sơn lại mặt ngoài', assume: 'Mặt tiền + mặt sau, rộng ~5 m, cao ~3,5 m mỗi tầng' });
  }
  // Điện nước đi lại toàn bộ (BENCO 2026 +8% VAT). Tự bật cho nhà tầng thô và nhà cũ.
  const rewire = tiered && (raw || old);
  add({ id: 'n-plumbing', scope: 'finishing', room: 'Toàn nhà', group: 'Điện nước', name: 'Đi lại điện nước (nhân công + vật tư cơ bản)', qty: area, unit: 'm² sàn', rates: { save: 0.594, balance: 0.864, premium: 1.134 }, on: rewire, offNote: rewire ? null : 'Bật nếu đi lại toàn bộ điện nước' });
  // Cải tạo nhẹ
  add({ id: 'r-tile-removal', scope: 'renovation', room: 'Theo khảo sát', group: 'Cải tạo', name: 'Phá dỡ gạch ốp, lát cũ', qty: null, unit: 'm²', on: false, offNote: 'Bật nếu cần phá gạch cũ', nodataWhy: 'Cần diện tích gạch tháo dỡ', assume: 'Chưa gồm vận chuyển phế thải' });
  add({ id: 'r-wall-removal-110', scope: 'renovation', room: 'Theo khảo sát', group: 'Cải tạo', name: 'Phá dỡ tường dày 110 mm', qty: null, unit: 'm²', on: false, offNote: 'Bật nếu cần phá tường', nodataWhy: 'Cần diện tích tường phá dỡ và xác nhận kết cấu', assume: 'Chưa gồm vận chuyển phế thải' });
  add({ id: 'r-partition', scope: 'renovation', room: 'Theo khảo sát', group: 'Cải tạo', name: 'Di dời vách ngăn nhẹ', qty: null, unit: 'm²', rates: { save: 0.4104, balance: 0.54, premium: 0.648 }, assume: 'Phá vách cũ + dựng vách thạch cao 2 mặt + sơn bả (BENCO 2026)', nodataWhy: 'Cần khảo sát hiện trạng và xác nhận kết cấu' });
  add({ id: 'r-waterproof', scope: 'renovation', room: 'Phòng tắm', group: 'Cải tạo', name: 'Chống thấm lại WC', qty: baths, unit: 'phòng', rate: 4.5, assume: 'Gồm phá gạch sàn, chống thấm, lát lại; chưa gồm gạch' });
  if (tiered) add({ id: 'r-roof', scope: 'renovation', room: 'Sân thượng', group: 'Cải tạo', name: 'Chống thấm sân thượng', qty: total ? round(total / floors) : null, unit: 'm²', rates: { save: 0.3, balance: 0.4, premium: 0.55 }, on: old, offNote: old ? null : 'Bật nếu sân thượng bị thấm', assume: 'Bằng diện tích một sàn', nodataWhy: 'Cần diện tích sân thượng' });
  add({ id: 'r-electric', scope: 'renovation', room: 'Theo khảo sát', group: 'Cải tạo', name: 'Bổ sung ổ cắm, đường điện', qty: null, unit: 'điểm', rate: 0.6, nodataWhy: 'Cần sơ đồ điện hiện trạng' });

  const k = LEVELS[b.level || 'balance'].k;
  for (const it of L) {
    if (b.toggles && it.id in b.toggles) it.on = b.toggles[it.id];
    if (b.qty && it.id in b.qty) it.qty = b.qty[it.id];
  }
  // Sơn bả trần đi theo dòng trần, giá như bả + sơn nhà thô.
  const ceil = L.find((i) => i.id === 'n-ceiling'), cp = L.find((i) => i.id === 'n-ceiling-paint');
  if (!(b.toggles && 'n-ceiling-paint' in b.toggles)) cp.on = ceil.on;
  if (!(b.qty && 'n-ceiling-paint' in b.qty)) cp.qty = ceil.qty;
  for (const it of L) {
    // Nhà cũ cần sửa nhiều: chống thấm luôn được tính dù khách chưa chọn phần Cải tạo.
    it.inScope = (b.scopes || []).includes(it.scope) || (old && (b.scopes || []).length > 0 && ['r-waterproof', 'r-roof', 'n-plumbing'].includes(it.id));
    it.nodata = it.qty == null;
    const ref = RATE_REF[(raw && it.id === 'n-paint') || it.id === 'n-ceiling-paint' ? 'n-paint-raw' : it.id], mk = RATE_MARKET[it.id], lv = b.level || 'balance';
    it.rateSrc = ref ? 'ref' : mk ? 'market' : 'assumed';
    const baseRate = ref ? ref[lv] : mk ? (lv === 'save' ? mk.p25 : lv === 'balance' ? mk.median : round(mk.median * k, 2)) : it.rates ? it.rates[lv] : round(it.rate * k, 2);
    it.rateK = round(baseRate * RATE_FACTOR, 4);
    it.mid = it.nodata ? null : round(it.qty * it.rateK, 1);
    it.low = it.nodata ? null : round(it.mid * SPREAD[0], 1);
    it.high = it.nodata ? null : round(it.mid * SPREAD[1], 1);
  }
  if (!area) assumptions.push('Chưa có diện tích: các hạng mục tính theo m² hiện “Chưa đủ dữ liệu”.');
  return { items: L, assumptions };
}

// Đối tác ghi "Nhà phố", "Biệt thự"… vẫn khớp khách chọn "Nhà tầng" ở khái toán.
const typeMatch = (p, ht) => p.homeTypes?.includes(ht) || (ht === 'Nhà tầng' && (p.homeTypes || []).some(isTiered));

export function budgetTotals(items, contingencyPct = 0) {
  const counted = items.filter((i) => i.inScope && i.on && !i.nodata);
  const sum = (key) => round(counted.reduce((s, i) => s + i[key], 0), 1);
  const sub = { low: sum('low'), mid: sum('mid'), high: sum('high') };
  const c = contingencyPct / 100;
  const cont = { low: round(sub.low * c), mid: round(sub.mid * c), high: round(sub.high * c) };
  return {
    sub, cont, total: { low: round(sub.low + cont.low), mid: round(sub.mid + cont.mid), high: round(sub.high + cont.high) },
    nodata: items.filter((i) => i.inScope && i.on && i.nodata),
    counted: counted.length,
  };
}

export function budgetCompute(facts, b) {
  const area = budgetArea(facts);
  const { items, assumptions } = budgetItems(facts, b, area.value);
  if (area.assumed) assumptions.unshift(`Chưa có diện tích: tạm tính ${area.value} m² (${area.basis}).`);
  const totals = budgetTotals(items, 0);
  const levels = Object.fromEntries(Object.keys(LEVELS).map((lv) => {
    const r = budgetItems(facts, { ...b, level: lv }, area.value);
    return [lv, budgetTotals(r.items, 0).total];
  }));
  const ready = (b.scopes || []).length > 0;
  const excluded = ['Vận chuyển đồ rời', 'Vận chuyển, lắp đặt ngoại tỉnh', 'Phí thiết kế, quản lý dự án', 'Thiết bị điện tử, gia dụng', 'Phần xây dựng, kết cấu'];
  if (isTiered(facts.homeType?.value)) excluded.push('Sân vườn, cổng, hồ bơi — nhà thầu báo riêng', 'Giàn giáo khi sơn ngoài nhà');
  return { items, assumptions, totals, levels, ready, area, source: RATE_SOURCE, excluded };
}

// ---------- Bác sĩ không gian: sơ đồ ước tính + phân tích ----------
export function schematic(area, beds = 2, baths = 1) {
  const D = Math.sqrt(area / 1.6), W = D * 1.6;
  const top = D * 0.52, bot = D - top;
  const rooms = [];
  const bathW = Math.min(2.4, W * 0.16);
  const bedW = (W - bathW) / (beds + 0.3);
  let x = 0;
  for (let i = 0; i < beds; i++) {
    const w = i === 0 ? bedW * 1.3 : bedW;
    rooms.push({ id: `bed${i + 1}`, name: i === 0 ? 'Phòng ngủ chính' : `Phòng ngủ ${i + 1}`, x, y: 0, w, h: top, kind: 'bed' });
    x += w;
  }
  rooms.push({ id: 'bath1', name: 'WC 1', x, y: 0, w: W - x, h: top, kind: 'bath' });
  const kitW = W * 0.27, bath2W = baths >= 2 ? Math.min(2.2, W * 0.14) : 0, balW = 1.5;
  rooms.push({ id: 'kitchen', name: 'Bếp + ăn', x: 0, y: top, w: kitW, h: bot, kind: 'kitchen' });
  if (bath2W) rooms.push({ id: 'bath2', name: 'WC 2', x: kitW, y: top, w: bath2W, h: bot * 0.55, kind: 'bath' });
  rooms.push({ id: 'living', name: 'Phòng khách', x: kitW + bath2W, y: top, w: W - kitW - bath2W - balW, h: bot, kind: 'living' });
  rooms.push({ id: 'balcony', name: 'Ban công', x: W - balW, y: top, w: balW, h: bot, kind: 'balcony' });
  rooms.forEach((r) => { r.area = round(r.w * r.h); });
  return { W, D, rooms, entrance: { x: kitW + bath2W + 0.2, y: D } };
}

export function spaceAnalysis(facts, extra = {}) {
  const area = appliedArea(facts).value;
  const needs = facts.needs?.value || [];
  const members = facts.members?.value;
  const beds = facts.bedrooms?.value ?? (area ? guessBedrooms(area) : 2);
  const issues = [];
  const add = (o) => issues.push(o);
  // Luật chung, chưa nhìn bản vẽ → nói dạng điều kiện, không khẳng định như thể đã thấy căn của khách.
  add({ id: 'entry', room: 'living', topic: 'Riêng tư', pri: 2, title: 'Kiểm tra tầm nhìn từ cửa vào', detail: 'Nếu đứng ở cửa nhìn thấy cả phòng khách, đặt tủ giày cao hoặc vách lam rời ngay lối vào — không cần đụng tường.', confidence: 'Thấp' });
  add({ id: 'flow', room: 'kitchen', topic: 'Luồng di chuyển', pri: 3, title: 'Bàn ăn nên nằm giữa bếp và phòng khách', detail: 'Giúp đường mang đồ ăn ngắn, không cắt qua lối đi chính.', confidence: 'Trung bình' });
  const perPerson = members && area ? area / members : null;
  if (needs.includes('Muốn thêm lưu trữ') || (perPerson && perPerson < 20))
    add({ id: 'storage', room: 'bed1', topic: 'Lưu trữ', pri: 1, title: 'Thiếu chỗ cất đồ so với số người ở', detail: `${perPerson ? `Khoảng ${round(perPerson)} m²/người. ` : ''}Ưu tiên tủ kịch trần, giường có ngăn kéo và tủ trên cao ở lối vào.`, confidence: perPerson ? 'Cao' : 'Trung bình' });
  else add({ id: 'storage', room: 'bed1', topic: 'Lưu trữ', pri: 3, title: 'Lưu trữ cơ bản đủ dùng', detail: 'Có thể bổ sung tủ âm ở hành lang nếu đồ đạc tăng.', confidence: 'Thấp' });
  if (needs.includes('Nhà có trẻ nhỏ') || facts.kids?.value)
    add({ id: 'kids', room: 'living', topic: 'Phân khu', pri: 1, title: 'Góc chơi của bé nên nằm trong tầm nhìn từ bếp', detail: 'Đặt thảm chơi gần bếp, bo góc đồ gỗ, ổ cắm có nắp che.', confidence: 'Cao' });
  if (needs.includes('Cần góc làm việc'))
    add({ id: 'work', room: beds >= 2 ? 'bed2' : 'living', topic: 'Vị trí nội thất', pri: 1, title: beds >= 2 ? 'Có thể đặt góc làm việc trong phòng ngủ 2' : 'Cần góc làm việc tách khỏi khu xem TV', detail: beds >= 2 ? 'Bàn sát cửa sổ, tủ sách treo tường; vẫn kê được giường đơn hoặc sofa giường.' : 'Bàn 1,2 m đặt cạnh ban công, có rèm/vách lam che tầm nhìn.', confidence: 'Trung bình' });
  if (needs.includes('Có người lớn tuổi') || facts.elderly?.value)
    add({ id: 'elderly', room: 'bath1', topic: 'Luồng di chuyển', pri: 1, title: 'Lối đi và WC cho người lớn tuổi', detail: 'Giữ lối đi ≥ 90 cm, sàn WC chống trơn, tay vịn gần bồn cầu. Phòng ngủ người lớn tuổi nên gần WC.', confidence: 'Cao' });
  if (needs.includes('Có thú cưng') || facts.pets?.value)
    add({ id: 'pets', room: 'balcony', topic: 'Phân khu', pri: 2, title: 'Khu riêng cho thú cưng ở ban công/lô gia', detail: 'Vật liệu dễ lau, chừa chỗ khay vệ sinh thông thoáng.', confidence: 'Trung bình' });
  if (needs.includes('Muốn thoáng hơn'))
    add({ id: 'open', room: 'living', topic: 'Phân khu', pri: 2, title: 'Mở thông bếp và khách bằng nội thất thấp', detail: 'Dùng đảo bếp/kệ thấp thay vách. Không đề xuất phá tường khi chưa xác minh kết cấu.', confidence: 'Trung bình' });
  if (needs.includes('Cần riêng tư hơn'))
    add({ id: 'privacy', room: 'bed1', topic: 'Riêng tư', pri: 2, title: 'Cửa phòng ngủ không nên mở thẳng ra phòng khách', detail: 'Đổi chiều mở cửa hoặc thêm rèm/vách lam ở hành lang ngủ.', confidence: 'Thấp' });
  const ori = facts.orientation?.value;
  if (!ori) add({ id: 'light', room: 'balcony', topic: 'Ánh sáng & thông gió', pri: 4, nodata: true, title: 'Chưa đủ dữ liệu về ánh sáng, thông gió', detail: 'Cần hướng cửa sổ/ban công chính để đánh giá nắng và gió.', confidence: '—' });
  else add({ id: 'light', room: 'balcony', topic: 'Ánh sáng & thông gió', pri: /Tây/.test(ori) ? 2 : 3, title: /Tây/.test(ori) ? 'Nắng chiều hướng Tây vào phòng khách' : `Ban công hướng ${ori}`, detail: /Tây/.test(ori) ? 'Rèm 2 lớp chống nắng, tránh đặt TV đối diện cửa kính.' : 'Giữ lối gió từ ban công xuyên vào phòng, tránh tủ cao chắn cửa.', confidence: 'Trung bình' });
  issues.sort((a, b) => a.pri - b.pri);
  const questions = [];
  if (!members) questions.push({ key: 'members', q: 'Nhà mình có bao nhiêu người ở?', why: 'Để tính chỗ ngủ và lưu trữ.' });
  if (!ori) questions.push({ key: 'orientation', q: 'Ban công/cửa sổ chính quay hướng nào?', why: 'Để đánh giá nắng, gió.' });
  if (!facts.bedrooms?.confirmed) questions.push({ key: 'bedrooms', q: `Căn có ${beds} phòng ngủ đúng không?`, why: 'Hệ thống đang ước tính theo diện tích hoặc tên mặt bằng.' });
  return { issues, questions, beds, area };
}

export function spaceOptions(facts) {
  const needs = facts.needs?.value || [];
  const has = (n) => needs.includes(n);
  const opts = [
    { id: 'A', name: 'Sinh hoạt mở', focus: 'open', pros: ['Bếp – ăn – khách liền mạch, dễ trông trẻ', 'Không gian chung trông rộng hơn'], cons: ['Mùi bếp lan sang khách nếu hút mùi yếu', 'Ít mảng tường để kê tủ'], fit: (has('Muốn thoáng hơn') ? 2 : 0) + (has('Nhà có trẻ nhỏ') ? 1 : 0) + (has('Thích nấu ăn, đón khách') ? 2 : 0) },
    { id: 'B', name: 'Ưu tiên lưu trữ', focus: 'storage', pros: ['Tủ kịch trần ở phòng ngủ và lối vào', 'Ghế băng có ngăn ở bàn ăn'], cons: ['Lối đi hẹp hơn khoảng 10–15 cm', 'Chi phí đồ gỗ đóng tăng'], fit: (has('Muốn thêm lưu trữ') ? 3 : 0) + (has('Nhà có trẻ nhỏ') ? 1 : 0) },
    { id: 'C', name: 'Có góc làm việc', focus: 'work', pros: ['Bàn làm việc yên tĩnh, gần ánh sáng', 'Tách khỏi khu xem TV'], cons: ['Phòng ngủ 2 bớt chỗ cho giường đôi', 'Cần thêm ổ cắm, chiếu sáng bàn'], fit: (has('Cần góc làm việc') ? 3 : 0) },
  ];
  const best = opts.reduce((a, b) => (b.fit > a.fit ? b : a));
  opts.forEach((o) => { o.recommended = o === best && o.fit > 0; });
  return opts;
}

// Đọc thông tin sơ bộ từ tên mặt bằng thư viện (demo thay cho OCR/vision).
export function readPlanName(name = '') {
  const m = name.match(/(\d)\s*BR(\+)?/i);
  return { bedrooms: m ? Number(m[1]) : null, study: !!(m && m[2]), confidence: m ? 0.6 : 0.2 };
}

// ---------- Phong cách ----------
// Điểm theo tín hiệu được cân bằng theo bước, không theo số lựa chọn trong bước ảnh.
// Ảnh công trình là tín hiệu cụ thể nhất, tiếp theo là cảm giác và bảng màu.
export const STYLE_SCORE_WEIGHTS = { feeling: 35, projects: 45, palette: 20 };
export function styleScore(answers = {}) {
  const score = {}, why = {};
  const bump = (style, n, reason) => { score[style] = (score[style] || 0) + n; (why[style] ||= []).push(reason); };
  const addSignal = (weights, factor, reason) => {
    const max = Math.max(0, ...Object.values(weights || {}));
    if (!max) return;
    for (const [style, n] of Object.entries(weights)) if (n > 0) bump(style, factor * n / max, reason);
  };

  // Cảm giác và màu là mỗi nhóm một lựa chọn nên chuẩn hóa điểm cao nhất về toàn bộ trọng số của nhóm.
  const q1 = STYLE_QUESTIONS[0].options.find((o) => o.v === answers.feeling);
  if (q1) addSignal(q1.styles, STYLE_SCORE_WEIGHTS.feeling, `Bạn muốn cảm giác “${q1.label.toLowerCase()}”`);

  // Trung bình các ảnh đã chọn để chọn 3 ảnh thể hiện nhiều nét gu hơn, không nhân ba trọng số ảnh.
  const photos = (answers.photos || []).map((id) => INSPIRATION.find((x) => x.id === id)).filter(Boolean);
  const projectScore = {}, projectWhy = {};
  for (const p of photos) {
    const max = Math.max(0, ...Object.values(p.styles || {}));
    if (!max) continue;
    for (const [style, n] of Object.entries(p.styles)) if (n > 0) {
      projectScore[style] = (projectScore[style] || 0) + n / max / photos.length;
      (projectWhy[style] ||= new Set()).add(`Bạn chọn ảnh “${p.caption.toLowerCase()}”`);
    }
  }
  for (const [style, n] of Object.entries(projectScore)) {
    score[style] = (score[style] || 0) + STYLE_SCORE_WEIGHTS.projects * n;
    (why[style] ||= []).push(...projectWhy[style]);
  }

  const pal = PALETTES.find((x) => x.v === answers.palette);
  if (pal) addSignal(pal.styles, STYLE_SCORE_WEIGHTS.palette, `Bạn thích bảng màu “${pal.label.toLowerCase()}”`);

  // Các màn “không thích” và loại ảnh đã bỏ khỏi bài hỏi 3 bước, không tiếp tục ngầm tác động điểm phong cách.
  // Đáp án cũ vẫn được giữ trong hồ sơ để tương thích với các gợi ý nhu cầu ở kết quả.
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]).filter(([, n]) => n > 0);
  return { ranked, why, scores: score };
}

export function stylePortrait(answers, facts, overrides = {}) {
  const { ranked: raw, why } = styleScore(answers);
  const projects = FLEXFIT_PROJECTS.filter(p => answers.photos?.includes(p.id));
  // Rank selected projects by the existing weighted signals, retaining their exact catalog names.
  const ranked = projects.length ? raw.flatMap(([key, points]) => {
    const name = flexfitName(key);
    if (!projects.some(p => p.caption === name)) return [];
    if (key !== name) why[name] = why[key];
    return [[name, points]];
  }) : raw;
  if (projects.length) {
    overrides = { ...overrides, primary: flexfitName(overrides.primary), secondary: flexfitName(overrides.secondary) };
  }
  if (!ranked.length) return null;
  const primary = overrides.primary || ranked[0][0];
  // Phong cách phụ chỉ tự gợi ý khi điểm sát phong cách chính (≥ 75%); còn lại để khách tự “Pha thêm”.
  const score = Object.fromEntries(ranked), runner = ranked.find(([s]) => s !== primary);
  const secondary = overrides.secondary !== undefined ? (overrides.secondary || null) : (runner && runner[1] >= 0.75 * (score[primary] || ranked[0][1]) ? runner[0] : null);
  const st = STYLES[primary];
  const pal = PALETTES.find((x) => x.v === answers.palette);
  const priorities = [];
  const needs = new Set(facts.needs?.value || []);
  // Đồ cần cất: hỏi ở Tư vấn mặt bằng (bản cũ hỏi ở màn phong cách, vẫn đọc để không mất dữ liệu).
  const storage = facts.storageItems?.value || answers.storage || [];
  if (storage.some((v) => v !== 'few')) needs.add('Muốn thêm lưu trữ');
  if ((answers.dislike || []).includes('hard')) needs.add('Dễ vệ sinh');
  for (const n of needs) priorities.push(n);
  const rooms = [];
  // Gợi ý 3 phòng theo phong cách (bộ nghiên cứu), ghép thêm câu theo nhu cầu của khách.
  const det = STYLE_DETAIL[primary]?.rooms || [];
  const extra = { 'Phòng khách': needs.has('Thích nấu ăn, đón khách') ? 'Sofa chữ L đủ chỗ cho khách.' : '', 'Bếp & ăn': storage.includes('kitchen') ? 'Tủ bếp kịch trần, ray chia ngăn.' : '', 'Phòng ngủ': storage.includes('clothes') ? 'Tủ áo kịch trần, giường có ngăn kéo.' : '' };
  for (const r of det) rooms.push({ room: r.room, tip: [r.tip, extra[r.room]].filter(Boolean).join(' '), photo: r.photo || null });
  if (needs.has('Cần góc làm việc')) rooms.push({ room: 'Góc làm việc', tip: 'Bàn 1,2 m cạnh cửa sổ, kệ treo tường, đèn bàn 4000K.' });
  if (needs.has('Cần chỗ đặt bàn thờ')) rooms.push({ room: 'Bàn thờ', tip: 'Chỗ trang nghiêm, không đối diện WC hay bếp; tủ âm cất đồ lễ.' });
  if (needs.has('Nhà có trẻ nhỏ')) rooms.push({ room: 'Góc của bé', tip: 'Thảm chơi trong tầm nhìn từ bếp, tủ thấp bo góc.' });
  const fs = answers.fengshui?.on ? fengshuiFor(answers.fengshui.element, answers.fengshui.year) : null;
  // Có ngày sinh đầy đủ → Bản đồ tổ ấm (cung phi, tuổi làm nhà, thần số học); mệnh lấy theo nạp âm của năm âm thật.
  const dest = answers.fengshui?.dob ? destiny(answers.fengshui.dob, answers.fengshui.gender) : null;
  return {
    primary, secondary, ranked, reasons: why[primary] || [], secondaryReasons: secondary ? (why[secondary] || []) : [],
    colors: pal ? pal.colors : st.colors, paletteBasis: pal ? `Bảng màu bạn chọn: ${pal.label}` : `Gợi ý theo phong cách ${primary}`,
    materials: st.materials, photos: st.photos, priorities, rooms, fengshui: fs, destiny: dest, moodboard: moodboardFor(st, pal),
  };
}
// Moodboard: nếu bảng màu khách chọn là 1 biến thể moodboard cùng họ với phong cách (vd Sang trọng hiện đại + “Xanh xám & trắng”
// → Xanh navy–Xám–Đồng thau) thì dùng biến thể đó; không thì moodboard mặc định của phong cách.
export function moodboardFor(st, pal) {
  const base = st?.moodboard; if (!base) return null;
  const v = pal?.file?.match(/^(assets\/styles3d\/mb-[\w-]+?)-sw\.jpg$/)?.[1];
  return v && v.startsWith(base.replace(/\.jpg$/, '')) ? v + '.jpg' : base;
}
// Ngũ hành: màu bản mệnh, mệnh sinh ra mình (tương sinh → hợp) và mệnh khắc mình (tương khắc → nên tránh).
export const FENGSHUI = {
  Kim: { photo: 34969603, colors: ['#f4f2ee', '#c9c6bf', '#c5a579'], names: 'trắng, ghi, ánh kim', from: 'Thổ', bane: 'Hỏa' },
  Thủy: { photo: 29216637, colors: ['#eef2f5', '#7b8b97', '#2f3d55'], names: 'xanh dương, đen', from: 'Kim', bane: 'Thổ' },
  Mộc: { photo: 1520620, colors: ['#e9efe2', '#8fa27a', '#3f5a3a'], names: 'xanh lá, gỗ', from: 'Thủy', bane: 'Kim' },
  Hỏa: { photo: 35486762, colors: ['#f6ede6', '#c27b5a', '#8a3f2f'], names: 'đỏ, cam, hồng', from: 'Mộc', bane: 'Thủy' },
  Thổ: { photo: 10011988, colors: ['#f2ebe0', '#d6c2a4', '#9a7a55'], names: 'vàng đất, be, nâu', from: 'Hỏa', bane: 'Mộc' },
};
const CAN = ['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
// Mệnh theo năm âm lịch (nạp âm): số Can + số Chi, quá 5 thì trừ 5 → 1 Kim, 2 Thủy, 3 Hỏa, 4 Thổ, 5 Mộc.
export function menhOf(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1900 || y > 2100) return null;
  const can = CAN[y % 10], chi = CHI[(y - 4) % 12];
  const canN = { Giáp: 1, Ất: 1, Bính: 2, Đinh: 2, Mậu: 3, Kỷ: 3, Canh: 4, Tân: 4, Nhâm: 5, Quý: 5 }[can];
  const chiN = [0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 2, 2][(y - 4) % 12];
  const n = canN + chiN > 5 ? canN + chiN - 5 : canN + chiN;
  return { year: y, canChi: `${can} ${chi}`, element: ['Kim', 'Thủy', 'Hỏa', 'Thổ', 'Mộc'][n - 1] };
}
// Màu hợp (bản mệnh + tương sinh) và màu nên tránh (tương khắc) của một mệnh.
export function fengshuiFor(element, year) {
  const e = FENGSHUI[element];
  if (!e) return null;
  const from = FENGSHUI[e.from], bane = FENGSHUI[e.bane], m = year ? menhOf(year) : null;
  return {
    element, year: m?.year || null, canChi: m?.canChi || null,
    colors: [...e.colors, ...from.colors.slice(1)], goodNames: `${e.names}, ${from.names}`, good: [element, e.from], avoid: e.bane, avoidColors: bane.colors, avoidNames: bane.names,
    note: `Mệnh ${element}${m ? ` (${m.canChi} ${m.year})` : ''}: hợp ${e.names}, ${from.names}; nên tránh ${bane.names}.`,
  };
}

// Một dòng mô tả nhà, chỉ ghép phần đã biết (không in “—” hay “chưa rõ” cho khách).
export function homeLine(facts) {
  const f = (k) => facts[k]?.value, a = appliedArea(facts).value;
  return [f('homeType'), a && `${a} m²`, f('location'), f('members') && `${f('members')} người ở`].filter(Boolean).join(' · ');
}
const NL = String.fromCharCode(10);
// Bản tóm tắt dạng chữ (tải về / gửi kèm). Chỉ ghi mục đã có; màu ghi bằng tên bảng màu thay cho mã hex.
export function briefText(portrait, facts) {
  const f = (k) => facts[k]?.value, home = homeLine(facts);
  const pal = portrait.paletteBasis?.startsWith('Bảng màu') ? portrait.paletteBasis.replace('Bảng màu bạn chọn: ', '') : null;
  return [
    `TÓM TẮT GỬI KIẾN TRÚC SƯ — ${f('name') || 'Nhà tôi'}`,
    '',
    home && `Nhà: ${home}`,
    `Phong cách: ${portrait.primary}${portrait.secondary ? ` pha ${portrait.secondary}` : ''}`,
    portrait.reasons.length ? `Vì sao hợp: ${portrait.reasons.slice(0, 3).join('; ')}` : '',
    pal ? `Bảng màu: ${pal}` : '',
    `Vật liệu: ${portrait.materials.join(', ')}`,
    STYLE_DETAIL[portrait.primary] ? `Đường nét: ${STYLE_DETAIL[portrait.primary].lines}` : '',
    STYLE_DETAIL[portrait.primary] ? `Decor: ${STYLE_DETAIL[portrait.primary].decor}` : '',
    STYLE_DETAIL[portrait.primary] ? `Ánh sáng: ${STYLE_DETAIL[portrait.primary].light}` : '',
    portrait.priorities.length ? `Ưu tiên: ${portrait.priorities.join(', ')}` : '',
    '', 'Gợi ý từng phòng:',
    ...portrait.rooms.map((r) => `- ${r.room}: ${r.tip}`),
    portrait.fengshui ? `Phong thủy (tham khảo): ${portrait.fengshui.note}` : '',
    portrait.destiny ? `Bản đồ tổ ấm (tham khảo): ${destinyNote(portrait.destiny)}` : '',
    f('budgetHint') ? `Ngân sách dự kiến: ${f('budgetHint')}` : '',
  ].filter((x) => x != null && x !== false).join(NL).replace(/\n{3,}/g, NL + NL);
}

// ---------- Ghép đối tác ----------
export function matchPartners(partners, { type, cats = [], facts = {}, style, budget } = {}) {
  const loc = facts.location?.value, ht = facts.homeType?.value;
  return partners
    .filter((p) => !type || p.type === type)
    .map((p) => {
      const reasons = []; let s = 0;
      const nb = loc && !p.areas.includes(loc) ? nearArea(loc, p.areas) : null;
      if (loc && p.areas.includes(loc)) { s += 3; reasons.push(`Phục vụ ${loc}`); }
      else if (nb) { s += 2; reasons.push(`Ở ${nb}, gần ${loc}`); }
      else if (loc) reasons.push(`Chưa ghi nhận phục vụ ${loc}`);
      if (ht && typeMatch(p, ht)) { s += 2; reasons.push(`Nhận làm ${ht.toLowerCase()}`); }
      if (style && p.styles?.includes(style)) { s += 2; reasons.push(`Có dự án phong cách ${style}`); }
      const hit = cats.filter((c) => p.cats?.includes(c));
      if (hit.length) { s += hit.length; reasons.push(`Cung cấp: ${hit.join(', ')}`); }
      if (budget && p.budget && budget >= p.budget[0] && budget <= p.budget[1]) { s += 1; reasons.push('Khoảng ngân sách phù hợp'); }
      return { ...p, score: s, reasons, catsHit: hit };
    })
    .filter((p) => !cats.length || p.catsHit.length)
    .sort((a, b) => b.score - a.score);
}

// ---------- Top NCC cho từng hạng mục ----------
// Điểm minh bạch, mỗi điểm cộng có lý do hiện cho khách. Điều kiện bắt buộc: đối tác đăng ký đúng nhóm con của hạng mục.
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
// Loại đối tác hợp nhất với từng nhóm lớn: đồ đóng cần xưởng/nhà thầu, đồ rời & thiết bị cần nhà cung cấp.
const TYPE_FIT = { finish: 'supplier', builtin: 'contractor', loose: 'supplier', other: 'supplier' };
export function rankPartners(partners, item, { facts = {}, style, budget, n = 3 } = {}) {
  const loc = facts.location?.value, ht = facts.homeType?.value;
  const cat = item.cat || catOfGroup(item.group);
  const text = norm([item.desc, item.spec, ...(item.keywords || [])].join(' '));
  const brand = item.brand || (item.sku ? item.spec?.split(' · ')[0] : null);
  return partners
    .filter((p) => p.cats?.includes(item.group))
    .map((p) => {
      const reasons = [`Cung cấp ${item.group.toLowerCase()}`]; let s = 3;
      const nb = loc && !p.areas?.includes(loc) ? nearArea(loc, p.areas) : null;
      if (loc && p.areas?.includes(loc)) { s += 3; reasons.push(`Phục vụ ${loc}`); }
      else if (nb) { s += 1; reasons.push(`Ở ${nb}, gần ${loc}`); }
      else if (loc) s -= 2;
      const spec = (p.specialties || []).filter((k) => text.includes(norm(k)));
      if (spec.length) { s += Math.min(spec.length, 2) * 2; reasons.push(`Chuyên ${spec.slice(0, 2).join(', ')}`); }
      if (brand && p.brands?.some((b) => norm(b) === norm(brand))) { s += 3; reasons.push(`Phân phối ${brand}`); }
      if (TYPE_FIT[cat] === p.type) s += 1;
      if (p.install && (cat === 'builtin' || /lap dat|may do|do thuc te/.test(text))) { s += 1; reasons.push('Có đội lắp đặt'); }
      if (ht && typeMatch(p, ht)) { s += 1; reasons.push(`Nhận làm ${ht.toLowerCase()}`); }
      if (style && p.styles?.includes(style)) { s += 1; reasons.push(`Hợp phong cách ${style}`); }
      if (budget && p.budget && p.budget[1] < 99999 && budget >= p.budget[0] && budget <= p.budget[1]) s += 1;
      return { ...p, score: s, reasons, outOfArea: !!loc && !p.areas?.includes(loc) && !nb };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, n);
}

// Mỗi NCC chỉ nhận những hạng mục được giao cho mình (không gửi cả danh mục cho mọi người).
export function routeItems(items, pick) {
  const out = {};
  for (const it of items) for (const pid of pick(it)) (out[pid] ||= []).push(it.id);
  return out;
}
export const itemsFor = (r, pid) => { const rc = r.recipients.find((x) => x.id === pid); return rc?.itemIds ? r.items.filter((i) => rc.itemIds.includes(i.id)) : r.items; };

// ---------- Bóc tách theo mẫu (dự phòng khi chưa có AI hoặc AI lỗi) ----------
const DOC_RULES = {
  plan: { conf: 0.55, qtyOk: true, label: 'mặt bằng' },
  perspective: { conf: 0.4, qtyOk: false, label: 'phối cảnh' },
  detail: { conf: 0.7, qtyOk: true, label: 'chi tiết kỹ thuật' },
  schedule: { conf: 0.85, qtyOk: true, label: 'bảng thống kê' },
  photo: { conf: 0.3, qtyOk: false, label: 'ảnh hiện trạng' },
};
export function proposeBoq(facts, docs = []) {
  const area = appliedArea(facts).value;
  const beds = facts.bedrooms?.value ?? (area ? guessBedrooms(area) : 2);
  const baths = facts.bathrooms?.value ?? (beds > 1 ? 2 : 1);
  const best = docs.slice().sort((a, b) => (DOC_RULES[b.kind]?.conf || 0) - (DOC_RULES[a.kind]?.conf || 0))[0];
  const rule = DOC_RULES[best?.kind] || { conf: 0.3, qtyOk: false, label: 'thông tin nhà' };
  const src = best ? `Đề xuất theo mẫu · ${best.name} (${rule.label})` : 'Đề xuất theo mẫu · hồ sơ nhà';
  const q = (v) => (rule.qtyOk && v != null ? v : null);
  const rows = [];
  const add = (room, group, desc, spec, qty, unit) => rows.push({ id: 'L' + (rows.length + 1), room, group, cat: catOfGroup(group), desc, spec, qty, unit, source: src, confidence: rule.conf, verify: qty == null ? 'needs' : 'ai', unitPrice: null, sku: null, partners: [] });
  const bedroom = (i) => (i ? `Phòng ngủ ${i + 1}` : 'Phòng ngủ chính');
  // (1) Vật liệu hoàn thiện
  add('Toàn nhà', 'Sàn', 'Sàn gỗ công nghiệp', 'Cần xác nhận mã', q(area ? round(area * 0.68) : null), 'm²');
  add('Toàn nhà', 'Sơn', 'Sơn hoàn thiện tường', 'Màu theo moodboard', q(area ? round(area * 2.6) : null), 'm²');
  add('Toàn nhà', 'Trần', 'Trần thạch cao phẳng', 'Tấm chống ẩm khu WC', q(area ? round(area * 0.5) : null), 'm²');
  add('Vệ sinh', 'Ốp lát', 'Gạch ốp lát WC', '—', null, 'm²');
  // (2) Nội thất liền tường
  add('Phòng khách', 'Đồ gỗ đóng', 'Kệ TV + tủ giày', 'MDF chống ẩm phủ melamine', q(1), 'bộ');
  add('Bếp', 'Đồ gỗ đóng', 'Tủ bếp trên + dưới', 'Thùng MDF chống ẩm, cánh acrylic', q(area ? (area < 60 ? 3 : area < 90 ? 3.6 : 4.5) : null), 'mét dài');
  for (let i = 0; i < beds; i++) add(bedroom(i), 'Đồ gỗ đóng', 'Tủ áo kịch trần', 'MDF chống ẩm', q(i ? 3.6 : 5.8), 'm² mặt tủ');
  // (3) Nội thất rời
  add('Phòng khách', 'Đồ rời', 'Sofa 3 chỗ', 'Theo phong cách đã chọn', 1, 'chiếc');
  add('Bếp', 'Đồ rời', 'Bàn ăn 4–6 ghế', '—', 1, 'bộ');
  for (let i = 0; i < beds; i++) add(bedroom(i), 'Đồ rời', 'Giường + tủ đầu giường', '—', 1, 'bộ');
  add('Toàn nhà', 'Rèm', 'Rèm 2 lớp', 'Cần đo thực tế', null, 'bộ');
  // (4) Hạng mục khác
  add('Toàn nhà', 'Điện chiếu sáng', 'Đèn downlight + đèn trang trí', '—', null, 'bộ');
  add('Vệ sinh', 'Thiết bị vệ sinh', 'Bồn cầu, lavabo, sen tắm', '—', baths, 'bộ');
  add('Bếp', 'Thiết bị bếp', 'Bếp từ + máy hút mùi', '—', 1, 'bộ');
  return rows;
}

// Chuẩn hóa kết quả AI đọc bản vẽ thành dòng danh mục: cắt độ dài, nhóm lạ quy về "Đồ rời", số lượng không hợp lệ = chưa rõ.
function cleanBox(b) {
  if (!b || ![b.x, b.y, b.w, b.h].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const x = Math.max(0, Math.min(1, b.x)), y = Math.max(0, Math.min(1, b.y));
  const w = Math.min(1 - x, b.w), h = Math.min(1 - y, b.h);
  return w >= 0.03 && h >= 0.03 ? { x: round(x, 4), y: round(y, 4), w: round(w, 4), h: round(h, 4) } : null;
}
export const AI_ITEM_CAP = 400; // danh mục thật hiếm khi quá vài chục mục; quá ngưỡng thì phải báo, không cắt âm thầm
export function normalizeAiItems(raw = [], docs = []) {
  const names = new Set(docs.map((d) => d.name));
  return raw.filter((r) => r && r.desc).slice(0, AI_ITEM_CAP).map((r, k) => {
    const group = BOQ_GROUPS.includes(r.group) ? r.group : 'Đồ rời';
    const qty = typeof r.qty === 'number' && r.qty > 0 ? round(r.qty, 2) : null;
    const ev = (r.evidence || []).filter((e) => e && (!names.size || names.has(e.file))).slice(0, 3);
    // Ảnh minh họa dòng = khung AI khoanh trên ảnh (bỏ PDF và khung lỗi/quá nhỏ).
    const crop = (r.evidence || []).map((e) => ({ doc: docs.find((d) => d.name === e?.file && d.type?.startsWith('image')), box: cleanBox(e?.box) })).find((c) => c.doc && c.box);
    return {
      id: 'A' + (k + 1), room: String(r.room || 'Toàn nhà').slice(0, 40), group, cat: catOfGroup(group),
      desc: String(r.desc).slice(0, 80), spec: String(r.spec || '').slice(0, 160), qty, unit: String(r.unit || 'bộ').slice(0, 16),
      source: 'AI đọc bản vẽ' + (ev[0] ? ' · ' + ev[0].file : ''), evidence: ev.map((e) => e.file + (e.note ? ': ' + e.note : '')),
      qtyBasis: String(r.qty_basis || '').slice(0, 140), keywords: (r.keywords || []).slice(0, 6).map(String), ...productProfile(r),
      confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0.5)), verify: qty == null ? 'needs' : 'ai', unitPrice: null, sku: null, partners: [],
      crop: crop ? { docId: crop.doc.id, box: crop.box } : null,
    };
  });
}

// ---------- Bóc tách theo phòng (học từ module nhận diện của team) ----------
// Danh sách phòng: 7 loại cố định (ROOM_TYPES) + phòng khách thêm (“Phòng ngủ 2”…) xếp ngay sau loại gốc.
export function roomOptions(extra = []) {
  const out = [];
  for (const t of ROOM_TYPES) {
    out.push(t.name);
    if (t.multi) out.push(...extra.filter((x) => x !== t.name && roomBase(x) === t).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })));
  }
  return [...new Set([...out, ...extra.filter((x) => x && !roomBase(x))])];
}
// Tên phòng kế tiếp cho loại thêm được: Phòng ngủ → Phòng ngủ 2 → Phòng ngủ 3…
export function nextRoomName(base, existing = []) {
  let k = 2; while (existing.includes(`${base} ${k}`)) k++;
  return `${base} ${k}`;
}
// Đoán phòng theo tên tệp (khach.jpg, bep-1.png, PN2…) cho tệp chưa gán phòng; không đoán được → '' (AI tự chọn trong các phòng đã chọn).
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export function guessRoom(fileName, rooms = []) {
  const f = fold(fileName).replace(/\.[a-z0-9]+$/, '');
  const pick = (re) => rooms.find((r) => re.test(fold(r)));
  const num = (re) => f.match(re)?.[1];
  const withNum = (base, k) => (k && k !== '1' && pick(new RegExp(`^${base} ${k}$`))) || pick(new RegExp(`^${base}$`)) || '';
  const khach = /(^|[^a-z])(pk|phong ?khach|living|khach)/.test(f), bep = /(^|[^a-z])(bep|kitchen)/.test(f);
  if (khach && bep) return pick(/^phong khach bep$/) || '';
  if (khach) return pick(/^phong khach$/) || '';
  if (bep) return pick(/^phong bep$/) || '';
  if (/(^|[^a-z])(wc|ve ?sinh|tam|bath|toilet)/.test(f)) return withNum('phong tam', num(/(?:wc|ve ?sinh|tam|bath|toilet)\D*(\d)/));
  if (/(^|[^a-z])(pn|phong ?ngu|bed|ngu)/.test(f)) return withNum('phong ngu', num(/(?:pn|phong ?ngu|bed|ngu)\D*(\d)/));
  if (/(^|[^a-z])(lam ?viec|office|study|wfh)/.test(f)) return pick(/^phong lam viec$/) || '';
  return '';
}
// Kết quả Gemini cho một ảnh → dòng bóc tách (ảnh minh họa = khung khoanh trên chính ảnh đó).
export function normalizeDetect(raw = [], doc, uid = (p) => p + Math.random().toString(36).slice(2, 8)) {
  return raw.filter((r) => r && r.desc && BOQ_GROUPS.includes(r.group)).map((r) => {
    const qty = typeof r.qty === 'number' && r.qty > 0 ? round(r.qty, 2) : null, box = cleanBox(r.box);
    return {
      id: uid('G'), room: String(r.room || 'Toàn nhà').slice(0, 40), group: r.group, cat: catOfGroup(r.group),
      desc: String(r.desc).slice(0, 80), spec: String(r.spec || '').slice(0, 160), qty, unit: String(r.unit || 'chiếc').slice(0, 16),
      source: 'AI đọc ảnh · ' + doc.name, evidence: [doc.name], qtyBasis: qty != null ? 'đếm trên ảnh ' + doc.name : '', keywords: (r.keywords || []).slice(0, 6).map(String), ...productProfile(r),
      confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0.6)), verify: qty == null ? 'needs' : 'ai', unitPrice: null, sku: null, partners: [],
      via: 'detect', docId: doc.id, crop: box ? { docId: doc.id, box } : null,
    };
  });
}
// Nghi trùng: cùng phòng + cùng nhóm + tên gần giống, nhưng thấy ở HAI ảnh khác nhau (cùng một sofa chụp hai góc).
// Khách quyết “Cùng một cái” (gộp) hay “Khác nhau” (giữ, không hỏi lại).
const dupKey = (i) => fold(i.desc).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).join(' ');
export function dupPairs(items = [], dismissed = []) {
  const out = [], seen = new Set();
  const rows = items.filter((i) => i.via === 'detect' && i.docId);
  for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) {
    const x = rows[a], y = rows[b];
    if (x.docId === y.docId || x.room !== y.room || x.group !== y.group || dupKey(x) !== dupKey(y) || !dupKey(x)) continue;
    const k = `${x.id}|${y.id}`; if (dismissed.includes(k) || seen.has(x.id) || seen.has(y.id)) continue;
    seen.add(x.id); seen.add(y.id); out.push([x, y]);
  }
  return out;
}

// Dòng khách đã đụng tới (sửa chữ/số, thay ảnh, chọn mẫu) → bóc lại KHÔNG được xóa (học từ module V2 của team).
export const touchedRow = (i) => !!(i.edited || i.photo || i.picks?.length);
// Bóc lại: bỏ dòng AI mới trùng với dòng khách đã sửa (cùng phòng + cùng tên AI gốc) để không hiện hai lần.
const labelKey = (room, desc) => `${fold(room)}|${fold(desc).replace(/[^a-z0-9]+/g, ' ').trim()}`;
export function dropDupOfKept(fresh = [], kept = []) {
  const seen = new Set(kept.filter(touchedRow).map((i) => labelKey(i.room, i.origDesc || i.desc)));
  return fresh.filter((r) => !seen.has(labelKey(r.room, r.desc)));
}

export function boqCompare(items, responses, recipients = []) {
  // Ghép phản hồi theo dòng; chỉ tính các dòng đã gửi cho đối tác đó; dòng thiếu giá ghi rõ thay vì coi là 0.
  return responses.map((r) => {
    const ids = recipients.find((x) => x.id === r.partnerId)?.itemIds;
    let sum = 0, missing = 0;
    for (const it of items) { if (ids && !ids.includes(it.id)) continue; const p = r.lines?.[it.id]; if (p == null || it.qty == null) missing++; else sum += p * it.qty; }
    const extras = (r.vat || 0) + (r.shipping || 0) + (r.install || 0);
    return { id: r.id, partnerId: r.partnerId, partner: r.partnerName, sum: round(sum, 2), extras, total: round(sum + extras, 2), missing, leadTime: r.leadTime, warranty: r.warranty, note: r.note };
  });
}
