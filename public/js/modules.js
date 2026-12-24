// Danh sách module của JEGA Living — khai MỘT lần ở đây; trang chính, trang đối tác, màn quản trị, server và trợ lý AI cùng đọc.
// Không gọi mạng, không DOM (server import được). Thêm module mới: thêm 1 dòng MODULES + 1 dòng FALLBACK, rồi chạy tests/modules.mjs.
//
//  id      trùng id ô ở FLOWS (data.js) / đường dẫn #/<id>. 'chat' = trợ lý hỏi đáp AI, 'combo' = nhánh Trọn gói.
//  ai      có tốn phí AI → khi tắt, server trả 403 cho API AI của module đó (server/partners.mjs denyFeature).
//  lead    module ra lead có tiền: 'pro' (KTS, nhà thầu mở bằng credit) hoặc 'supplier' (NCC nhận báo giá).
//  soft    tắt chỉ ẩn khỏi trang chủ và các nút dẫn (link trực tiếp vẫn mở, server không chặn) — giữ đúng nghĩa công tắc combo cũ.
//  defaultOn  giá trị khi chưa ai bật/tắt (mặc định bật). Combo mặc định ẩn như trước.
export const MODULES = [
  { id: 'space', label: 'Tư vấn mặt bằng (AI)', ai: true },
  { id: 'style', label: 'Tìm phong cách' },
  { id: 'render', label: 'Ảnh 3D (AI)', ai: true },
  { id: 'budget', label: 'Ước tính chi phí' },
  { id: 'experts', label: 'Gửi nhu cầu cho Flexfit', lead: 'pro' },
  { id: 'tryon', label: 'Sản phẩm & thử đồ', ai: true, lead: 'supplier' },
  { id: 'estimate3d', label: 'Tính giá sơ bộ từ 3D (AI)', ai: true, defaultOn: false },
  { id: 'boq', label: 'Bóc tách & báo giá (AI)', ai: true, lead: 'supplier' },
  { id: 'combo', label: 'Combo trọn gói (cột trên trang chủ)', ai: true, lead: 'supplier', soft: true, defaultOn: false, partnerLabel: 'Combo trọn gói' },
  { id: 'chat', label: 'Trợ lý chat AI (tắt: ẩn khung chat, vào thẳng công cụ)', ai: true },
];
export const MODULE_IDS = MODULES.map((m) => m.id);
export const moduleOf = (id) => MODULES.find((m) => m.id === id) || null;
export const LEAD_IDS = MODULES.filter((m) => m.lead).map((m) => m.id);

// Trạng thái trang chính: { id: true|false } cho mọi module. Thiếu / lạ → theo defaultOn (lỗi đọc cấu hình thì vẫn mở, không ẩn nhầm).
export const siteDefaults = () => Object.fromEntries(MODULES.map((m) => [m.id, m.defaultOn !== false]));
export function normalizeSite(v) {
  const out = siteDefaults();
  if (v && typeof v === 'object') for (const id of MODULE_IDS) if (typeof v[id] === 'boolean') out[id] = v[id];
  return out;
}

// Module bị tắt → đi đâu thay thế. Ưu tiên bước kế tiếp hợp lý của hành trình, rồi tới module ra lead (nguồn doanh thu).
// Hết danh sách vẫn chưa có → module ra lead bất kỳ đang bật → module bất kỳ đang bật → null (về trang chủ).
export const FALLBACK = {
  space: ['style', 'budget', 'experts'],
  style: ['render', 'budget', 'experts'],
  render: ['budget', 'experts', 'tryon'],
  budget: ['experts', 'tryon', 'boq'],
  experts: ['boq', 'tryon', 'combo'],
  tryon: ['estimate3d', 'boq', 'experts', 'combo'],
  estimate3d: ['budget', 'experts', 'tryon'],
  boq: ['experts', 'tryon', 'combo'],
  combo: ['tryon', 'experts', 'boq'],
};
const FLOW_ORDER = ['space', 'style', 'render', 'budget', 'experts', 'tryon', 'estimate3d', 'boq', 'combo'];

// id đang bật → giữ nguyên; tắt → module thay thế đang bật (không trùng exclude), hoặc null.
// isOn(id) → boolean. exclude: các id không được chọn (vd. chính bước khách đang đứng).
export function resolveFlow(id, isOn, exclude = []) {
  const ok = (x) => x && FLOW_ORDER.includes(x) && !exclude.includes(x) && isOn(x);
  if (ok(id)) return id;
  const chain = [...(FALLBACK[id] || []), ...LEAD_IDS.filter((x) => FLOW_ORDER.includes(x)), ...FLOW_ORDER];
  return chain.find(ok) || null;
}
