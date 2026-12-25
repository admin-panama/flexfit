// Đăng nhập khách bằng mã 6 số qua Zalo; tài khoản quản trị đăng nhập bằng username/mật khẩu.
// Khách chưa đăng nhập có "tài khoản khách" để gửi yêu cầu; đăng nhập xong, nhà/yêu cầu của tài khoản khách được gộp vào.
import crypto from 'node:crypto';
import { q, one, tx } from '../db.mjs';
import { sendMail, isDeployed } from '../mail.mjs';
import { sendZaloOtp, USER_ERRORS } from '../zalo.mjs';
import { sendSpeedSmsOtp, speedSmsConfigured as speedSmsReady } from '../speedsms.mjs';
import { siteUrl } from '../mail.mjs';
// Mã OTP qua SMS đã tắt (05/12/2026): khách không nhận được mã Zalo thì đăng nhập bằng Google. Bật lại: OTP_SMS_FALLBACK=1.
const speedSmsConfigured = () => process.env.OTP_SMS_FALLBACK === '1' && speedSmsReady();
import { fail, sha, token, email as cleanEmail, str, phone as cleanPhone, audit } from './util.mjs';

export const COOKIE = 'jega_s';
const ADMIN_COOKIE = 'ff_admin_s';
// Phiên dài 1 năm và tự gia hạn mỗi lần khách quay lại (sessionFrom) → khách gần như không phải đăng nhập lại trên cùng máy.
const SESSION_DAYS = 365;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_SMS_PER_CODE = 2;
const SMS_COOLDOWN_SECONDS = 60;
// Mật khẩu = mã 6 số khách dùng để đăng nhập gần nhất (lưu dạng băm scrypt). Sai 8 lần liên tiếp → khóa 15 phút.
const PW_MAX_FAILS = 8, PW_LOCK_MIN = 15;
let pwCols = null;
export const ensurePwCols = () => (pwCols ||= (async () => {
  await q(`alter table accounts add column if not exists password_hash text,
    add column if not exists pw_fails int not null default 0, add column if not exists pw_locked_until timestamptz,
    add column if not exists phone_verified_at timestamptz, add column if not exists contact_email text,
    add column if not exists contact_login boolean not null default false, add column if not exists username text, add column if not exists referral_code text`);
  await q('create unique index if not exists accounts_username_uidx on accounts (lower(username)) where username is not null');
  await q('alter table sessions add column if not exists admin_login boolean not null default false');
  // Đăng nhập Zalo: mã gắn với số điện thoại (cột phone), email để trống.
  await q('alter table login_codes add column if not exists phone text');
  await q(`alter table login_codes add column if not exists code_cipher text,
    add column if not exists zalo_sent_at timestamptz,
    add column if not exists sms_sends int not null default 0,
    add column if not exists sms_last_sent_at timestamptz`);
  await q('update login_codes set code_cipher = null where code_cipher is not null and (used_at is not null or expires_at <= now())');
  await q('alter table login_codes alter column email drop not null');
  await q('create index if not exists login_codes_phone_idx on login_codes (phone, created_at desc)');
  await q('create unique index if not exists accounts_phone_verified_uidx on accounts (phone) where phone_verified_at is not null');
})().catch((e) => { pwCols = null; throw e; }));
export function hashPw(code) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(String(code), salt, 32).toString('hex'); }
export function checkPw(code, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hex] = stored.split(':'), want = Buffer.from(hex, 'hex'), got = crypto.scryptSync(String(code), salt, 32);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// Giá trị cookie không giải mã được (%E0%A4%A…) thì giữ nguyên chuỗi gốc — không ném URIError làm mọi API trả 500.
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
export function parseCookies(header = '') {
  return Object.fromEntries(String(header).split(';').map((p) => p.trim().split('=')).filter(([k, v]) => k && v != null).map(([k, ...v]) => [k, safeDecode(v.join('='))]));
}
export function sessionCookie(tok, maxAgeSec = SESSION_DAYS * 864e2, admin = false) {
  const secure = isDeployed() || process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  return `${admin ? ADMIN_COOKIE : COOKIE}=${tok ? encodeURIComponent(tok) : ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${tok ? maxAgeSec : 0}${secure}`;
}
const ACCOUNT_COLS = 'a.id, a.contact_login, a.email, a.contact_email, a.name, a.username, a.phone, a.referral_code, a.roles, a.email_verified_at, a.phone_verified_at, a.guest_id, a.marketing_consent, a.disabled_at';
// Tài khoản nhân viên cũng có thể không gắn email/SĐT; ngược lại tài khoản khách vẫn chưa xác thực.
export const isMember = (a) => !!a && (!!a.email || !!a.phone_verified_at || a.roles?.some((r) => ['admin', 'ops', 'partner_admin'].includes(r)));

