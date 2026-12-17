// Nghiệp vụ dùng chung cho khách, đối tác và admin: xếp hạng/giao yêu cầu, SLA 4 giờ làm việc, credit.
// Luật ghép và slot dùng lại đúng public/js/lead-access.js để giao diện và server không lệch nhau.
import { jegaRank, canUnlock, fitOf, canBuild, MAX_SLOTS } from '../../public/js/lead-access.js';
import { addBusinessHours, SLA_HOURS } from '../sla.mjs';
import { q, tx } from '../db.mjs';
import { ensure as ensurePartners } from '../partners.mjs';
import { fail, json } from './util.mjs';
import { rank, END } from '../../public/js/stages.js';
import { leadPrice } from '../../public/js/lead-price.js';

export { MAX_SLOTS, SLA_HOURS };
export const WELCOME_CREDITS = 20;
// Giá mở liên hệ = bảng giá theo ngân sách × hạng chất lượng lead (public/js/lead-price.js, tối thiểu 5 credit).
// req cần kèm home_facts / home_media (HOME_COLS ở pro.mjs) để chấm chất lượng.
export const priceOf = (req) => leadPrice({ kind: req.kind, lead: req.lead || {}, contact: req.contact, facts: req.home_facts || {}, media: req.home_media || [] });

// Hồ sơ đối tác → hình dạng mà lead-access.js dùng.
export const asPartner = (p) => ({
  id: p.id, name: p.name, type: (p.types || [])[0] || 'architect', types: p.types || [], areas: p.areas || [], styles: p.styles || [],
  homeTypes: p.home_types || [], budget: Array.isArray(p.budget) ? p.budget : null, rating: 0, projectsDone: p.projects_done || 0,
  slaMisses: p.sla_misses || 0, claimed: !!p.claimed, verified: !!p.verified,
  build: canBuild({ types: p.types, roles: p.roles, fields: p.fields }),
});
// Khách chỉ thấy/được giao: hồ sơ đang công khai, và phải đã được JEGA xác minh (trừ hồ sơ danh bạ chưa từng vào trạng thái chờ/từ chối duyệt lại).
export const VISIBLE_SQL = "p.published and (p.verified or (p.source <> 'pro' and coalesce(p.verify_status, 'none') not in ('pending', 'rejected')))";
const PARTNER_SQL = `select p.id, p.name, p.types, p.roles, p.fields, p.areas, p.styles, p.home_types, p.budget, p.projects_done, p.sla_misses, p.verified,
  exists (select 1 from pro_members m where m.pro_id = p.id) as claimed from pros p where ${VISIBLE_SQL}`;
const NOT_PURE_SUPPLIER = "(not (p.types && array['supplier','brand']::text[]) or p.types && array['architect','contractor']::text[])";
export async function partnersFor(t, type) {
  // 'any': KTS và nhà thầu chung một nhóm → không lọc theo loại (vẫn bỏ nhà cung cấp vật tư thuần).
  // 'build': đơn vị có thi công / cải tạo (cùng luật canBuild ở lead-access.js, bỏ NCC thuần).
  if (type === 'build') return (await t.q(PARTNER_SQL + ` and ${NOT_PURE_SUPPLIER} and ('contractor' = any(p.types) or p.roles && array['Nhà thầu','Thợ','Sửa chữa']::text[] or p.fields && array['Xây dựng - Thi công','Bảo trì - Sửa chữa','Thi công trọn gói','Cải tạo']::text[])`)).map(asPartner);
  if (type === 'any' || !type) return (await t.q(PARTNER_SQL + " and (p.types && array['architect','contractor']::text[] or cardinality(p.types) = 0)")).map(asPartner);
  const rows = await t.q(PARTNER_SQL + ' and $1 = any(p.types)', [type]);
  return rows.map(asPartner);
}

