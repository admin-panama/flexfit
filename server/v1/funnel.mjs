// Đo phễu (JL-33): trình duyệt gửi các bước khách đi qua → bảng events (name 'f_<bước>', props { flow, v, src }).
// v = mã khách ẩn danh trên máy (guestId, không phải SĐT/email); src = nguồn lần vào đầu (utm_source / ref), mặc định 'direct'.
// Admin xem số KHÁCH (đếm v khác nhau) qua từng bước, theo công cụ và theo nguồn.
import { q } from '../db.mjs';
import { needStaff } from './staff.mjs';

export const STEPS = ['open', 'value', 'gate', 'login', 'cta', 'send'];
const FLOW = /^[a-zA-Z][a-zA-Z0-9-]{0,30}$/;
const clean = (s, n) => String(s || '').replace(/[^a-z0-9_.:-]/gi, '').slice(0, n);

export async function track(ctx, body = {}) {
  // Trang đối tác: nguồn = 'p:<slug>' (đè utm/ref) để phễu tách được từng đối tác.
  const v = clean(body.v, 40), src = ctx.partner ? 'p:' + ctx.partner.slug : clean(body.src, 40).toLowerCase() || 'direct';
  const rows = (Array.isArray(body.events) ? body.events.slice(0, 20) : []).filter((e) => STEPS.includes(e?.ev) && FLOW.test(String(e.flow || '')));
  for (const e of rows) await q("insert into events (account_id, name, props) values ($1, $2, $3::jsonb)", [ctx.account?.id || null, 'f_' + e.ev, JSON.stringify({ flow: e.flow, v, src })]);
  return { ok: true, n: rows.length };
}

export async function funnel(ctx, qy = {}) {
  needStaff(ctx);
  const days = Math.min(90, Math.max(1, parseInt(qy.days, 10) || 7));
  const rows = await q(`select props->>'flow' as flow, coalesce(props->>'src', 'direct') as src, substr(name, 3) as step, count(distinct coalesce(props->>'v', id::text))::int as n
    from events where name like 'f\_%' and at > now() - ($1 || ' days')::interval group by 1, 2, 3`, [String(days)]);
  return { days, steps: STEPS, rows };
}
