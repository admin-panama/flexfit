// Tiện ích chung cho API v1: lỗi HTTP, làm sạch đầu vào, băm, nhật ký thao tác.
import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
export const fail = (status, code, message) => { throw new HttpError(status, code, message); };

export const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// Làm sạch đầu vào: cắt độ dài, bỏ ký tự điều khiển; null khi rỗng.
export const str = (v, n = 200) => { const s = String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n); return s || null; };
export const list = (v, n = 20, len = 80) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, len)).filter(Boolean))].slice(0, n) : []);
export const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
export const int = (v) => { const n = num(v); return n == null ? null : Math.round(n); };
export const email = (v) => { const e = String(v || '').trim().toLowerCase(); return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/.test(e) ? e : null; };
export const phone = (v) => { const d = String(v || '').replace(/[^\d+]/g, ''); return /^(\+?84|0)\d{8,10}$/.test(d) ? d : null; };
export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
export const json = (v) => JSON.stringify(v ?? null);

export async function managerAccount(t, em, source = null) {
  await t.q("insert into accounts (email, roles, first_source) values ($1, '{customer}', $2) on conflict (lower(email)) where email is not null do nothing", [em, source]);
  const account = await t.one('select id, disabled_at from accounts where lower(email) = $1 for update', [em]);
  if (!account || account.disabled_at) fail(409, 'account_disabled', 'Email này thuộc tài khoản đang bị khóa.');
  return account;
}

export async function audit(t, ctx, action, target, detail = {}) {
  await t.q('insert into audit_log (actor, action, target, detail, ip) values ($1,$2,$3,$4::jsonb,$5)',
    [ctx.account?.id || null, action, target || null, json(detail), ctx.ip || null]);
}

// Che thông tin định danh của khách cho đối tác chưa mở khóa.
export function maskName(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Khách hàng';
  const title = /^(anh|chị|chi|cô|chú|bác|ông|bà|em)$/i.test(parts[0]) ? parts.shift() : 'Khách';
  return `${title} ${parts.length ? parts.at(-1)[0].toUpperCase() + '•••' : '•••'}`;
}
export const maskPhone = (p) => (p ? String(p).slice(0, 4) + ' ••• •••' : null);
