// Ảnh 3D đã tạo (bảng render_logs, ghi bởi server/render-log.mjs): khách gắn 👍/👎, admin xem lại mặt bằng + kết quả.
import { q, one } from '../db.mjs';
import { fail, isUuid, str, int } from './util.mjs';
import { needStaff, forStaff } from './staff.mjs';
import { ensure } from '../render-log.mjs';

// Mã bản lưu là UUID ngẫu nhiên chỉ trình duyệt tạo ảnh biết → đủ để gắn phản hồi, không cần đăng nhập.
export async function feedback(ctx, id, body = {}) {
  if (!isUuid(id)) fail(404, 'not_found');
  await ensure();
  const v = int(body.v) > 0 ? 1 : int(body.v) < 0 ? -1 : null;
  const r = await one('update render_logs set feedback = $2, feedback_reason = $3, feedback_at = now() where id = $1 returning id', [id, v, v < 0 ? str(body.reason, 80) || null : null]);
  if (!r) fail(404, 'not_found');
  return { ok: true };
}

const PAGE = 24;
export async function list(ctx, qy = {}) {
  needStaff(ctx);
  await ensure();
  // fb: bad | good | none (phản hồi) · tryon (chỉ ảnh thử nội thất) · 3d (chỉ ảnh 3D).
  const f = qy.fb === 'bad' ? 'where feedback = -1' : qy.fb === 'good' ? 'where feedback = 1' : qy.fb === 'none' ? 'where feedback is null'
    : qy.fb === 'tryon' ? "where input->>'type' = 'tryon'" : qy.fb === '3d' ? "where coalesce(input->>'type', '') <> 'tryon'" : '';
  const page = Math.max(1, int(qy.page) || 1);
  const rows = await q(`select l.id, l.created_at, l.input, l.feedback, l.feedback_reason, l.plan is not null as has_plan, jsonb_array_length(l.images) as n,
      a.phone, a.email from render_logs l left join accounts a on a.id = l.account_id ${f} order by l.created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`);
  const [{ total }] = await q(`select count(*)::int total from render_logs ${f}`);
  const [k] = await q(`select count(*)::int n, count(*) filter (where feedback = 1)::int good, count(*) filter (where feedback = -1)::int bad, count(*) filter (where input->>'type' = 'tryon')::int tryon from render_logs`);
  return { page, pages: Math.max(1, Math.ceil(total / PAGE)), total, kpi: k,
    renders: rows.map((r) => { const m = forStaff(ctx, { phone: r.phone, email: r.email }); return { id: r.id, at: r.created_at, input: r.input, feedback: r.feedback, reason: r.feedback_reason, hasPlan: r.has_plan, n: r.n, who: m.phone || m.email || 'Khách chưa đăng nhập' }; }) };
}

// Ảnh của một bản lưu: i = 'plan' hoặc số thứ tự ảnh kết quả. Trả nhị phân (admin mở trực tiếp bằng thẻ <img>).
export async function image(ctx, id, i) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  await ensure();
  const r = await one(i === 'plan' ? 'select plan as src from render_logs where id = $1' : 'select images->($2::int)->>\'src\' as src from render_logs where id = $1', i === 'plan' ? [id] : [id, int(i) || 0]);
  const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(r?.src || '');
  if (!m) fail(404, 'not_found');
  return { raw: Buffer.from(m[2], 'base64'), type: m[1], cache: 'private, max-age=86400' };
}
