// NCC (nhà cung cấp) = một dạng hồ sơ Pro (types ['supplier']) gắn mã nguồn catalog (profile.supplierKey): listing sản phẩm,
// trả gói tháng để được quảng bá + nhận lead, là thành viên của nền tảng chung.
// KHÁC đối tác white-label (server/partners.mjs): đối tác white-label có thể là KTS / NCC / chủ đầu tư, gắn sản phẩm white-label trên kênh riêng
// (/<slug>) và chỉ ở kênh đó mới có độc quyền, bật/tắt tính năng, lead thuộc về họ miễn phí.
//
// Định tuyến báo giá theo sản phẩm (C1/C2): khách ở kênh nhúng mà mẫu thuộc hãng của đối tác → đối tác (miễn phí);
// còn lại → hồ sơ NCC của mã nguồn đó (chưa ai nhận tài khoản → JEGA chịu SLA, gọi NCC mời kích hoạt); không có NCC → JEGA nhận.
// Gói tháng (D1): admin đặt giá; trả qua QR PayOS → +100 credit, hết chu kỳ/gia hạn thì credit gói còn dư bị thu lại (không cộng dồn);
// credit mua thêm giữ nguyên. Mỗi yêu cầu mở = 5 credit. Chưa trả gói → không mở được liên hệ khách.
import { q, one, tx } from '../db.mjs';
import { fail, str, int, json, email as cleanEmail, sha, token, audit } from './util.mjs';
import { ledger, balance, lockCredits, VISIBLE_SQL } from './core.mjs';
import { sendMail, siteUrl } from '../mail.mjs';
import { listSuppliers, supplierKeysForIds } from '../catalog.mjs';
import { COMBO_VOUCHER_COST } from '../../public/js/lead-price.js';

export const nccId = (key) => 'ncc-' + String(key || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60);
export const isSupplier = (p) => !!p && ((p.types || []).includes('supplier') || (p.types || []).includes('brand') || !!p.profile?.supplierKey);
export const PLAN_PACK = 'ncc-month';
export const PLAN_DEFAULT = { priceVnd: 0, credits: 100, perRequest: 5, promoVnd: 0, promoFrom: null, promoTo: null };
// Giá áp dụng hôm nay (giờ VN): trong [promoFrom, promoTo] (gồm cả 2 ngày) → giá khuyến mãi; ngoài khoảng → giá niêm yết.
const vnDay = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
export function priceToday(s, now = new Date()) {
  const day = vnDay(now);
  const promo = !!(s.promoVnd && s.promoFrom && s.promoTo && day >= s.promoFrom && day <= s.promoTo);
  return { price: promo ? s.promoVnd : s.priceVnd, list: s.priceVnd, promo, upcoming: !!(s.promoVnd && s.promoFrom && day < s.promoFrom) };
}
const isDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
// Trạng thái liên hệ (cột pro_private.contact_status có ràng buộc): chưa liên hệ / đã mời (da_lien_he) / từ chối. 'Đã kích hoạt' = đã có người nhận.
const STATUS = ['chua_lien_he', 'da_lien_he', 'tu_choi'];

let ready = null;
// Thương hiệu (brand) gộp vào NCC: trước đây rơi giữa 2 tab admin (tab KTS loại brand, tab NCC chỉ lấy supplier).
export const mergeBrandIntoSupplier = () => q(`update pros set types = case when 'supplier' = any(types) then array_remove(types, 'brand') else array_replace(types, 'brand', 'supplier') end,
    roles = array_replace(roles, 'Thương hiệu', 'Nhà cung cấp') where 'brand' = any(types)`);
export const ensureSupplier = () => (ready ||= (async () => {
  await q(`create table if not exists app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz not null default now())`);
  await q(`create table if not exists supplier_plans (pro_id text primary key references pros(id) on delete cascade,
    paid_until timestamptz, plan_left int not null default 0, updated_at timestamptz not null default now())`);
  await q(`create index if not exists pros_supplier_key_idx on pros ((profile->>'supplierKey'))`);
  await mergeBrandIntoSupplier();
})().catch((e) => { ready = null; throw e; }));

