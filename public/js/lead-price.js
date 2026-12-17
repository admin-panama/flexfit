// Giá mở liên hệ một khách (credit) = bảng giá theo [bậc ngân sách] × [hạng chất lượng lead]. Dùng chung server (core.mjs) và giao diện Pro.
// Đổi bảng giá: chỉ sửa TIERS / GRADES / SIGNALS ở đây (server tính giá thật lúc mở, giao diện chỉ hiển thị).
export const MIN_COST = 5;
export const COMBO_VOUCHER_COST = 8;

// Bậc theo ngân sách tối đa khách khai (triệu đồng); chưa rõ ngân sách → bậc thấp nhất.
// Giá từng hạng: A do JEGA chốt (6 · 10 · 18, trần 18 credit = 180.000đ); B ≈ 80% A, C ≈ 2/3 A, làm tròn, không dưới MIN_COST.
export const TIERS = [
  { max: 300, cost: { C: 5, B: 5, A: 6 }, label: 'Dưới 300 triệu / chưa rõ' },
  { max: 1000, cost: { C: 7, B: 8, A: 10 }, label: '300 triệu – dưới 1 tỷ' },
  { max: Infinity, cost: { C: 12, B: 14, A: 18 }, label: 'Từ 1 tỷ' },
];
// Hạng chất lượng theo điểm (tối đa 10).
export const GRADES = [
  { id: 'A', min: 7, label: 'Lead chất lượng cao' },
  { id: 'B', min: 4, label: 'Lead khá' },
  { id: 'C', min: 0, label: 'Lead cơ bản' },
];
export const priceAt = (tier, grade) => Math.max(MIN_COST, tier.cost[grade]);

const urgent = (t) => /trong 1 tháng|1\s*[–-]\s*3 tháng/i.test(String(t || ''));
const soon = (t) => /3\s*[–-]\s*6 tháng/i.test(String(t || ''));
// Tín hiệu chất lượng: [điểm, nhãn, kiểm tra]. Khách càng rõ nhu cầu, càng sẵn sàng liên hệ → càng dễ chốt.
export const SIGNALS = [
  [2, 'Có mặt bằng / bản vẽ', (x) => x.hasPlan],
  [2, 'Khách cho số điện thoại', (x) => x.hasPhone],
  [2, 'Làm trong 3 tháng tới', (x) => urgent(x.timeline)],
  [1, 'Làm trong 3–6 tháng', (x) => soon(x.timeline)],
  [1, 'Rõ diện tích', (x) => x.area > 0],
  [1, 'Rõ ngân sách', (x) => !!x.budget],
  [1, 'Rõ phong cách / nhu cầu', (x) => x.hasTaste],
  [1, 'Có ảnh hiện trạng / tham khảo', (x) => x.hasPhotos],
];

// "800 triệu", "1,5 tỷ" (ngân sách khách gõ/nói) → [lo, hi] triệu.
export function parseBudget(s) {
  const m = String(s || '').toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(tỷ|ty|tỉ|triệu|trieu|tr)/);
  if (!m) return null;
  const v = Number(m[1].replace(',', '.')) * (/^t[ỷyỉ]/.test(m[2]) ? 1000 : 1);
  return Number.isFinite(v) && v > 0 ? [v, v] : null;
}

// Gom dữ liệu từ một yêu cầu: lead (đăng nhu cầu), liên hệ khách cho phép chia sẻ, hồ sơ nhà (facts, ảnh).
export function signalsOf({ lead = {}, contact = null, facts = {}, media = [] } = {}) {
  const fv = (k) => facts?.[k]?.value ?? facts?.[k] ?? null;
  const budget = Array.isArray(lead.budget) && lead.budget[1] > 0 ? lead.budget : parseBudget(fv('budgetHint'));
  return {
    budget,
    hasPlan: !!lead.plan?.url || !!lead.plan?.name || (media || []).some((m) => m.kind === 'plan'),
    hasPhone: !!contact?.phone,
    timeline: lead.timeline || fv('timeline'),
    area: Number(lead.area || fv('areaWork') || fv('areaApartment') || fv('areaFromPlan')) || 0,
    hasTaste: !!(lead.style || fv('stylePrimary') || (lead.needs || []).length || (fv('needs') || []).length),
    hasPhotos: (media || []).some((m) => m.kind !== 'plan'),
  };
}

// → { cost, tier, grade, gradeLabel, score, hits: [nhãn tín hiệu đạt] }
export function leadPrice(input) {
  if (input?.kind === 'combo_voucher') {
    return { cost: COMBO_VOUCHER_COST, tier: 'Combo trọn gói', grade: 'A', gradeLabel: 'Lead nhận voucher combo', score: 10, hits: ['Khách nhận voucher ưu đãi combo'] };
  }
  const x = signalsOf(input);
  const top = x.budget ? x.budget[1] : 0;
  const tier = TIERS.find((t) => top < t.max) || TIERS[0];
  const hits = SIGNALS.filter(([, , ok]) => ok(x));
  const score = Math.min(10, hits.reduce((s, [p]) => s + p, 0));
  const grade = GRADES.find((g) => score >= g.min);
  return { cost: priceAt(tier, grade.id), tier: tier.label, grade: grade.id, gradeLabel: grade.label, score, hits: hits.map(([p, l]) => l) };
}
