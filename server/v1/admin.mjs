// API quản trị JEGA (vai trò 'admin'). Mọi thao tác nhạy cảm ghi audit_log (xem SĐT, sửa hồ sơ, cấp credit, đổi vai trò…).
import { q, one, tx } from '../db.mjs';
import { lastReport as lastKeyReport } from '../key-health.mjs';
import { fail, str, list, int, json, isUuid, sha, token, email as cleanEmail, phone as cleanPhone, audit, managerAccount } from './util.mjs';
import { addRecipient, event, refillJega, ledger, balance, sweepSla, setStage, VISIBLE_SQL } from './core.mjs';
import { requestView, requestViews } from './customer.mjs';
import { sendMail, mailSiteUrl } from '../mail.mjs';
import { businessHoursBetween } from '../sla.mjs';
import { ensure as ensureUsage, visitorOf } from '../usage.mjs';
import { adminList, settle, orderView } from './topup.mjs';
import { isAdmin, isOps, needStaff, forStaff } from './staff.mjs';

// Lọc theo nguồn (F3): '' = tất cả · 'jega' = bản chung (null hoặc 'jega') · <slug> = khách của đối tác đó. bare: không có chữ "and" đầu.
export function srcFilter(src, col, n, bare = false) {
  const v = String(src || '').toLowerCase(), pre = bare ? '' : 'and ';
  if (!v) return { sql: '' };
  if (v === 'jega') return { sql: `${pre}(${col} is null or ${col} = 'jega')` };
  return /^[a-z0-9-]{1,30}$/.test(v) ? { sql: `${pre}${col} = $${n}`, arg: v } : { sql: '' };
}
export const needAdmin = (ctx) => { if (!ctx.account?.roles?.includes('admin')) fail(403, 'admin_only', 'Chỉ dành cho quản trị Flexfit.'); return ctx.account; };
const CONTACT = ['chua_lien_he', 'da_lien_he', 'dong_y', 'tu_choi', 'sai_so'];
const page = (qy) => ({ limit: Math.min(100, Math.max(1, int(qy.limit) || 50)), offset: Math.max(0, int(qy.offset) || 0) });
const like = (v) => '%' + String(v).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const VSTAT = ['none', 'pending', 'approved', 'rejected'];

export async function overview(ctx) {
  needStaff(ctx);
  await sweepSla();
  const k = await one(`select
    (select count(*)::int from pros p where ${VISIBLE_SQL}) as pros_published,   -- khách đang thấy
    (select count(*)::int from pros p where exists (select 1 from pro_members m where m.pro_id = p.id)) as pros_claimed,
    (select count(*)::int from pro_private where contact_status = 'chua_lien_he') as pros_not_contacted,
    (select count(*)::int from pros where not verified and verify_status = 'pending') as verify_pending,
    (select count(*)::int from accounts where (email is not null or phone_verified_at is not null) and disabled_at is null) as accounts,
    (select count(*)::int from homes where deleted_at is null) as homes,
    (select count(*)::int from requests where created_at > now() - interval '30 days') as requests_30d,
    (select count(*)::int from request_recipients where status = 'pending') as pending,
    (select count(*)::int from request_recipients where status = 'pending' and sla_owner = 'jega') as pending_ops,
    (select count(*)::int from request_recipients where status = 'expired' and updated_at > now() - interval '30 days') as expired_30d,
    (select count(*)::int from request_recipients where responded_at is not null and responded_at <= deadline_at and notified_at > now() - interval '30 days') as on_time_30d,
    (select count(*)::int from request_recipients where notified_at > now() - interval '30 days' and status <> 'withdrawn') as assigned_30d`);
  const due = await q(`select rr.request_id as "requestId", r.code, r.kind, rr.pro_id as "proId", p.name, rr.deadline_at as "deadlineAt", rr.sla_owner as "slaOwner"
     from request_recipients rr join requests r on r.id = rr.request_id join pros p on p.id = rr.pro_id
     where rr.status = 'pending' order by rr.deadline_at asc limit 20`);
  const verify = await q(`select p.id, p.name, p.province, p.verify_requested_at as "requestedAt",
      (select count(*)::int from pro_docs d where d.pro_id = p.id) as docs
     from pros p where not p.verified and p.verify_status = 'pending' order by p.verify_requested_at asc nulls last limit 20`);
  const keys = await lastKeyReport();
  const hl = (d) => ({ ...d, hoursLeft: Math.round(businessHoursBetween(new Date(), d.deadlineAt) * 10) / 10 });
  return { kpi: k, keys: isAdmin(ctx.account) ? keys : null, verify, due: due.map(hl), todo: await todayList(hl) };
}

// "Việc hôm nay" (F2-B): mỗi mục 1 truy vấn riêng, bảng chưa tạo (combo, đối tác) thì bỏ qua mục đó.
async function todayList(hl) {
  const safe = (p, d) => p.catch(() => d);
  const [calls, unassigned, reports, nccWait, combos, partnerWait] = await Promise.all([
    safe(q(`select rr.request_id as "requestId", r.code, r.kind, rr.deadline_at as "deadlineAt" from request_recipients rr join requests r on r.id = rr.request_id
      where rr.status = 'pending' and rr.sla_owner = 'jega' order by rr.deadline_at asc limit 10`), []),
    safe(one(`select count(*)::int as n from requests r where r.status = 'sent' and not exists (select 1 from request_recipients x where x.request_id = r.id and x.status in ('pending','responded'))`), { n: 0 }),
    safe(one("select count(*)::int as n from lead_unlocks where report_status = 'pending'"), { n: 0 }),
    safe(q(`select p.id, p.name, count(*)::int as n from pros p join request_recipients rr on rr.pro_id = p.id and rr.status = 'pending'
      where 'supplier' = any(p.types) and not exists (select 1 from pro_members m where m.pro_id = p.id) group by 1, 2 order by n desc limit 10`), []),
    safe(one("select (select count(*) from combo_sets where status = 'pending') + (select count(*) from combo_bundles where status = 'pending') as n"), { n: 0 }),
    safe(q(`select r.partner as slug, count(distinct r.home_id)::int as n from requests r
      where r.partner is not null and r.home_id is not null and r.created_at < now() - interval '24 hours' and r.created_at > now() - interval '30 days'
        and not exists (select 1 from partner_leads l where l.partner_slug = r.partner and l.home_id = r.home_id and l.stage <> 'moi')
      group by 1 order by n desc`), []),
  ]);
  return { calls: calls.map(hl), unassigned: unassigned?.n || 0, reports: reports?.n || 0, nccWait, combos: Number(combos?.n) || 0, partnerWait };
}

