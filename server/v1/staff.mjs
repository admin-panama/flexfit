// Đội JEGA = admin + ops (Vận hành, chốt 05/12/2026).
// Ops làm việc vận hành hằng ngày; KHÔNG chạm tiền (cộng credit tay, giá gói, voucher), chi phí AI, phân quyền, xuất danh sách khách.
// SĐT/email chủ nhà: ops thấy bản che (09•• ••• 123), bấm "Xem số" → admin/contact/:kind/:id, mỗi lần ghi nhật ký.
import { fail } from './util.mjs';

export const isAdmin = (a) => !!a?.roles?.includes('admin');
export const isOps = (a) => !isAdmin(a) && !!a?.roles?.includes('ops');
export const isStaff = (a) => isAdmin(a) || isOps(a);
export const needStaff = (ctx) => { if (!isStaff(ctx.account)) fail(403, 'staff_only', 'Chỉ dành cho đội Flexfit.'); return ctx.account; };

export const maskPhone = (v) => {
  const d = String(v ?? '').replace(/\D/g, '');
  if (!d) return v;
  return d.length < 6 ? '•••' : `${d.slice(0, 2)}•• ••• ${d.slice(-3)}`;
};
export const maskEmail = (v) => {
  const [u, dom] = String(v ?? '').split('@');
  if (!v) return v;
  return dom ? `${u.slice(0, 2)}•••@${dom}` : '•••';
};
const PHONE_KEYS = new Set(['phone', 'account_phone', 'accountPhone', 'phone_e164', 'phones_all']);
const plain = (x) => x && typeof x === 'object' && (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype);
function maskDeep(x, key = '', inContact = false) {
  if (Array.isArray(x)) return x.map((v) => (typeof v === 'string' ? maskDeep(v, key, inContact) : maskDeep(v, '', inContact)));
  if (!plain(x)) {
    if (typeof x !== 'string' || !x) return x;
    if (PHONE_KEYS.has(key)) return maskPhone(x);
    if (key === 'email' || key === 'emails') return maskEmail(x);
    if (inContact && key === 'address') return '•••';
    return x;
  }
  const out = {};
  for (const [k, v] of Object.entries(x)) out[k] = maskDeep(v, k, inContact || k === 'contact');
  return out;
}
// Chỉ che với ops; admin và người của đối tác (trang /<slug>/admin) thấy đủ như trước.
export const forStaff = (ctx, data) => (isOps(ctx.account) ? maskDeep(data) : data);