// Đọc phiên từ cookie. Trả { account, sid } hoặc null.
export async function sessionFrom(headers = {}, admin = false) {
  const tok = parseCookies(headers.cookie || '')[admin ? ADMIN_COOKIE : COOKIE];
  if (!tok || tok.length > 200) return null;
  await ensurePwCols();
  const sid = sha(tok);
  const row = await one(`select ${ACCOUNT_COLS}, s.last_seen_at, s.admin_login from sessions s join accounts a on a.id = s.account_id
     where s.id = $1 and s.revoked_at is null and s.expires_at > now() and a.disabled_at is null`, [sid]);
  if (!row || !!row.admin_login !== admin) return null;
  // Tối đa 1 lần/giờ: gia hạn phiên thêm SESSION_DAYS và cấp lại cookie (trượt hạn) — khách dùng đều đặn thì không bao giờ hết phiên.
  let cookie = null;
  if (!row.last_seen_at || Date.now() - new Date(row.last_seen_at) > 3600e3) {
    await q("update sessions set last_seen_at = now(), expires_at = now() + ($2 || ' days')::interval where id = $1", [sid, String(SESSION_DAYS)]);
    cookie = sessionCookie(tok, undefined, admin);
  }
  const { last_seen_at, ...account } = row;
  return { account, sid, cookie };
}

async function newSession(t, accountId, ctx, adminLogin = false) {
  const tok = token();
  await t.q('insert into sessions (id, account_id, expires_at, last_seen_at, ip, ua, admin_login) values ($1,$2, now() + ($3 || \' days\')::interval, now(), $4, $5, $6)',
    [sha(tok), accountId, String(SESSION_DAYS), ctx.ip || null, str(ctx.headers?.['user-agent'], 200), adminLogin]);
  return tok;
}

// Khách chưa đăng nhập: tạo tài khoản khách + phiên (dùng khi gửi yêu cầu lần đầu).
export async function guestLogin(ctx) {
  if (ctx.account) return { account: ctx.account, cookie: null };
  await ensurePwCols();
  return tx(async (t) => {
    // first_source: khách vào lần đầu từ trang đối tác (/flexfit…) hay bản chung — ghi một lần, không đổi (server/partners.mjs).
    const a = await t.one("insert into accounts (guest_id, roles, first_source) values ($1, '{customer}', $2) returning id", ['g-' + crypto.randomUUID(), ctx.partner?.slug || 'jega']);
    const tok = await newSession(t, a.id, ctx);
    const account = await t.one(`select ${ACCOUNT_COLS} from accounts a where a.id = $1`, [a.id]);
    return { account, cookie: sessionCookie(tok) };
  });
}

// Định danh đăng nhập: { col: 'phone', val: '0912345678' } (Zalo) hoặc { col: 'email', val } (Pro/Quản trị).
// SĐT chuẩn hóa về dạng 0xxxxxxxxx để 1 số chỉ có 1 tài khoản.
const normPhone = (v) => { const p = cleanPhone(v); return p ? p.replace(/^\+?84/, '0') : null; };
function identOf(body) {
  if (body?.phone != null && body.phone !== '') {
    const val = normPhone(body.phone);
    if (!val) fail(400, 'invalid_phone', 'Số điện thoại chưa đúng.');
    return { col: 'phone', val };
  }
  const val = cleanEmail(body?.email);
  if (!val) fail(400, 'invalid_email', 'Email chưa đúng.');
  return { col: 'email', val };
}
// Tài khoản đăng nhập được bằng định danh này (SĐT phải đã xác thực — không lấy SĐT khách tự gõ ở form liên hệ).
const ACC_WHERE = { email: 'lower(email) = $1', phone: 'phone = $1 and phone_verified_at is not null' };
const CODE_WHERE = { email: 'lower(email) = $1', phone: 'phone = $1' };
const out = (id, extra) => ({ [id.col]: id.val, ...extra });

function otpCipherKey() {
  const secret = process.env.OTP_ENCRYPTION_KEY || process.env.ZALO_TOKEN_KEY || process.env.ZALO_APP_SECRET || process.env.SPEEDSMS_ACCESS_TOKEN || '';
  return secret ? crypto.createHash('sha256').update(`jega-login-otp:${secret}`).digest() : null;
}
function encryptOtp(phone, code) {
  const key = otpCipherKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(phone));
  const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}
