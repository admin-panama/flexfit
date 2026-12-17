// Tải hộ ảnh sản phẩm của các hãng chặn web khác hiển thị ảnh (header Cross-Origin-Resource-Policy: same-origin).
// Chỉ nhận tên miền trong danh sách (không phải proxy mở), chỉ trả ảnh, tối đa 8 MB; CDN giữ 1 ngày.
export const PROXY_HOSTS = new Set(['ancuong.com', 'www.ancuong.com']);
export const needsProxy = (u) => { try { return PROXY_HOSTS.has(new URL(u).hostname); } catch { return false; } };
export const proxied = (u) => (u && needsProxy(u) ? `/api/img?u=${encodeURIComponent(u)}` : u);
const MAX = 8 * 1024 * 1024;

// → { status, headers, body: Buffer } (body rỗng khi lỗi)
export async function fetchImage(raw) {
  let u; try { u = new URL(String(raw || '')); } catch { return { status: 400, headers: {}, body: Buffer.alloc(0) }; }
  if (!/^https?:$/.test(u.protocol) || !PROXY_HOSTS.has(u.hostname)) return { status: 403, headers: {}, body: Buffer.alloc(0) };
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (JEGA Living catalog)', Accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/') || !PROXY_HOSTS.has(new URL(r.url).hostname)) return { status: 502, headers: {}, body: Buffer.alloc(0) };
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > MAX) return { status: 413, headers: {}, body: Buffer.alloc(0) };
    return { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800' }, body };
  } catch { return { status: 504, headers: {}, body: Buffer.alloc(0) }; }
}
