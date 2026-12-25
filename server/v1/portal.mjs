// Trang quản trị đối tác living.jega.asia/<slug>/admin (E1): đối tác xem khách đến từ trang living.jega.asia/<slug> — hồ sơ nhà + tên + SĐT ngay (D4),
// chân dung đầy đủ khách đã chia sẻ, tiến trình xử lý từng yêu cầu, số lượt dùng AI theo tính năng (KHÔNG hiện chi phí — 03/12/2026),
// ghi giai đoạn chăm sóc + ghi chú, xuất Excel (CSV). Chỉ khách thuộc trang của đối tác đó; khách của bản chung / đối tác khác không bao giờ lộ.
// Ai vào được: tài khoản được JEGA gán ở Admin → Đối tác nhúng (bảng partner_members) và admin JEGA.
// Khách thuộc đối tác mãi mãi (B3): hồ sơ nhà tạo ở trang đối tác, tài khoản lần đầu đến từ trang đối tác, hoặc đã gửi yêu cầu ở đó.
import { q, one, tx } from '../db.mjs';
import { fail, str, int, isUuid, audit } from './util.mjs';
import * as PT from '../partners.mjs';
import { isLive } from '../../public/js/partner-rules.js';
import { ensure as ensureUsage } from '../usage.mjs';
import { ensureStageCols } from './core.mjs';
import { ensurePwCols } from './auth.mjs';

export const STAGES = [['moi', 'Mới'], ['da_lien_he', 'Đã liên hệ'], ['tu_van', 'Đang tư vấn'], ['bao_gia', 'Đã báo giá'], ['chot', 'Đã chốt'], ['khong', 'Không thành']];
const STAGE_KEYS = STAGES.map(([k]) => k);
// Chi phí AI hiển thị cho đối tác = chi phí thật × hệ số (mặc định 3), quy ra VNĐ.
export const markup = () => Number(process.env.PARTNER_AI_MARKUP) || 3;
export const usdVnd = () => Number(process.env.USD_VND) || 26300;

import { isAdmin, isStaff, isOps, forStaff } from './staff.mjs';
async function needMember(ctx, slug) {
  if (!ctx.account) fail(401, 'login_required', 'Bạn cần đăng nhập để mở trang quản trị.');
  if (!ctx.account.admin_login) fail(403, 'admin_login_required', 'Hãy đăng nhập bằng tài khoản và mật khẩu quản trị Flexfit.');
  await PT.ensure();
  const p = await one('select slug, config from partners where slug = $1', [String(slug || '').toLowerCase()]);
  if (!p) fail(404, 'not_found', 'Không tìm thấy đối tác.');
  if (!isStaff(ctx.account) && (!ctx.account.roles?.includes('partner_admin') || !(await one('select 1 as ok from partner_members where partner_slug = $1 and account_id = $2', [p.slug, ctx.account.id]))))
    fail(403, 'not_member', 'Tài khoản này chưa được cấp quyền quản trị trang Flexfit.');
  return { slug: p.slug, ...p.config };
}

// Các trang đối tác tài khoản này quản trị (menu JEGA Pro hiện lối vào).
export async function mine(ctx) {
  if (!ctx.account) return { partners: [] };
  if (!ctx.account.admin_login) return { partners: [] };
  if (!isStaff(ctx.account) && !ctx.account.roles?.includes('partner_admin')) return { partners: [] };
  await PT.ensure();
  const rows = isStaff(ctx.account)
    ? await q('select slug, config from partners order by created_at')
    : await q('select p.slug, p.config from partner_members m join partners p on p.slug = m.partner_slug where m.account_id = $1 order by p.created_at', [ctx.account.id]);
  return { partners: rows.map((r) => ({ slug: r.slug, name: r.config.name, logo: r.config.logo || '' })) };
}

const OWNED = `(h.source = $1 or a.first_source = $1 or exists (select 1 from requests r where r.home_id = h.id and r.partner = $1))`;
const CUSTOMER_COLS = `h.id, h.name, h.created_at as "createdAt", h.updated_at as "updatedAt",
  coalesce(a.name, lr.contact->>'name') as "customerName",
  coalesce(case when a.phone_verified_at is not null then a.phone end, lr.contact->>'phone', a.phone) as phone,
  coalesce(a.email, lr.contact->>'email', a.contact_email) as email,
  coalesce(nullif(lr.contact->>'referralCode', ''), a.referral_code) as "referralCode",
  (a.phone_verified_at is not null or a.email_verified_at is not null) as verified,
  h.facts->'homeType'->>'value' as "homeType", h.facts->'location'->>'value' as city, h.facts->'areaApartment'->>'value' as area,
  h.facts->'budgetHint'->>'value' as budget, h.facts->'stylePrimary'->>'value' as style, h.facts->'timeline'->>'value' as timeline,
  coalesce(l.stage, 'moi') as stage, l.note, l.updated_at as "stageAt",
  (select count(*)::int from requests r where r.home_id = h.id and r.partner = $1) as requests, lr.created_at as "lastRequestAt",
  (select count(*)::int from ai_usage u where u.account_id = h.account_id and u.partner = $1) as "aiCalls"`;