function decryptOtp(phone, packed) {
  const key = otpCipherKey();
  if (!key || !String(packed || '').startsWith('v1:')) return null;
  try {
    const [, iv, tag, data] = packed.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(phone));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return null; }
}
function smsFailure(error) {
  if (error?.code === 'speedsms_not_configured') fail(503, 'sms_not_configured', 'Kênh SMS dự phòng chưa được cấu hình.');
  if (error?.code === 'speedsms_insufficient_balance') fail(503, 'sms_insufficient_balance', 'Kênh SMS đang tạm gián đoạn. Vui lòng thử lại sau.');
  if (error?.code === 'speedsms_invalid_phone') fail(400, 'invalid_phone', 'Số điện thoại chưa đúng.');
  if (['009', '9'].includes(String(error?.providerCode))) fail(503, 'sms_api_not_allowed', 'Kênh SMS chưa được cấp quyền gửi API.');
  fail(error?.statusCode || 502, 'sms_failed', 'Chưa gửi được mã qua SMS. Vui lòng thử lại sau ít phút.');
}
async function claimSmsSend(phone, ip, rowId) {
  const recent = await one(`select coalesce(sum(sms_sends), 0)::int as by_phone,
      (select coalesce(sum(sms_sends), 0)::int from login_codes where ip = $2 and sms_last_sent_at > now() - interval '15 minutes') as by_ip
    from login_codes where phone = $1 and sms_last_sent_at > now() - interval '15 minutes'`, [phone, ip || '?']);
  if (recent.by_phone >= 5 || recent.by_ip >= 20) fail(429, 'sms_too_many', 'Bạn đã yêu cầu SMS quá nhiều lần. Hãy thử lại sau ít phút.');
  const claimed = await one(`update login_codes set sms_sends = sms_sends + 1, sms_last_sent_at = now()
    where id = $1 and used_at is null and expires_at > now() and attempts < $2 and sms_sends < $3
      and (sms_last_sent_at is null or sms_last_sent_at < now() - ($4 || ' seconds')::interval)
    returning sms_sends`, [rowId, MAX_ATTEMPTS, MAX_SMS_PER_CODE, String(SMS_COOLDOWN_SECONDS)]);
  if (!claimed) fail(429, 'sms_rate_limited', 'Bạn vừa yêu cầu gửi SMS. Vui lòng chờ một phút rồi thử lại.');
  return claimed.sms_sends;
}
async function sendSmsForCode(phone, code, rowId, ip) {
  if (!speedSmsConfigured()) fail(503, 'sms_not_configured', 'Kênh SMS dự phòng chưa được cấu hình.');
  const sends = await claimSmsSend(phone, ip, rowId);
  try { await sendSpeedSmsOtp(phone, code); }
  catch (error) { smsFailure(error); }
  console.info('[otp] sms send accepted');
  return sends;
}

async function sendSmsForActiveCode(id, ctx) {
  const row = await one(`select id, code_cipher, attempts, sms_sends, zalo_sent_at from login_codes
    where phone = $1 and used_at is null and expires_at > now() order by id desc limit 1`, [id.val]);
  if (!row || row.attempts >= MAX_ATTEMPTS) fail(400, 'code_expired', 'Mã đã hết hạn. Bạn gửi lại mã nhé.');
  if ((!row.zalo_sent_at && !row.sms_sends) || !row.code_cipher) fail(409, 'sms_not_available', 'Mã hiện tại không thể gửi lại qua SMS. Hãy yêu cầu mã mới qua Zalo.');
  const code = decryptOtp(id.val, row.code_cipher);
  if (!code) fail(503, 'sms_not_available', 'Không thể gửi lại mã hiện tại. Hãy yêu cầu mã mới qua Zalo.');
  const smsSends = await sendSmsForCode(id.val, code, row.id, ctx.ip);
  return out(id, { sent: true, channel: 'sms', smsSent: true, smsSends, smsFallbackAvailable: smsSends < MAX_SMS_PER_CODE });
}