// ---------- Đối tác (KTS / nhà thầu; NCC ở server/v1/supplier.mjs) ----------
// Có thi công / cải tạo: cùng luật canBuild (public/js/lead-access.js) và core.mjs partnersOf('build').
const BUILD_SQL = "((not (p.types && array['supplier','brand']::text[]) or p.types && array['architect','contractor']::text[]) and ('contractor' = any(p.types) or p.roles && array['Nhà thầu','Thợ','Sửa chữa']::text[] or p.fields && array['Xây dựng - Thi công','Bảo trì - Sửa chữa','Thi công trọn gói','Cải tạo']::text[]))";
const GROUP_SQL = "(p.types && array['architect','contractor']::text[] or not ('supplier' = any(p.types) or 'brand' = any(p.types)))";
export async function listPros(ctx, qy) {
  needStaff(ctx);
  const registeredDay = "(case when p.source = 'pro' then p.created_at else (select min(m.created_at) from pro_members m where m.pro_id = p.id and m.role = 'owner') end at time zone 'Asia/Ho_Chi_Minh')::date";
  const { limit, offset } = page(qy), args = [], w = ['true'];
  const add = (sql, v) => { args.push(v); w.push(sql.replace('?', '$' + args.length)); };
  if (str(qy.q)) { args.push(like(str(qy.q))); const k = '$' + args.length; w.push(`(p.name ilike ${k} or p.id ilike ${k} or exists (select 1 from unnest(x.emails) e where e ilike ${k}) or x.phone ilike ${k})`); }
  if (qy.verify === 'approved') w.push('p.verified');
  else if (VSTAT.includes(qy.verify)) add('(not p.verified and p.verify_status = ?)', qy.verify);
  if (['directory', 'pro'].includes(qy.source)) add('p.source = ?', qy.source);
  if (CONTACT.includes(qy.contact)) add('x.contact_status = ?', qy.contact);
  for (const [key, op] of [['registeredFrom', '>='], ['registeredTo', '<=']]) {
    const day = qy[key];
    if (!day) continue;
    const parsed = new Date(day + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== day || day.startsWith('0000')) fail(400, 'invalid_date');
    add(`${registeredDay} ${op} ?::date`, day);
  }
  if (str(qy.province)) add('p.province = ?', str(qy.province));
  if (qy.claimed === '1') w.push('exists (select 1 from pro_members m where m.pro_id = p.id)');
  if (qy.claimed === '0') w.push('not exists (select 1 from pro_members m where m.pro_id = p.id)');
  if (qy.published === '0') w.push('not p.published');
  if (qy.visible === '1') w.push(VISIBLE_SQL);
  if (qy.visible === '0') w.push(`not (${VISIBLE_SQL})`);
  if (qy.phone === '1') w.push('x.phone is not null');
  // Tab KTS / Nhà thầu: bỏ hồ sơ CHỈ là NCC (NCC có tab riêng). Hồ sơ vừa thi công vừa bán hàng vẫn hiện.
  if (qy.group !== 'all') w.push(GROUP_SQL);
  if (qy.ptype === 'architect') w.push("'architect' = any(p.types) and not (" + BUILD_SQL + ')');
  else if (qy.ptype === 'build') w.push(BUILD_SQL);
  else if (qy.ptype === 'both') w.push("'architect' = any(p.types) and (" + BUILD_SQL + ')');
  else if (qy.ptype === 'none') w.push('cardinality(p.types) = 0');
  if (str(qy.field)) add('? = any(p.fields)', str(qy.field, 120));
  if (str(qy.role)) add('? = any(p.roles)', str(qy.role, 120));
  const where = w.join(' and ');
  const rows = await q(`select p.id, p.name, p.source, p.province, p.types, p.fields, p.roles, (${BUILD_SQL}) as build, p.published, p.verified, p.sla_misses as "slaMisses", p.responses, p.projects_done as "projectsDone",
      to_char(${registeredDay}, 'YYYY-MM-DD') as "registeredDay", p.hidden_reason as "hiddenReason", x.contact_status as "contactStatus", x.consent, (x.phone is not null) as "hasPhone", cardinality(coalesce(x.emails,'{}')) > 0 as "hasEmail",
      exists (select 1 from pro_members m where m.pro_id = p.id) as claimed, case when p.verified then 'approved' else p.verify_status end as "verifyStatus",
      (${VISIBLE_SQL}) as visible
    from pros p left join pro_private x on x.pro_id = p.id where ${where} order by p.updated_at desc nulls last, p.name limit ${limit} offset ${offset}`, args);
  const total = await one(`select count(*)::int as n from pros p left join pro_private x on x.pro_id = p.id where ${where}`, args);
  // Danh sách ngành nghề / vai trò cho bộ lọc (chỉ trong nhóm KTS + nhà thầu).
  const facets = await one(`select
      (select coalesce(json_agg(json_build_array(v, n) order by n desc), '[]') from (select f as v, count(*)::int as n from pros p, unnest(p.fields) f where ${GROUP_SQL} group by f) a) as fields,
      (select coalesce(json_agg(json_build_array(v, n) order by n desc), '[]') from (select r as v, count(*)::int as n from pros p, unnest(p.roles) r where ${GROUP_SQL} group by r) b) as roles`);
  return { pros: rows, total: total.n, limit, offset, facets };
}