const CUSTOMER_FROM = `from homes h join accounts a on a.id = h.account_id
  left join partner_leads l on l.partner_slug = $1 and l.home_id = h.id
  left join lateral (select r.contact, r.created_at from requests r where r.home_id = h.id and r.partner = $1 order by r.created_at desc limit 1) lr on true
  where h.deleted_at is null and ${OWNED}`;

async function customers(slug, qy = {}, limit = Math.min(500, Math.max(1, int(qy.limit) || 200))) {
  const args = [slug], where = [];
  const stage = STAGE_KEYS.includes(qy.stage) ? qy.stage : null;
  if (stage) { args.push(stage); where.push(`coalesce(l.stage, 'moi') = $${args.length}`); }
  if (qy.contact === '1') where.push(`(a.phone_verified_at is not null or a.email is not null or a.contact_login or lr.contact is not null)`);
  const s = str(qy.q, 80);
  if (s) {
    args.push('%' + s.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
    const n = args.length;
    where.push(`(h.name ilike $${n} or a.name ilike $${n} or a.phone ilike $${n} or a.email ilike $${n} or a.referral_code ilike $${n} or lr.contact->>'referralCode' ilike $${n} or h.facts->'location'->>'value' ilike $${n} or lr.contact->>'phone' ilike $${n})`);
  }
  args.push(limit);
  return q(`select ${CUSTOMER_COLS} ${CUSTOMER_FROM} ${where.map((w) => 'and ' + w).join(' ')}
    order by greatest(h.updated_at, coalesce(lr.created_at, h.updated_at)) desc, h.id desc limit $${args.length}`, args);
}

// Số liệu trong N ngày: khách vào trang, tài khoản mới, khách để lại liên hệ, hồ sơ nhà, yêu cầu, lượt AI theo tính năng (không kèm chi phí).
export async function statsOf(slug, days) {
  await ensureUsage();
  const a = [slug, days], w = (col) => `${col} > now() - make_interval(days => $2)`;
  const s = await one(`select
      (select count(distinct coalesce(props->>'v', id::text))::int from events where name = 'f_open' and props->>'src' = 'p:' || $1 and ${w('at')}) as visitors,
      (select count(*)::int from accounts where first_source = $1 and ${w('created_at')}) as accounts,
      (select count(*)::int from accounts a where
        (a.first_source = $1 and 'customer' = any(a.roles) and ${w('a.created_at')} and (a.phone_verified_at is not null or a.email is not null or a.contact_login))
        or exists (select 1 from requests r where r.account_id = a.id and r.partner = $1 and ${w('r.created_at')}
          and (nullif(r.contact->>'phone', '') is not null or nullif(r.contact->>'email', '') is not null))) as contacts,
      (select count(*)::int from homes where source = $1 and deleted_at is null and ${w('created_at')}) as homes,
      (select count(*)::int from requests where partner = $1 and ${w('created_at')}) as requests`, a);
  const ai = await q(`select route, count(*)::int as calls,
    sum(case when not ok then 0
      when route = 'render' then case when step in ('top','rooms') then 1 else 0 end
      when route in ('estimate3d','boq') then case when step ~ '^images:[0-9]{1,4}$' then split_part(step, ':', 2)::int else 0 end
      else 1 end)::int as units,
    count(*) filter (where ok and route in ('estimate3d','boq') and coalesce(step,'') !~ '^images:[0-9]{1,4}$')::int as unknown
    from ai_usage where partner = $1 and ${w('at')} group by 1 order by calls desc`, a);
  return { ...s, ai, aiCalls: ai.reduce((x, r) => x + r.calls, 0) };
}

export async function overview(ctx, slug, qy = {}) {
  const p = await needMember(ctx, slug);
  await Promise.all([ensureUsage(), ensurePwCols()]);
  const days = Math.min(365, Math.max(1, int(qy.days) || 30));
  const [stats, list, stages] = await Promise.all([
    statsOf(p.slug, days), customers(p.slug, qy),
    q(`select coalesce(l.stage, 'moi') as stage, count(*)::int as n ${CUSTOMER_FROM} group by 1`, [p.slug]),
  ]);
  return forStaff(ctx, { partner: { slug: p.slug, name: p.name, logo: p.logo || '', color: p.color || '', live: isLive(p) },
    days, stats, stages: Object.fromEntries(stages.map((r) => [r.stage, r.n])), customers: list, stageLabels: STAGES, viewOnly: isOps(ctx.account) });
}

// Chi tiết một khách: toàn bộ hồ sơ nhà + các yêu cầu gửi ở trang đối tác + ghi chú.
// Chân dung đầy đủ khách đã chia sẻ: thông số nhà, tóm tắt nhu cầu + ảnh (gửi kèm yêu cầu), gu đã chọn, ngân sách; tiến trình từng yêu cầu
// với từng đơn vị nhận (lộ trình stages.js); số lượt AI theo tính năng ở trang của đối tác (không kèm chi phí).
export async function customer(ctx, slug, id) {
  const p = await needMember(ctx, slug);
  if (!isUuid(id)) fail(404, 'not_found');
  await Promise.all([ensureUsage(), ensureStageCols(), ensurePwCols()]);
  return tx(async (t) => {
    const c = await t.one(`select ${CUSTOMER_COLS}, h.facts, h.flows->'profile'->'brief' as brief, h.account_id as "accountId",
        h.flows->'style'->'answers' as "styleAnswers", h.flows->'budget' as budget,
        (select coalesce(jsonb_agg(jsonb_build_object('label', m->>'label', 'kind', m->>'kind', 'src', case when m->>'src' like 'data:%' then null else m->>'src' end) order by i), '[]'::jsonb)
           from jsonb_array_elements(coalesce(h.flows->'profile'->'media', '[]'::jsonb)) with ordinality x(m, i)) as media
      ${CUSTOMER_FROM} and h.id = $2`, [p.slug, id]);
    if (!c) fail(404, 'not_found', 'Khách này không thuộc trang của bạn.');
    const [requests, ai] = await Promise.all([
      t.q(`select r.id, r.code, r.kind, r.status, r.mode, r.created_at as "createdAt", r.note, r.lead, r.contact,
          coalesce((select json_agg(json_build_object('name', pr.name, 'status', rr.status, 'stage', rr.stage, 'stageLog', rr.stage_log,
              'deadlineAt', rr.deadline_at, 'respondedAt', rr.responded_at) order by rr.notified_at)
            from request_recipients rr join pros pr on pr.id = rr.pro_id where rr.request_id = r.id), '[]') as recipients
        from requests r where r.home_id = $1 and r.partner = $2 order by r.created_at desc`, [id, p.slug]),
      t.q(`select route, count(*)::int as calls, max(at) as "lastAt" from ai_usage where account_id = $1 and partner = $2 group by 1 order by calls desc`, [c.accountId, p.slug]),
    ]);
    await audit(t, ctx, 'partner_view_customer', id, { partner: p.slug });
    const facts = Object.fromEntries(Object.entries(c.facts || {}).filter(([, v]) => v?.value != null && v.value !== '').map(([k, v]) => [k, v.value]));
    // Ảnh data URL phục vụ qua portal/<slug>/homes/<id>/media/<i> (không nhét vào JSON).
    const media = (c.media || []).map((m, i) => ({ label: m.label, kind: m.kind, src: m.src || `/api/v1/portal/${p.slug}/homes/${id}/media/${i}` }));
    const { accountId, ...rest } = c;
    return forStaff(ctx, { customer: { ...rest, facts, media }, requests, ai, stageLabels: STAGES, viewOnly: isOps(ctx.account) });
  });
}

// Ảnh khách gửi kèm hồ sơ (mặt bằng, ảnh tham khảo, ảnh 3D) — chỉ đối tác sở hữu khách này xem được.
export async function customerMedia(ctx, slug, id, i) {
  const p = await needMember(ctx, slug);
  if (!isUuid(id) || !/^\d{1,2}$/.test(String(i))) fail(404, 'not_found');
  const r = await one(`select h.flows->'profile'->'media'->($3::int)->>'src' as src from homes h join accounts a on a.id = h.account_id
    where h.id = $2 and h.deleted_at is null and ${OWNED}`, [p.slug, id, Number(i)]);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(r?.src || '');
  if (!m) fail(404, 'not_found');
  return { raw: Buffer.from(m[2], 'base64'), type: m[1], cache: 'private, max-age=3600' };
}

export async function setLead(ctx, slug, id, body = {}) {
  if (isOps(ctx.account)) fail(403, 'view_only', 'Đội vận hành Flexfit chỉ xem, lead thuộc đối tác.');
  const p = await needMember(ctx, slug);
  if (!isUuid(id)) fail(404, 'not_found');
  const stage = STAGE_KEYS.includes(body.stage) ? body.stage : null, note = body.note === undefined ? undefined : str(body.note, 2000);
  if (!stage && note === undefined) fail(400, 'nothing');
  await tx(async (t) => {
    const own = await t.one(`select h.id from homes h join accounts a on a.id = h.account_id where h.id = $2 and h.deleted_at is null and ${OWNED}`, [p.slug, id]);
    if (!own) fail(404, 'not_found');
    await t.q(`insert into partner_leads (partner_slug, home_id, stage, note, updated_by) values ($1, $2, coalesce($3, 'moi'), $4, $5)
      on conflict (partner_slug, home_id) do update set stage = coalesce($3, partner_leads.stage),
        note = case when $6 then $4 else partner_leads.note end, updated_by = $5, updated_at = now()`,
    [p.slug, id, stage, note ?? null, ctx.account.id, note !== undefined]);
    await audit(t, ctx, 'partner_lead_update', id, { partner: p.slug, stage });
  });
  return { ok: true };
}

// Xuất danh sách khách ra CSV (Excel mở được, có BOM để hiện đúng tiếng Việt).
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; };
export async function exportCsv(ctx, slug, qy = {}) {
  if (isOps(ctx.account)) fail(403, 'admin_only', 'Chỉ admin Flexfit xuất được danh sách khách.');
  const p = await needMember(ctx, slug);
  await Promise.all([ensureUsage(), ensurePwCols()]);
  const rowLimit = 5000;
  const byteLimit = 4 * 1024 * 1024;
  const tooLarge = () => fail(413, 'export_too_large', 'Danh sách quá lớn để tải trong một file. Hãy lọc theo nhóm khách hoặc từ khóa rồi tải lại.');
  const rows = await customers(p.slug, qy, rowLimit + 1);
  if (rows.length > rowLimit) tooLarge();
  const label = Object.fromEntries(STAGES);
  const head = ['Khách', 'SĐT', 'Email', 'Mã giới thiệu', 'Xác thực', 'Ngôi nhà', 'Loại nhà', 'Khu vực', 'Diện tích', 'Phong cách', 'Ngân sách', 'Thời gian', 'Giai đoạn', 'Ghi chú', 'Số yêu cầu', 'Lượt AI', 'Ngày tạo'];
  const lines = ['\uFEFF' + head.join(',')];
  let bytes = Buffer.byteLength(lines[0]);
  for (const r of rows) {
    const line = [r.customerName, r.phone, r.email, r.referralCode, r.verified ? 'Đã xác thực' : 'Chưa xác thực', r.name, r.homeType, r.city, r.area, r.style, r.budget, r.timeline, label[r.stage], r.note, r.requests, r.aiCalls,
      new Date(r.createdAt).toISOString().slice(0, 10)].map(cell).join(',');
    bytes += Buffer.byteLength(line) + 2;
    if (bytes > byteLimit) tooLarge();
    lines.push(line);
  }
  await tx((t) => audit(t, ctx, 'partner_export', p.slug, { rows: rows.length }));
  return { raw: Buffer.from(lines.join('\r\n'), 'utf8'), type: 'text/csv; charset=utf-8', cache: 'no-store',
    filename: `khach-${p.slug}-${new Date().toISOString().slice(0, 10)}.csv` };
}