// Bước 1: gửi mã. Giới hạn: 5 mã / SĐT-email / 15 phút, 20 mã / IP / 15 phút.
export async function startLogin(ctx, body) {
  const id = identOf(body);
  await ensurePwCols();
  if (id.col !== 'phone' && body?.channel === 'sms') fail(400, 'invalid_channel', 'Kênh gửi mã không hợp lệ.');
  if (id.col === 'phone' && body?.channel === 'sms') return sendSmsForActiveCode(id, ctx);
  if (id.col === 'phone' && body?.channel && body.channel !== 'zalo') fail(400, 'invalid_channel', 'Kênh gửi mã không hợp lệ.');
  // Đã có mật khẩu (từng đăng nhập bằng mã) → không gửi mã nữa, khách nhập mật khẩu. "Quên mật khẩu" gửi kèm resend: true.
  if (!body?.resend) {
    const acc = await one(`select password_hash from accounts where ${ACC_WHERE[id.col]} and disabled_at is null`, [id.val]);
    if (acc?.password_hash) return out(id, { sent: false, password: true });
  }
  const recent = await one(`select
      (select count(*)::int from login_codes where ${CODE_WHERE[id.col]} and created_at > now() - interval '15 minutes') as by_id,
      (select count(*)::int from login_codes where ip = $2 and created_at > now() - interval '15 minutes') as by_ip`, [id.val, ctx.ip || '?']);
  if (recent.by_id >= 5 || recent.by_ip >= 20) fail(429, 'too_many', 'Bạn thử lại sau ít phút nhé.');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const inserted = id.col === 'phone'
    ? await one(`insert into login_codes (phone, code_hash, code_cipher, ip, expires_at)
        values ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval) returning id`,
      [id.val, sha(id.val + ':' + code), encryptOtp(id.val, code), ctx.ip || '?', String(CODE_MINUTES)])
    : await one(`insert into login_codes (email, code_hash, ip, expires_at)
        values ($1,$2,$3, now() + ($4 || ' minutes')::interval) returning id`,
      [id.val, sha(id.val + ':' + code), ctx.ip || '?', String(CODE_MINUTES)]);
  if (id.col === 'phone') {
    try { await sendZaloOtp(id.val, code); }
    catch (e) {
      // Zalo không gửi được (mọi mã lỗi, vd. -118/-119/-141, hết quota, chưa cấu hình…) → tự gửi CÙNG mã qua SpeedSMS.
      // Chỉ khi SpeedSMS chưa cấu hình mới giữ hành vi cũ (báo lỗi Zalo).
      if (speedSmsConfigured()) {
        const reason = String(e.zalo ?? e.code ?? 'unknown').replace(/[^\w-]/g, '').slice(0, 24);
        try {
          const smsSends = await sendSmsForCode(id.val, code, inserted.id, ctx.ip);
          console.info('[otp] automatic sms fallback accepted zalo=', reason);
          return out(id, { sent: true, channel: 'sms', smsSent: true, smsSends, smsFallbackAvailable: smsSends < MAX_SMS_PER_CODE });
        } catch (smsError) {
          console.warn('[otp] automatic sms fallback failed zalo=', reason, 'code=', smsError?.code || 'sms_failed');
          if (smsError?.code === 'invalid_phone') {
            await q('delete from login_codes where id = $1', [inserted.id]).catch(() => {});
            fail(400, 'invalid_phone', 'Số điện thoại chưa đúng. Bạn kiểm tra lại số nhé.');
          }
          const count = await one('select sms_sends from login_codes where id = $1', [inserted.id]);
          return out(id, {
            sent: false, channel: 'sms', smsSent: false, smsSends: count?.sms_sends || 0,
            smsFallbackAvailable: speedSmsConfigured() && !['sms_too_many', 'sms_rate_limited', 'sms_not_configured'].includes(smsError?.code) && (count?.sms_sends || 0) < MAX_SMS_PER_CODE,
            deliveryError: smsError?.code === 'speedsms_insufficient_balance' || smsError?.code === 'sms_insufficient_balance'
              ? 'Kênh SMS đang tạm gián đoạn do số dư. Bạn có thể thử lại sau.'
              : smsError?.code === 'sms_api_not_allowed' ? 'Kênh SMS chưa được cấp quyền gửi API.'
                : 'Chưa gửi được SMS. Bạn có thể thử lại sau ít phút.',
          });
        }
      }
      if (USER_ERRORS.has(e.zalo)) {
        await q('delete from login_codes where id = $1', [inserted.id]).catch(() => {});
        fail(400, 'zalo_no_account', 'Số điện thoại chưa hợp lệ để nhận mã. Bạn kiểm tra lại số nhé.');
      }
      // SpeedSMS chưa cấu hình: bỏ mã vừa tạo (không tính vào giới hạn) và báo lỗi Zalo như cũ.
      await q('delete from login_codes where id = $1', [inserted.id]).catch(() => {});
      if (e.code === 'zalo_not_configured') fail(503, 'zalo_not_configured', 'Đăng nhập Zalo chưa được bật.');
      fail(502, 'zalo_failed', 'Chưa gửi được mã qua Zalo, bạn thử lại nhé.');
    }
    await q('update login_codes set zalo_sent_at = now() where id = $1', [inserted.id]);
    return out(id, { sent: true, channel: 'zalo', smsFallbackAvailable: speedSmsConfigured(), smsSends: 0 });
  }
  try {
    await sendMail({ to: id.val, subject: `Mã đăng nhập Flexfit: ${code}`,
      text: `Mã xác thực của bạn là ${code}\n\nMã có hiệu lực ${CODE_MINUTES} phút. Nhập mã vào Flexfit rồi chọn mật khẩu cho lần sau. Nếu bạn không yêu cầu, hãy bỏ qua email này.\n\nFlexfit` });
  } catch (e) {
    if (e.code === 'mail_not_configured') fail(503, 'mail_not_configured', 'Đăng nhập email chưa được bật.');
    fail(502, 'mail_failed', 'Chưa gửi được email, bạn thử lại nhé.');
  }
  return out(id, { sent: true });
}