// ---------- Cài đặt gói ----------
export async function planSettings() {
  await ensureSupplier();
  const r = await one("select value from app_settings where key = 'ncc_plan'");
  const s = { ...PLAN_DEFAULT, ...(r?.value || {}) };
  return { ...s, today: priceToday(s) };
}
export async function savePlanSettings(ctx, body = {}) {
  const cur = await planSettings();
  const v = { priceVnd: Math.max(0, int(body.priceVnd) ?? cur.priceVnd), credits: Math.max(1, int(body.credits) ?? cur.credits), perRequest: Math.max(1, int(body.perRequest) ?? cur.perRequest),
    promoVnd: Math.max(0, int(body.promoVnd) ?? cur.promoVnd ?? 0),
    promoFrom: body.promoFrom !== undefined ? isDay(body.promoFrom) : cur.promoFrom, promoTo: body.promoTo !== undefined ? isDay(body.promoTo) : cur.promoTo };
  if (v.promoFrom && v.promoTo && v.promoFrom > v.promoTo) fail(400, 'invalid_dates', 'Ngày bắt đầu khuyến mãi phải trước ngày kết thúc.');
  await tx(async (t) => {
    await t.q(`insert into app_settings (key, value) values ('ncc_plan', $1::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`, [json(v)]);
    await audit(t, ctx, 'ncc_plan_settings', 'ncc_plan', v);
  });
  return { settings: { ...v, today: priceToday(v) } };
}

// ---------- Gói tháng ----------
export async function planOf(t, proId) {
  const r = await t.one('select paid_until, plan_left from supplier_plans where pro_id = $1', [proId]);
  const active = !!(r?.paid_until && new Date(r.paid_until) > new Date());
  return { active, paidUntil: r?.paid_until || null, left: active ? r.plan_left : 0 };
}
// Thu lại credit gói còn dư (hết hạn, hoặc trước khi nạp chu kỳ mới). Không đụng credit mua thêm.
async function dropLeft(t, proId, reason) {
  const r = await t.one('select paid_until, plan_left from supplier_plans where pro_id = $1 for update', [proId]);
  if (!r || r.plan_left <= 0) return;
  if (reason === 'plan_expire' && r.paid_until && new Date(r.paid_until) > new Date()) return;
  const take = Math.min(r.plan_left, await balance(t, proId));
  if (take > 0) await ledger(t, proId, -take, reason, { idem: `${reason}:${proId}:${new Date(r.paid_until || 0).getTime()}` });
  await t.q('update supplier_plans set plan_left = 0, updated_at = now() where pro_id = $1', [proId]);
}
export async function expirePlan(t, proId) {
  const r = await t.one('select paid_until, plan_left from supplier_plans where pro_id = $1', [proId]);
  if (r && r.plan_left > 0 && (!r.paid_until || new Date(r.paid_until) <= new Date())) {
    await lockCredits(t, proId);
    await dropLeft(t, proId, 'plan_expire');
  }
}
// Đơn gói tháng đã thanh toán (topup.markPaid) → đặt lại 100 credit + cộng 1 tháng. idem: một lần mỗi đơn.
export async function applyPlan(t, proId, credits, { idem, ref } = {}) {
  await lockCredits(t, proId);
  if (idem && await t.one('select 1 as ok from credit_ledger where idem_key = $1', [idem])) return null;
  await t.q('insert into supplier_plans (pro_id) values ($1) on conflict do nothing', [proId]);
  await dropLeft(t, proId, 'plan_reset');
  const l = await ledger(t, proId, credits, 'plan_month', { ref, idem });
  await t.q(`update supplier_plans set plan_left = $2, paid_until = greatest(now(), coalesce(paid_until, now())) + interval '1 month', updated_at = now() where pro_id = $1`, [proId, credits]);
  return l;
}
export async function spendPlan(t, proId, cost) {
  if (cost > 0) await t.q('update supplier_plans set plan_left = greatest(0, plan_left - $2), updated_at = now() where pro_id = $1', [proId, cost]);
}
// Điều kiện mở liên hệ của NCC (gọi trong pro.unlock). Trả số credit mỗi yêu cầu (lead combo voucher = 8 credit; thường = 5).
export async function gateUnlock(t, p, settings, req = null) {
  await lockCredits(t, p.id);
  await expirePlan(t, p.id);
  const pl = await planOf(t, p.id);
  if (!pl.active) fail(402, 'plan_required', 'Gia hạn gói NCC tháng (mục Credit) để mở liên hệ khách nhé.');
  if (req?.kind === 'combo_voucher') return comboVoucherCost(req);
  return settings.perRequest;
}
// Lead voucher combo: chỉ tính 8 credit khi SĐT khách đã xác thực (OTP); SĐT chưa xác thực → mở miễn phí.
export const comboVoucherCost = (req) => (req?.scope?.phoneVerified === true ? COMBO_VOUCHER_COST : 0);