// ---------- Báo cáo theo nguồn cho admin JEGA (F2): bản chung 'jega' và từng đối tác, N ngày ----------
export async function report(ctx, qy = {}) {
  if (!isStaff(ctx.account)) fail(403, 'staff_only', 'Chỉ dành cho đội Flexfit.');
  await PT.ensure(); await ensureUsage();
  const days = Math.min(365, Math.max(1, int(qy.days) || 30)), a = [days], w = (col) => `${col} > now() - make_interval(days => $1)`;
  const [vis, acc, homes, reqs, ai, names] = await Promise.all([
    q(`select case when props->>'src' like 'p:%' then substr(props->>'src', 3) else 'jega' end as src, count(distinct coalesce(props->>'v', id::text))::int as n
      from events where name = 'f_open' and ${w('at')} group by 1`, a),
    q(`select coalesce(first_source, 'jega') as src, count(*)::int as n, count(*) filter (where phone_verified_at is not null or email is not null)::int as contacts
      from accounts where ${w('created_at')} group by 1`, a),
    q(`select coalesce(source, 'jega') as src, count(*)::int as n from homes where deleted_at is null and ${w('created_at')} group by 1`, a),
    q(`select coalesce(partner, 'jega') as src, count(*)::int as n from requests where ${w('created_at')} group by 1`, a),
    q(`select coalesce(partner, 'jega') as src, count(*)::int as calls, coalesce(sum(cost_usd), 0)::float as usd from ai_usage where ${w('at')} group by 1`, a),
    q('select slug, config->>\'name\' as name from partners order by created_at'),
  ]);
  const by = (rows) => Object.fromEntries(rows.map((r) => [r.src, r]));
  const V = by(vis), A = by(acc), H = by(homes), R = by(reqs), I = by(ai), k = markup() * usdVnd();
  const rows = [{ src: 'jega', name: 'JEGA Living (bản chung)' }, ...names.map((n) => ({ src: n.slug, name: n.name }))].map(({ src, name }) => ({
    src, name, visitors: V[src]?.n || 0, accounts: A[src]?.n || 0, contacts: A[src]?.contacts || 0, homes: H[src]?.n || 0, requests: R[src]?.n || 0,
    aiCalls: I[src]?.calls || 0, aiUsd: I[src]?.usd || 0, aiVnd: src === 'jega' ? null : Math.round((I[src]?.usd || 0) * k),
  }));
  // Ops không thấy chi phí AI và hệ số nhân (E1).
  if (!isAdmin(ctx.account)) return { days, rows: rows.map(({ aiUsd, aiVnd, ...r }) => r), ops: true };
  return { days, markup: markup(), usdVnd: usdVnd(), rows };
}