// Bước 2: xác nhận mã → tạo/gộp tài khoản, cấp phiên mới.
export async function verifyLogin(ctx, body) {
  const id = identOf(body), code = String(body?.code ?? '');
  const choosing = body.newPassword !== undefined;
  if (choosing && (typeof body.newPassword !== 'string' || body.newPassword.length < 6 || body.newPassword.length > 64 || !body.newPassword.trim()))
    fail(400, 'invalid_password', 'Mật khẩu cần từ 6 đến 64 ký tự.');
  if (choosing || !body.passwordLogin) {
    if (!/^\d{6}$/.test(code)) fail(400, 'invalid_code', 'Mã gồm 6 chữ số.');
  } else if (!code || code.length > 64) fail(400, 'invalid_password', 'Mật khẩu chưa đúng.');
  const em = id.col === 'email' ? id.val : null;
  await ensurePwCols();
  return tx(async (t) => {
    // Mật khẩu (mã đã dùng lần trước) hoặc mã mới vừa gửi — đúng một trong hai là vào.
    const pw = await t.one(`select id, password_hash, pw_fails, pw_locked_until from accounts where ${ACC_WHERE[id.col]} and disabled_at is null for update`, [id.val]);
    // Đang khóa thì chỉ bỏ qua mật khẩu; mã mới gửi qua "Quên mật khẩu" vẫn dùng được.
    const locked = !!pw?.pw_locked_until && new Date(pw.pw_locked_until) > new Date();
    const byPw = !choosing && !locked && !!pw?.password_hash && checkPw(code, pw.password_hash);
    const row = byPw || body.passwordLogin ? null : await t.one(`select id, code_hash, attempts from login_codes where ${CODE_WHERE[id.col]} and used_at is null and expires_at > now()
      order by id desc limit 1 for update`, [id.val]);
    const byCode = !!row && row.attempts < MAX_ATTEMPTS && row.code_hash === sha(id.val + ':' + code);
    if (!byPw && !byCode && locked) {
      if (row) await t.q('update login_codes set attempts = attempts + 1 where id = $1', [row.id]);
      return { error: { status: 429, code: 'locked', message: `Nhập sai nhiều lần. Bạn thử lại sau ${PW_LOCK_MIN} phút hoặc bấm “Quên mật khẩu” nhé.` } };
    }
    if (!byPw && !byCode) {
      // lỗi sai mã vẫn phải lưu số lần thử → trả kết quả thay vì ném lỗi (ném lỗi sẽ rollback)
      if (row) await t.q('update login_codes set attempts = attempts + 1 where id = $1', [row.id]);
      if (pw) await t.q(`update accounts set pw_fails = pw_fails + 1, pw_locked_until = case when pw_fails + 1 >= $2 then now() + ($3 || ' minutes')::interval end where id = $1`, [pw.id, PW_MAX_FAILS, String(PW_LOCK_MIN)]);
      if (!pw?.password_hash && !row) return { error: { status: 400, code: 'code_expired', message: 'Mã đã hết hạn. Bạn gửi lại mã nhé.' } };
      if (row && row.attempts >= MAX_ATTEMPTS && !pw?.password_hash) return { error: { status: 429, code: 'too_many_attempts', message: 'Nhập sai quá nhiều lần. Bạn gửi lại mã nhé.' } };
      return { error: { status: 400, code: 'wrong_code', message: pw?.password_hash ? 'Mật khẩu chưa đúng.' : 'Mã chưa đúng.' } };
    }
    if (byCode) await t.q('update login_codes set used_at = now(), code_cipher = null where id = $1', [row.id]);

    const VERIFIED = id.col === 'email' ? 'email_verified_at' : 'phone_verified_at';
    let acc = await t.one(`select id, roles from accounts where ${ACC_WHERE[id.col]}`, [id.val]);
    const guest = ctx.account && !isMember(ctx.account) ? ctx.account : null;
    if (!acc && guest) {
      acc = await t.one(`update accounts set ${id.col} = $2, ${VERIFIED} = now(), last_login_at = now() where id = $1 returning id, roles`, [guest.id, id.val]);
    } else if (!acc) {
      acc = await t.one(`insert into accounts (${id.col}, ${VERIFIED}, last_login_at, roles, first_source) values ($1, now(), now(), '{customer}', $2) returning id, roles`, [id.val, ctx.partner?.slug || 'jega']);
    } else {
      await t.q(`update accounts set ${VERIFIED} = coalesce(${VERIFIED}, now()), last_login_at = now() where id = $1`, [acc.id]);
      if (guest && guest.id !== acc.id) await mergeGuest(t, guest.id, acc.id);
    }
    // Đăng nhập bằng mã → mã đó thành mật khẩu cho lần sau (kể cả mã gửi lại khi khách quên mật khẩu).
    await t.q(`update accounts set pw_fails = 0, pw_locked_until = null${byCode ? ', password_hash = $2' : ''} where id = $1`, byCode ? [acc.id, hashPw(body.newPassword ?? code)] : [acc.id]);
    if (ctx.sid) await t.q('update sessions set revoked_at = now() where id = $1', [ctx.sid]);
    const tok = await newSession(t, acc.id, ctx);
    const account = await t.one(`select ${ACCOUNT_COLS} from accounts a where a.id = $1`, [acc.id]);
    return { account, cookie: sessionCookie(tok) };
  });
}