// Chi tiết đầy đủ, gồm liên hệ nội bộ → ghi nhật ký "xem SĐT".
export async function getPro(ctx, id) {
  needStaff(ctx);
  return tx(async (t) => {
    const p = await t.one('select * from pros where id = $1', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    const priv = await t.one('select phone, phone_e164, phone_kind, phones_all, emails, address, website, facebook, origin_url, scraped_at, contact_status, consent, consent_at, note, tax_code, pro_note, terms_version, terms_at from pro_private where pro_id = $1', [p.id]);
    const docs = await t.q('select id, kind, name, mime, bytes, status, note, created_at as at, reviewed_at as "reviewedAt" from pro_docs where pro_id = $1 order by created_at desc', [p.id]);
    const members = await t.q('select a.id, a.email, a.name, m.role, m.created_at from pro_members m join accounts a on a.id = m.account_id where m.pro_id = $1', [p.id]);
    const projects = await t.q('select id, title, year, area_m2, cover from pro_projects where pro_id = $1 order by sort limit 12', [p.id]);
    const recent = await t.q(`select r.code, r.kind, rr.status, rr.notified_at, rr.deadline_at, rr.responded_at, rr.sla_owner from request_recipients rr join requests r on r.id = rr.request_id
       where rr.pro_id = $1 order by rr.notified_at desc limit 20`, [p.id]);
    const invites = await t.q('select email, created_at, expires_at, used_at from pro_claims where pro_id = $1 order by created_at desc limit 5', [p.id]);
    // Người đăng nhập bằng email khác danh bạ, tự tìm thấy hồ sơ và xin nhận (pro.requestClaim).
    const claimRequests = await t.q("select a.email, l.detail->>'phone' as phone, l.detail->>'note' as note, l.at from audit_log l join accounts a on a.id = l.actor where l.action = 'claim_request' and l.target = $1 order by l.id desc limit 5", [p.id]);
    await audit(t, ctx, 'view_contact', p.id);
    return { pro: p, private: priv, members, projects, recent, invites, claimRequests, docs, credits: await balance(t, p.id) };
  });
}

export async function patchPro(ctx, id, body) {
  needStaff(ctx);
  return tx(async (t) => {
    const p = await t.one('select id from pros where id = $1', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    const ch = {};
    const why = str(body.reason, 200) || str(body.hiddenReason, 120);
    if (typeof body.published === 'boolean' && isOps(ctx.account) && !why) fail(400, 'reason_required', 'Ghi lý do ẩn/hiện hồ sơ.');
    if (why) ch.reason = why;
    if (typeof body.published === 'boolean') { await t.q('update pros set published = $2, hidden_reason = $3 where id = $1', [p.id, body.published, body.published ? null : str(body.hiddenReason, 120) || 'admin']); ch.published = body.published; }
    if (typeof body.verified === 'boolean') { await t.q('update pros set verified = $2, verified_at = case when $2 then now() else null end where id = $1', [p.id, body.verified]); ch.verified = body.verified; }
    const pv = {};
    if (body.contactStatus !== undefined) { if (!CONTACT.includes(body.contactStatus)) fail(400, 'invalid_status'); pv.contact_status = body.contactStatus; }
    if (typeof body.consent === 'boolean') pv.consent = body.consent;
    if (body.note !== undefined) pv.note = str(body.note, 2000);
    if (Object.keys(pv).length) {
      await t.q('insert into pro_private (pro_id) values ($1) on conflict do nothing', [p.id]);
      await t.q(`update pro_private set contact_status = coalesce($2, contact_status), consent = coalesce($3, consent),
          consent_at = case when $3 is not null then now() else consent_at end, note = case when $4::boolean then $5 else note end where pro_id = $1`,
        [p.id, pv.contact_status ?? null, pv.consent ?? null, 'note' in pv, pv.note ?? null]);
      Object.assign(ch, pv);
    }
    await audit(t, ctx, 'pro_patch', p.id, ch);
    return { ok: true, changed: ch };
  });
}

export async function editPro(ctx, id, body = {}) {
  needAdmin(ctx);
  return tx(async (t) => {
    const p = await t.one('select id from pros where id = $1 for update', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    const fields = [];
    if (body.profile) {
      const { name: rawName, province, areas, bio: rawBio } = body.profile;
      const name = str(rawName, 160), bio = str(rawBio, 4000);
      if (!name) fail(400, 'name_required', 'Nhập tên đối tác.');
      await t.q("update pros set name = $2, province = $3, areas = $4::text[], bio = $5, updated_at = now(), profile = case when profile ? 'intro' then profile || jsonb_build_object('intro', $5::text) else profile end where id = $1",
        [p.id, name, str(province, 80), list(areas, 63, 80), bio]);
      fields.push('profile');
    }
    if (body.contact) {
      const { phones, emails, address, website, facebook } = body.contact;
      const values = {};
      if (phones !== undefined) {
        const numbers = list(phones, 20, 50).map((v) => /^[+\d ().-]+$/.test(v) ? cleanPhone(v) : null);
        if (numbers.includes(null)) fail(400, 'invalid_phone', 'Kiểm tra lại số điện thoại liên hệ.');
        const national = [...new Set(numbers.map((v) => v.replace(/^\+?84/, '0')))];
        const primary = national[0] || null;
        Object.assign(values, { phone: primary, phones_all: national, phone_e164: primary && '+84' + primary.slice(1),
          phone_kind: primary && (/^0[35789]\d{8}$/.test(primary) ? 'mobile' : 'landline') });
      }
      if (emails !== undefined) {
        const contacts = list(emails, 20, 255).map(cleanEmail);
        if (contacts.includes(null)) fail(400, 'invalid_email', 'Kiểm tra lại email liên hệ.');
        values.emails = [...new Set(contacts)];
      }
      if (address !== undefined) values.address = str(address, 500);
      for (const [key, v] of Object.entries({ website, facebook })) {
        if (v === undefined) continue;
        const raw = str(v, 500);
        let url = null; try { url = raw ? new URL(raw) : null; } catch {}
        if (raw && (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password)) fail(400, 'invalid_url', 'Website và Facebook cần bắt đầu bằng https:// hoặc http://.');
        values[key] = url?.href || null;
      }
      const columns = Object.keys(values);
      if (columns.length) {
        const params = columns.map((_, i) => '$' + (i + 2));
        const updates = columns.map((col) => col + ' = excluded.' + col);
        await t.q('insert into pro_private (pro_id, ' + columns.join(', ') + ') values ($1, ' + params.join(', ') +
          ') on conflict (pro_id) do update set ' + updates.join(', '), [p.id, ...Object.values(values)]);
        fields.push(...columns);
      }
    }
    if (!fields.length) fail(400, 'nothing');
    await audit(t, ctx, 'pro_edit', p.id, { fields });
    return { ok: true };
  });
}

export async function replaceProManager(ctx, id, fromId, body) {
  needAdmin(ctx);
  const em = cleanEmail(body?.email);
  if (!em) fail(400, 'invalid_email', 'Email chưa đúng.');
  if (!isUuid(fromId)) fail(404, 'not_found');
  return tx(async (t) => {
    const next = await managerAccount(t, em);
    const p = await t.one('select id from pros where id = $1 for update', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    const current = await t.one('select role from pro_members where pro_id = $1 and account_id = $2', [p.id, fromId]);
    if (!current) fail(409, 'manager_changed', 'Tài khoản quản lý đã thay đổi. Tải lại trang rồi thử lại.');
    if (next.id === fromId.toLowerCase()) return { ok: true };
    const memberships = await t.q('select pro_id from pro_members where account_id = $1', [next.id]);
    if (memberships.some((m) => m.pro_id !== p.id)) fail(409, 'has_profile', 'Tài khoản này đang quản lý một hồ sơ Pro hoặc NCC khác.');
    await t.q("insert into pro_members (pro_id, account_id, role) values ($1,$2,$3) on conflict (pro_id, account_id) do update set role = case when pro_members.role = 'owner' then pro_members.role else excluded.role end",
      [p.id, next.id, current.role]);
    await t.q("update accounts set roles = array_append(roles, 'pro') where id = $1 and not ('pro' = any(roles))", [next.id]);
    await t.q('delete from pro_members where pro_id = $1 and account_id = $2', [p.id, fromId]);
    await audit(t, ctx, 'pro_manager_replace', p.id, { from: fromId, to: next.id, role: current.role });
    return { ok: true };
  });
}

export async function grantCredits(ctx, id, body) {
  needAdmin(ctx);
  const amount = int(body?.amount);
  if (!amount || Math.abs(amount) > 10000) fail(400, 'invalid_amount');
  return tx(async (t) => {
    const p = await t.one('select id from pros where id = $1', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    // kind 'transfer': khách chuyển khoản thẳng (không qua QR) — ghi số tiền đã nhận vào ghi chú sổ.
    const transfer = body.kind === 'transfer' && amount > 0, vndIn = transfer ? int(body.vnd) : null;
    const note = [transfer && vndIn ? `CK ${vndIn.toLocaleString('vi-VN')}đ` : null, str(body.note, 120)].filter(Boolean).join(' · ') || null;
    const l = await ledger(t, p.id, amount, transfer ? 'admin_transfer' : amount > 0 ? 'admin_grant' : 'admin_debit', { ref: note, idem: str(body.idem, 80) });
    await audit(t, ctx, 'credit_adjust', p.id, { amount, kind: transfer ? 'transfer' : 'adjust', vnd: vndIn, note: str(body.note, 120) });
    return { balance: l.balance };
  });
}

// Báo lead sai đang chờ duyệt (JL-31). Duyệt = hoàn đúng số credit đã trừ khi mở (idem chống hoàn 2 lần).
export async function leadReports(ctx) {
  needStaff(ctx);
  const rows = await q(`select u.request_id, u.pro_id, p.name pro_name, u.report_reason, u.report_note, u.reported_at, u.report_status, u.at unlocked_at, l.delta
    from lead_unlocks u join pros p on p.id = u.pro_id left join credit_ledger l on l.id = u.ledger_id
    where u.reported_at is not null order by (u.report_status = 'pending') desc, u.reported_at desc limit 200`);
  return { reports: rows.map((r) => ({ requestId: r.request_id, proId: r.pro_id, proName: r.pro_name, reason: r.report_reason, note: r.report_note, reportedAt: r.reported_at, status: r.report_status, unlockedAt: r.unlocked_at, cost: r.delta ? -r.delta : 0 })) };
}
export async function resolveReport(ctx, requestId, proId, body = {}) {
  needStaff(ctx);
  if (!isUuid(requestId)) fail(404, 'not_found');
  const ok = body.approve === true;
  return tx(async (t) => {
    const u = await t.one(`select u.*, l.delta from lead_unlocks u left join credit_ledger l on l.id = u.ledger_id where u.request_id = $1 and u.pro_id = $2`, [requestId, str(proId, 80)]);
    if (!u || u.report_status !== 'pending') fail(409, 'not_pending', 'Báo cáo này đã xử lý hoặc không tồn tại.');
    let bal = null;
    if (ok && u.delta < 0) bal = (await ledger(t, u.pro_id, -u.delta, 'lead_refund', { ref: requestId, idem: `refund:${u.pro_id}:${requestId}` })).balance;
    await t.q(`update lead_unlocks set report_status = $3, report_reviewed_at = now(), report_reviewed_by = $4 where request_id = $1 and pro_id = $2`, [requestId, u.pro_id, ok ? 'refunded' : 'rejected', ctx.account.id]);
    await audit(t, ctx, ok ? 'lead_refund' : 'lead_report_reject', u.pro_id, { requestId, credits: ok ? -u.delta : 0, note: str(body.note, 120) });
    return { status: ok ? 'refunded' : 'rejected', balance: bal };
  });
}

// Trang Credit của quản trị: số dư từng đối tác, đơn nạp QR, thống kê 30 ngày.
export async function credits(ctx, qy) {
  needStaff(ctx);
  const d = await adminList(qy);
  if (isAdmin(ctx.account)) return d;
  // Ops: số dư + lịch sử từng Pro, không thấy doanh thu tổng (C5).
  const { stats, ...rest } = d;
  return { ...rest, pros: rest.pros.map(({ paid_vnd, ...p }) => p), stats: { pending: stats.pending }, ops: true };
}
export async function checkOrder(ctx, code) {
  needStaff(ctx);
  const o = await settle(int(code), 'admin');
  if (!o) fail(404, 'not_found');
  return { order: orderView(o) };
}

// Duyệt xác minh hồ sơ đối tác: approve → hiện cho khách + nhận khách; reject → ghi lý do, đối tác bổ sung rồi gửi lại.
export async function verifyPro(ctx, id, body) {
  needStaff(ctx);
  const approve = body?.approve === true, note = str(body?.note, 500);
  if (!approve && !note) fail(400, 'note_required', 'Ghi lý do để đối tác biết cần bổ sung gì.');
  const out = await tx(async (t) => {
    const p = await t.one('select id, name from pros where id = $1', [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    await t.q(`update pros set verified = $2, verified_at = case when $2 then now() else null end, verify_status = $3, verify_note = $4,
        published = case when $2 then true else published end, hidden_reason = case when $2 then null else hidden_reason end where id = $1`,
      [p.id, approve, approve ? 'approved' : 'rejected', approve ? null : note]);
    await t.q("update pro_docs set status = $2, reviewed_at = now(), reviewed_by = $3 where pro_id = $1 and status = 'pending'", [p.id, approve ? 'approved' : 'rejected', ctx.account.id]);
    await audit(t, ctx, approve ? 'pro_verify' : 'pro_verify_reject', p.id, { note });
    const to = await t.q('select a.email from pro_members m join accounts a on a.id = m.account_id where m.pro_id = $1 and a.email is not null', [p.id]);
    return { p, to: to.map((x) => x.email) };
  });
  const text = approve
    ? `Chào bạn,\n\nFlexfit đã xác minh hồ sơ "${out.p.name}". Từ giờ khách hàng thấy hồ sơ của bạn trong danh bạ và Flexfit bắt đầu giới thiệu khách phù hợp.\n\nXem hồ sơ: ${mailSiteUrl()}/#/pro\n\nFlexfit`
    : `Chào bạn,\n\nFlexfit chưa xác minh được hồ sơ "${out.p.name}". Cần bổ sung:\n${note}\n\nBạn tải thêm tài liệu ở ${mailSiteUrl()}/#/pro — hồ sơ tự quay lại hàng chờ duyệt.\n\nFlexfit`;
  for (const em of out.to) await sendMail({ to: em, subject: approve ? 'Hồ sơ Flexfit Pro đã được xác minh' : 'Flexfit cần bạn bổ sung hồ sơ', text }).catch((e) => console.error('verify mail', e.message));
  return { ok: true, approved: approve };
}
export async function serveDoc(ctx, id) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const d = await t.one('select pro_id, mime, data from pro_docs where id = $1', [id]);
    if (!d) fail(404, 'not_found');
    await audit(t, ctx, 'view_doc', d.pro_id, { doc: id });
    return { raw: Buffer.from(d.data, 'base64'), type: d.mime };
  });
}

// Gửi lời mời nhận hồ sơ tới email KTS cung cấp (thường lấy qua điện thoại). Link hết hạn sau 14 ngày.
export async function invite(ctx, id, body) {
  needStaff(ctx);
  const em = cleanEmail(body?.email);
  if (!em) fail(400, 'invalid_email', 'Email chưa đúng.');
  const tok = token(24);
  const p = await tx(async (t) => {
    const p = await t.one("select id, name, ('supplier' = any(types)) as ncc, (profile->>'count')::int as n, (select count(*)::int from request_recipients r where r.pro_id = pros.id and r.status = 'pending') as waiting from pros where id = $1 and source = 'directory'", [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    if (await t.one('select 1 as ok from pro_members where pro_id = $1', [p.id])) fail(409, 'already_claimed', 'Hồ sơ đã có người nhận.');
    await t.q("insert into pro_claims (pro_id, email, token_hash, created_by, expires_at) values ($1,$2,$3,$4, now() + interval '14 days')", [p.id, em, sha(tok), ctx.account.id]);
    await t.q("update pro_private set contact_status = case when contact_status = 'chua_lien_he' then 'da_lien_he' else contact_status end where pro_id = $1", [p.id]);
    await audit(t, ctx, 'claim_invite', p.id, { email: em });
    return p;
  });
  const link = `${mailSiteUrl()}/#/claim/${tok}`;
  try {
    await sendMail({ to: em, subject: p.ncc ? `Kích hoạt tài khoản nhà cung cấp "${p.name}" trên Flexfit` : `Nhận hồ sơ "${p.name}" trên Flexfit`,
      text: p.ncc ? `Chào ${p.name},\n\nFlexfit đang hiển thị ${Number(p.n || 0).toLocaleString('vi-VN')} mẫu sản phẩm của bạn cho chủ nhà đang làm nhà${p.waiting ? `, hiện có ${p.waiting} khách đang chờ báo giá` : ''}.\nBấm link dưới đây để kích hoạt tài khoản nhà cung cấp, xem yêu cầu và báo giá trực tiếp cho khách:\n\n${link}\n\nLink có hiệu lực 14 ngày.\n\nFlexfit` : `Chào bạn,\n\nFlexfit đang giới thiệu hồ sơ "${p.name}" tới chủ nhà có nhu cầu thiết kế, thi công.\nBạn bấm link dưới đây để nhận hồ sơ, cập nhật thông tin và chọn đồng ý hoặc không đồng ý để Flexfit liên hệ, gửi khách cho bạn:\n\n${link}\n\nLink có hiệu lực 14 ngày. Nếu bạn không đồng ý, hồ sơ sẽ được ẩn khỏi danh bạ.\n\nFlexfit` });
  } catch (e) { return { sent: false, link, reason: e.code || 'mail_failed' }; }   // admin vẫn copy link gửi qua Zalo được
  return { sent: true, link };
}

// ---------- Tài khoản & nhu cầu khách ----------
export async function listAccounts(ctx, qy) {
  needStaff(ctx);
  const { limit, offset } = page(qy);
  const s = str(qy.q);
  const sf = srcFilter(qy.src, 'a.first_source', s ? 2 : 1), args = s ? [like(s)] : [];
  if (sf.arg) args.push(sf.arg);
  const rows = await q(`select a.id, a.email, a.name, a.phone, a.roles, a.created_at as "createdAt", a.last_login_at as "lastLoginAt", a.disabled_at as "disabledAt", a.first_source as src,
      (select count(*)::int from homes h where h.account_id = a.id and h.deleted_at is null) as homes,
      (select count(*)::int from requests r where r.account_id = a.id) as requests,
      (select array_agg(m.pro_id) from pro_members m where m.account_id = a.id) as pros
    from accounts a where (a.email is not null or a.phone_verified_at is not null) ${s ? 'and (a.email ilike $1 or a.name ilike $1 or a.phone ilike $1 or a.id::text ilike $1)' : ''} ${sf.sql}
    order by a.created_at desc limit ${limit} offset ${offset}`, args);
  return forStaff(ctx, { accounts: rows, limit, offset });
}

export async function createAccount(ctx, body) {
  needAdmin(ctx);
  const email = cleanEmail(body?.email);
  const name = str(body?.name, 100);
  const role = body?.role;
  if (!email || !name) fail(400, 'invalid_account', 'Nhập họ tên và email hợp lệ.');
  if (!['customer', 'pro', 'ops'].includes(role)) fail(400, 'invalid_role', 'Chọn vai trò hợp lệ.');
  const roles = role === 'customer' ? ['customer'] : ['customer', role];
  return tx(async (t) => {
    const account = await t.one(`insert into accounts (email, name, roles) values ($1, $2, $3::text[])
      on conflict do nothing returning id, email, name, roles`, [email, name, roles]);
    if (!account) fail(409, 'email_exists', 'Email đã có tài khoản. Tìm email trong danh sách để sửa vai trò.');
    await audit(t, ctx, 'account_create', account.id, { roles });
    return { account };
  });
}

export async function patchAccount(ctx, id, body) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  if (isOps(ctx.account)) return opsLock(ctx, id, body);
  const hasRoles = body?.roles !== undefined;
  const roles = hasRoles ? list(body.roles, 5, 20).filter((r) => ['customer', 'pro', 'ops', 'admin'].includes(r)) : null;
  if (roles && !roles.includes('customer')) roles.unshift('customer');
  if (roles && id === ctx.account.id && !roles.includes('admin')) fail(400, 'self_demote', 'Không tự gỡ quyền admin của chính mình.');
  const hasName = body?.name !== undefined;
  const nextName = hasName ? (str(body.name, 100) || null) : null;
  const hasPhone = body?.phone !== undefined;
  let nextPhone = null;
  if (hasPhone) {
    const rawPhone = String(body.phone ?? '').trim();
    if (rawPhone) {
      const cleaned = cleanPhone(rawPhone);
      if (!cleaned) fail(400, 'invalid_phone', 'Số điện thoại chưa đúng.');
      nextPhone = cleaned.replace(/^\+?84/, '0');
    }
  }
  return tx(async (t) => {
    const cur = await t.one('select id, roles from accounts where id = $1', [id]);
    if (!cur) fail(404, 'not_found');
    if (hasPhone && nextPhone) {
      const taken = await t.one("select id from accounts where regexp_replace(phone, '^\\+?84', '0') = $1 and phone_verified_at is not null and id <> $2", [nextPhone, id]);
      if (taken) fail(409, 'phone_in_use', 'Số điện thoại này đã gắn với tài khoản khác.');
    }
    // disabled không gửi kèm → giữ nguyên trạng thái khóa (trước đây mọi lần lưu vai trò đều mở khóa tài khoản đang bị khóa).
    const lock = typeof body?.disabled === 'boolean' ? body.disabled : null;
    const nextRoles = roles || cur.roles;
    const a = await t.one(`update accounts set roles = $2::text[],
       disabled_at = case when $3::boolean is null then disabled_at when $3 then coalesce(disabled_at, now()) else null end,
       name = case when $4::boolean then $5 else name end,
       phone = case when $6::boolean then $7 else phone end,
       phone_verified_at = case when $6::boolean and $7 is null then null else phone_verified_at end
       where id = $1 returning id, email, name, phone, roles, disabled_at`,
      [id, nextRoles, lock, hasName, nextName, hasPhone, nextPhone]);
    if (hasRoles && cur.roles.includes('pro') && !nextRoles.includes('pro')) {
      await t.q('delete from pro_members where account_id = $1', [id]);
    }
    if (lock === true) await t.q('update sessions set revoked_at = now() where account_id = $1 and revoked_at is null', [id]);
    await audit(t, ctx, 'account_patch', id, {
      ...(hasRoles ? { roles: nextRoles } : {}),
      ...(lock === null ? {} : { disabled: lock }),
      ...(hasName ? { name: nextName } : {}),
      ...(hasPhone ? { phone: nextPhone } : {}),
    });
    return { account: a };
  });
}

// Ops chỉ khóa/mở tài khoản khách hoặc Pro, bắt buộc lý do; không đổi vai trò, không đụng admin/ops (B5).
async function opsLock(ctx, id, body) {
  if (typeof body?.disabled !== 'boolean') fail(400, 'nothing');
  const why = str(body?.reason, 200);
  if (!why) fail(400, 'reason_required', 'Ghi lý do khóa/mở tài khoản.');
  return tx(async (t) => {
    const cur = await t.one('select id, roles from accounts where id = $1', [id]);
    if (!cur) fail(404, 'not_found');
    if (cur.roles.includes('admin') || cur.roles.includes('ops')) fail(403, 'staff_target', 'Không khóa được tài khoản của đội Flexfit.');
    const a = await t.one('update accounts set disabled_at = case when $2 then coalesce(disabled_at, now()) else null end where id = $1 returning id, email, roles, disabled_at', [id, body.disabled]);
    if (body.disabled) await t.q('update sessions set revoked_at = now() where account_id = $1 and revoked_at is null', [id]);
    await audit(t, ctx, 'account_lock', id, { disabled: body.disabled, reason: why });
    return { account: forStaff(ctx, a) };
  });
}

// Nhu cầu khách: tóm tắt từ hồ sơ nhà (loại nhà, khu vực, diện tích, ngân sách, phong cách, phương án tìm người làm).
export async function listHomes(ctx, qy) {
  needStaff(ctx);
  const { limit, offset } = page(qy), s = str(qy.q);
  const sf = srcFilter(qy.src, 'h.source', s ? 2 : 1), args = s ? [like(s)] : [];
  if (sf.arg) args.push(sf.arg);
  const rows = await q(`select h.id, h.name, h.updated_at as "updatedAt", a.email, a.name as "accountName", a.phone, h.source as src,
      h.facts->'homeType'->>'value' as "homeType", h.facts->'location'->>'value' as city, h.facts->'areaApartment'->>'value' as area,
      h.facts->'budgetHint'->>'value' as budget, h.facts->'stylePrimary'->>'value' as style, h.facts->'timeline'->>'value' as timeline,
      h.flows->'experts'->>'mode' as "expertsMode", (h.flows->'experts'->>'confirmed')::boolean as "expertsConfirmed",
      (select count(*)::int from requests r where r.home_id = h.id) as requests
    from homes h join accounts a on a.id = h.account_id where h.deleted_at is null
      ${s ? `and (h.name ilike $1 or a.email ilike $1 or a.name ilike $1 or a.phone ilike $1 or h.id::text ilike $1 or h.account_id::text ilike $1 or h.facts->'location'->>'value' ilike $1
        or exists (select 1 from requests r where r.home_id = h.id and r.code ilike $1))` : ''} ${sf.sql}
    order by h.updated_at desc limit ${limit} offset ${offset}`, args);
  return forStaff(ctx, { homes: rows, limit, offset });
}

export async function getHome(ctx, id) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const h = await t.one('select h.*, a.email, a.name as account_name, a.phone from homes h join accounts a on a.id = h.account_id where h.id = $1', [id]);
    if (!h) fail(404, 'not_found');
    const reqs = await t.q('select id from requests where home_id = $1 order by created_at desc', [id]);
    await audit(t, ctx, 'view_home', id);
    return forStaff(ctx, { home: h, requests: await requestViews(t, reqs.map((r) => r.id)) });
  });
}

// ---------- Yêu cầu & SLA ----------
export async function listRequests(ctx, qy) {
  needStaff(ctx);
  await sweepSla();
  const { limit, offset } = page(qy), w = ['true'], args = [];
  if (['consult', 'quote', 'lead', 'combo_voucher', 'combo_b2b'].includes(qy.kind)) { args.push(qy.kind); w.push('r.kind = $' + args.length); }
  if (str(qy.q)) { args.push(like(str(qy.q))); const k = '$' + args.length;
    w.push(`(r.code ilike ${k} or r.id::text ilike ${k} or a.email ilike ${k} or a.name ilike ${k} or a.phone ilike ${k} or r.account_id::text ilike ${k} or r.lead->>'city' ilike ${k} or r.contact->>'name' ilike ${k} or r.contact->>'phone' ilike ${k}
      or exists (select 1 from request_recipients x join pros p on p.id = x.pro_id where x.request_id = r.id and p.name ilike ${k}))`); }
  { const sf = srcFilter(qy.src, 'r.partner', args.length + 1, true); if (sf.sql) { w.push(sf.sql); if (sf.arg) args.push(sf.arg); } }
  if (qy.state === 'pending') w.push("exists (select 1 from request_recipients x where x.request_id = r.id and x.status = 'pending')");
  if (qy.state === 'expired') w.push("exists (select 1 from request_recipients x where x.request_id = r.id and x.status = 'expired')");
  if (qy.state === 'unassigned') w.push("r.status = 'sent' and not exists (select 1 from request_recipients x where x.request_id = r.id and x.status in ('pending','responded'))");
  const rows = await q(`select r.id, r.code, r.kind, r.mode, r.partner_type as "partnerType", r.status, r.created_at as "createdAt", r.lead, a.email, a.name as "accountName", r.partner as src,
      (select json_agg(json_build_object('proId', x.pro_id, 'name', p.name, 'status', x.status, 'deadlineAt', x.deadline_at, 'respondedAt', x.responded_at, 'slaOwner', x.sla_owner, 'source', x.source) order by x.notified_at)
         from request_recipients x join pros p on p.id = x.pro_id where x.request_id = r.id) as recipients
    from requests r join accounts a on a.id = r.account_id where ${w.join(' and ')} order by r.created_at desc limit ${limit} offset ${offset}`, args);
  return forStaff(ctx, { requests: rows, limit, offset });
}

export async function addContactNote(ctx, id, body) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  const note = str(body?.note, 2000);
  if (!note) fail(400, 'empty', 'Nhập nội dung trao đổi.');
  return tx(async (t) => {
    if (!(await t.one('select id from requests where id = $1', [id]))) fail(404, 'not_found');
    await audit(t, ctx, 'request_contact_note', id, { note });
    return { ok: true };
  });
}

export async function getRequest(ctx, id) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const r = await t.one('select r.*, a.email, a.name as account_name, a.phone as account_phone from requests r join accounts a on a.id = r.account_id where r.id = $1', [id]);
    if (!r) fail(404, 'not_found');
    const events = await t.q('select e.kind, e.pro_id as "proId", e.detail, e.at from request_events e where e.request_id = $1 order by e.id', [id]);
    await audit(t, ctx, 'view_request', id);
    const notes = await t.q(`select l.at, a.name, l.detail->>'note' as note from audit_log l left join accounts a on a.id = l.actor
      where l.action = 'request_contact_note' and l.target = $1 order by l.id desc`, [id]);
    return forStaff(ctx, { ...(await requestView(t, id)), request: r, events, notes });   // bản ghi đầy đủ (email, liên hệ) phải đứng sau để không bị bản tóm tắt đè
  });
}