// ---------- Định tuyến báo giá theo sản phẩm ----------
// Mẫu từ Bóc tách chỉ có sku 'db:<id>' → tra mã nguồn trong catalog.
export async function resolveItemSupplierKeys(items) {
  const ids = items.filter(i => i?.id && !i.supplierKey && /^db:.+/.test(String(i.sku || '')))
    .map(i => String(i.sku).slice(3));
  try {
    return await supplierKeysForIds(ids);
  } catch (error) {
    console.warn('[quote] catalog supplier lookup failed', { name: error.name, skuCount: ids.length });
    return new Map();
  }
}
// items chưa có người nhận → [{ proId, itemIds, source }]. P = đối tác white-label của kênh hiện tại (hoặc null).
export async function routeItems(t, items, P, byId) {
  const need = items.filter((i) => i && i.id);
  // Dòng Bóc tách mang sẵn danh sách NCC khách tick (supplierKeys, tối đa 3); thẻ sản phẩm/thử đồ: 1 mã (supplierKey hoặc sku 'db:').
  const keysOf = (i) => {
    if (Array.isArray(i.supplierKeys) && i.supplierKeys.length) return [...new Set(i.supplierKeys.slice(0, 3).map((k) => String(k || '').toLowerCase().slice(0, 80)).filter(Boolean))];
    const sku = String(i.sku || '');
    const k = String(i.supplierKey || (sku.startsWith('db:') && byId.get(sku.slice(3))) || '').toLowerCase();
    return k ? [k] : [];
  };
  const keys = [...new Set(need.flatMap(keysOf))];
  if (!keys.length) return [];
  const own = new Set((P?.proId && P.supplierKeys) || []);
  const pros = await t.q(`select p.id, p.profile->>'supplierKey' as k, exists (select 1 from pro_members m where m.pro_id = p.id) as claimed
    from pros p where p.profile->>'supplierKey' = any($1::text[]) and 'supplier' = any(p.types) and ${VISIBLE_SQL}`, [keys]);
  const best = new Map();
  for (const r of pros) { const cur = best.get(r.k); if (!cur || (r.claimed && !cur.claimed)) best.set(r.k, r); }
  const by = new Map();
  for (const i of need) for (const k of keysOf(i)) {
    const proId = own.has(k) ? P.proId : best.get(k)?.id;   // kênh nhúng của chính hãng → đối tác; còn lại → NCC
    const id = String(i.id).slice(0, 60), cur = by.get(proId) || [];
    if (proId && !cur.includes(id)) by.set(proId, [...cur, id]);
  }
  return [...by].map(([proId, itemIds]) => ({ proId, itemIds, source: 'direct' }));
}