// Đăng nhập quản trị riêng bằng username/mật khẩu. Chỉ tài khoản đã có role admin được phép vào.
export async function adminLogin(ctx, body = {}) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || !password || password.length > 128)
    fail(400, 'invalid_credentials', 'Tên tài khoản hoặc mật khẩu chưa đúng.');
  await ensurePwCols();
  return tx(async (t) => {
    const account = await t.one(`select id, roles, password_hash, pw_fails, pw_locked_until, disabled_at
      from accounts where lower(username) = $1 for update`, [username]);
    const locked = !!account?.pw_locked_until && new Date(account.pw_locked_until) > new Date();
    const staff = account?.roles?.some((r) => ['admin', 'ops'].includes(r));
    const partner = ctx.partner?.slug && account?.roles?.includes('partner_admin')
      ? await t.one('select 1 as ok from partner_members where partner_slug = $1 and account_id = $2', [ctx.partner.slug, account.id])
      : null;
    const allowed = !!account && !account.disabled_at && (staff || !!partner);
    const valid = allowed && !locked && !!account.password_hash && checkPw(password, account.password_hash);
    if (!valid) {
      if (allowed && !locked) await t.q(`update accounts set pw_fails = pw_fails + 1,
        pw_locked_until = case when pw_fails + 1 >= $2 then now() + ($3 || ' minutes')::interval else pw_locked_until end
        where id = $1`, [account.id, PW_MAX_FAILS, String(PW_LOCK_MIN)]);
      return { error: { status: 400, code: 'invalid_credentials', message: 'Tên tài khoản hoặc mật khẩu chưa đúng.' } };
    }
    await t.q('update accounts set pw_fails = 0, pw_locked_until = null, last_login_at = now() where id = $1', [account.id]);
    if (ctx.sid) await t.q('update sessions set revoked_at = now() where id = $1', [ctx.sid]);
    const tok = await newSession(t, account.id, ctx, true);
    const result = await t.one(`select ${ACCOUNT_COLS} from accounts a where a.id = $1`, [account.id]);
    result.admin_login = true;
    await audit(t, { account: { id: account.id }, ip: ctx.ip }, 'admin_login', account.id, { username });
    return { account: result, cookie: sessionCookie(tok, undefined, true) };
  });
}

// Gộp tài khoản khách vào tài khoản email: chuyển nhà và yêu cầu; nhà trùng khóa thì đổi khóa để không mất.
async function mergeGuest(t, fromId, toId) {
  await t.q(`update homes set client_key = client_key || '-' || substr(id::text, 1, 4)
     where account_id = $1 and client_key in (select client_key from homes where account_id = $2)`, [fromId, toId]);
  await t.q('update homes set account_id = $2 where account_id = $1', [fromId, toId]);
  await t.q('update requests set account_id = $2 where account_id = $1', [fromId, toId]);
  // New workspace tables are optional for installations created before this release.
  for(const table of ['workspaces','workspace_files','workspace_links','workspace_jobs']) {
    if((await t.one('select to_regclass($1) as name',[table]))?.name)await t.q(`update ${table} set account_id=$2 where account_id=$1`,[fromId,toId]);
  }
  await t.q("update accounts set referral_code = coalesce(nullif(referral_code, ''), (select referral_code from accounts where id = $1)) where id = $2", [fromId, toId]);
  await t.q('update sessions set revoked_at = now() where account_id = $1 and revoked_at is null', [fromId]);
  await t.q("update accounts set disabled_at = now(), guest_id = guest_id || ':merged' where id = $1", [fromId]);
}

export async function logout(ctx, admin = false) {
  if (ctx.sid) await q('update sessions set revoked_at = now() where id = $1', [ctx.sid]);
  return { cookie: sessionCookie(null, 0, admin) };
}