// Thêm người nhận: bắt đầu tính SLA ngay lúc giao. Đối tác chưa có tài khoản → JEGA chịu SLA thay (không trừ uy tín đối tác).
export async function addRecipient(t, requestId, proId, { source, itemIds = [], actor = null } = {}) {
  const claimed = await t.one('select exists (select 1 from pro_members where pro_id = $1) as c', [proId]);
  const owner = claimed?.c ? 'pro' : 'jega';
  const now = new Date();
  await t.q(`insert into request_recipients (request_id, pro_id, status, notified_at, deadline_at, sla_owner, item_ids, source, stage, stage_log)
     values ($1,$2,'pending',$3,$4,$5,$6::text[],$7,'sent',jsonb_build_object('sent', $8::text))
     on conflict (request_id, pro_id) do update set status = 'pending', notified_at = $3, deadline_at = $4, sla_owner = $5, source = $7, closed_reason = null,
       stage = 'sent', stage_log = jsonb_build_object('sent', $8::text)`,
    [requestId, proId, now.toISOString(), addBusinessHours(now).toISOString(), owner, itemIds, source, now.toISOString()]);
  await event(t, requestId, 'assigned', { proId, actor, detail: { source, slaOwner: owner } });
  return owner;
}
export const event = (t, requestId, kind, { proId = null, actor = null, detail = {} } = {}) =>
  t.q('insert into request_events (request_id, pro_id, actor, kind, detail) values ($1,$2,$3,$4,$5::jsonb)', [requestId, proId, actor, kind, json(detail)]);

// Lộ trình với từng đơn vị (stages.js). Chỉ đi tới; 'lost' đóng được trước khi ký; đã kết thúc thì giữ nguyên.
// force=false: bỏ qua nếu bước mới không xa hơn bước hiện tại (dùng cho chuyển tự động: mở liên hệ, phản hồi).
export async function setStage(t, requestId, proId, stage, { actor = null, force = false, note = null } = {}) {
  const rec = await t.one('select stage from request_recipients where request_id = $1 and pro_id = $2', [requestId, proId]);
  if (!rec) return null;
  const cur = rec.stage || 'sent';
  if (END.includes(cur) || (stage !== 'lost' && rank(stage) <= rank(cur))) { if (force) fail(409, 'stage_order', 'Không lùi lại bước trước.'); return cur; }
  await t.q(`update request_recipients set stage = $3, stage_log = stage_log || jsonb_build_object($3::text, to_json(now())), updated_at = now()
     where request_id = $1 and pro_id = $2`, [requestId, proId, stage]);
  await event(t, requestId, 'stage', { proId, actor, detail: { from: cur, to: stage, ...(note ? { note } : {}) } });
  return stage;
}

// CSDL cũ chưa có cột lộ trình → thêm một lần mỗi tiến trình (idempotent, như docs/db/schema.sql).
let stageCols = null;
// Dòng có từ trước: suy ra bước từ dữ liệu sẵn có (đã phản hồi → đã liên hệ; đã mở liên hệ → đã nhận thông tin).
const BACKFILL = `update request_recipients rr set
    stage = case when rr.responded_at is not null then 'contacted' when exists (select 1 from lead_unlocks u where u.request_id = rr.request_id and u.pro_id = rr.pro_id) then 'seen' else 'sent' end,
    stage_log = jsonb_strip_nulls(jsonb_build_object('sent', to_json(rr.notified_at), 'contacted', to_json(rr.responded_at),
      'seen', (select to_json(u.at) from lead_unlocks u where u.request_id = rr.request_id and u.pro_id = rr.pro_id)))
  where rr.stage_log = '{}'::jsonb`;
export const ensureStageCols = () => (stageCols ||= (async () => {
  await q("alter table request_recipients add column if not exists stage text not null default 'sent'");
  await q("alter table request_recipients add column if not exists stage_log jsonb not null default '{}'");
  await q(BACKFILL);
})().catch((e) => { stageCols = null; throw e; }));

