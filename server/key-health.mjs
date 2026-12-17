// Kiểm tra sức khỏe các key dịch vụ ngoài (Vercel Cron 2 lần/ngày + nút "Kiểm tra ngay" ở trang admin).
// Mỗi key gọi một API miễn phí (liệt kê model, select 1…) — không tốn tiền, không gửi thư/tin thật.
// Kết quả lưu app_settings.key_health; có key lỗi → email hộp chung JEGA (NOTIFY_EMAIL, mặc định info@jega.asia).
// Không bao giờ trả/ghi giá trị key, chỉ tên + trạng thái + thông điệp lỗi rút gọn.
import { q, one, configured as dbConfigured } from './db.mjs';
import { sendMail, mailSiteUrl } from './mail.mjs';
import * as catalog from './catalog.mjs';
import { zaloConfigured, tokenStatus as zaloTokenStatus } from './zalo.mjs';
import { museKey } from './tryon.mjs';

const env = (k) => String(process.env[k] || '').trim();
const short = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/(sk-|AIza|re_)[\w-]{6,}/g, '$1…').slice(0, 160);
const TIMEOUT = 12_000;

async function http(url, headers = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  let body = '';
  try { body = await r.text(); } catch {}
  let msg = body;
  try { const j = JSON.parse(body); msg = j?.error?.message || j?.message || j?.error?.code || body; } catch {}
  return { status: r.status, ok: r.ok, msg: short(msg), raw: body };
}
const res = (ok, note = '') => ({ ok, note: short(note) });
const fromHttp = (r) => res(r.ok, r.ok ? '' : `${r.status} ${r.msg}`);