// Giao thêm một đơn vị (ví dụ đội JEGA đã gọi được KTS phù hợp).
export async function assign(ctx, id, body) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const r = await t.one("select * from requests where id = $1 and status = 'sent'", [id]);
    if (!r) fail(404, 'not_found');
    const proId = str(body?.proId, 80);
    if (!(await t.one('select 1 as ok from pros where id = $1', [proId]))) fail(404, 'pro_not_found');
    await addRecipient(t, id, proId, { source: 'admin', actor: ctx.account.id });
    await audit(t, ctx, 'request_assign', id, { proId });
    return forStaff(ctx, await requestView(t, id));
  });
}

// Đội JEGA đã liên hệ thay đối tác chưa có tài khoản → ghi phản hồi, chốt SLA của JEGA.
export async function respondOnBehalf(ctx, id, proId, body) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  const message = str(body?.message, 2000);
  if (!message) fail(400, 'empty', 'Nhập nội dung đã trao đổi.');
  return tx(async (t) => {
    const rec = await t.one("select * from request_recipients where request_id = $1 and pro_id = $2 and status in ('pending','responded')", [id, str(proId, 80)]);
    if (!rec) fail(404, 'not_recipient');
    await t.q('insert into request_responses (request_id, pro_id, body) values ($1,$2,$3::jsonb)', [id, rec.pro_id, json({ message, byJega: true })]);
    if (rec.status === 'pending') await t.q("update request_recipients set status = 'responded', responded_at = now(), updated_at = now() where request_id = $1 and pro_id = $2", [id, rec.pro_id]);
    await event(t, id, 'responded', { proId: rec.pro_id, actor: ctx.account.id, detail: { byJega: true } });
    await setStage(t, id, rec.pro_id, 'contacted', { actor: ctx.account.id });
    await audit(t, ctx, 'respond_on_behalf', id, { proId: rec.pro_id });
    return forStaff(ctx, await requestView(t, id));
  });
}

