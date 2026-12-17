// Đối tác white-label (living.jega.asia/<slug>): cấu hình lưu bảng partners (CSDL chính), đọc kèm bộ nhớ đệm 60 giây.
// Trình duyệt ở trang đối tác gắn ?p=<slug> vào mọi lời gọi /api (public/js/partner.js) → server lọc đối thủ, chặn tính năng tắt,
// ghi nguồn khách. Dùng tham số trên URL (không dùng header) để bộ nhớ đệm CDN của /api/experts, /api/catalog tách theo đối tác.
import { q, configured } from './db.mjs';
import { cleanConfig, validSlug, isLive, featureOn, FEATURES } from '../public/js/partner-rules.js';
import { moduleOf } from '../public/js/modules.js';
import { siteModuleOn } from './site-modules.mjs';

let ready = null;
export const ensure = () => (ready ||= (async () => {
  await q(`create table if not exists partners (
    slug text primary key, config jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now())`);
  await q(`create table if not exists partner_members (partner_slug text not null references partners(slug) on delete cascade,
    account_id uuid not null references accounts(id) on delete cascade, role text not null default 'admin', created_at timestamptz not null default now(),
    primary key (partner_slug, account_id))`);
  // Nguồn khách (D1): tài khoản (lần đầu, không đổi) · hồ sơ nhà (nơi tạo) · yêu cầu (nơi gửi). null / 'jega' = bản chung.
  await q('alter table accounts add column if not exists first_source text');
  await q('alter table homes add column if not exists source text');
  await q('alter table requests add column if not exists partner text');
  await q('create index if not exists requests_partner_idx on requests (partner, created_at desc) where partner is not null');
  await q('create index if not exists homes_source_idx on homes (source) where source is not null');
  await q('create index if not exists accounts_first_source_idx on accounts (first_source) where first_source is not null');
  // Cổng đối tác #/pro/<slug>: giai đoạn chăm sóc + ghi chú của đối tác cho từng khách (hồ sơ nhà).
  await q(`create table if not exists partner_leads (partner_slug text not null references partners(slug) on delete cascade,
    home_id uuid not null references homes(id) on delete cascade, stage text not null default 'moi', note text,
    updated_by uuid references accounts(id) on delete set null, updated_at timestamptz not null default now(), primary key (partner_slug, home_id))`);
})().catch((e) => { ready = null; throw e; }));

const TTL = 60e3;
let cache = { at: 0, map: new Map() };
async function all() {
  if (Date.now() - cache.at < TTL) return cache.map;
  await ensure();
  const rows = await q('select slug, config, created_at, updated_at from partners');
  cache = { at: Date.now(), map: new Map(rows.map((r) => [r.slug, { slug: r.slug, ...r.config, createdAt: r.created_at, updatedAt: r.updated_at }])) };
  return cache.map;
}
export const forget = () => { cache.at = 0; };

// Báo giá theo sản phẩm KHÔNG còn dựa vào cấu hình đối tác white-label ở app chính: NCC là hồ sơ Pro riêng (server/v1/supplier.mjs).
// supplierKeys của đối tác white-label chỉ dùng trên kênh /<slug>: white-label, độc quyền, lead của kênh đó thuộc đối tác (miễn phí).

// Đối tác còn hiệu lực theo slug, hoặc null (slug lạ, đã tắt, hết hạn, chưa có CSDL). Không bao giờ ném lỗi.
export async function partnerOf(slug) {
  const s = String(slug || '').toLowerCase();
  if (!validSlug(s) || !configured()) return null;
  try { const p = (await all()).get(s); return isLive(p) ? p : null; } catch (e) { console.error('partners:', e.message); return null; }
}
// Đối tác theo slug kể cả đang tắt/hết hạn (trang quản trị /<slug>/admin vẫn mở để xem khách cũ), hoặc null.
export async function partnerAny(slug) {
  const s = String(slug || '').toLowerCase();
  if (!validSlug(s) || !configured()) return null;
  try { return (await all()).get(s) || null; } catch (e) { console.error('partners:', e.message); return null; }
}
// Slug từ query của một lời gọi API (?p=flexfit). Vercel: req.query.p · máy chủ local: searchParams.
export const partnerFromQuery = (query) => partnerOf(Array.isArray(query?.p) ? query.p[0] : query?.p);

