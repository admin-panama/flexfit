// Chặn phía máy chủ cho các API tốn phí AI (ảnh 3D, tư vấn mặt bằng, bóc tách): phải có phiên đăng nhập email.
// Giao diện đã hiện hộp đăng nhập trước; lớp này chặn người gọi thẳng API mà không qua giao diện.
//  • Chưa cấu hình CSDL tài khoản (chạy thử trên máy, không có DATABASE_URL) → không chặn, giống giao diện.
//  • CSDL lỗi → chặn (503) để không ai dùng AI miễn phí trong lúc không kiểm tra được.
//  • REQUIRE_LOGIN_AI=0 → tắt chặn (khẩn cấp).
//  • Dùng thử: khách mới (phiên khách, chưa có email) được 1 lượt AI cho tư vấn mặt bằng — ghi vào bảng events (name='ai_trial').
//    Chống lạm dụng: mỗi tài khoản khách 1 lượt, mỗi IP tối đa TRIAL_PER_IP lượt / 24 giờ.
import { configured, one, q } from './db.mjs';
import { sessionFrom, isMember, contactSession } from './v1/auth.mjs';

export const LOGIN_REQUIRED = { error: 'login_required', message: 'Bạn đăng nhập để dùng tính năng này nhé.' };

// Trả null nếu cho qua; ngược lại { status, body } để trả về ngay.
export async function requireLogin(headers = {}, { trial, ip } = {}) {
  if (process.env.REQUIRE_LOGIN_AI === '0' || !configured()) return null;
  let s;
  try { s = await sessionFrom(headers); }
  catch (e) { console.error('[require-login]', e.message); return { status: 503, body: { error: 'auth_unavailable', message: 'Chưa kiểm tra được đăng nhập, bạn thử lại sau ít phút nhé.' } }; }
  if (contactSession(s?.account) || (s?.account?.email && s.account.email_verified_at) || s?.account?.phone_verified_at) return null;
  if (trial && s?.account && !isMember(s.account)) {
    try { if (await takeTrial(s.account.id, trial, ip)) return null; }
    catch (e) { console.error('[require-login] trial', e.message); }
  }
  return { status: 401, body: LOGIN_REQUIRED };
}

const TRIAL_PER_IP = Number(process.env.TRIAL_PER_IP || 3);
async function takeTrial(accountId, kind, ip) {
  const r = await one(`select
      exists(select 1 from events where name = 'ai_trial' and account_id = $1) as used,
      (select count(*)::int from events where name = 'ai_trial' and props->>'ip' = $2 and at > now() - interval '1 day') as by_ip`, [accountId, String(ip || '')]);
  if (r?.used || (ip && r?.by_ip >= TRIAL_PER_IP)) return false;
  await q("insert into events (account_id, name, props) values ($1, 'ai_trial', $2::jsonb)", [accountId, JSON.stringify({ kind, ip: String(ip || '') })]);
  return true;
}
