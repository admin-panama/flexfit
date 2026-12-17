// Tải URL do người dùng / NCC nhập (ảnh combo, link sản phẩm) mà không để máy chủ gọi vào mạng nội bộ:
// chỉ http(s), không tài khoản trong URL, tên miền phải phân giải ra IP công khai, tự đi theo redirect nhưng kiểm tra lại từng bước.
import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import net from 'node:net';

const PRIVATE_V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const v4num = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const n = v4num(ip);
    return PRIVATE_V4.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(v4num(base) / 2 ** (32 - bits)));
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isPrivateIp(mapped[1]);
    return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x);
  }
  return true;
}

// URL công khai hợp lệ (chưa phân giải DNS) hoặc null.
export function publicUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return null;
    if (net.isIP(host)) return isPrivateIp(host) ? null : u;
    return host.includes('.') ? u : null;
  } catch { return null; }
}

// Phân giải tên miền ngay lúc mở kết nối và chỉ cho nối tới IP công khai đã kiểm tra (chặn DNS-rebinding:
// tên miền trả IP công khai lúc kiểm tra rồi đổi sang IP nội bộ lúc fetch tự tra lại).
function pinnedLookup(hostname, opts, cb) {
  dnsLookup(hostname, { all: true, verbatim: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return cb(Object.assign(new Error('unsafe_address'), { code: 'EUNSAFE' }));
    return opts?.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family);
  });
}

// GET một bước (không tự đi theo redirect), trả Response chuẩn để nơi gọi dùng như fetch.
function pinnedGet(u, { signal, headers }) {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && isPrivateIp(host)) return Promise.resolve(null);
  const mod = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(u, { method: 'GET', signal, lookup: pinnedLookup, headers: { 'accept-encoding': 'gzip, deflate, br', ...headers } }, (res) => {
      const h = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (v != null && k !== 'content-encoding' && k !== 'content-length') h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      const body = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      if (!enc && res.headers['content-length']) h.set('content-length', String(res.headers['content-length']));
      const status = res.statusCode || 502;
      const noBody = [204, 205, 304].includes(status) || status < 200;
      if (noBody) res.resume();
      resolve(new Response(noBody ? null : Readable.toWeb(body), { status: status < 200 ? 502 : status, headers: h }));
    });
    req.on('error', (e) => (e.code === 'EUNSAFE' ? resolve(null) : reject(e)));
    req.end();
  });
}

// fetch có kiểm tra: trả Response hoặc null khi URL/redirect không an toàn.
export async function safeFetch(raw, { ms = 12000, redirects = 3, headers = {} } = {}) {
  let u = publicUrl(raw);
  const signal = AbortSignal.timeout(ms);
  for (let hop = 0; u && hop <= redirects; hop++) {
    const r = await pinnedGet(u, { signal, headers });
    if (!r) return null;
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      r.body?.cancel().catch(() => {});
      try { u = publicUrl(new URL(r.headers.get('location'), u).href); } catch { u = null; }
      continue;
    }
    return r;
  }
  return null;
}

// Đọc thân phản hồi có giới hạn dung lượng (byte); quá giới hạn → null.
export async function readLimited(r, max) {
  const len = Number(r.headers.get('content-length') || 0);
  if (len > max) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length > max ? null : buf;
}