export async function updateMe(ctx, body) {
  if (!ctx.account) fail(401, 'login_required');
  if (body?.expectedAccountId && String(body.expectedAccountId) !== String(ctx.account.id)) {
    fail(409, 'session_changed', 'Phiên đăng nhập đã đổi sang tài khoản khác. Đang cập nhật lại.');
  }
  await ensurePwCols();
  const name = body?.name !== undefined ? str(body.name, 80) : undefined;
  // SĐT đã xác thực qua Zalo là tên đăng nhập → không đổi từ form liên hệ.
  const ph = body?.phone !== undefined && !ctx.account.phone_verified_at ? (body.phone ? normPhone(body.phone) : null) : undefined;
  if (body?.phone && !ph) fail(400, 'invalid_phone', 'Số điện thoại chưa đúng.');
  const entering = body?.contactLogin === true;
  if (entering && (isMember(ctx.account) || !ctx.account.guest_id || !body.expectedAccountId)) fail(409, 'session_changed');
  if (ph && !entering && !ctx.account.contact_login) {
    const taken = await one("select id from accounts where regexp_replace(phone, '^\\+?84', '0') = $1 and phone_verified_at is not null and id <> $2", [ph, ctx.account.id]);
    if (taken) fail(409, 'phone_in_use', 'Số điện thoại này đã gắn với tài khoản khác.');
  }
  const hasContactEmail = body?.contactEmail !== undefined || (body?.email !== undefined && !ctx.account.email);
  const rawEmail = body?.contactEmail !== undefined ? body.contactEmail : body?.email;
  const ce = hasContactEmail ? (String(rawEmail ?? '').trim() ? cleanEmail(rawEmail) : null) : undefined;
  if (hasContactEmail && String(rawEmail ?? '').trim() && !ce) fail(400, 'invalid_email', 'Email chưa đúng.');
  const hasReferral = body?.referralCode !== undefined;
  const ref = hasReferral ? (str(body.referralCode, 64) || null) : undefined;
  if (entering && (!name?.trim() || !ph || !ce)) fail(400, 'missing_contact', 'Vui lòng nhập tên, số điện thoại và email.');
  await q(`update accounts set contact_login = contact_login or $8, name = coalesce($2, name), phone = case when $3::boolean then $4 else phone end,
     contact_email = case when $5::boolean then $6 else contact_email end, referral_code = case when $9::boolean then $10 else referral_code end,
     marketing_consent = coalesce($7, marketing_consent), marketing_at = case when $7 then now() else marketing_at end where id = $1`,
    [ctx.account.id, name ?? null, ph !== undefined, ph ?? null, hasContactEmail, ce ?? null, typeof body?.marketing === 'boolean' ? body.marketing : null, entering, hasReferral, ref ?? null]);
  return one(`select ${ACCOUNT_COLS} from accounts a where a.id = $1`, [ctx.account.id]);
}

export const contactSession = a => !!(a?.contact_login && a.guest_id && !isMember(a));
export const publicAccount = (a) => a && ({ id: a.id, email: a.email, contactEmail: a.contact_email || null, name: a.name, username: a.username || null, phone: a.phone, referralCode: a.referral_code || null, roles: a.roles, adminLogin: !!a.admin_login, guest: !isMember(a) && !contactSession(a),
  verified: !!(a.email_verified_at || a.phone_verified_at), phoneVerified: !!a.phone_verified_at });


// ---------- Đăng nhập bằng Google (khách không nhận được mã Zalo) ----------
// Luồng OpenID Connect, chuyển trang (không cần script của Google trên trang JEGA):
//  1. GET  auth/google/start?back=<đường dẫn> → lưu state + nonce (+ tài khoản khách hiện tại để gộp) → chuyển sang Google.
//  2. Google POST id_token về auth/google/callback (form_post) → kiểm tra state (cookie riêng) + chữ ký/nonce qua Google
//     → vào tài khoản theo email Google (đã xác minh), cùng kiểu tài khoản email hiện có → chuyển về trang cũ.
// Không cần client secret (id_token ký bởi Google, kiểm qua oauth2.googleapis.com/tokeninfo). Biến môi trường: GOOGLE_CLIENT_ID.
export const googleConfigured = () => !!String(process.env.GOOGLE_CLIENT_ID || '').trim();
const G_COOKIE = 'jega_gs';
const G_MINUTES = 10;
export const googleRedirectUri = () => `${siteUrl()}/api/v1/auth/google/callback`;
const safeBack = (b) => { const v = String(b || '/'); return /^\/(?!\/)[^\s\\]*$/.test(v) && v.length <= 500 ? v : '/'; };
const withFlag = (back, flag) => { const [path, hash = ''] = back.split('#'); return `${path}${path.includes('?') ? '&' : '?'}glogin=${flag}${hash ? '#' + hash : ''}`; };
// Cookie state phải đi kèm lượt POST chéo trang từ Google → SameSite=None; Secure (chỉ cho đường dẫn đăng nhập Google).
const gCookie = (v, maxAge) => `${G_COOKIE}=${v}; Path=/api/v1/auth/google; HttpOnly; SameSite=None; Secure; Max-Age=${maxAge}`;
let gReady = null;
const ensureGoogle = () => (gReady ||= q(`create table if not exists google_states (id text primary key, nonce text not null, guest_id uuid, back text not null default '/', partner text,
  created_at timestamptz not null default now())`).catch((e) => { gReady = null; throw e; }));