// Xác minh đối tác, ảnh hồ sơ, tài liệu xác minh (docs/db/schema.sql mục 11/2026) — thêm một lần mỗi tiến trình cho CSDL chưa chạy migrate.
let verifyCols = null;
const VERIFY_DDL = [
  "alter table pros add column if not exists verify_status text not null default 'none'",
  'alter table pros add column if not exists verify_note text',
  'alter table pros add column if not exists verify_requested_at timestamptz',
  "update pros set verify_status = 'approved' where verified and verify_status = 'none'",
  // Hồ sơ tự đăng ký đã công khai trước khi có bước xác minh → đưa vào hàng chờ JEGA duyệt.
  "update pros set verify_status = 'pending', verify_requested_at = coalesce(verify_requested_at, now()) where source = 'pro' and published and not verified and verify_status = 'none'",
  'alter table pro_private add column if not exists tax_code text',
  'alter table pro_private add column if not exists pro_note text',
  'alter table pro_private add column if not exists terms_version text',
  'alter table pro_private add column if not exists terms_at timestamptz',
  `create table if not exists pro_media (id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id) on delete cascade,
     mime text not null, data text not null, bytes int, created_at timestamptz not null default now())`,
  'create index if not exists pro_media_account_idx on pro_media(account_id)',
  `create table if not exists pro_docs (id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id) on delete set null,
     pro_id text references pros(id) on delete cascade, kind text not null default 'capability' check (kind in ('capability','license','other')),
     name text not null, mime text not null, data text not null, bytes int,
     status text not null default 'pending' check (status in ('pending','approved','rejected')), note text,
     created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references accounts(id) on delete set null)`,
  'create index if not exists pro_docs_pro_idx on pro_docs(pro_id, created_at desc)',
  'create index if not exists pro_docs_account_idx on pro_docs(account_id)',
  // Báo lead sai → hoàn credit (JL-31). Trùng docs/db/schema.sql; chạy ở đây để CSDL đang chạy tự có cột mà không cần migrate tay.
  'alter table lead_unlocks add column if not exists report_reason text',
  'alter table lead_unlocks add column if not exists report_note text',
  'alter table lead_unlocks add column if not exists reported_at timestamptz',
  'alter table lead_unlocks add column if not exists report_status text',
  'alter table lead_unlocks add column if not exists report_reviewed_at timestamptz',
  'alter table lead_unlocks add column if not exists report_reviewed_by uuid references accounts(id) on delete set null',
];
export const ensureVerifyCols = () => (verifyCols ||= (async () => { for (const s of VERIFY_DDL) await q(s); })().catch((e) => { verifyCols = null; throw e; }));

