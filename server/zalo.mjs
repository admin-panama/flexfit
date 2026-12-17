// Gửi mã đăng nhập qua Zalo ZNS (tin nhắn mẫu OTP của Zalo Official Account) + tự gia hạn OA Access Token (OAuth v4).
// Biến môi trường: ZALO_TEMPLATE_ID, ZALO_APP_ID, ZALO_APP_SECRET, ZALO_ACCESS_TOKEN, ZALO_REFRESH_TOKEN
//   (tùy chọn ZALO_TEMPLATE_PARAM — tên tham số mã trong mẫu ZNS, mặc định "otp";
//    tùy chọn ZALO_TOKEN_KEY — khóa mã hóa token trong DB, mặc định suy ra từ ZALO_APP_SECRET).
//
// Kho token (bảng zalo_tokens, 1 dòng id = 1):
//   • Access token sống ~25 giờ; refresh token CHỈ DÙNG ĐƯỢC 1 LẦN → mỗi lần gia hạn lưu cả hai token mới.
//   • Token lưu mã hóa AES-256-GCM ("enc:v1:…"); dòng cũ còn chữ thường được mã hóa lại ở lần đọc đầu.
//   • ZALO_ACCESS_TOKEN / ZALO_REFRESH_TOKEN chỉ là giá trị khởi đầu. Khi dán cặp token mới vào biến môi trường
//     (sau khi cấp quyền lại OA), hệ thống nhận ra refresh token đổi và nạp lại từ biến môi trường.
//   • Khóa gia hạn: cột lock_until (thuê 30 giây) — chỉ một tiến trình được gọi Zalo đổi token tại một thời điểm;
//     tiến trình khác chờ rồi dùng token vừa đổi. Tránh đốt refresh token 2 lần (mất quyền gửi tin).
//   • Vercel Cron (cron/zalo-token, hằng ngày) gia hạn trước khi hết hạn; lúc gửi OTP cũng tự gia hạn nếu sắp hết.
//   • Gia hạn thất bại: log "[zalo] refresh failed" (không bao giờ ghi token) + email cảnh báo hộp chung JEGA (tối đa 6 giờ/lần).
//   • CHỈ production (VERCEL_ENV=production) được gia hạn / nạp token từ biến môi trường. Máy local (.env.local trỏ
//     DB thật) và Preview chỉ đọc token trong kho — trước đây một server local chạy với .env.local cũ đã nạp đè
//     refresh token hết hiệu lực vào kho / đốt trùng refresh token → production mất quyền gửi tin.
//     Kiểm thử bật quyền này bằng ZALO_MANAGE_TOKENS=1.
//   • used_hashes: dấu vân tay (sha256) mọi refresh token đã nạp hoặc đã đổi. Biến môi trường mang refresh token
//     đã từng dùng (cũ) thì KHÔNG nạp lại — chỉ nạp khi là token mới thật.
// Chưa cấu hình:
//   • chạy trên máy: in mã ra console + zaloOutbox (kiểm thử đọc từ đây), coi như gửi thành công;
//   • Vercel/production: báo lỗi 'zalo_not_configured' — không bao giờ trả mã về trình duyệt.
import crypto from 'node:crypto';
import { q, one, configured as dbConfigured } from './db.mjs';
import { isDeployed, sendMail } from './mail.mjs';

const ENV = () => ({
  access: process.env.ZALO_ACCESS_TOKEN || '', refresh: process.env.ZALO_REFRESH_TOKEN || '',
  template: process.env.ZALO_TEMPLATE_ID, appId: process.env.ZALO_APP_ID, secret: process.env.ZALO_APP_SECRET,
  param: process.env.ZALO_TEMPLATE_PARAM || 'otp',
});
// Token lấy từ kho (DB) — biến môi trường chỉ cần cho lần khởi đầu.
export const zaloConfigured = () => { const e = ENV(); return !!(e.template && e.appId && e.secret); };
export const zaloOutbox = [];

