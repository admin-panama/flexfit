// Gói nạp credit JEGA Pro — dùng chung server (server/v1/topup.mjs tính tiền + số credit thật) và giao diện Pro/admin.
// Đổi giá/gói: chỉ sửa ở đây. 1 credit = 10.000 đ. Chiết khấu = giảm số tiền phải trả, số credit nhận giữ nguyên theo giá niêm yết.
export const CREDIT_VND = 10_000;
export const QR_HOURS = 4;   // mã QR / link thanh toán còn hiệu lực 4 giờ

export const PACKS = [
  { id: 'basic', name: 'Basic', list: 1_000_000, discount: 0 },
  { id: 'vip', name: 'VIP', list: 3_000_000, discount: 0.03 },
  { id: 'premium', name: 'Premium', list: 10_000_000, discount: 0.08 },
].map((p) => ({ ...p, credits: Math.round(p.list / CREDIT_VND), price: Math.round(p.list * (1 - p.discount)) }));

export const packOf = (id) => PACKS.find((p) => p.id === id) || null;