// Bảng nhánh Combo nội thất & Voucher (docs/db/schema.sql) — tự tạo một lần mỗi tiến trình cho CSDL chưa chạy migrate.
let comboCols = null;
const COMBO_DDL = [
  `create table if not exists app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz not null default now())`,
  `create table if not exists combo_sets (
    id text primary key, supplier_key text not null, supplier_name text,
    room text not null check (room in ('khach','ngu','an','tam')), name text not null,
    image text, images jsonb not null default '[]', items jsonb not null default '[]',
    price_vnd bigint, list_price_vnd bigint, price_checked_at date,
    tier text check (tier in ('tiet_kiem','tieu_chuan','thoai_mai')),
    tier_override text check (tier_override in ('tiet_kiem','tieu_chuan','thoai_mai')),
    delivery_days int not null default 7, source_url text, description text,
    status text not null default 'live' check (status in ('draft','pending','live','hidden','rejected')),
    reject_reason text, created_by text not null default 'admin' check (created_by in ('admin','ncc')),
    created_by_account uuid references accounts(id) on delete set null,
    reviewed_by uuid references accounts(id) on delete set null, reviewed_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  'create index if not exists combo_sets_supplier_idx on combo_sets(supplier_key, status)',
  'create index if not exists combo_sets_room_idx on combo_sets(room, status)',
  `create table if not exists combo_bundles (
    id text primary key, supplier_key text not null, supplier_name text,
    unit_type text not null check (unit_type in ('studio','1pn','2pn','3pn','nhapho')),
    set_ids text[] not null default '{}', addon_set_ids text[] not null default '{}',
    tier text check (tier in ('tiet_kiem','tieu_chuan','thoai_mai')),
    tier_override text check (tier_override in ('tiet_kiem','tieu_chuan','thoai_mai')),
    name text not null, delivery_days int,
    status text not null default 'live' check (status in ('draft','pending','live','hidden','rejected')),
    reject_reason text, created_by text not null default 'admin' check (created_by in ('admin','ncc')),
    created_by_account uuid references accounts(id) on delete set null,
    reviewed_by uuid references accounts(id) on delete set null, reviewed_at timestamptz,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  'create index if not exists combo_bundles_unit_idx on combo_bundles(unit_type, status)',
  `create table if not exists combo_vouchers (
    id uuid primary key default gen_random_uuid(),
    scope text not null check (scope in ('set','bundle','supplier')), ref_id text not null,
    kind text not null check (kind in ('amount','percent','pending')), value numeric not null default 0,
    conditions text, valid_days int not null default 30,
    set_by text not null default 'admin' check (set_by in ('ncc','admin')),
    active boolean not null default true,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  'create index if not exists combo_vouchers_ref_idx on combo_vouchers(scope, ref_id) where active',
  `create table if not exists voucher_codes (
    code text primary key, voucher_id uuid references combo_vouchers(id) on delete set null,
    bundle_id text references combo_bundles(id) on delete set null,
    set_id text references combo_sets(id) on delete set null,
    addon_set_id text, supplier_key text,
    request_id uuid references requests(id) on delete set null,
    phone_hash text not null, customer_name text, combo_name text,
    voucher_snapshot jsonb not null default '{}',
    issued_at timestamptz not null default now(), expires_at timestamptz not null,
    redeemed_at timestamptz, redeemed_by uuid references accounts(id) on delete set null)`,
  'alter table voucher_codes add column if not exists ip_hash text',
  'create index if not exists voucher_codes_dedup_idx on voucher_codes(phone_hash, issued_at desc)',
  'create index if not exists voucher_codes_ip_idx on voucher_codes(ip_hash, issued_at desc)',
  'create index if not exists voucher_codes_supplier_idx on voucher_codes(supplier_key, issued_at desc)',
  `create table if not exists rent_reference (
    province text not null, unit_type text not null check (unit_type in ('studio','1pn','2pn','3pn','nhapho')),
    empty_rent_vnd bigint, furnished_rent_vnd bigint, note text,
    updated_by uuid references accounts(id) on delete set null,
    updated_at timestamptz not null default now(), primary key (province, unit_type))`,
  // 17/12: thêm loại 'nhapho' (nhà phố / nhà tầng) cho CSDL đã tạo bảng với ràng buộc cũ
  `do $$ begin
    if exists (select 1 from pg_constraint where conname = 'combo_bundles_unit_type_check' and pg_get_constraintdef(oid) not like '%nhapho%') then
      alter table combo_bundles drop constraint combo_bundles_unit_type_check;
      alter table combo_bundles add constraint combo_bundles_unit_type_check check (unit_type in ('studio','1pn','2pn','3pn','nhapho'));
    end if;
    if exists (select 1 from pg_constraint where conname = 'rent_reference_unit_type_check' and pg_get_constraintdef(oid) not like '%nhapho%') then
      alter table rent_reference drop constraint rent_reference_unit_type_check;
      alter table rent_reference add constraint rent_reference_unit_type_check check (unit_type in ('studio','1pn','2pn','3pn','nhapho'));
    end if;
  end $$`,
];
export const ensureComboCols = () => (comboCols ||= (async () => { for (const s of COMBO_DDL) await q(s); })().catch((e) => { comboCols = null; throw e; }));
export const resetComboReady = () => { comboCols = null; };

// Trạng thái slot theo hình dạng của lead-access.js.
export async function slotState(t, req) {
  const rs = await t.q('select pro_id, status, source from request_recipients where request_id = $1', [req.id]);
  return {
    mode: req.mode,
    chosen: rs.filter((r) => r.source === 'chosen' && !['declined', 'expired'].includes(r.status)).map((r) => r.pro_id),
    registered: rs.filter((r) => ['pending', 'responded'].includes(r.status)).map((r) => r.pro_id),
    declined: rs.filter((r) => ['declined', 'expired'].includes(r.status)).map((r) => r.pro_id),
    all: rs.map((r) => r.pro_id),
  };
}
export const leadOf = (req) => ({ ...(req.lead || {}), id: req.id, mode: req.mode, partnerType: req.partner_type });

// PA2 "JEGA chọn giúp": giữ đủ 3 đơn vị đang hoạt động; ai từng nhận (kể cả đã từ chối/trễ) không được giao lại.
export async function refillJega(t, req, actor = null) {
  const st = await slotState(t, req);
  const free = MAX_SLOTS - st.registered.length;
  if (free <= 0) return [];
  // Cùng điểm phù hợp: ưu tiên đối tác đã có tài khoản (tự phản hồi được trong SLA), sau đó mới xét uy tín.
  const ranked = jegaRank(leadOf(req), await partnersFor(t, req.partner_type), { exclude: st.all, n: 1e4 })
    .sort((a, b) => (b.verified - a.verified) || b.fit.score - a.fit.score || (b.claimed - a.claimed) || b.rep - a.rep || String(a.id).localeCompare(String(b.id)))
    .slice(0, free);
  for (const p of ranked) await addRecipient(t, req.id, p.id, { source: 'jega', actor });
  if (!ranked.length) await event(t, req.id, 'no_candidate', { actor, detail: { free } });
  return ranked.map((p) => p.id);
}

// ---------- Credit (sổ cái chỉ thêm dòng, chống trừ lặp bằng idem_key) ----------
export async function balance(t, proId) {
  const r = await t.one('select balance_after from credit_ledger where pro_id = $1 order by id desc limit 1', [proId]);
  return r ? r.balance_after : 0;
}
export const lockCredits = (t, proId) => t.q('select pg_advisory_xact_lock(hashtext($1))', ['credit:' + proId]);
export async function ledger(t, proId, delta, reason, { ref = null, idem = null } = {}) {
  await lockCredits(t, proId);
  if (idem) { const dup = await t.one('select id, balance_after from credit_ledger where idem_key = $1', [idem]); if (dup) return { duplicate: true, balance: dup.balance_after, id: dup.id }; }
  const cur = await balance(t, proId);
  if (cur + delta < 0) fail(402, 'not_enough_credit', `Không đủ credit (cần ${-delta}, còn ${cur}).`);
  const row = await t.one('insert into credit_ledger (pro_id, delta, reason, ref, idem_key, balance_after) values ($1,$2,$3,$4,$5,$6) returning id',
    [proId, delta, reason, ref, idem, cur + delta]);
  return { id: row.id, balance: cur + delta };
}

// ---------- Quét SLA ----------
// Người nhận quá hạn chưa phản hồi → 'expired' (mất slot). Đối tác tự quản (sla_owner='pro') bị trừ uy tín.
// PA2 tự giao đơn vị kế tiếp; PA1/gửi thẳng thì báo khách chọn bên khác; PA3 slot mở lại cho đối tác khác đăng ký.
let lastSweep = 0;
export async function sweepSla({ force = false } = {}) {
  if (!force && Date.now() - lastSweep < 60e3) return { skipped: true };
  lastSweep = Date.now();
  await ensurePartners();
  return tx(async (t) => {
    const lock = await t.one("select pg_try_advisory_xact_lock(hashtext('request-sla-sweep')) as acquired");
    if (!lock?.acquired) return { skipped: true };
    // Đối tác nhúng nhận yêu cầu từ trang của chính họ: lead thuộc họ mãi mãi (B3) → không hết hạn, không chuyển đơn vị khác;
    // chỉ ghi một sự kiện 'partner_sla_late' để admin JEGA nhắc đối tác.
    const OWN = `exists (select 1 from requests r join partners pt on pt.slug = r.partner where r.id = request_recipients.request_id and pt.config->>'proId' = request_recipients.pro_id)`;
    const lateOwn = await t.q(`select request_id, pro_id, deadline_at from request_recipients where status = 'pending' and deadline_at < now() and ${OWN}
      and not exists (select 1 from request_events e where e.request_id = request_recipients.request_id and e.pro_id = request_recipients.pro_id and e.kind = 'partner_sla_late')`);
    for (const r of lateOwn) await event(t, r.request_id, 'partner_sla_late', { proId: r.pro_id, detail: { deadline: r.deadline_at } });
    const late = await t.q(`update request_recipients set status = 'expired', closed_reason = 'sla', updated_at = now()
      where status = 'pending' and deadline_at < now() and not ${OWN} returning request_id, pro_id, sla_owner, deadline_at`);
    const touched = new Set();
    for (const r of late) {
      if (r.sla_owner === 'pro') await t.q('update pros set sla_misses = sla_misses + 1 where id = $1', [r.pro_id]);
      await event(t, r.request_id, r.sla_owner === 'pro' ? 'sla_missed' : 'ops_sla_missed', { proId: r.pro_id, detail: { deadline: r.deadline_at } });
      touched.add(r.request_id);
    }
    for (const id of touched) {
      const req = await t.one("select * from requests where id = $1 and status not in ('cancelled','closed')", [id]);
      if (!req) continue;
      if (req.mode === 'jega') await refillJega(t, req);
      else if (req.mode !== 'open') await event(t, id, 'needs_customer', { detail: { why: 'sla' } });
    }
    return { expired: late.length };
  });
}

export { canUnlock, fitOf };