// 0912345678 / +84912345678 → 84912345678 (định dạng ZNS yêu cầu).
export const to84 = (p) => String(p).replace(/^\+?84|^0/, '84');

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// Nơi được phép đổi token (gọi Zalo OAuth, nạp từ biến môi trường): production, hoặc kiểm thử bật cờ.
export const canManageTokens = () => process.env.VERCEL_ENV === 'production' || process.env.ZALO_MANAGE_TOKENS === '1';
const notHere = () => Object.assign(new Error('zalo_refresh_not_allowed_here'), { code: 'zalo_failed', reason: 'chỉ production được gia hạn token Zalo' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ms = (t) => (t ? new Date(t).getTime() : 0);
// Mô tả lỗi Zalo đưa vào log/email: cắt ngắn, che mọi chuỗi dài giống token.
const safe = (s) => String(s ?? '').replace(/[A-Za-z0-9_\-.]{40,}/g, '[…]').slice(0, 200);

// ---------- mã hóa token ----------
const key = () => crypto.createHash('sha256').update('jega-zalo-token:' + (process.env.ZALO_TOKEN_KEY || process.env.ZALO_APP_SECRET || '')).digest();
export function encrypt(plain) {
  if (!plain) return null;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return 'enc:v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
export function decrypt(v) {
  if (!v) return null;
  if (!String(v).startsWith('enc:v1:')) return String(v);          // dòng cũ chưa mã hóa
  try {
    const b = Buffer.from(String(v).slice(7), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { console.error('[zalo] token decrypt failed (đổi ZALO_APP_SECRET/ZALO_TOKEN_KEY?)'); return null; }
}

// ---------- kho token ----------
let tableReady = null;
const ensureTable = () => (tableReady ||= (async () => {
  await q(`create table if not exists zalo_tokens (
    id int primary key default 1, access_token text, refresh_token text, expires_at timestamptz, updated_at timestamptz not null default now())`);
  await q(`alter table zalo_tokens add column if not exists seed_hash text, add column if not exists lock_until timestamptz,
    add column if not exists lock_owner text, add column if not exists refreshed_at timestamptz,
    add column if not exists fail_count int not null default 0, add column if not exists last_error text,
    add column if not exists last_alert_at timestamptz, add column if not exists used_hashes text not null default ''`);
})().catch((e) => { tableReady = null; throw e; }));

const COLS = 'access_token, refresh_token, expires_at, updated_at, seed_hash, lock_until, refreshed_at, fail_count, last_error, used_hashes';
// Danh sách vân tay refresh token đã dùng (chuỗi cách nhau dấu phẩy, giữ 100 cái gần nhất).
const usedList = (r) => String(r?.used_hashes || '').split(',').filter(Boolean);
const addUsed = (r, ...h) => [...new Set([...usedList(r), ...h.filter(Boolean)])].slice(-100).join(',');
const readRow = () => one(`select ${COLS} from zalo_tokens where id = 1`);
const view = (r) => r && { access: decrypt(r.access_token), refresh: decrypt(r.refresh_token), expiresAt: r.expires_at, updatedAt: r.updated_at, lockUntil: r.lock_until, failCount: r.fail_count, lastError: r.last_error, refreshedAt: r.refreshed_at };

// Không có DB (chạy thử trên máy): giữ token trong bộ nhớ tiến trình.
let mem = null;

// Đọc kho; nạp từ biến môi trường khi kho trống hoặc khi refresh token trong biến môi trường vừa được thay.
async function load() {
  const e = ENV(), envHash = e.refresh ? sha(e.refresh) : null;
  if (!dbConfigured()) {
    if (!mem || (envHash && mem.seed !== envHash)) mem = { access: e.access || null, refresh: e.refresh || null, expiresAt: null, updatedAt: new Date(), seed: envHash };
    return mem;
  }
  await ensureTable();
  let r = await readRow();
  const manage = canManageTokens();
  const seed = async (why) => {
    const used = addUsed(r, envHash);
    await q(`insert into zalo_tokens (id, access_token, refresh_token, expires_at, seed_hash, fail_count, last_error, used_hashes, updated_at)
      values (1, $1, $2, null, $3, 0, null, $4, now())
      on conflict (id) do update set access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = null,
        seed_hash = excluded.seed_hash, fail_count = 0, last_error = null, used_hashes = excluded.used_hashes, updated_at = now()`,
      [encrypt(e.access), encrypt(e.refresh), envHash, used]);
    console.log('[zalo] token store seeded from env', why);
    return readRow();
  };
  if (!r || (!r.access_token && !r.refresh_token)) { if (manage && (e.access || e.refresh)) r = await seed('(empty store)'); }
  else if (!r.seed_hash) {
    // Kho có từ trước khi có seed_hash: token trong kho mới hơn biến môi trường → giữ kho, ghi nhận biến môi trường hiện tại.
    if (manage) await q('update zalo_tokens set seed_hash = $1, used_hashes = $2 where id = 1 and seed_hash is null', [envHash, addUsed(r, envHash)]);
    r.seed_hash = envHash;
  } else if (manage && envHash && r.seed_hash !== envHash) {
    // Chỉ nạp khi refresh token trong biến môi trường chưa từng dùng; token cũ (đã đổi rồi) thì bỏ qua, giữ kho.
    if (usedList(r).includes(envHash)) console.warn('[zalo] env refresh token đã dùng trước đây — bỏ qua, giữ token trong kho');
    else r = await seed('(env refresh token changed)');
  }
  // Dòng cũ còn token chữ thường → mã hóa lại.
  if (r && ((r.access_token && !r.access_token.startsWith('enc:v1:')) || (r.refresh_token && !r.refresh_token.startsWith('enc:v1:')))) {
    await q('update zalo_tokens set access_token = $1, refresh_token = $2 where id = 1', [encrypt(decrypt(r.access_token)), encrypt(decrypt(r.refresh_token))]);
    r = await readRow();
  }
  return view(r);
}

// Cảnh báo đội JEGA (hộp chung) khi gia hạn thất bại — tối đa 6 giờ/lần. Không kèm token.
async function alertFailure(err, fails) {
  try {
    if (dbConfigured()) {
      const ok = await one(`update zalo_tokens set last_alert_at = now() where id = 1
        and (last_alert_at is null or last_alert_at < now() - interval '6 hours') returning 1 as ok`);
      if (!ok) return;
    }
    await sendMail({
      to: (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase(),
      subject: '[Flexfit] Zalo: gia hạn token thất bại — đăng nhập SĐT có thể ngừng',
      text: `Hệ thống không gia hạn được Zalo OA Access Token (lần lỗi liên tiếp: ${fails}).\nLỗi Zalo: ${err}\n\n`
        + 'Nếu lỗi do refresh token hết hạn/không hợp lệ: vào Zalo for Developers cấp quyền lại cho OA, '
        + 'dán ZALO_ACCESS_TOKEN và ZALO_REFRESH_TOKEN mới vào Vercel rồi deploy lại — hệ thống tự nạp token mới.',
    });
  } catch (e) { console.error('[zalo] alert mail failed', e.code || e.message); }
}

// Gọi Zalo OAuth v4 đổi refresh token → cặp token mới.
async function callRefresh(refreshToken) {
  const e = ENV();
  let d;
  try {
    const r = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
      method: 'POST',
      headers: { secret_key: e.secret, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token: refreshToken, app_id: e.appId, grant_type: 'refresh_token' }),
      signal: AbortSignal.timeout(15000),
    });
    d = await r.json().catch(() => ({ error: 'bad_json', http: r.status }));
  } catch (x) { d = { error: 'network', error_description: x.name || x.message }; }
  if (!d.access_token || !d.refresh_token) {
    const why = safe(`${d.error ?? 'no_token'} ${d.error_name || ''} ${d.error_description || d.message || ''}`.trim());
    const x = new Error('zalo_refresh_failed: ' + why); x.code = 'zalo_failed'; x.reason = why; throw x;
  }
  return { access: d.access_token, refresh: d.refresh_token, expiresIn: Math.max(60, Number(d.expires_in) || 90000) };
}

// Gia hạn dưới khóa. needs(tok) quyết định còn phải gia hạn không — kiểm tra lại SAU khi giữ khóa,
// vì tiến trình khác có thể vừa gia hạn xong.
let inflight = null;                                     // gộp các lời gọi trong cùng tiến trình
function refreshLocked(needs, why) {
  return (inflight ||= doRefresh(needs, why).finally(() => { inflight = null; }));
}
async function doRefresh(needs, why, tries = 0) {
  if (!canManageTokens()) {
    // Local / Preview: không bao giờ gọi Zalo đổi token (refresh token chỉ dùng 1 lần — đốt ở đây là production mất quyền).
    const t = await load();
    if (!needs(t)) return t;
    throw notHere();
  }
  if (!dbConfigured()) {
    const t = await load();
    if (!needs(t)) return t;
    if (!t.refresh) throw Object.assign(new Error('zalo_no_refresh_token'), { code: 'zalo_failed' });
    try {
      const n = await callRefresh(t.refresh);
      Object.assign(mem, { access: n.access, refresh: n.refresh, expiresAt: new Date(Date.now() + n.expiresIn * 1000), updatedAt: new Date() });
      return mem;
    } catch (x) { console.error('[zalo] refresh failed', x.reason || x.message); await alertFailure(x.reason, 1); throw x; }
  }
  await load();                                          // bảo đảm có dòng id = 1
  const owner = crypto.randomUUID();
  const got = await one(`update zalo_tokens set lock_until = now() + interval '30 seconds', lock_owner = $1
    where id = 1 and (lock_until is null or lock_until < now()) returning 1 as ok`, [owner]);
  if (!got) {
    // Tiến trình khác đang gia hạn: chờ nó xong (tối đa ~20 giây) rồi dùng token mới.
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      const t = view(await readRow());
      if (!t.lockUntil || ms(t.lockUntil) < Date.now()) { if (!needs(t) || tries > 2) return t; return doRefresh(needs, why, tries + 1); }
    }
    throw Object.assign(new Error('zalo_refresh_lock_timeout'), { code: 'zalo_failed' });
  }
  try {
    const t = view(await readRow());
    if (!needs(t)) return t;
    if (!t.refresh) throw Object.assign(new Error('zalo_no_refresh_token'), { code: 'zalo_failed', reason: 'no refresh token in store' });
    let n;
    try { n = await callRefresh(t.refresh); }
    catch (x) {
      const r = await one(`update zalo_tokens set fail_count = fail_count + 1, last_error = $1 where id = 1 returning fail_count`, [x.reason || x.message]);
      console.error('[zalo] refresh failed', why, '·', x.reason || x.message, '· fails', r?.fail_count);
      await alertFailure(x.reason || x.message, r?.fail_count || 1);
      throw x;
    }
    // Refresh token cũ đã bị Zalo vô hiệu → phải lưu cặp mới ngay; lỗi ghi DB ở đây là sự cố nghiêm trọng.
    try {
      await q(`update zalo_tokens set access_token = $1, refresh_token = $2, expires_at = now() + ($3 || ' seconds')::interval,
        refreshed_at = now(), updated_at = now(), fail_count = 0, last_error = null, used_hashes = $4 where id = 1`,
        [encrypt(n.access), encrypt(n.refresh), String(n.expiresIn), addUsed(await readRow(), sha(t.refresh))]);
    } catch (x) {
      console.error('[zalo] CRITICAL: refreshed but could not store new tokens', x.message);
      await alertFailure('Đã đổi token nhưng không lưu được vào DB — cần cấp quyền lại OA', 99);
      throw x;
    }
    console.log('[zalo] token refreshed', why, '· expires in', Math.round(n.expiresIn / 3600) + 'h');
    return view(await readRow());
  } finally {
    await q('update zalo_tokens set lock_until = null, lock_owner = null where id = 1 and lock_owner = $1', [owner]).catch(() => {});
  }
}

// Còn hạn ít nhất `margin` ms? (hạn chưa biết — token vừa nạp từ biến môi trường — coi như còn dùng được.)
const fresh = (t, margin) => !!t?.access && (!t.expiresAt || ms(t.expiresAt) > Date.now() + margin);

// Token còn hiệu lực để gửi tin: lấy từ kho, sắp hết hạn (< 5 phút) thì gia hạn trước.
export async function accessToken({ force = false } = {}) {
  const t = await load();
  if (!force && fresh(t, 5 * 60e3)) return t.access;
  const seen = ms(t?.updatedAt);
  // force: Zalo vừa báo token hỏng → chỉ gia hạn nếu chưa ai đổi token kể từ lúc mình đọc.
  const n = await refreshLocked(force ? (x) => ms(x.updatedAt) <= seen : (x) => !fresh(x, 5 * 60e3), force ? 'token_rejected' : 'expiring');
  return n.access;
}

// Tình trạng token cho trang kiểm tra key (server/key-health.mjs): chỉ đọc kho, không gia hạn, không trả token.
export async function tokenStatus() {
  if (!dbConfigured()) return null;
  await ensureTable();
  const r = await readRow();
  return r ? { expiresAt: r.expires_at, failCount: r.fail_count || 0, lastError: r.last_error || '' } : null;
}

// Vercel Cron: gia hạn khi còn < 12 giờ hoặc chưa biết hạn. (Gói Hobby: cron chạy 1 lần/ngày, token sống ~25 giờ.)
export async function zaloKeepAlive({ withinHours = 12 } = {}) {
  if (!zaloConfigured()) return { skipped: 'not_configured' };
  if (!canManageTokens()) return { skipped: 'not_production' };
  const before = await load();
  const need = (x) => !x?.expiresAt || ms(x.expiresAt) < Date.now() + withinHours * 3600e3;
  const t = need(before) ? await refreshLocked(need, 'cron') : before;
  return { refreshed: ms(t.updatedAt) !== ms(before.updatedAt), expiresAt: t.expiresAt, hoursLeft: t.expiresAt ? Math.round((ms(t.expiresAt) - Date.now()) / 360e3) / 10 : null };
}

// Mã lỗi Zalo cho token hết hạn/không hợp lệ.
const TOKEN_ERRORS = new Set([-124, -216, -220]);
// Lỗi do số điện thoại của khách (auth.mjs báo khách kiểm tra lại số) — không phải sự cố của OA.
export const USER_ERRORS = new Set([-108, -118, -119]);

// Cảnh báo gửi ZNS lỗi — hộp chung JEGA, tối đa 6 giờ/lần (dùng chung mốc last_alert_at với lỗi gia hạn).
async function alertSendFailure(code, message) {
  try {
    if (dbConfigured()) {
      await ensureTable();
      const ok = await one(`update zalo_tokens set last_alert_at = now() where id = 1
        and (last_alert_at is null or last_alert_at < now() - interval '6 hours') returning 1 as ok`);
      if (!ok) return;
    }
    await sendMail({
      to: (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase(),
      subject: '[Flexfit] Zalo: không gửi được mã đăng nhập cho khách',
      text: `Zalo từ chối gửi tin mã đăng nhập (ZNS).\nMã lỗi Zalo: ${code}\nMô tả: ${message}\n\n`
        + 'Thường gặp: OA hết số dư ZNS / quá hạn mức gửi trong ngày, mẫu tin bị khóa hoặc đổi tên tham số, '
        + 'OA hết gói / bị hạn chế. Tra mã lỗi tại developers.zalo.me (ZNS → Mã lỗi). Khách sẽ thấy "Chưa gửi được mã qua Zalo".',
    });
  } catch (e) { console.error('[zalo] alert mail failed', e.code || e.message); }
}

export async function sendZaloOtp(phone, code) {
  if (!zaloConfigured()) {
    if (isDeployed()) { const x = new Error('zalo_not_configured'); x.code = 'zalo_not_configured'; throw x; }
    zaloOutbox.push({ phone, code, at: Date.now() });
    if (zaloOutbox.length > 50) zaloOutbox.shift();
    if (!process.env.MAIL_SILENT) console.info('[zalo:dev] OTP request simulated');
    return { dev: true };
  }
  const e = ENV();
  const send = async (tok) => {
    if (!tok) return { error: -124, message: 'no access token' };
    const r = await fetch('https://business.openapi.zalo.me/message/template', {
      method: 'POST',
      headers: { access_token: tok, 'content-type': 'application/json' },
      body: JSON.stringify({ phone: to84(phone), template_id: e.template, template_data: { [e.param]: code }, tracking_id: 'login-' + Date.now() }),
      signal: AbortSignal.timeout(15000),
    });
    return r.json().catch(() => ({ error: -1, message: 'bad_json' }));
  };
  let d = await send(await accessToken());
  if (TOKEN_ERRORS.has(Number(d.error))) d = await send(await accessToken({ force: true }));
  if (Number(d.error) !== 0) {
    console.error('[zalo] send failed', d.error, safe(d.message));
    // Lỗi phía OA (hết tiền ZNS, quá hạn mức, mẫu tin bị khóa/sai tham số, token…) → mọi khách đều không nhận được mã:
    // báo đội JEGA. Lỗi do số của khách (không hợp lệ / không dùng Zalo / chặn tin) thì không báo.
    if (!USER_ERRORS.has(Number(d.error))) await alertSendFailure(d.error, safe(d.message));
    const x = new Error('zalo_failed: ' + d.error); x.code = 'zalo_failed'; x.zalo = Number(d.error); throw x;
  }
  return d.data || {};
}