// Phần trình duyệt được biết (không có ghi chú nội bộ, gói, hạn hợp đồng).
export function publicView(p) {
  if (!p) return null;
  return { slug: p.slug, name: p.name, kind: p.kind, logo: p.logo || '', color: p.color || '', tagline: p.tagline || '',
    exclusivePros: !!p.exclusivePros, segments: p.segments || [], proId: p.proId || null, supplierKeys: p.supplierKeys || [], supplierNames: p.supplierNames || [],
    features: p.features || {}, projects: p.projects || [], province: p.province || '', embed: { mode: p.embed?.mode || 'link' } };
}

// Module bị tắt → 403 (gọi ở các API tốn phí AI: render, mặt bằng, bóc tách, chat, thử combo).
// Tắt ở trang chính (admin JEGA, server/site-modules.mjs) chặn mọi nơi, kể cả trang đối tác; module "soft" (combo) tắt ở trang chính chỉ ẩn, không chặn.
// Tắt ở đối tác chỉ chặn lời gọi từ trang đối tác đó (?p=<slug>). Không bao giờ chặn đường gửi yêu cầu / lead (nguồn doanh thu).
export async function denyFeature(query, key) {
  const m = moduleOf(key);
  if (m && !m.soft && !(await siteModuleOn(key))) return { status: 403, body: { error: 'feature_off', message: `${m.label.replace(/\s*\(.*$/, '')} đang tạm đóng.` } };
  const p = await partnerFromQuery(query);
  if (!p || featureOn(p, key)) return null;
  const label = FEATURES.find(([k]) => k === key)?.[1] || key;
  return { status: 403, body: { error: 'feature_off', message: `${label} chưa mở ở trang này.` } };
}

// ---------- Quản trị JEGA ----------
export async function list() {
  await ensure();
  const rows = await q(`select p.slug, p.config, p.created_at as "createdAt", p.updated_at as "updatedAt",
      (select count(*)::int from accounts a where a.first_source = p.slug) as accounts,
      (select count(*)::int from homes h where h.source = p.slug and h.deleted_at is null) as homes,
      (select count(*)::int from requests r where r.partner = p.slug) as requests,
      (select coalesce(json_agg(json_build_object('id', a.id, 'email', a.email)), '[]') from partner_members m join accounts a on a.id = m.account_id where m.partner_slug = p.slug) as members
    from partners p order by p.created_at`);
  return rows.map((r) => ({ slug: r.slug, ...r.config, live: isLive(r.config), createdAt: r.createdAt, updatedAt: r.updatedAt,
    stats: { accounts: r.accounts, homes: r.homes, requests: r.requests }, members: r.members }));
}
export async function save(slug, body, { create = false } = {}) {
  await ensure();
  const s = String(slug || '').toLowerCase();
  if (!validSlug(s)) return { error: 'Tên đường dẫn chỉ gồm chữ thường không dấu, số, gạch nối (2–30 ký tự) và không trùng đường dẫn sẵn có.' };
  const c = cleanConfig(body);
  if (!c.name) return { error: 'Thiếu tên hiển thị.' };
  if (create) {
    const r = await q('insert into partners (slug, config) values ($1, $2::jsonb) on conflict (slug) do nothing returning slug', [s, JSON.stringify(c)]);
    if (!r.length) return { error: `Đường dẫn /${s} đã có đối tác.` };
  } else {
    const r = await q("update partners set config = case when config ? 'contact' then jsonb_build_object('contact', config->'contact') else '{}'::jsonb end || $2::jsonb, updated_at = now() where slug = $1 returning slug", [s, JSON.stringify(c)]);
    if (!r.length) return { error: 'Không tìm thấy đối tác.' };
  }
  forget();
  return { slug: s, config: c };
}