// Thứ tự = thứ tự hiển thị. feature: tính năng sẽ tắt nếu key chết.
const CHECKS = [
  { id: 'openai', name: 'OpenAI', feature: 'Trợ lý AI, đọc mặt bằng, bóc tách', env: 'OPENAI_API_KEY',
    run: async () => fromHttp(await http('https://api.openai.com/v1/models', { Authorization: `Bearer ${env('OPENAI_API_KEY')}` })) },
  { id: 'openai_backup', name: 'OpenAI (dự phòng)', feature: 'Dự phòng cho OpenAI', env: 'OPENAI_API_KEY_BACKUP', optional: true,
    run: async () => fromHttp(await http('https://api.openai.com/v1/models', { Authorization: `Bearer ${env('OPENAI_API_KEY_BACKUP')}` })) },
  { id: 'anthropic', name: 'Anthropic (Claude)', feature: 'Dự phòng Trợ lý AI khi OpenAI lỗi', env: 'ANTHROPIC_API_KEY', optional: true,
    run: async () => fromHttp(await http('https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' })) },
  { id: 'gemini', name: 'Gemini', feature: 'Ảnh 3D, đọc ảnh, nhận diện bóc tách', env: 'GEMINI_API_KEY',
    run: async () => fromHttp(await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': env('GEMINI_API_KEY') || env('GOOGLE_API_KEY') })) },
  { id: 'gemini_paid', name: 'Gemini (trả phí)', feature: 'Dự phòng khi Gemini chạm hạn mức', env: 'GEMINI_API_KEY_PAID', optional: true,
    run: async () => fromHttp(await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': env('GEMINI_API_KEY_PAID') })) },
  { id: 'gemini_backup', name: 'Gemini (dự phòng)', feature: 'Dự phòng khi các key Gemini trên đều lỗi', env: 'GEMINI_API_KEY_BACKUP', optional: true,
    run: async () => fromHttp(await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': env('GEMINI_API_KEY_BACKUP') })) },
  { id: 'google_login', name: 'Đăng nhập Google', feature: 'Nút đăng nhập Google khi khách không nhận được mã Zalo', env: 'GOOGLE_CLIENT_ID', optional: true,
    run: async () => res(true, 'đã bật') },
  // Muse chưa có API miễn phí để kiểm → chỉ kiểm đã cấu hình; lỗi thật xem ở log [tryon].
  { id: 'muse', name: 'Muse', feature: 'Thử nội thất', configured: () => !!museKey(),
    run: async () => res(true, 'chỉ kiểm đã cấu hình') },
  // Key Resend chỉ được gửi thư: /domains trả "restricted_api_key" nghĩa là key vẫn sống.
  { id: 'resend', name: 'Resend (email)', feature: 'Mọi email: đăng nhập, lead, cảnh báo', env: 'RESEND_API_KEY',
    run: async () => { const r = await http('https://api.resend.com/domains', { Authorization: `Bearer ${env('RESEND_API_KEY')}` }); return /restricted_api_key/.test(r.raw) ? res(true) : fromHttp(r); } },
  { id: 'database', name: 'CSDL chính (Neon)', feature: 'Tài khoản, hồ sơ nhà, yêu cầu', configured: dbConfigured,
    run: async () => { await one('select 1 as ok'); return res(true); } },
  { id: 'catalog', name: 'CSDL catalog (Neon)', feature: 'Danh mục sản phẩm, ghép sản phẩm', configured: catalog.configured,
    run: async () => { await catalog.ping(); return res(true); } },
  { id: 'zalo', name: 'Zalo OA', feature: 'Gửi mã đăng nhập Zalo', configured: zaloConfigured,
    run: async () => {
      const t = await zaloTokenStatus();
      if (!t) return res(false, 'chưa có token trong kho');
      const h = t.expiresAt ? (new Date(t.expiresAt).getTime() - Date.now()) / 36e5 : null;
      if (h != null && h < 0) return res(false, `token hết hạn ${Math.round(-h)} giờ trước${t.lastError ? ' · ' + t.lastError : ''}`);
      if (t.failCount > 0) return res(false, `gia hạn lỗi ${t.failCount} lần · ${t.lastError || ''}`);
      return res(true, h != null ? `còn ${Math.round(h)} giờ` : '');
    } },
];

const isConfigured = (c) => (c.configured ? !!c.configured() : !!env(c.env) || (c.id === 'gemini' && !!env('GOOGLE_API_KEY')));

export async function runChecks() {
  const results = await Promise.all(CHECKS.map(async (c) => {
    const base = { id: c.id, name: c.name, feature: c.feature, optional: !!c.optional };
    if (!isConfigured(c)) return { ...base, state: c.optional ? 'missing' : 'fail', note: c.optional ? 'chưa cấu hình (nên thêm)' : 'chưa cấu hình' };
    try { const r = await c.run(); return { ...base, state: r.ok ? 'ok' : 'fail', note: r.note }; }
    catch (e) { return { ...base, state: 'fail', note: short(e.name === 'TimeoutError' ? 'không phản hồi sau 12 giây' : e.message) }; }
  }));
  return { at: new Date().toISOString(), results };
}

async function save(report) {
  await q(`create table if not exists app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz not null default now())`);
  await q(`insert into app_settings (key, value) values ('key_health', $1::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify(report)]);
}

export async function lastReport() {
  if (!dbConfigured()) return null;
  try { return (await one("select value from app_settings where key = 'key_health'"))?.value || null; }
  catch { return null; }
}

async function alert(report, source) {
  const bad = report.results.filter((r) => r.state === 'fail');
  if (!bad.length) return false;
  const to = (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase();
  const lines = bad.map((r) => `• ${r.name} — ${r.note || 'lỗi'}\n  Ảnh hưởng: ${r.feature}`).join('\n');
  await sendMail({ to, subject: `[Flexfit] ⚠️ ${bad.length} key/dịch vụ đang lỗi: ${bad.map((r) => r.name).join(', ')}`,
    text: `Kiểm tra tự động (${source}) lúc ${new Date(report.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} thấy:\n\n${lines}\n\n`
      + `Cách xử lý: tạo key mới ở trang nhà cung cấp → dán vào Vercel (Settings → Environment Variables) → deploy lại.\n`
      + `Xem tình trạng: ${mailSiteUrl()}/#/admin`,
  });
  return true;
}

// Chạy kiểm tra, lưu kết quả, báo email nếu có lỗi. source: 'cron' | 'admin'.
export async function checkAndAlert(source = 'cron') {
  const report = await runChecks();
  if (dbConfigured()) await save(report).catch((e) => console.error('[key-health] save', e.message));
  const failed = report.results.filter((r) => r.state === 'fail').map((r) => r.id);
  if (failed.length) console.error('[key-health] lỗi:', failed.join(','));
  let mailed = false;
  if (source === 'cron') mailed = await alert(report, source).catch((e) => (console.error('[key-health] mail', e.message), false));
  return { ...report, failed, mailed };
}
