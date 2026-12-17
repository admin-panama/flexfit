// Nhận báo cáo vi phạm CSP (trình duyệt tự gửi khi trang chạy ở chế độ Content-Security-Policy-Report-Only — chỉ ghi nhận, KHÔNG chặn gì).
// Lưu gộp theo ngày + chỉ thị + nguồn bị chặn + đường dẫn trang vào bảng csp_reports (đếm số lần), để sau 1 tháng xem rồi mới bật chặn thật.
// Không lưu dữ liệu cá nhân: chỉ giữ tên miền của tài nguyên và đường dẫn trang (bỏ query/hash), không lưu IP.
// Xem: npm run db:csp-report
import { q, configured } from './db.mjs';

const MAX_BODY = 16 * 1024, PER_MIN = 60;
const hits = new Map();
function allow(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60e3);
  if (arr.length >= PER_MIN) return false;
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}
const cut = (s, n) => String(s ?? '').slice(0, n);
// Tài nguyên bị chặn → chỉ còn loại ('inline', 'eval', 'data', 'blob') hoặc tên miền gốc.
export function blockedOf(u) {
  const s = String(u || '');
  if (!s || /^(inline|eval|wasm-eval|trusted-types-sink|self)$/.test(s)) return s || 'inline';
  if (/^(data|blob|about|chrome-extension|moz-extension|safari-extension):/i.test(s)) return s.split(':')[0].toLowerCase() + ':';
  try { return new URL(s).origin; } catch { return cut(s, 80); }
}
export const pageOf = (u) => { try { return cut(new URL(u).pathname, 120) || '/'; } catch { return '?'; } };

// raw: chuỗi JSON theo định dạng cũ {"csp-report": {...}} hoặc Reporting API [{type:'csp-violation', body:{...}}].
export function parseReports(raw) {
  let j; try { j = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return []; }
  const list = Array.isArray(j) ? j.filter((x) => x?.type === 'csp-violation').map((x) => x.body) : j?.['csp-report'] ? [j['csp-report']] : [];
  return list.filter(Boolean).slice(0, 20).map((r) => ({
    directive: cut(r['effective-directive'] || r.effectiveDirective || r['violated-directive'] || r.violatedDirective || '?', 60).split(' ')[0],
    blocked: blockedOf(r['blocked-uri'] || r.blockedURL),
    page: pageOf(r['document-uri'] || r.documentURL),
    sample: cut([r['source-file'] || r.sourceFile ? pageOf(r['source-file'] || r.sourceFile) : '', r['line-number'] || r.lineNumber || '', r['script-sample'] || r.sample || ''].filter(Boolean).join(':'), 200),
  }));
}

let ready = null;
export const ensure = () => (ready ||= q(`create table if not exists csp_reports (
    day date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date, directive text not null, blocked text not null, page text not null,
    n int not null default 1, sample text, first_at timestamptz not null default now(), last_at timestamptz not null default now(),
    primary key (day, directive, blocked, page))`).catch((e) => { ready = null; throw e; }));

export async function saveCspReport(raw, ip) {
  if (typeof raw === 'string' && raw.length > MAX_BODY) return 413;
  if (!allow(ip || '?')) return 429;
  const rows = parseReports(raw);
  if (!rows.length || !configured()) return 204;
  try {
    await ensure();
    for (const r of rows) await q(`insert into csp_reports (directive, blocked, page, sample) values ($1,$2,$3,$4)
      on conflict (day, directive, blocked, page) do update set n = csp_reports.n + 1, last_at = now()`, [r.directive, r.blocked, r.page, r.sample || null]);
  } catch (e) { console.error('[csp-report]', e.message); }
  return 204;
}