export async function slaReport(ctx) {
  needStaff(ctx);
  const sw = await sweepSla({ force: true });
  const worst = await q(`select p.id, p.name, p.sla_misses as "slaMisses", p.responses,
      (select count(*)::int from request_recipients x where x.pro_id = p.id and x.status = 'pending') as pending
    from pros p where p.sla_misses > 0 or exists (select 1 from request_recipients x where x.pro_id = p.id) order by p.sla_misses desc, p.responses asc limit 50`);
  return { sweep: sw, pros: worst };
}

export async function auditLog(ctx, qy) {
  needStaff(ctx);
  const { limit, offset } = page(qy), s = str(qy.q);
  const rows = await q(`select l.id, l.action, l.target, l.detail, l.ip, l.at, a.email as actor from audit_log l left join accounts a on a.id = l.actor
     ${s ? 'where l.action ilike $1 or l.target ilike $1 or a.email ilike $1 or l.detail::text ilike $1' : ''}
     order by l.id desc limit ${limit} offset ${offset}`, s ? [like(s)] : []);
  return { log: rows, limit, offset };
}

// ---------- Chi phí AI (bảng ai_usage, ghi bởi server/usage.mjs) ----------
// Chỉ admin xem; khách không bao giờ thấy. days: 1–365 (mặc định 7).
export async function aiCost(ctx, qy) {
  needAdmin(ctx);
  await ensureUsage();
  const days = Math.min(365, Math.max(1, int(qy.days) || 7)), a = [days];
  const w = 'at > now() - make_interval(days => $1)';
  const total = await one(`select count(*)::int as calls, count(distinct visitor)::int as visitors,
      coalesce(sum(cost_usd), 0)::float as usd, count(*) filter (where not ok)::int as failed
    from ai_usage where ${w}`, a);
  const routes = await q(`select route, coalesce(step, '') as step, model, count(*)::int as calls, count(distinct visitor)::int as visitors,
      round(avg(tok_in + tok_cached + tok_img_in))::int as "avgIn", round(avg(tok_cached))::int as "avgCached",
      round(avg(tok_out + tok_img_out))::int as "avgOut", round(avg(tok_reasoning))::int as "avgReasoning",
      avg(cost_usd)::float as "avgUsd", coalesce(sum(cost_usd), 0)::float as usd, count(*) filter (where cost_usd is null)::int as unpriced
    from ai_usage where ${w} group by 1, 2, 3 order by usd desc, calls desc`, a);
  const daily = await q(`select to_char(at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as day, count(*)::int as calls,
      count(distinct visitor)::int as visitors, coalesce(sum(cost_usd), 0)::float as usd
    from ai_usage where ${w} group by 1 order by 1 desc`, a);
  // Khách tốn nhiều nhất — để phát hiện lạm dụng (mã băm IP, không phải IP gốc).
  const top = await q(`select visitor, count(*)::int as calls, coalesce(sum(cost_usd), 0)::float as usd,
      string_agg(distinct route, ', ') as routes, max(at) as "lastAt"
    from ai_usage where ${w} and visitor is not null group by 1 order by usd desc limit 15`, a);
  const who = await accountsByVisitor(top.map((x) => x.visitor));
  return { days, total, routes, daily, top: top.map((x) => ({ ...x, accounts: who[x.visitor] || [] })) };
}