// C1-B: NCC chưa nhận tài khoản mà admin đã có email → gửi thư báo có khách hỏi hàng + link nhận tài khoản (tối đa 1 thư / NCC / ngày).
export async function notifyUnclaimed(proIds = [], { code = null } = {}) {
  for (const id of proIds) {
    try {
      const p = await one(`select p.id, p.name, x.emails from pros p join pro_private x on x.pro_id = p.id
        where p.id = $1 and 'supplier' = any(p.types) and not exists (select 1 from pro_members m where m.pro_id = p.id)
          and cardinality(coalesce(x.emails, '{}')) > 0 and coalesce(x.contact_status, '') <> 'tu_choi'`, [id]);
      if (!p) continue;
      if (await one("select 1 as ok from pro_claims where pro_id = $1 and created_at > now() - interval '1 day'", [id])) continue;
      const em = cleanEmail(p.emails[0]); if (!em) continue;
      const tok = token(24);
      await q("insert into pro_claims (pro_id, email, token_hash, created_by, expires_at) values ($1,$2,$3,null, now() + interval '14 days')", [id, em, sha(tok)]);
      await q("update pro_private set contact_status = case when coalesce(contact_status, 'chua_lien_he') = 'chua_lien_he' then 'da_lien_he' else contact_status end where pro_id = $1", [id]);
      const n = (await one(`select count(*)::int as n from request_recipients where pro_id = $1 and status = 'pending'`, [id]))?.n || 1;
      const link = `${siteUrl()}/#/claim/${tok}`;
      await sendMail({ to: em, subject: `Có ${n} khách đang chờ báo giá sản phẩm ${p.name} trên JEGA Living`,
        text: `Chào ${p.name},\n\nKhách trên JEGA Living vừa hỏi giá sản phẩm của bạn${code ? ` (yêu cầu ${code})` : ''}. Hiện có ${n} yêu cầu đang chờ.\n`
          + `Bấm link dưới đây để nhận tài khoản NCC (miễn phí tạo tài khoản), xem yêu cầu và báo giá trực tiếp cho khách:\n\n${link}\n\n`
          + `Link có hiệu lực 14 ngày. Trong lúc chờ, JEGA sẽ gọi lại khách thay bạn.\n\nJEGA Living` });
    } catch (e) { console.error('ncc notify:', e.message); }
  }
}

// ---------- Tạo sẵn hồ sơ NCC từ catalog (A1) ----------
// Mỗi mã nguồn catalog → 1 hồ sơ danh bạ 'ncc-<mã>', công khai ngay (đã chốt 28/11). Chạy lại được: không tạo trùng,
// hồ sơ đã có người nhận chỉ được cập nhật phần số liệu catalog (số mẫu, ảnh, ngành), không đè tên/giới thiệu NCC tự sửa.
export async function syncFromCatalog(ctx) {
  await ensureSupplier();
  const { body } = await listSuppliers(null);
  const sups = body.suppliers || [];
  let created = 0, updated = 0;
  await tx(async (t) => {
    for (const s of sups) {
      if (!s.key) continue;
      const id = nccId(s.key), cat = { supplierKey: s.key, count: s.count, imgs: s.imgs || [], cats: s.cats || [], brands: s.brands || [], website: s.url || null };
      const r = await t.one(`insert into pros (id, source, name, roles, fields, types, areas, avatar, bio, profile, published, projects_done)
          values ($1, 'directory', $2, array['Nhà cung cấp'], $3::text[], array['supplier'], '{}', $4, $5, $6::jsonb, true, 0)
        on conflict (id) do update set profile = coalesce(pros.profile, '{}'::jsonb) || $6::jsonb,
          fields = case when exists (select 1 from pro_members m where m.pro_id = pros.id) then pros.fields else excluded.fields end,
          avatar = coalesce(pros.avatar, excluded.avatar), types = case when 'supplier' = any(pros.types) then pros.types else array_append(pros.types, 'supplier') end
        returning (xmax = 0) as inserted`, [id, s.name, s.cats || [], s.img || null,
        `${s.name} — ${Number(s.count || 0).toLocaleString('vi-VN')} mẫu ${(s.cats || []).slice(0, 3).join(', ').toLowerCase()} trên JEGA Living.`, json(cat)]);
      await t.q("insert into pro_private (pro_id, website, contact_status) values ($1, $2, 'chua_lien_he') on conflict (pro_id) do update set website = coalesce(pro_private.website, excluded.website)", [id, s.url || null]);
      if (r?.inserted) created++; else updated++;
    }
    await audit(t, ctx, 'ncc_sync', 'catalog', { created, updated, total: sups.length });
  });
  return { created, updated, total: sups.length };
}