// ---------- Email cho người quản trị của đối tác ----------
const membersOf = async (slug) => (await q('select a.email from partner_members m join accounts a on a.id = m.account_id where m.partner_slug = $1 and a.email is not null and a.disabled_at is null', [slug])).map((r) => r.email);

// Khách vừa gửi yêu cầu ở trang đối tác → báo ngay người quản trị của đối tác (không kèm SĐT trong email — mở cổng để xem).
export async function notifyPartner(P, v, { sendMail, siteUrl }) {
  if (!P?.slug || !v?.request) return;
  const to = await membersOf(P.slug);
  const KIND = { consult: 'nhờ tư vấn', quote: 'xin báo giá', lead: 'tìm đơn vị làm nhà' };
  const url = `${siteUrl()}/${P.slug}/admin`;
  for (const em of to) await sendMail({ to: em, subject: `[${P.name}] Khách mới ${KIND[v.request.kind] || ''}${v.request.code ? ' · ' + v.request.code : ''}`,
    text: [`Có khách vừa ${KIND[v.request.kind] || 'gửi yêu cầu'} từ trang ${P.name} trên Flexfit.`, 'Xem hồ sơ nhà, tên và số điện thoại của khách tại:', url, '', 'Khách mong được liên hệ trong 24 giờ.'].join('\n') })
    .catch((e) => console.error('partner mail:', e.message));
}