export async function googleStart(ctx, query = {}) {
  const back = safeBack(query.back);
  if (!googleConfigured()) return { redirect: withFlag(back, 'off') };
  await ensureGoogle();
  const state = token(), nonce = token();
  const guest = ctx.account && !isMember(ctx.account) ? ctx.account.id : null;
  await q("delete from google_states where created_at < now() - interval '1 day'").catch(() => {});
  await q('insert into google_states (id, nonce, guest_id, back, partner) values ($1, $2, $3, $4, $5)', [sha(state), nonce, guest, back, ctx.partner?.slug || null]);
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  for (const [k, v] of Object.entries({ client_id: process.env.GOOGLE_CLIENT_ID.trim(), redirect_uri: googleRedirectUri(), response_type: 'id_token',
    response_mode: 'form_post', scope: 'openid email profile', state, nonce, prompt: 'select_account' })) u.searchParams.set(k, v);
  return { redirect: u.toString(), cookies: [gCookie(state, G_MINUTES * 60)] };
}

// Kiểm id_token với Google: đúng ứng dụng (aud), đúng nhà phát hành, còn hạn, email đã xác minh, đúng nonce.
export async function verifyGoogleToken(idToken, nonce) {
  if (!idToken || idToken.length > 4096) return null;
  let r;
  try { r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { signal: AbortSignal.timeout(10_000) }); }
  catch { return null; }
  if (!r.ok) return null;
  const t = await r.json().catch(() => null);
  if (!t || t.aud !== String(process.env.GOOGLE_CLIENT_ID || '').trim()) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) return null;
  if (Number(t.exp) * 1000 < Date.now() || t.nonce !== nonce) return null;
  if (!(t.email_verified === true || t.email_verified === 'true')) return null;
  const em = cleanEmail(t.email);
  return em ? { email: em, name: str(t.name, 120) || null } : null;
}

export async function googleCallback(ctx, body = {}) {
  const clear = gCookie('', 0);
  const fromCookie = parseCookies(ctx.headers?.cookie || '')[G_COOKIE];
  const state = String(body.state || '');
  if (!googleConfigured()) return { redirect: withFlag('/', 'off'), cookies: [clear] };
  if (body.error) return { redirect: withFlag('/', 'cancel'), cookies: [clear] };
  await ensureGoogle();
  // state phải khớp cookie của chính trình duyệt này (chống bị người khác đăng nhập hộ vào tài khoản của họ).
  const row = state && fromCookie === state ? await one(`delete from google_states where id = $1 and created_at > now() - interval '${G_MINUTES} minutes'
    returning nonce, guest_id as "guestId", back, partner`, [sha(state)]) : null;
  if (!row) return { redirect: withFlag('/', 'expired'), cookies: [clear] };
  const who = await verifyGoogleToken(String(body.id_token || body.credential || ''), row.nonce);
  if (!who) return { redirect: withFlag(row.back, 'fail'), cookies: [clear] };
  const r = await loginByGoogleEmail(ctx, who, row.guestId, row.partner);
  if (r.disabled) return { redirect: withFlag(row.back, 'disabled'), cookies: [clear] };
  return { redirect: withFlag(row.back, 'ok'), cookies: [clear, r.cookie] };
}

// Vào tài khoản theo email Google — giống đăng nhập bằng mã email (verifyLogin) nhưng Google đã xác minh email.
async function loginByGoogleEmail(ctx, { email: em, name }, guestId, partnerSlug) {
  await ensurePwCols();
  return tx(async (t) => {
    let acc = await t.one('select id, roles, disabled_at from accounts where lower(email) = $1', [em]);
    if (acc?.disabled_at) return { disabled: true };
    const guest = guestId ? await t.one('select id, email, phone_verified_at from accounts where id = $1 and disabled_at is null', [guestId]) : null;
    const g = guest && !isMember(guest) ? guest : null;
    if (!acc && g) {
      acc = await t.one('update accounts set email = $2, email_verified_at = now(), last_login_at = now(), name = coalesce(name, $3) where id = $1 returning id, roles', [g.id, em, name]);
    } else if (!acc) {
      acc = await t.one(`insert into accounts (email, email_verified_at, last_login_at, roles, first_source, name) values ($1, now(), now(), '{customer}', $2, $3) returning id, roles`, [em, partnerSlug || 'jega', name]);
    } else {
      await t.q('update accounts set email_verified_at = coalesce(email_verified_at, now()), last_login_at = now(), name = coalesce(name, $2) where id = $1', [acc.id, name]);
      if (g && g.id !== acc.id) await mergeGuest(t, g.id, acc.id);
    }
    const tok = await newSession(t, acc.id, ctx);
    return { cookie: sessionCookie(tok) };
  });
}