// ---------- Khớp "mã khách" AI (mã băm IP) với tài khoản ----------
// ai_usage chỉ lưu mã băm IP; phiên đăng nhập (sessions.ip) và lượt dùng thử (events ai_trial) có IP gốc → băm cùng cách để khớp.
// Cùng IP ≠ chắc chắn cùng người (wifi công ty, 4G dùng chung) → giao diện ghi rõ "khớp theo IP".
async function accountsByVisitor(visitors) {
  const want = new Set(visitors.filter(Boolean));
  if (!want.size) return {};
  const rows = await q(`select s.ip, a.id, a.email, a.name, a.phone, (a.email is null and a.phone_verified_at is null) as guest, max(s.created_at) as at
      from sessions s join accounts a on a.id = s.account_id where s.ip is not null and s.created_at > now() - interval '400 days'
      group by 1, 2, 3, 4, 5 order by at desc limit 20000`);
  const trial = await q(`select e.props->>'ip' as ip, a.id, a.email, a.name, a.phone, (a.email is null and a.phone_verified_at is null) as guest, max(e.at) as at
      from events e join accounts a on a.id = e.account_id where e.name = 'ai_trial' and e.props->>'ip' <> '' group by 1, 2, 3, 4, 5 limit 20000`);
  const out = {};
  for (const r of [...rows, ...trial]) {
    const v = visitorOf(r.ip);
    if (!want.has(v)) continue;
    const l = (out[v] ||= []);
    if (!l.some((x) => x.id === r.id)) l.push({ id: r.id, email: r.email, name: r.name, phone: r.phone, guest: r.guest, at: r.at });
  }
  return out;
}

