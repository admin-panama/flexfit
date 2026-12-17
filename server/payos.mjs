// Cổng thanh toán PayOS (https://payos.vn/docs) — tạo link/QR chuyển khoản, tra trạng thái, hủy, kiểm chữ ký webhook.
// Biến môi trường: PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY (kênh thanh toán trên my.payos.vn). Thiếu → tắt nạp qua QR.
import crypto from 'node:crypto';

const BASE = () => (process.env.PAYOS_BASE_URL || 'https://api-merchant.payos.vn').replace(/\/$/, '');
const env = () => ({ id: process.env.PAYOS_CLIENT_ID, key: process.env.PAYOS_API_KEY, sum: process.env.PAYOS_CHECKSUM_KEY });
export const payosReady = () => { const e = env(); return !!(e.id && e.key && e.sum); };

const hmac = (s) => crypto.createHmac('sha256', env().sum).update(s).digest('hex');
const sorted = (o) => Object.keys(o).sort().reduce((a, k) => ((a[k] = o[k]), a), {});
// Chuỗi ký của PayOS: key=value nối bằng &, khóa theo thứ tự chữ cái; null/undefined → rỗng; mảng → JSON (khóa từng phần tử đã sắp).
export function signData(data) {
  const s = Object.keys(sorted(data)).filter((k) => data[k] !== undefined).map((k) => {
    let v = data[k];
    if (Array.isArray(v)) v = JSON.stringify(v.map((x) => (x && typeof x === 'object' ? sorted(x) : x)));
    if (v === null || v === undefined || v === 'null' || v === 'undefined') v = '';
    return `${k}=${v}`;
  }).join('&');
  return hmac(s);
}
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };

async function call(method, path, body) {
  const e = env();
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(BASE() + path, {
      method, signal: ctl.signal,
      headers: { 'x-client-id': e.id, 'x-api-key': e.key, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (j.code !== '00' || !j.data) { const err = new Error(`payos ${method} ${path}: ${j.code || r.status} ${j.desc || ''}`.trim()); err.payos = j; throw err; }
    return j;
  } finally { clearTimeout(t); }
}

// Tạo link thanh toán. description ≤ 25 ký tự (ngân hàng cắt bớt nếu dài hơn), expiredAt = Unix giây.
export async function createLink({ orderCode, amount, description, returnUrl, cancelUrl, expiredAt, items, buyerEmail }) {
  const sig = hmac(`amount=${amount}&cancelUrl=${cancelUrl}&description=${description}&orderCode=${orderCode}&returnUrl=${returnUrl}`);
  const j = await call('POST', '/v2/payment-requests', { orderCode, amount, description, returnUrl, cancelUrl, expiredAt, items, buyerEmail: buyerEmail || undefined, signature: sig });
  if (j.signature && !same(j.signature, signData(j.data))) throw new Error('payos: chữ ký phản hồi không khớp');
  return j.data;   // { bin, accountNumber, accountName, amount, description, orderCode, currency, paymentLinkId, status, checkoutUrl, qrCode }
}
// Trạng thái: PENDING | PROCESSING | PAID | CANCELLED | EXPIRED (+ amountPaid, transactions[]).
export async function getLink(orderCode) { return (await call('GET', `/v2/payment-requests/${encodeURIComponent(orderCode)}`)).data; }
export async function cancelLink(orderCode, reason = 'Khách hủy') {
  return (await call('POST', `/v2/payment-requests/${encodeURIComponent(orderCode)}/cancel`, { cancellationReason: reason })).data;
}

// Webhook PayOS: { code, desc, success, data: {...}, signature } — chữ ký HMAC trên data.
export function verifyWebhook(body) {
  if (!payosReady() || !body || typeof body !== 'object' || !body.data || typeof body.data !== 'object') return null;
  return same(body.signature, signData(body.data)) ? body.data : null;
}