// ---------- Trang admin "Nhà cung cấp" (A2) ----------
export async function adminList() {
  await ensureSupplier();
  const rows = await q(`select p.id, p.name, p.avatar, p.published, p.verified, p.profile->>'supplierKey' as key, (p.profile->>'count')::int as count,
      p.profile->'cats' as cats, p.profile->>'website' as website, x.contact_status as status, x.emails, x.phone, x.note,
      exists (select 1 from pro_members m where m.pro_id = p.id) as claimed,
      (select count(*)::int from request_recipients r where r.pro_id = p.id and r.status = 'pending') as pending,
      (select count(*)::int from request_recipients r where r.pro_id = p.id) as total,
      (select max(created_at) from pro_claims c where c.pro_id = p.id) as invited_at,
      sp.paid_until, sp.plan_left
    from pros p left join pro_private x on x.pro_id = p.id left join supplier_plans sp on sp.pro_id = p.id
    where 'supplier' = any(p.types) order by pending desc, (p.profile->>'count')::int desc nulls last, p.name`);
  const settings = await planSettings();
  return { suppliers: rows.map((r) => ({ ...r, status: r.claimed ? 'kich_hoat' : STATUS.includes(r.status) ? r.status : 'chua_lien_he',
    planActive: !!(r.paid_until && new Date(r.paid_until) > new Date()) })), settings };
}
export async function adminPatch(ctx, id, body = {}) {
  return tx(async (t) => {
    const p = await t.one("select id from pros where id = $1 and 'supplier' = any(types)", [str(id, 80)]);
    if (!p) fail(404, 'not_found');
    await t.q('insert into pro_private (pro_id) values ($1) on conflict do nothing', [p.id]);
    const ch = {};
    if (body.email !== undefined) { const e = body.email ? cleanEmail(body.email) : null; if (body.email && !e) fail(400, 'invalid_email', 'Email chưa đúng.'); await t.q("update pro_private set emails = case when $2::text is null then '{}'::text[] else array[$2::text] end where pro_id = $1", [p.id, e]); ch.email = e; }
    if (body.phone !== undefined) { await t.q('update pro_private set phone = $2 where pro_id = $1', [p.id, str(body.phone, 30)]); ch.phone = str(body.phone, 30); }
    if (body.note !== undefined) { await t.q('update pro_private set note = $2 where pro_id = $1', [p.id, str(body.note, 2000)]); ch.note = true; }
    if (body.status !== undefined) { if (!STATUS.includes(body.status)) fail(400, 'invalid_status'); await t.q('update pro_private set contact_status = $2 where pro_id = $1', [p.id, body.status]); ch.status = body.status; }
    await audit(t, ctx, 'ncc_patch', p.id, ch);
    return { ok: true, changed: ch };
  });
}