// Chi tiết một mã khách AI: lượt gọi, chi phí, tài khoản khớp theo IP, yêu cầu của các tài khoản đó.
export async function visitor(ctx, v) {
  needAdmin(ctx);
  await ensureUsage();
  const code = String(v || '').toLowerCase();
  if (!/^[0-9a-f]{6,16}$/.test(code)) fail(404, 'not_found');
  const full = await q(`select distinct visitor from ai_usage where visitor like $1 limit 5`, [code + '%']);
  if (!full.length) fail(404, 'not_found', 'Không có mã khách này trong nhật ký AI.');
  const vs = full.map((x) => x.visitor);
  const sum = await q(`select route, count(*)::int as calls, coalesce(sum(cost_usd), 0)::float as usd, min(at) as "firstAt", max(at) as "lastAt"
      from ai_usage where visitor = any($1::text[]) group by 1 order by usd desc`, [vs]);
  const recent = await q(`select at, route, step, model, ok, cost_usd::float as usd from ai_usage where visitor = any($1::text[]) order by at desc limit 50`, [vs]);
  const who = await accountsByVisitor(vs);
  const accounts = vs.flatMap((x) => who[x] || []);
  const ids = accounts.map((a) => a.id);
  const requests = ids.length ? await q(`select r.id, r.code, r.kind, r.created_at as "createdAt", a.email from requests r join accounts a on a.id = r.account_id
      where r.account_id = any($1::uuid[]) order by r.created_at desc limit 30`, [ids]) : [];
  const homes = ids.length ? await q(`select h.id, h.name, h.updated_at as "updatedAt" from homes h where h.account_id = any($1::uuid[]) and h.deleted_at is null order by h.updated_at desc limit 20`, [ids]) : [];
  return { visitors: vs, summary: sum, recent, accounts, requests, homes };
}