// Tóm tắt hằng ngày (cron 8:00): số khách mới để lại liên hệ trong 24 giờ qua ở từng trang đối tác. Không có khách mới → không gửi.
export async function digest({ sendMail, siteUrl }) {
  await PT.ensure();
  const rows = await q(`select p.slug, p.config->>'name' as name,
      (select count(*)::int from homes h join accounts a on a.id = h.account_id where h.deleted_at is null and (h.source = p.slug or a.first_source = p.slug)
        and h.created_at > now() - interval '1 day' and (a.phone_verified_at is not null or a.email is not null
          or exists (select 1 from requests r where r.home_id = h.id and r.contact is not null))) as n
    from partners p where coalesce((p.config->>'active')::boolean, true)`);
  let sent = 0;
  for (const r of rows.filter((x) => x.n > 0)) {
    for (const em of await membersOf(r.slug)) {
      await sendMail({ to: em, subject: `[${r.name}] ${r.n} khách mới trong 24 giờ qua`,
        text: [`Trang ${r.name} trên Flexfit có ${r.n} khách mới để lại liên hệ trong 24 giờ qua.`, 'Xem danh sách:', `${siteUrl()}/${r.slug}/admin`].join('\n') })
        .then(() => sent++).catch((e) => console.error('partner digest:', e.message));
    }
  }
  return { partners: rows.length, sent };
}