// ---------- Gợi ý liên hệ từ website (A3-B) ----------
const PHONE_RE = /(?:\+?84|0)(?:[\s.\-]?\d){8,10}/g;
const MAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,10}/gi;
async function fetchText(url, ms = 8000, max = 1_500_000) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; JEGA-Living/1.0)', accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' } });
    if (!r.ok) return '';
    return (await r.text()).slice(0, max);
  } catch { return ''; } finally { clearTimeout(tm); }
}
export const safeUrl = (u) => {
  try { const x = new URL(/^https?:\/\//i.test(String(u)) ? u : 'https://' + u); if (!/^https?:$/.test(x.protocol)) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/.test(x.hostname) || !x.hostname.includes('.')) return null; return x; } catch { return null; }
};
export function contactsFrom(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
  const mails = [...new Set([...text.matchAll(MAIL_RE)].map((m) => m[0].toLowerCase()).filter((e) => !/\.(png|jpe?g|gif|webp|svg|css|js)$/.test(e) && !/sentry|example|wixpress|domain\.com|^(no-?reply|do-?not-?reply|mailer-daemon)@/.test(e)))].slice(0, 5);
  const tels = [...html.matchAll(/href=["']tel:([^"']+)/gi)].map((m) => m[1]);
  const phones = [...new Set([...tels, ...(text.replace(/<[^>]+>/g, ' ').match(PHONE_RE) || [])].map((s) => s.replace(/[^\d+]/g, '')).filter((d) => /^(\+?84|0)\d{8,10}$/.test(d)))].slice(0, 5);
  return { emails: mails, phones };
}
export async function scanContact(ctx, id) {
  const p = await one("select p.id, coalesce(x.website, p.profile->>'website') as website from pros p left join pro_private x on x.pro_id = p.id where p.id = $1", [str(id, 80)]);
  if (!p) fail(404, 'not_found');
  const u = safeUrl(p.website); if (!u) return { emails: [], phones: [], website: p.website || null };
  const base = `${u.protocol}//${u.host}`;
  const pages = await Promise.all([base + '/', base + '/lien-he', base + '/contact'].map((x) => fetchText(x, 7000)));
  const all = contactsFrom(pages.join('\n'));
  return { ...all, website: base };
}

// ---------- Đồng bộ sản phẩm từ website NCC (B1) ----------
// Đọc sitemap → lấy tối đa 30 trang sản phẩm → tên, ảnh, giá từ JSON-LD Product / thẻ og. Kết quả vào danh sách sản phẩm của hồ sơ
// (NCC xem lại, sửa/xóa rồi gửi); JEGA duyệt hồ sơ mới hiện cho khách.
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
export function productFrom(html, url) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1].trim());
      const flat = [].concat(j['@graph'] || j).flat();
      const p = flat.find((x) => x && [].concat(x['@type']).some((t) => /^product$/i.test(String(t))));
      if (p?.name) {
        const off = [].concat(p.offers || [])[0] || {};
        const img = [].concat(p.image || [])[0];
        return { name: decode(p.name).slice(0, 140), sku: decode(p.sku || p.mpn || '').slice(0, 60), img: typeof img === 'string' ? img : img?.url || '', price: Number(off.price || off.lowPrice) || null, url };
      }
    } catch { /* JSON-LD hỏng → thử og */ }
  }
  const meta = (k) => decode((new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]+content=["']([^"']+)`, 'i').exec(html) || new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${k}["']`, 'i').exec(html) || [])[1]);
  const type = meta('og:type');
  const name = meta('og:title');
  if (!name || (type && !/product/i.test(type) && !meta('product:price:amount'))) return null;
  return { name: name.slice(0, 140), sku: '', img: meta('og:image'), price: Number(meta('product:price:amount')) || null, url };
}
// Điểm "giống trang sản phẩm" của một đường dẫn: có /san-pham/, mã số, đuôi .html, slug dài; trang tin/danh mục/chính sách bị trừ.
const NOT_PRODUCT = /\/(tin-tuc|blog|news|bai-viet|tag|tags|author|page|gioi-thieu|lien-he|contact|about|chinh-sach|policy|tuyen-dung|cart|gio-hang|checkout|account|login|dang-nhap|wp-|feed|search)\b|\?|\.(jpe?g|png|webp|gif|svg|pdf|zip|xml|css|js)$/i;
export function productScore(h) {
  let path = ''; try { path = new URL(h).pathname; } catch { return -9; }
  if (NOT_PRODUCT.test(h) || path === '/' ) return -9;
  const last = path.split('/').filter(Boolean).at(-1) || '';
  let sc = 0;
  if (/\/(san-pham|product|products|sp|p|item|chi-tiet)\//i.test(path)) sc += 3;
  if (/\.html?$/i.test(path)) sc += 2;
  if (/\d/.test(last)) sc += 2;
  if ((last.match(/-/g) || []).length >= 3) sc += 2;
  if (path.split('/').filter(Boolean).length === 1 && (last.match(/-/g) || []).length >= 4) sc += 1;
  if (/^(danh-muc|category|collections?)$/i.test(path.split('/').filter(Boolean)[0] || '')) sc -= 3;
  if (/\d{4,}|\d+x\d+|\d+(mm|cm)/i.test(last)) sc += 2;   // mã hàng / kích thước trong slug
  if (/uu-dai|khuyen-mai|sale|black-friday|offer|bo-suu-tap|collection|mung-|su-kien|event|huong-dan|cach-|meo-/i.test(last)) sc -= 4;
  return sc;
}
const linksOf = (html, base, host) => [...html.matchAll(/href=["']([^"'#\s]+)["']/gi)].map((m) => { try { return new URL(decode(m[1]), base).href.split('#')[0]; } catch { return null; } })
  .filter((h) => { try { return h && new URL(h).host === host; } catch { return false; } });
export async function crawlSite(site, limit = 30, { budgetMs = 24000 } = {}) {
  const u = safeUrl(site); if (!u) fail(400, 'invalid_url', 'Địa chỉ website chưa đúng.');
  const base = `${u.protocol}//${u.host}`, t0 = Date.now(), left = () => budgetMs - (Date.now() - t0);
  const urls = new Set();
  // 1) sitemap (gồm sitemap con, ưu tiên sitemap sản phẩm)
  const seenMaps = new Set();
  const readMap = async (m, depth = 0) => {
    if (seenMaps.has(m) || seenMaps.size > 6 || left() < 8000) return; seenMaps.add(m);
    const x = await fetchText(m, 10000, 8_000_000); if (!x || !/<(urlset|sitemapindex)/i.test(x)) return;
    const locs = [...x.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((r) => decode(r[1]));
    const maps = locs.filter((l) => /\.xml(\.gz)?$/i.test(l) || /sitemap/i.test(l));
    for (const l of locs) if (!maps.includes(l)) urls.add(l);
    if (depth < 2) for (const s of maps.filter((l) => /product|san-pham/i.test(l)).concat(maps).slice(0, 4)) await readMap(s, depth + 1);
  };
  await readMap(base + '/sitemap.xml');
  if (urls.size < 5) await readMap(base + '/sitemap_index.xml');
  if (urls.size < 5) await readMap(base + '/product-sitemap.xml');
  // 2) ít link sản phẩm → lần theo trang chủ và vài trang danh mục
  const good = () => [...urls].filter((h) => productScore(h) >= 3).length;
  if (good() < limit) {
    const home = await fetchText(base + '/', 8000);
    const l1 = linksOf(home, base, u.host);
    l1.forEach((h) => urls.add(h));
    const cats = [...new Set(l1)].filter((h) => productScore(h) > -9 && productScore(h) < 3).slice(0, 8);
    for (let i = 0; i < cats.length && good() < limit * 2 && left() > 10000; i += 4) {
      const pages = await Promise.all(cats.slice(i, i + 4).map((h) => fetchText(h, 6000)));
      pages.forEach((html, k) => linksOf(html, cats[i + k], u.host).forEach((h) => urls.add(h)));
    }
  }
  // Cùng điểm thì xáo trộn để lấy mẫu rải khắp website (không dồn vào một nhóm trang khuyến mãi).
  const pick = [...urls].map((h) => [h, productScore(h), Math.random()]).filter(([, sc]) => sc > 0).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([h]) => h).slice(0, limit * 3);
  // 3) đọc từng trang: JSON-LD Product / og:product
  const out = [];
  let scanned = 0;
  for (let i = 0; i < pick.length && out.length < limit && left() > 4000; i += 6) {
    const batch = pick.slice(i, i + 6); scanned += batch.length;
    const got = await Promise.all(batch.map(async (h) => { const html = await fetchText(h, Math.min(6000, left())); return html ? productFrom(html, h) : null; }));
    for (const g of got) if (g && !out.some((o) => o.name === g.name)) out.push(g);
  }
  return { site: base, scanned, found: urls.size, products: out.slice(0, limit) };
}

// ---------- Trang NCC công khai (khách lọc sản phẩm theo NCC) ----------
export async function publicInfo(key) {
  await ensureSupplier();
  const k = String(key || '').toLowerCase().slice(0, 80);
  const p = await one(`select p.id, p.name, p.avatar, p.bio, p.verified, p.profile->>'count' as count, p.profile->'cats' as cats, p.profile->>'intro' as intro,
      exists (select 1 from pro_members m where m.pro_id = p.id) as claimed
    from pros p where p.profile->>'supplierKey' = $1 and 'supplier' = any(p.types) and ${VISIBLE_SQL} limit 1`, [k]);
  if (!p) return { supplier: null };
  return { supplier: { id: p.id, key: k, name: p.name, avatar: p.avatar, intro: p.intro || p.bio || '', count: Number(p.count) || 0, cats: p.cats || [], claimed: p.claimed, verified: p.verified || p.claimed } };
}