// ---------- Tìm kiếm chung: mã yêu cầu, mã khách AI, email, SĐT, tên đối tác, mã hồ sơ… ----------
export async function search(ctx, qy) {
  needStaff(ctx);
  const s = str(qy.q, 120);
  if (!s || s.length < 2) return { q: s || '', accounts: [], pros: [], requests: [], homes: [], visitors: [] };
  const k = like(s), hex = /^[0-9a-f]{6,16}$/i.test(s) ? s.toLowerCase() : null;
  const accounts = await q(`select a.id, a.email, a.name, a.phone, a.roles, a.created_at as "createdAt",
      (select count(*)::int from requests r where r.account_id = a.id) as requests from accounts a
     where coalesce(a.guest_id, '') not like '%:merged'
       and (a.email ilike $1 or a.contact_email ilike $1 or a.name ilike $1 or a.phone ilike $1 or a.id::text ilike $1
         or exists (select 1 from pro_members m join pros p on p.id = m.pro_id left join pro_private x on x.pro_id = p.id
           where m.account_id = a.id and (p.name ilike $1 or p.id ilike $1 or x.phone ilike $1 or exists (select 1 from unnest(x.emails) e where e ilike $1)))
         or exists (select 1 from requests r where r.account_id = a.id
           and (r.code ilike $1 or r.id::text ilike $1 or r.contact->>'phone' ilike $1 or r.contact->>'email' ilike $1 or r.contact->>'name' ilike $1))
         or exists (select 1 from homes h where h.account_id = a.id and h.deleted_at is null
           and (h.id::text ilike $1 or h.name ilike $1)))
     order by a.created_at desc limit 20`, [k]);
  const accountIds = accounts.map((a) => a.id);
  const [pros, requests, homes] = await Promise.all([
    q(`select p.id, p.name, p.source, p.province, p.verified, case when p.verified then 'approved' else p.verify_status end as "verifyStatus", p.published
       from pros p left join pro_private x on x.pro_id = p.id
       where p.name ilike $1 or p.id ilike $1 or x.phone ilike $1 or exists (select 1 from unnest(x.emails) e where e ilike $1)
         or exists (select 1 from pro_members m where m.pro_id = p.id and m.account_id = any($2::uuid[]))
       order by p.name limit 20`, [k, accountIds]),
    q(`select r.id, r.code, r.kind, r.created_at as "createdAt", a.email, r.lead->>'city' as city from requests r join accounts a on a.id = r.account_id
       where r.account_id = any($2::uuid[]) or r.code ilike $1 or r.id::text ilike $1 or a.email ilike $1 or a.phone ilike $1 or a.name ilike $1
         or r.contact->>'phone' ilike $1 or r.contact->>'email' ilike $1 or r.contact->>'name' ilike $1
       order by r.created_at desc limit 20`, [k, accountIds]),
    q(`select h.id, h.name, a.email, h.updated_at as "updatedAt" from homes h join accounts a on a.id = h.account_id
       where h.deleted_at is null and (h.account_id = any($2::uuid[]) or h.id::text ilike $1 or h.name ilike $1 or a.email ilike $1 or a.phone ilike $1 or a.name ilike $1)
       order by h.updated_at desc limit 20`, [k, accountIds]),
  ]);
  let visitors = [];
  if (hex && isAdmin(ctx.account)) {
    await ensureUsage();
    visitors = await q(`select visitor, count(*)::int as calls, coalesce(sum(cost_usd), 0)::float as usd, max(at) as "lastAt" from ai_usage
       where visitor like $1 group by 1 order by usd desc limit 10`, [hex + '%']);
  }
  return forStaff(ctx, { q: s, accounts, pros, requests, homes, visitors });
}

export { refillJega, json };

// "Xem số": trả SĐT/email thật của chủ nhà cho đội JEGA, mỗi lần ghi nhật ký (B2).
export async function contact(ctx, kind, id) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  const SQL = {
    account: 'select a.email, a.phone from accounts a where a.id = $1',
    home: 'select a.email, a.phone from homes h join accounts a on a.id = h.account_id where h.id = $1',
    request: 'select a.email, a.phone as account_phone, r.contact from requests r join accounts a on a.id = r.account_id where r.id = $1',
  }[kind];
  if (!SQL) fail(404, 'not_found');
  return tx(async (t) => {
    const r = await t.one(SQL, [id]);
    if (!r) fail(404, 'not_found');
    await audit(t, ctx, 'view_customer_contact', id, { kind });
    return r;
  });
}
