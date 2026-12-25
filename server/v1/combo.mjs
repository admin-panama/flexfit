// API nhánh "Trọn gói, dọn vào ngay" — Combo nội thất, Voucher, Cổng NCC & Quản trị.
// Mở rộng từ public/collections.json (seed tự động lần đầu), lưu ở Postgres / PGlite.
import { forgetSiteModules } from '../site-modules.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { q, one, tx } from '../db.mjs';
import { fail, str, int, num, json, sha, phone as cleanPhone, email as cleanEmail, isUuid, audit, maskPhone, maskName } from './util.mjs';
import { ensureComboCols, addRecipient, event, VISIBLE_SQL } from './core.mjs';
import { myPro } from './pro.mjs';
import * as NCC from './supplier.mjs';
import * as Auth from './auth.mjs';
import { upsertHome } from './customer.mjs';
import { sendMail, mailSiteUrl } from '../mail.mjs';
import { sendComboVoucherSms } from '../speedsms.mjs';
import { scrapeComboUrl } from './combo-scraper.mjs';
import { publicUrl } from '../safe-fetch.mjs';
import {
  UNIT_TYPE_IDS, UNIT_MAP, ROOM_IDS, ROOM_LABEL, TIER_IDS, TIER_LABEL,
  DEFAULT_THRESHOLDS, COMBO_LEAD_CREDITS, VOUCHER_DEDUP_DAYS, DELIVERY_OPTIONS,
  normalizeRoom, bathThresholdsFromPrices, tierOfSet, tierOfBundle, formatVnd, formatVoucherValue, composeHouse, scaleBath,
} from '../../public/js/combo-rules.js';

const notifyTo = () => (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase();
import { needStaff } from './staff.mjs';
const needAdmin = (ctx) => { if (!ctx.account?.roles?.includes('admin')) fail(403, 'admin_only', 'Chỉ dành cho quản trị Flexfit.'); return ctx.account; };
const needProLogin = (ctx) => { if (!ctx.account?.email) fail(401, 'login_required', 'Bạn đăng nhập bằng email trước nhé.'); return ctx.account; };
// Ảnh combo: chỉ ảnh có sẵn trên site (/assets/…), ảnh đã tải lên JEGA (/api/v1/media/<uuid>) hoặc URL http(s) công khai.
const MEDIA_IMG = /^\/api\/v1\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASSET_IMG = /^\/assets\/(?!.*\.\.)[\w\-./]+\.(jpe?g|png|webp)$/i;
export const cleanImage = (v) => {
  const s = str(v, 600);
  if (!s) return null;
  if (MEDIA_IMG.test(s) || ASSET_IMG.test(s)) return s;
  return publicUrl(s)?.href || null;
};
const escHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Nội dung combo được white-label trước khi trả về trang khách Flexfit.
function withoutMohoText(value) {
  if (typeof value === 'string') return value.replace(/\bMOHO\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  if (Array.isArray(value)) return value.map(withoutMohoText);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, /url|image|src/i.test(key) ? child : withoutMohoText(child)]));
  }
  return value;
}
const comboSupplierName = (key, name) => String(key || '').toLowerCase() === 'moho' ? 'Flexfit' : (name || String(key || '').toUpperCase());

// ---------- Seed mặc định từ public/collections.json + 15 combo căn ----------
const SEED_BUNDLES = [
  // Studio (Khách + Ngủ)
  { id: 'bundle-moho-studio-tiet-kiem', unit_type: 'studio', name: 'Combo Studio Tiết kiệm', set_ids: ['moho-1051227059', 'moho-1075587100'] },
  { id: 'bundle-moho-studio-tieu-chuan', unit_type: 'studio', name: 'Combo Studio Tiêu chuẩn', set_ids: ['moho-1052215152', 'moho-1075272195'] },
  { id: 'bundle-moho-studio-thoai-mai', unit_type: 'studio', name: 'Combo Studio Thoải mái', set_ids: ['moho-1067512205', 'moho-1064442721'] },
  // 1PN (Khách + Ngủ + Ăn)
  { id: 'bundle-moho-1pn-tiet-kiem', unit_type: '1pn', name: 'Combo 1PN Tiết kiệm', set_ids: ['moho-1051227059', 'moho-1075587100', 'moho-1077502081'] },
  { id: 'bundle-moho-1pn-tieu-chuan', unit_type: '1pn', name: 'Combo 1PN Tiêu chuẩn', set_ids: ['moho-1052215375', 'moho-1075272195', 'moho-1076941323'] },
  { id: 'bundle-moho-1pn-thoai-mai', unit_type: '1pn', name: 'Combo 1PN Thoải mái', set_ids: ['moho-1067512205', 'moho-1064442721', 'moho-1076783974'] },
  // 2PN (Khách + 2 Ngủ + Ăn)
  { id: 'bundle-moho-2pn-tiet-kiem', unit_type: '2pn', name: 'Combo 2PN Tiết kiệm', set_ids: ['moho-1051227059', 'moho-1075587100', 'moho-1075587201', 'moho-1077502081'] },
  { id: 'bundle-moho-2pn-tieu-chuan', unit_type: '2pn', name: 'Combo 2PN Tiêu chuẩn', set_ids: ['moho-1052215375', 'moho-1075272195', 'moho-1075272058', 'moho-1076941323'] },
  { id: 'bundle-moho-2pn-thoai-mai', unit_type: '2pn', name: 'Combo 2PN Thoải mái', set_ids: ['moho-1056008838', 'moho-1064442721', 'moho-1064442721', 'moho-1076783974'] },
  // 3PN (Khách + 3 Ngủ + Ăn)
  { id: 'bundle-moho-3pn-tiet-kiem', unit_type: '3pn', name: 'Combo 3PN Tiết kiệm', set_ids: ['moho-1051227059', 'moho-1075587100', 'moho-1075587201', 'moho-1075587100', 'moho-1077502081'] },
  { id: 'bundle-moho-3pn-tieu-chuan', unit_type: '3pn', name: 'Combo 3PN Tiêu chuẩn', set_ids: ['moho-1052215375', 'moho-1075272195', 'moho-1075272058', 'moho-1075272195', 'moho-1076941323'] },
  { id: 'bundle-moho-3pn-thoai-mai', unit_type: '3pn', name: 'Combo 3PN Thoải mái', set_ids: ['moho-1056008838', 'moho-1064442721', 'moho-1064442721', 'moho-1064442721', 'moho-1076784212'] },
];
// 17/12: Nhà phố / nhà tầng (Khách + 4 Ngủ + Ăn) — seed riêng một lần, kể cả CSDL đã có dữ liệu
const SEED_BUNDLES_NHAPHO = [
  { id: 'bundle-moho-nhapho-tiet-kiem', unit_type: 'nhapho', name: 'Combo Nhà phố Tiết kiệm', set_ids: ['moho-1051227059', 'moho-1075587100', 'moho-1075587201', 'moho-1075587100', 'moho-1075587201', 'moho-1077502081'] },
  { id: 'bundle-moho-nhapho-tieu-chuan', unit_type: 'nhapho', name: 'Combo Nhà phố Tiêu chuẩn', set_ids: ['moho-1052215375', 'moho-1075272195', 'moho-1075272058', 'moho-1075272195', 'moho-1075272058', 'moho-1076941323'] },
  { id: 'bundle-moho-nhapho-thoai-mai', unit_type: 'nhapho', name: 'Combo Nhà phố Thoải mái', set_ids: ['moho-1056008838', 'moho-1064442721', 'moho-1064442721', 'moho-1064442721', 'moho-1064442721', 'moho-1076784212'] },
];
async function seedNhaPho() {
  const flag = await one(`insert into app_settings (key, value) values ('combo_seed_nhapho', '{}'::jsonb) on conflict (key) do nothing returning key`);
  if (!flag) return;
  const ids = [...new Set(SEED_BUNDLES_NHAPHO.flatMap((b) => b.set_ids))];
  const rows = await q('select id, room, tier from combo_sets where id = any($1::text[])', [ids]);
  const setMap = new Map(rows.map((r) => [r.id, r]));
  const shomeIds = (await q("select id from combo_sets where room = 'tam' and supplier_key = 'shome' and status = 'live' order by created_at, id limit 6")).map((r) => r.id);
  for (const b of SEED_BUNDLES_NHAPHO) {
    const sets = b.set_ids.map((id) => setMap.get(id));
    if (sets.some((x) => !x)) continue;
    await q(`insert into combo_bundles (id, supplier_key, supplier_name, unit_type, set_ids, addon_set_ids, tier, name, delivery_days, status, created_by)
      values ($1,'moho','MOHO',$2,$3::text[],$4::text[],$5,$6,7,'live','admin') on conflict (id) do nothing`,
      [b.id, b.unit_type, b.set_ids, shomeIds, tierOfBundle(sets), b.name]);
  }
}

let seeded = null;
export function resetComboSeed() { seeded = null; }

export async function ensureCombo() {
  await ensureComboCols();
  if (seeded) return seeded;
  seeded = (async () => {
    // 17/12: bỏ danh sách tên dòng ("· MOHO Narvik, VLINE…") khỏi tên gói combo căn MOHO đã seed
    await q("update combo_bundles set name = regexp_replace(name, ' · MOHO .*$', ''), updated_at = now() where id like 'bundle-moho-%' and name like '% · MOHO %'");
    // Số phòng nhà phố do khách khai trên trang chi tiết → tên gói không gắn cứng 4PN
    await q("update combo_bundles set name = replace(name, 'Nhà phố 4PN ', 'Nhà phố '), updated_at = now() where id like 'bundle-moho-nhapho-%' and name like '%Nhà phố 4PN %'");
    const cnt = await one('select count(*)::int as n from combo_sets');
    if (cnt && cnt.n > 0) { await seedNhaPho(); return true; }
    const raw = JSON.parse(fs.readFileSync(new URL('../../public/collections.json', import.meta.url), 'utf8'));
    const bathPrices = raw.filter((x) => normalizeRoom(x.room, x.name) === 'tam').map((x) => x.priceVnd);
    const thresholds = { ...DEFAULT_THRESHOLDS, bath: bathThresholdsFromPrices(bathPrices) };
    // Lưu cài đặt mặc định (bật trên trang chủ) nếu chưa có
    await q(`insert into app_settings (key, value) values ('combo_settings', $1::jsonb) on conflict (key) do nothing`,
      [json({ showOnHome: true, thresholds })]);
    const setMap = new Map();
    for (const c of raw) {
      const room = normalizeRoom(c.room, c.name);
      const supplierKey = String(c.brand || 'jega').toLowerCase().replace(/[^a-z0-9-]/g, '-');
      const supplierName = c.brand || 'Flexfit';
      const tier = tierOfSet(c.priceVnd, room, thresholds);
      const imgs = Array.isArray(c.images) && c.images.length ? c.images : [c.image].filter(Boolean);
      const items = Array.isArray(c.items) ? c.items : [];
      const row = { id: c.id, supplier_key: supplierKey, supplier_name: supplierName, room, name: c.name, image: c.image, images: imgs, items, price_vnd: c.priceVnd || null, list_price_vnd: c.listPriceVnd || null, price_checked_at: c.priceCheckedAt || c.collectedAt || null, tier };
      setMap.set(c.id, row);
      await q(`insert into combo_sets (id, supplier_key, supplier_name, room, name, image, images, items, price_vnd, list_price_vnd, price_checked_at, tier, delivery_days, source_url, description, status, created_by)
        values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,'live','admin') on conflict (id) do nothing`,
        [row.id, row.supplier_key, row.supplier_name, row.room, row.name, row.image, json(row.images), json(row.items),
          row.price_vnd, row.list_price_vnd, row.price_checked_at, row.tier, supplierKey === 'shome' ? 3 : 7, c.source || null, c.description || '']);
    }
    const shomeIds = raw.filter((x) => normalizeRoom(x.room, x.name) === 'tam').map((x) => x.id);
    for (const b of SEED_BUNDLES) {
      const sets = b.set_ids.map((id) => setMap.get(id)).filter(Boolean);
      if (!sets.length) continue;
      const tier = tierOfBundle(sets);
      await q(`insert into combo_bundles (id, supplier_key, supplier_name, unit_type, set_ids, addon_set_ids, tier, name, delivery_days, status, created_by)
        values ($1,'moho','MOHO',$2,$3::text[],$4::text[],$5,$6,7,'live','admin') on conflict (id) do nothing`,
        [b.id, b.unit_type, b.set_ids, shomeIds.slice(0, 6), tier, b.name]);
    }
    await seedNhaPho();
    return true;
  })().catch((e) => { seeded = null; throw e; });
  return seeded;
}

// ---------- Cài đặt & tiện ích định dạng ----------
export async function getComboSettings() {
  await ensureCombo();
  const r = await one("select value from app_settings where key = 'combo_settings'");
  const v = r?.value || {};
  const thresholds = {
    room: { lowMax: Number(v.thresholds?.room?.lowMax) || DEFAULT_THRESHOLDS.room.lowMax, midMax: Number(v.thresholds?.room?.midMax) || DEFAULT_THRESHOLDS.room.midMax },
    bath: { lowMax: Number(v.thresholds?.bath?.lowMax) || DEFAULT_THRESHOLDS.bath.lowMax, midMax: Number(v.thresholds?.bath?.midMax) || DEFAULT_THRESHOLDS.bath.midMax },
  };
  return { showOnHome: v.showOnHome === true, thresholds };
}

function resolveVoucher({ bundleId, setId, supplierKey }, vouchers = []) {
  const active = vouchers.filter((v) => v.active !== false);
  const hit = (bundleId && active.find((v) => v.scope === 'bundle' && v.ref_id === bundleId))
    || (setId && active.find((v) => v.scope === 'set' && v.ref_id === setId))
    || (supplierKey && active.find((v) => v.scope === 'supplier' && v.ref_id.toLowerCase() === String(supplierKey).toLowerCase()));
  if (!hit) {
    return {
      id: null, kind: 'pending', value: 0,
      label: 'Ưu đãi riêng cho khách Flexfit',
      conditions: 'Chuyên viên báo mức ưu đãi trong 4 giờ làm việc',
      validDays: 30, setBy: 'admin', pending: true,
    };
  }
  return {
    id: hit.id, kind: hit.kind, value: Number(hit.value) || 0,
    label: formatVoucherValue(hit),
    conditions: hit.conditions || (hit.kind === 'pending' ? 'Chuyên viên báo mức ưu đãi trong 4 giờ làm việc' : 'Áp dụng khi đặt mua combo qua Flexfit'),
    validDays: Number(hit.valid_days) || 30, setBy: hit.set_by, pending: hit.kind === 'pending',
  };
}

function formatSet(s, vouchers) {
  const items = Array.isArray(s.items) ? s.items : [];
  const images = Array.isArray(s.images) && s.images.length ? s.images : [s.image].filter(Boolean);
  return {
    id: s.id, kind: 'set', supplierKey: s.supplier_key, supplierName: comboSupplierName(s.supplier_key, s.supplier_name),
    room: s.room, roomLabel: ROOM_LABEL[s.room] || s.room, name: withoutMohoText(s.name),
    image: s.image || images[0] || '', images, items: withoutMohoText(items),
    itemCount: items.reduce((sum, x) => sum + Math.max(1, Number(x.qty) || 1), 0),
    priceVnd: s.price_vnd != null ? Number(s.price_vnd) : null,
    listPriceVnd: s.list_price_vnd != null ? Number(s.list_price_vnd) : null,
    priceCheckedAt: s.price_checked_at ? String(s.price_checked_at).slice(0, 10) : null,
    tier: s.tier_override || s.tier || 'tieu_chuan',
    tierAuto: s.tier || 'tieu_chuan',
    tierOverride: s.tier_override || null,
    tierLabel: TIER_LABEL[s.tier_override || s.tier || 'tieu_chuan'] || '',
    deliveryDays: Number(s.delivery_days) || 7,
    sourceUrl: s.source_url || '', description: withoutMohoText(s.description || ''),
    status: s.status, rejectReason: s.reject_reason || null, createdBy: s.created_by,
    voucher: resolveVoucher({ setId: s.id, supplierKey: s.supplier_key }, vouchers),
  };
}

function formatBundle(b, setMap, vouchers) {
  const sets = (b.set_ids || []).map((id) => setMap.get(id)).filter(Boolean);
  // Thiếu bộ nào (NCC đang sửa → chờ duyệt, hoặc đã ẩn) thì combo căn không đủ phòng, giá thấp hơn thực tế → không bán.
  const complete = sets.length > 0 && sets.length === (b.set_ids || []).length;
  const totalVnd = sets.reduce((sum, s) => sum + (Number(s.priceVnd) || 0), 0);
  const listTotalVnd = sets.reduce((sum, s) => sum + (Number(s.listPriceVnd || s.priceVnd) || 0), 0);
  const itemCount = sets.reduce((sum, s) => sum + (Number(s.itemCount) || 0), 0);
  const checkedDates = sets.map((s) => s.priceCheckedAt).filter(Boolean).sort();
  const images = sets.map((s) => ({ src: s.image, room: s.room, roomLabel: s.roomLabel, setId: s.id, setName: s.name })).filter((x) => x.src);
  const tierAuto = tierOfBundle(sets);
  const tier = b.tier_override || b.tier || tierAuto;
  return {
    id: b.id, kind: 'bundle', supplierKey: b.supplier_key, supplierName: comboSupplierName(b.supplier_key, b.supplier_name),
    unitType: b.unit_type, unitLabel: UNIT_MAP[b.unit_type]?.label || b.unit_type,
    name: withoutMohoText(b.name), setIds: b.set_ids || [], addonSetIds: b.addon_set_ids || [],
    sets, complete, image: images[0]?.src || '', images,
    priceVnd: totalVnd || null,
    listPriceVnd: listTotalVnd > totalVnd ? listTotalVnd : null,
    priceCheckedAt: checkedDates.at(-1) || null,
    itemCount,
    tier, tierAuto, tierOverride: b.tier_override || null,
    tierLabel: TIER_LABEL[tier] || '',
    deliveryDays: Number(b.delivery_days) || Math.max(7, ...sets.map((s) => s.deliveryDays || 7)),
    status: b.status, rejectReason: b.reject_reason || null, createdBy: b.created_by,
    voucher: resolveVoucher({ bundleId: b.id, supplierKey: b.supplier_key }, vouchers),
  };
}

// Kênh đối tác white-label: ẩn combo của hãng khác nếu đối tác độc quyền ngành nội thất rời / TBVS
function visibleForPartner(partner, supplierKey, room) {
  if (!partner?.segments?.length) return true;
  if ((partner.supplierKeys || []).includes(String(supplierKey || '').toLowerCase())) return true;
  if (room === 'tam' && partner.segments.includes('tbvs')) return false;
  if (room !== 'tam' && partner.segments.includes('noithat')) return false;
  return true;
}

// ---------- API Công khai phía khách ----------
export async function publicConfig() {
  const settings = await getComboSettings();
  const rentRows = await q('select province, unit_type as "unitType", empty_rent_vnd as "emptyRentVnd", furnished_rent_vnd as "furnishedRentVnd", note from rent_reference order by province, unit_type');
  return {
    showOnHome: settings.showOnHome,
    thresholds: settings.thresholds,
    rentReference: rentRows.map((r) => ({ ...r, emptyRentVnd: r.emptyRentVnd != null ? Number(r.emptyRentVnd) : null, furnishedRentVnd: r.furnishedRentVnd != null ? Number(r.furnishedRentVnd) : null })),
  };
}

export async function publicList(ctx, qy = {}) {
  const settings = await getComboSettings();
  const [setRows, bundleRows, voucherRows, rentRows] = await Promise.all([
    q("select * from combo_sets where status = 'live' order by room, price_vnd asc nulls last, name"),
    q("select * from combo_bundles where status = 'live' order by unit_type, id"),
    q('select * from combo_vouchers where active = true order by updated_at desc'),
    q('select province, unit_type as "unitType", empty_rent_vnd as "emptyRentVnd", furnished_rent_vnd as "furnishedRentVnd", note from rent_reference order by province, unit_type'),
  ]);
  const P = ctx.partner;
  const sets = setRows.map((s) => formatSet(s, voucherRows)).filter((s) => visibleForPartner(P, s.supplierKey, s.room));
  const setMap = new Map(sets.map((s) => [s.id, s]));
  const bundles = bundleRows.map((b) => formatBundle(b, setMap, voucherRows))
    .filter((b) => b.complete && visibleForPartner(P, b.supplierKey, 'khach'))
    .sort((a, b) => (a.priceVnd || 0) - (b.priceVnd || 0));
  const unit = UNIT_TYPE_IDS.includes(qy.unit) ? qy.unit : null;
  const tier = TIER_IDS.includes(qy.tier) ? qy.tier : null;
  const room = ROOM_IDS.includes(qy.room) ? qy.room : null;
  return {
    settings,
    bundles: bundles.filter((b) => (!unit || b.unitType === unit) && (!tier || b.tier === tier)),
    sets: sets.filter((s) => (!room || s.room === room) && (!tier || s.tier === tier)),
    allBundlesCount: bundles.length,
    allSetsCount: sets.length,
    rentReference: rentRows.map((r) => ({ ...r, emptyRentVnd: r.emptyRentVnd != null ? Number(r.emptyRentVnd) : null, furnishedRentVnd: r.furnishedRentVnd != null ? Number(r.furnishedRentVnd) : null })),
  };
}

export async function publicDetail(ctx, id) {
  await ensureCombo();
  const cleanId = str(id, 100);
  if (!cleanId) fail(404, 'not_found');
  const [setRows, bundleRows, voucherRows, rentRows] = await Promise.all([
    q("select * from combo_sets where status = 'live'"),
    q("select * from combo_bundles where status = 'live'"),
    q('select * from combo_vouchers where active = true order by updated_at desc'),
    q('select province, unit_type as "unitType", empty_rent_vnd as "emptyRentVnd", furnished_rent_vnd as "furnishedRentVnd", note from rent_reference order by province, unit_type'),
  ]);
  const P = ctx.partner;
  const sets = setRows.map((s) => formatSet(s, voucherRows)).filter((s) => visibleForPartner(P, s.supplierKey, s.room));
  const setMap = new Map(sets.map((s) => [s.id, s]));
  const bathAddons = sets.filter((s) => s.room === 'tam').sort((a, b) => (a.priceVnd || 0) - (b.priceVnd || 0));

  const bRow = bundleRows.find((b) => b.id === cleanId);
  if (bRow) {
    const bundle = formatBundle(bRow, setMap, voucherRows);
    if (!bundle.complete || !visibleForPartner(P, bundle.supplierKey, 'khach')) fail(404, 'not_found', 'Combo này đang được cập nhật, bạn xem combo khác nhé.');
    const siblings = bundleRows.filter((x) => x.unit_type === bRow.unit_type && x.supplier_key === bRow.supplier_key)
      .map((x) => formatBundle(x, setMap, voucherRows)).filter((x) => x.complete);
    return {
      item: bundle,
      bathAddons,
      siblings,
      rentReference: rentRows.map((r) => ({ ...r, emptyRentVnd: r.emptyRentVnd != null ? Number(r.emptyRentVnd) : null, furnishedRentVnd: r.furnishedRentVnd != null ? Number(r.furnishedRentVnd) : null })),
    };
  }
  const setItem = setMap.get(cleanId);
  if (!setItem) fail(404, 'not_found', 'Không tìm thấy combo này.');
  return {
    item: setItem,
    bathAddons: setItem.room === 'tam' ? [] : bathAddons,
    siblings: [],
    rentReference: rentRows.map((r) => ({ ...r, emptyRentVnd: r.emptyRentVnd != null ? Number(r.emptyRentVnd) : null, furnishedRentVnd: r.furnishedRentVnd != null ? Number(r.furnishedRentVnd) : null })),
  };
}

// ---------- Sinh mã voucher duy nhất JG-XXXXXX ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function makeVoucherCode() {
  const bytes = crypto.randomBytes(6);
  let out = 'JG-';
  for (let i = 0; i < 6; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

// Định tuyến lead combo:
// 1) Kênh đối tác white-label (/<slug>) có proId → giao đối tác (source='partner', miễn phí, không trừ credit).
// 2) Bản chung → tìm hồ sơ Pro NCC theo supplierKey (ưu tiên đã nhận tài khoản).
//    - Đã nhận tài khoản → NCC (sla_owner='pro', mở lead trừ 8 credit).
//    - Chưa nhận tài khoản → NCC (sla_owner='jega', JEGA gọi thay SLA 4h làm việc).
//    - Chưa có hồ sơ NCC → JEGA nhận (jega_handles).
async function resolveComboRecipient(t, supplierKey, P) {
  if (P?.proId) {
    const owns = (P.supplierKeys || []).includes(String(supplierKey || '').toLowerCase());
    if (owns || P.exclusivePros || !P.segments?.length) {
      return { proId: P.proId, source: 'partner', partnerFree: true };
    }
  }
  const key = String(supplierKey || '').toLowerCase();
  const rows = await t.q(`select p.id, exists (select 1 from pro_members m where m.pro_id = p.id) as claimed
    from pros p where lower(p.profile->>'supplierKey') = $1 and 'supplier' = any(p.types) and ${VISIBLE_SQL}
    order by claimed desc, p.id asc limit 1`, [key]);
  if (rows.length) return { proId: rows[0].id, source: 'direct', claimed: rows[0].claimed, partnerFree: false };
  return null;
}

// Khách bấm "Nhận ngay voucher ưu đãi của combo này" (không bắt đăng nhập).
export async function claimVoucher(ctx, body = {}) {
  await ensureCombo();
  const comboId = str(body.comboId, 100);
  const addonSetId = str(body.addonSetId, 100) || null;
  const mode = body.mode === 'rent' ? 'rent' : 'live';
  const rawPhone = cleanPhone(body.phone);
  const province = str(body.province, 80);
  const address = str(body.address, 200);
  const name = str(body.name, 80) || null;
  const email = body.email ? cleanEmail(body.email) : null;
  const referralCode = str(body.referralCode, 64) || null;
  if (!comboId) fail(400, 'invalid_combo', 'Vui lòng chọn combo trước.');
  if (!rawPhone) fail(400, 'invalid_phone', 'Bạn nhập số điện thoại hợp lệ nhé.');
  if (!province) fail(400, 'province_required', 'Bạn chọn tỉnh/thành nhé.');
  if (!address) fail(400, 'address_required', 'Bạn nhập tên dự án hoặc địa chỉ nhé.');
  if (body.email && !email) fail(400, 'invalid_email', 'Email chưa đúng định dạng.');
  // Đồng ý phải do khách tự tick (NĐ 13/2023): server không tự điền thay.
  const consentText = str(body.consentText, 400);
  if (body.consent !== true || !consentText) fail(400, 'consent_required', 'Bạn tick ô đồng ý để nhận mã voucher nhé.');

  // Khách chưa đăng nhập → tự tạo phiên khách ẩn danh nếu chưa có cookie
  let account = ctx.account;
  let newCookies = [];
  if (!account) {
    const g = await Auth.guestLogin(ctx);
    account = g.account;
    if (g.cookie) newCookies = [g.cookie];
  }

  // SĐT đã xác thực = tài khoản đang đăng nhập đã xác minh đúng số này bằng OTP. Chưa xác thực → NCC mở lead miễn phí.
  const vnPhone = (v) => String(v || '').replace(/^\+?84/, '0');
  const phoneVerified = !!(account.phone_verified_at && account.phone && vnPhone(account.phone) === vnPhone(rawPhone));
  const phoneHash = sha('phone:' + rawPhone);
  const ipHash = ctx.ip ? sha('ip:' + ctx.ip) : null;
  const P = ctx.partner || null;

  const result = await tx(async (t) => {
    if (ipHash) await t.q("select pg_advisory_xact_lock(hashtext('voucher-ip'), hashtext($1))", [ipHash]);
    await t.q("select pg_advisory_xact_lock(hashtext('voucher-phone'), hashtext($1))", [phoneHash]);
    // 1) Tải combo (bundle hoặc set)
    const vouchers = await t.q('select * from combo_vouchers where active = true order by updated_at desc');
    const bRow = await t.one("select * from combo_bundles where id = $1 and status = 'live'", [comboId]);
    let target = null, bundleId = null, setId = null;
    if (bRow) {
      // Cùng bộ lọc với trang khách (chỉ bộ live): giá trong voucher/lead = giá khách đã thấy.
      const sRows = await t.q("select * from combo_sets where id = any($1::text[]) and status = 'live'", [bRow.set_ids || []]);
      const sMap = new Map(sRows.map((s) => [s.id, formatSet(s, vouchers)]));
      target = formatBundle(bRow, sMap, vouchers);
      if (!target.complete) fail(404, 'combo_not_found', 'Combo này đang được cập nhật, bạn xem combo khác nhé.');
      bundleId = bRow.id;
    } else {
      const sRow = await t.one("select * from combo_sets where id = $1 and status = 'live'", [comboId]);
      if (!sRow) fail(404, 'combo_not_found', 'Combo không tồn tại hoặc đã ngừng hiển thị.');
      target = formatSet(sRow, vouchers);
      setId = sRow.id;
    }

    let addon = null;
    if (addonSetId) {
      const aRow = await t.one("select * from combo_sets where id = $1 and room = 'tam' and status = 'live'", [addonSetId]);
      if (aRow) addon = formatSet(aRow, vouchers);
    }
    // Nhà phố / nhà tầng: tính lại theo số phòng khách khai (phòng ngủ, sinh hoạt chung, phòng tắm)
    if (target.unitType === 'nhapho') {
      target = composeHouse(target, body.house);
      if (addon) addon = scaleBath(addon, target.house.baths);
    }
    const splitAddon = !!(addon && String(addon.supplierKey || '').toLowerCase() !== String(target.supplierKey || '').toLowerCase());
    const sameSupplierAddon = addon && !splitAddon ? addon : null;

    let cachedHomeId = null;
    const ensureHome = async () => {
      if (cachedHomeId) return cachedHomeId;
      cachedHomeId = await upsertHome(t, account.id, {
        key: str(body.homeKey, 80) || 'combo-' + (bundleId || setId),
        name: str(body.homeName, 120) || (target.unitLabel ? `Căn hộ ${target.unitLabel}` : 'Ngôi nhà của tôi'),
        facts: {
          location: { value: province, source: 'user', confirmed: true },
          address: { value: address, source: 'user', confirmed: true },
          purpose: { value: mode === 'rent' ? 'Cho thuê' : 'Để ở', source: 'user', confirmed: true },
          ...(target.unitType ? { bedrooms: { value: target.house?.bedrooms ?? UNIT_MAP[target.unitType]?.bedrooms ?? null, source: 'user', confirmed: true } } : {}),
          ...(target.house ? { bathrooms: { value: target.house.baths, source: 'user', confirmed: true } } : {}),
        },
        flows: {},
      }, P?.slug || null);
      return cachedHomeId;
    };

    const contact = { name, phone: rawPhone, email, address, ...(referralCode ? { referralCode } : {}) };
    if (referralCode) {
      await Auth.ensurePwCols();
      await t.q('update accounts set referral_code = $2 where id = $1', [account.id, referralCode]);
    }

    // Cấp mã & tạo lead riêng cho từng nhà cung cấp (nếu khách chọn kèm + Nhà tắm từ NCC khác → mỗi NCC nhận đúng phần của mình).
    const issueForTarget = async ({ itemObj, itemBundleId, itemSetId, bundledAddon = null, isAddonSplit = false }) => {
      // Chống trùng 30 ngày: cùng SĐT + cùng combo/bộ → trả lại mã cũ, không tạo lead mới, không trừ credit lần nữa
      const dup = await t.one(`select * from voucher_codes
        where phone_hash = $1 and (($2::text is not null and bundle_id = $2) or ($3::text is not null and set_id = $3))
          and issued_at > now() - make_interval(days => $4)
        order by issued_at desc limit 1`, [phoneHash, itemBundleId, itemSetId, VOUCHER_DEDUP_DAYS]);
      if (dup) {
        // Ai nhập SĐT của người khác chỉ thấy "đã cấp trước đó" — mã đầy đủ và mã yêu cầu chỉ trả cho chính tài khoản đã nhận.
        const own = !!(dup.request_id && await t.one('select 1 as ok from requests where id = $1 and account_id = $2', [dup.request_id, account.id]));
        return {
          duplicate: true,
          requestId: own ? dup.request_id : null,
          reqCode: null,
          recipient: null,
          voucher: {
            code: own ? dup.code : `${dup.code.slice(0, 3)}••••${dup.code.slice(-2)}`, masked: !own,
            comboId: itemObj.id, comboName: dup.combo_name || itemObj.name,
            supplierKey: dup.supplier_key || itemObj.supplierKey,
            supplierName: itemObj.supplierName,
            ...(dup.voucher_snapshot || itemObj.voucher),
            isAddon: isAddonSplit,
            issuedAt: dup.issued_at, expiresAt: dup.expires_at,
            redeemedAt: dup.redeemed_at,
          },
        };
      }

      // Chặn spam (mỗi mã mới tốn 1 SMS + 1 lead): tối đa 6 mã mới / SĐT / 24 giờ và 10 mã mới / IP / giờ.
      const recent = await t.one(`select
          count(*) filter (where phone_hash = $1 and issued_at > now() - interval '24 hours')::int as by_phone,
          count(*) filter (where $2::text is not null and ip_hash = $2 and issued_at > now() - interval '1 hour')::int as by_ip
        from voucher_codes where phone_hash = $1 or ($2::text is not null and ip_hash = $2)`, [phoneHash, ipHash]);
      if (recent && (recent.by_phone >= 6 || recent.by_ip >= 10)) fail(429, 'too_many', 'Bạn đã nhận nhiều voucher. Bạn thử lại sau nhé.');

      // Sinh mã JG-XXXXXX không trùng
      let code = null;
      for (let i = 0; i < 8; i++) {
        const candidate = makeVoucherCode();
        if (!(await t.one('select 1 as ok from voucher_codes where code = $1', [candidate]))) { code = candidate; break; }
      }
      if (!code) fail(500, 'code_gen_failed', 'Chưa tạo được mã voucher, bạn thử lại nhé.');

      const v = itemObj.voucher;
      const totalVnd = (Number(itemObj.priceVnd) || 0) + (Number(bundledAddon?.priceVnd) || 0);
      const issuedAt = new Date();
      const expiresAt = new Date(issuedAt.getTime() + (v.validDays || 30) * 86400e3);
      const homeId = await ensureHome();
      const reqCode = 'CB-' + crypto.randomBytes(3).toString('hex').toUpperCase();

      const itemsList = [{ id: itemObj.id, desc: itemObj.name, supplier: itemObj.supplierName, supplierKey: itemObj.supplierKey, priceVnd: Number(itemObj.priceVnd) || 0 }];
      if (bundledAddon) itemsList.push({ id: bundledAddon.id, desc: bundledAddon.name, supplier: bundledAddon.supplierName, supplierKey: bundledAddon.supplierKey, priceVnd: Number(bundledAddon.priceVnd) || 0 });

      const scope = {
        comboId: itemObj.id, comboKind: itemBundleId ? 'bundle' : 'set', comboName: itemObj.name,
        supplierKey: itemObj.supplierKey, supplierName: itemObj.supplierName,
        unitType: itemObj.unitType || target.unitType || null, tier: itemObj.tier,
        addonSetId: bundledAddon?.id || null, addonName: bundledAddon?.name || null,
        isAddon: isAddonSplit, house: target.house || null,
        totalVnd, mode, province, address, phoneVerified,
        voucherCode: code, voucherLabel: v.label, voucherKind: v.kind, voucherValue: v.value,
        voucherConditions: v.conditions, voucherExpiresAt: expiresAt.toISOString(),
      };
      const leadMeta = {
        city: province,
        title: `${isAddonSplit ? 'Combo Nhà tắm' : 'Combo'} · Voucher ${code} · ${itemObj.name}`,
        homeType: target.unitLabel || 'Căn hộ',
        budget: totalVnd ? [Math.round(totalVnd / 1e6), Math.round(totalVnd / 1e6)] : null,
      };

      const req = await t.one(`insert into requests (home_id, account_id, kind, status, items, scope, contact, consent_at, consent_text, code, lead, credits_cost, note, partner)
        values ($1,$2,'combo_voucher','sent',$3::jsonb,$4::jsonb,$5::jsonb,now(),$6,$7,$8::jsonb,$9,$10,$11) returning *`,
        [homeId, account.id, json(itemsList), json(scope), json(contact), consentText, reqCode, json(leadMeta), COMBO_LEAD_CREDITS, str(body.note, 500) || null, P?.slug || null]);

      await event(t, req.id, 'created', { actor: account.id, detail: { kind: 'combo_voucher', code, comboId: itemObj.id, isAddon: isAddonSplit } });

      const recip = await resolveComboRecipient(t, itemObj.supplierKey, P);
      let slaOwner = 'jega';
      if (recip) {
        slaOwner = await addRecipient(t, req.id, recip.proId, { source: recip.source, actor: account.id });
      } else {
        await event(t, req.id, 'jega_handles', { actor: account.id, detail: { reason: 'NCC combo chưa kích hoạt — Flexfit gọi lại khách (SLA 4h làm việc)' } });
      }

      const snapshot = {
        kind: v.kind, value: v.value, label: v.label, conditions: v.conditions, validDays: v.validDays, pending: v.pending,
        supplierName: itemObj.supplierName, totalVnd, addonName: bundledAddon?.name || null, isAddon: isAddonSplit,
      };
      await t.q(`insert into voucher_codes (code, voucher_id, bundle_id, set_id, addon_set_id, supplier_key, request_id, phone_hash, customer_name, combo_name, voucher_snapshot, issued_at, expires_at, ip_hash)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)`,
        [code, v.id || null, itemBundleId, itemSetId, bundledAddon?.id || null, itemObj.supplierKey, req.id, phoneHash, name, itemObj.name, json(snapshot), issuedAt.toISOString(), expiresAt.toISOString(), ipHash]);

      return {
        duplicate: false,
        requestId: req.id,
        reqCode,
        recipient: recip ? { ...recip, slaOwner } : null,
        voucher: {
          code, comboId: itemObj.id, comboName: itemObj.name,
          supplierKey: itemObj.supplierKey, supplierName: itemObj.supplierName,
          ...snapshot,
          issuedAt: issuedAt.toISOString(), expiresAt: expiresAt.toISOString(), redeemedAt: null,
        },
      };
    };

    const mainEntry = await issueForTarget({
      itemObj: target, itemBundleId: bundleId, itemSetId: setId, bundledAddon: sameSupplierAddon, isAddonSplit: false,
    });
    const addonEntry = splitAddon
      ? await issueForTarget({ itemObj: addon, itemBundleId: null, itemSetId: addon.id, bundledAddon: null, isAddonSplit: true })
      : null;

    return {
      duplicate: mainEntry.duplicate && (!addonEntry || addonEntry.duplicate),
      mainDuplicate: mainEntry.duplicate,
      requestId: mainEntry.requestId,
      reqCode: mainEntry.reqCode,
      recipient: mainEntry.recipient,
      voucher: mainEntry.voucher,
      addon: addonEntry,
      vouchers: addonEntry ? [mainEntry.voucher, addonEntry.voucher] : [mainEntry.voucher],
      entries: addonEntry ? [mainEntry, addonEntry] : [mainEntry],
    };
  });

  // Gửi thông báo cho từng yêu cầu mới tạo (không gửi thật trong chế độ test)
  const createdEntries = (result.entries || []).filter((e) => !e.duplicate);
  if (createdEntries.length) {
    // 1) Email đội JEGA — CHỈ gửi info@jega.asia (mỗi yêu cầu/NCC 1 dòng rõ ràng)
    for (const entry of createdEntries) {
      const v = entry.voucher;
      const jegaHandles = !entry.recipient || entry.recipient.slaOwner === 'jega';
      await sendMail({
        to: notifyTo(),
        subject: `[Flexfit] Lead Combo Voucher ${v.code} · ${v.comboName}${jegaHandles ? ' · Flexfit cần gọi (SLA 4h)' : ''}`,
        text: [
          `Mã voucher: ${v.code}`,
          `Combo: ${v.comboName} (${v.supplierName})`,
          `Tổng giá tham khảo: ${formatVnd(v.totalVnd)}`,
          `Ưu đãi: ${v.label} — ${v.conditions}`,
          `Khu vực: ${province} · ${address}`,
          phoneVerified ? 'SĐT khách: đã xác thực OTP' : 'SĐT khách: CHƯA xác thực — NCC mở lead miễn phí',
          jegaHandles ? 'NCC chưa kích hoạt — đội Flexfit liên hệ khách trong 4 giờ làm việc.' : `Đã giao NCC (${entry.recipient.proId}).`,
          `Mở quản trị: ${mailSiteUrl()}/#/admin/requests/${entry.requestId}`,
        ].join('\n'),
      }).catch((e) => console.error('combo admin mail:', e.message));

      // Nhắc NCC chưa nhận tài khoản nếu có email
      if (entry.recipient && entry.recipient.slaOwner === 'jega' && /^ncc-/.test(entry.recipient.proId)) {
        await NCC.notifyUnclaimed([entry.recipient.proId], { code: entry.reqCode }).catch(() => {});
      }
    }

    // 2) Email khách (gom tất cả mã mới cấp vào 1 email gọn gàng)
    if (email) {
      const cardsHtml = createdEntries.map(({ voucher: v }) => {
        const expStr = new Date(v.expiresAt).toLocaleDateString('vi-VN');
        return `<div style="border:2px dashed #ce244c;border-radius:14px;padding:18px;text-align:center;background:#fff0f4;margin:14px 0">
          <div style="font-size:12px;color:#66716b;text-transform:uppercase">Mã voucher ưu đãi · ${escHtml(v.supplierName)}</div>
          <div style="font-size:28px;font-weight:800;letter-spacing:2px;color:#ce244c;margin:6px 0">${escHtml(v.code)}</div>
          <div style="font-weight:600">${escHtml(v.label)}</div>
          <div style="font-size:13px;color:#66716b;margin-top:4px">${escHtml(v.conditions)}</div>
          <div style="font-size:13px;margin-top:8px"><b>${escHtml(v.comboName)}</b> · Hạn dùng ${escHtml(expStr)}</div>
        </div>`;
      }).join('');
      const textBody = createdEntries.map(({ voucher: v }) => {
        const expStr = new Date(v.expiresAt).toLocaleDateString('vi-VN');
        return `Mã voucher: ${v.code}\nCombo: ${v.comboName}\nNhà cung cấp: ${v.supplierName}\nƯu đãi: ${v.label}\nĐiều kiện: ${v.conditions}\nHạn dùng: ${expStr}`;
      }).join('\n\n---\n\n');
      const subjectCodes = createdEntries.map((e) => e.voucher.code).join(' & ');
      await sendMail({
        to: email,
        subject: `Mã voucher ${subjectCodes} ưu đãi combo — Flexfit`,
        text: `Chào ${name || 'bạn'},\n\n${textBody}\n\nĐưa mã tương ứng cho từng nhà cung cấp khi đặt mua để nhận ưu đãi.\n\nFlexfit`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#242a28"><p>Chào ${escHtml(name || 'bạn')},</p>${cardsHtml}<p style="font-size:13px;color:#66716b">Đưa mã tương ứng cho từng nhà cung cấp khi đặt mua để nhận ưu đãi.</p></div>`,
      }).catch((e) => console.error('combo customer mail:', e.message));
    }

    // 3) SMS khách (chế độ dev/test dùng smsOutbox giả lập, không gửi tin thật)
    for (const entry of createdEntries) {
      await sendComboVoucherSms(rawPhone, entry.voucher.code, entry.voucher.comboName).catch((e) => console.error('combo sms:', e.message));
    }
  }

  return { body: result, cookies: newCookies };
}

// Form B2B ngắn ở cuối trang #/combo ("Cần số lượng lớn? Chuyên viên tư vấn trực tiếp")
export async function submitB2b(ctx, body = {}) {
  await ensureCombo();
  const rawPhone = cleanPhone(body.phone);
  const units = int(body.units);
  const province = str(body.province, 80);
  const referralCode = str(body.referralCode, 64) || null;
  if (!rawPhone) fail(400, 'invalid_phone', 'Bạn nhập số điện thoại hợp lệ nhé.');
  if (!units || units < 1 || units > 10000) fail(400, 'invalid_units', 'Bạn nhập số lượng căn dự kiến nhé.');
  if (!province) fail(400, 'province_required', 'Bạn chọn tỉnh/thành nhé.');

  let account = ctx.account;
  let newCookies = [];
  if (!account) {
    const g = await Auth.guestLogin(ctx);
    account = g.account;
    if (g.cookie) newCookies = [g.cookie];
  }

  const out = await tx(async (t) => {
    const homeId = await upsertHome(t, account.id, {
      key: 'combo-b2b-' + Date.now().toString(36),
      name: `Dự án ${units} căn · ${province}`,
      facts: { location: { value: province, source: 'user', confirmed: true } },
      flows: {},
    }, ctx.partner?.slug || null);
    if (referralCode) {
      await Auth.ensurePwCols();
      await t.q('update accounts set referral_code = $2 where id = $1', [account.id, referralCode]);
    }
    const code = 'B2B-' + Date.now().toString(36).toUpperCase().slice(-5);
    const req = await t.one(`insert into requests (home_id, account_id, kind, status, scope, contact, consent_at, consent_text, code, lead, note, partner)
      values ($1,$2,'combo_b2b','sent',$3::jsonb,$4::jsonb,now(),'Tôi đồng ý để chuyên viên Flexfit liên hệ tư vấn số lượng lớn.',$5,$6::jsonb,$7,$8) returning id, code`,
      [homeId, account.id, json({ units, province, source: 'combo_b2b' }), json({ name: str(body.name, 80) || null, phone: rawPhone, ...(referralCode ? { referralCode } : {}) }),
        code, json({ city: province, title: `Combo số lượng lớn · ${units} căn · ${province}` }), str(body.note, 500) || null, ctx.partner?.slug || null]);
    await event(t, req.id, 'jega_handles', { actor: account.id, detail: { reason: `B2B ${units} căn` } });
    return req;
  });

  await sendMail({
    to: notifyTo(),
    subject: `[Flexfit] Yêu cầu Combo số lượng lớn (${units} căn) · ${province}`,
    text: [`Mã: ${out.code}`, `Số căn: ${units}`, `Tỉnh/thành: ${province}`, 'SĐT khách: xem trong trang quản trị', `Ghi chú: ${str(body.note, 500) || '—'}`, `Mở: ${mailSiteUrl()}/#/admin/requests/${out.id}`].join('\n'),
  }).catch((e) => console.error('combo b2b mail:', e.message));

  return { body: { ok: true, id: out.id, code: out.code }, cookies: newCookies };
}

// ---------- API Cổng NCC: "Combo của tôi" & Tra mã voucher ----------
async function needSupplierPro(t, ctx) {
  const acc = needProLogin(ctx);
  const p = await myPro(t, acc.id);
  if (!p) fail(403, 'no_pro_profile', 'Bạn tạo hoặc nhận hồ sơ nhà cung cấp trước nhé.');
  if (!NCC.isSupplier(p)) fail(403, 'not_supplier', 'Mục này dành cho tài khoản nhà cung cấp.');
  // Hồ sơ tự đăng ký phải được JEGA xác minh trước khi đăng combo / tra voucher (cùng luật với mở liên hệ khách).
  if (p.source === 'pro' && !p.verified) fail(403, 'not_verified', 'Hồ sơ của bạn đang chờ Flexfit xác minh — xác minh xong mới dùng được mục Combo.');
  const supplierKey = String(p.profile?.supplierKey || p.id.replace(/^ncc-/, '')).toLowerCase();
  return { acc, pro: p, supplierKey };
}

export async function proListCombos(ctx) {
  await ensureCombo();
  return tx(async (t) => {
    const { pro, supplierKey } = await needSupplierPro(t, ctx);
    const [sets, bundles, vouchers, codes] = await Promise.all([
      t.q('select * from combo_sets where lower(supplier_key) = $1 order by updated_at desc', [supplierKey]),
      t.q('select * from combo_bundles where lower(supplier_key) = $1 order by updated_at desc', [supplierKey]),
      t.q('select * from combo_vouchers where active = true order by updated_at desc'),
      t.q(`select vc.code, vc.combo_name as "comboName", vc.customer_name as "customerName", vc.voucher_snapshot as snapshot,
          vc.issued_at as "issuedAt", vc.expires_at as "expiresAt", vc.redeemed_at as "redeemedAt", vc.request_id as "requestId"
        from voucher_codes vc where lower(vc.supplier_key) = $1 order by vc.issued_at desc limit 50`, [supplierKey]),
    ]);
    const formattedSets = sets.map((s) => formatSet(s, vouchers));
    const setMap = new Map(formattedSets.map((s) => [s.id, s]));
    const formattedBundles = bundles.map((b) => formatBundle(b, setMap, vouchers));
    return { supplierKey, supplierName: pro.name, sets: formattedSets, bundles: formattedBundles, recentVouchers: codes };
  });
}

// Bước 1 NCC: dán nhiều link sản phẩm (mỗi dòng 1 link) → tự lấy tên, ảnh, giá, món, đoán phòng
export async function proImportUrls(ctx, body = {}) {
  await ensureCombo();
  await tx((t) => needSupplierPro(t, ctx));
  const rawList = Array.isArray(body.urls) ? body.urls : String(body.urls || '').split(/\r?\n/);
  const urls = [...new Set(rawList.map((u) => String(u || '').trim()).filter(Boolean))].slice(0, 10);
  if (!urls.length) fail(400, 'urls_required', 'Bạn dán ít nhất 1 đường dẫn sản phẩm nhé.');
  const settings = await getComboSettings();
  const results = [];
  for (const u of urls) {
    const parsed = await scrapeComboUrl(u, { useGemini: true });
    if (parsed.error) results.push({ ok: false, sourceUrl: u, error: parsed.error });
    else results.push({ ok: true, ...parsed, tier: tierOfSet(parsed.priceVnd, parsed.room, settings.thresholds), deliveryDays: 7 });
  }
  return { items: results };
}

// Bước 2-3 NCC: gửi duyệt 1 bộ sản phẩm (kèm ưu đãi voucher nếu nhập)
export async function proSaveSet(ctx, body = {}) {
  const settings = await getComboSettings();
  return tx(async (t) => {
    const { acc, pro, supplierKey } = await needSupplierPro(t, ctx);
    const name = str(body.name, 180);
    const room = normalizeRoom(body.room, name);
    const priceVnd = int(body.priceVnd);
    const listPriceVnd = int(body.listPriceVnd);
    const deliveryDays = DELIVERY_OPTIONS.includes(int(body.deliveryDays)) ? int(body.deliveryDays) : Math.max(1, Math.min(60, int(body.deliveryDays) || 7));
    if (!name) fail(400, 'name_required', 'Nhập tên bộ sản phẩm nhé.');
    if (!priceVnd || priceVnd < 100_000) fail(400, 'price_required', 'Nhập giá bán hợp lệ (VNĐ) nhé.');

    const image = cleanImage(body.image) || '';
    const images = (Array.isArray(body.images) ? body.images : [image]).map(cleanImage).filter(Boolean).slice(0, 8);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 30)
      .map((x) => ({ name: str(x?.name, 120), qty: Math.max(1, int(x?.qty) || 1), size: str(x?.size, 80) || '', material: str(x?.material, 80) || '', color: str(x?.color, 40) || '' }))
      .filter((x) => x.name);
    const id = str(body.id, 80) || `ncc-${supplierKey}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const tier = tierOfSet(priceVnd, room, settings.thresholds);
    const checkedAt = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

    // Nếu sửa bộ cũ, kiểm tra đúng NCC sở hữu
    const existing = await t.one('select id, supplier_key from combo_sets where id = $1', [id]);
    if (existing && existing.supplier_key.toLowerCase() !== supplierKey) fail(403, 'not_owner', 'Bộ này thuộc nhà cung cấp khác.');

    if (existing) {
      await t.q(`update combo_sets set room=$2, name=$3, image=$4, images=$5::jsonb, items=$6::jsonb, price_vnd=$7, list_price_vnd=$8,
          price_checked_at=$9, tier=$10, delivery_days=$11, source_url=$12, description=$13, status='pending', reject_reason=null, updated_at=now()
        where id = $1`,
        [id, room, name, images[0] || image || null, json(images), json(items), priceVnd, listPriceVnd && listPriceVnd > priceVnd ? listPriceVnd : null,
          checkedAt, tier, deliveryDays, str(body.sourceUrl, 500) || null, str(body.description, 1800) || '']);
    } else {
      await t.q(`insert into combo_sets (id, supplier_key, supplier_name, room, name, image, images, items, price_vnd, list_price_vnd, price_checked_at, tier, delivery_days, source_url, description, status, created_by, created_by_account)
        values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,'pending','ncc',$16)`,
        [id, supplierKey, pro.name, room, name, images[0] || image || null, json(images), json(items), priceVnd, listPriceVnd && listPriceVnd > priceVnd ? listPriceVnd : null,
          checkedAt, tier, deliveryDays, str(body.sourceUrl, 500) || null, str(body.description, 1800) || '', acc.id]);
    }

    // Lưu ưu đãi voucher của NCC nếu có
    if (body.voucher && ['amount', 'percent'].includes(body.voucher.kind) && Number(body.voucher.value) > 0) {
      await t.q("update combo_vouchers set active = false, updated_at = now() where scope = 'set' and ref_id = $1 and active = true", [id]);
      await t.q(`insert into combo_vouchers (scope, ref_id, kind, value, conditions, valid_days, set_by, active)
        values ('set',$1,$2,$3,$4,$5,'ncc',true)`,
        [id, body.voucher.kind, Number(body.voucher.value), str(body.voucher.conditions, 240) || 'Áp dụng cho khách đặt mua qua Flexfit', Math.max(1, Math.min(365, int(body.voucher.validDays) || 30))]);
    }

    await audit(t, ctx, 'ncc_combo_submit', id, { supplierKey, room, priceVnd });
    const saved = await t.one('select * from combo_sets where id = $1', [id]);
    const vouchers = await t.q('select * from combo_vouchers where active = true');
    return { set: formatSet(saved, vouchers) };
  });
}

// NCC gợi ý combo theo căn (khi đã có đủ bộ các phòng của mình)
export async function proSuggestBundle(ctx, body = {}) {
  await ensureCombo();
  return tx(async (t) => {
    const { acc, pro, supplierKey } = await needSupplierPro(t, ctx);
    const unitType = UNIT_TYPE_IDS.includes(body.unitType) ? body.unitType : null;
    const setIds = (Array.isArray(body.setIds) ? body.setIds : []).map((x) => str(x, 80)).filter(Boolean);
    if (!unitType) fail(400, 'invalid_unit', 'Chọn loại căn nhé.');
    if (setIds.length < 2) fail(400, 'sets_required', 'Chọn ít nhất 2 bộ phòng của bạn để ghép thành combo căn.');
    const rows = await t.q('select * from combo_sets where id = any($1::text[]) and lower(supplier_key) = $2', [setIds, supplierKey]);
    if (rows.length < new Set(setIds).size) fail(400, 'invalid_sets', 'Chỉ ghép các bộ thuộc chính nhà cung cấp của bạn.');
    const setMap = new Map(rows.map((r) => [r.id, r]));
    const ordered = setIds.map((id) => setMap.get(id)).filter(Boolean);
    const tier = tierOfBundle(ordered);
    const name = str(body.name, 180) || `Combo ${UNIT_MAP[unitType].label} · ${pro.name}`;
    const id = `bundle-${supplierKey}-${unitType}-${Date.now().toString(36)}`;
    await t.q(`insert into combo_bundles (id, supplier_key, supplier_name, unit_type, set_ids, tier, name, status, created_by, created_by_account)
      values ($1,$2,$3,$4,$5::text[],$6,$7,'pending','ncc',$8)`,
      [id, supplierKey, pro.name, unitType, setIds, tier, name, acc.id]);
    await audit(t, ctx, 'ncc_bundle_suggest', id, { supplierKey, unitType, setIds });
    return { ok: true, id, tier };
  });
}

// NCC tra mã voucher: nhập mã → thấy khách, combo, ngày nhận → bấm "Đã dùng"
export async function proLookupVoucher(ctx, rawCode) {
  await ensureCombo();
  const code = str(rawCode, 30).toUpperCase();
  if (!code) fail(400, 'code_required', 'Nhập mã voucher cần tra nhé.');
  return tx(async (t) => {
    const { pro, supplierKey } = await needSupplierPro(t, ctx);
    const vc = await t.one(`select vc.*, r.contact, r.scope as req_scope,
        exists (select 1 from lead_unlocks u where u.request_id = vc.request_id and u.pro_id = $2) as unlocked,
        exists (select 1 from request_recipients rr where rr.request_id = vc.request_id and rr.pro_id = $2 and rr.source = 'partner') as is_partner
      from voucher_codes vc left join requests r on r.id = vc.request_id
      where upper(vc.code) = $1 and lower(vc.supplier_key) = $3`, [code, pro.id, supplierKey]);
    if (!vc) fail(404, 'voucher_not_found', `Không tìm thấy mã ${code} thuộc nhà cung cấp của bạn.`);
    const expired = new Date(vc.expires_at) < new Date();
    const canSeeContact = vc.unlocked || vc.is_partner;
    const c = vc.contact || {};
    return {
      voucher: {
        code: vc.code,
        comboName: vc.combo_name,
        customerName: canSeeContact ? (c.name || vc.customer_name || 'Khách Flexfit') : maskName(c.name || vc.customer_name || 'Khách Flexfit'),
        customerPhone: c.phone ? (canSeeContact ? c.phone : maskPhone(c.phone)) : null,
        province: vc.req_scope?.province || null,
        unlocked: canSeeContact,
        requestId: vc.request_id,
        snapshot: vc.voucher_snapshot || {},
        issuedAt: vc.issued_at,
        expiresAt: vc.expires_at,
        expired,
        redeemedAt: vc.redeemed_at,
        status: vc.redeemed_at ? 'redeemed' : expired ? 'expired' : 'valid',
      },
    };
  });
}

export async function proRedeemVoucher(ctx, rawCode) {
  await ensureCombo();
  const code = str(rawCode, 30).toUpperCase();
  return tx(async (t) => {
    const { acc, supplierKey } = await needSupplierPro(t, ctx);
    const vc = await t.one('select * from voucher_codes where upper(code) = $1 and lower(supplier_key) = $2', [code, supplierKey]);
    if (!vc) fail(404, 'voucher_not_found', 'Không tìm thấy mã voucher này.');
    if (vc.redeemed_at) fail(409, 'already_redeemed', 'Mã voucher này đã được đánh dấu sử dụng trước đó.');
    if (new Date(vc.expires_at) < new Date()) fail(409, 'voucher_expired', 'Mã voucher này đã hết hạn.');
    // Hai lần bấm cùng lúc: chỉ lần đầu ghi được (điều kiện redeemed_at is null), lần sau báo đã dùng.
    const updated = await t.one('update voucher_codes set redeemed_at = now(), redeemed_by = $2 where code = $1 and redeemed_at is null returning *', [vc.code, acc.id]);
    if (!updated) fail(409, 'already_redeemed', 'Mã voucher này đã được đánh dấu sử dụng trước đó.');
    if (vc.request_id) {
      await event(t, vc.request_id, 'voucher_redeemed', { actor: acc.id, detail: { code: vc.code } });
    }
    await audit(t, ctx, 'voucher_redeem', vc.code, { supplierKey, requestId: vc.request_id });
    return { ok: true, code: updated.code, redeemedAt: updated.redeemed_at };
  });
}

// ---------- API Quản trị: Tab "Combo" ----------
export async function adminOverview(ctx, qy = {}) {
  needStaff(ctx);
  const settings = await getComboSettings();
  const [sets, bundles, vouchers, rentRows, suppliers] = await Promise.all([
    q('select * from combo_sets order by (status = \'pending\') desc, updated_at desc'),
    q('select * from combo_bundles order by (status = \'pending\') desc, unit_type, id'),
    q('select * from combo_vouchers where active = true order by updated_at desc'),
    q('select province, unit_type as "unitType", empty_rent_vnd as "emptyRentVnd", furnished_rent_vnd as "furnishedRentVnd", note, updated_at as "updatedAt" from rent_reference order by province, unit_type'),
    q("select distinct supplier_key as key, coalesce(supplier_name, upper(supplier_key)) as name from combo_sets order by name"),
  ]);
  const fSets = sets.map((s) => formatSet(s, vouchers));
  const setMap = new Map(fSets.map((s) => [s.id, s]));
  const fBundles = bundles.map((b) => formatBundle(b, setMap, vouchers));
  const status = str(qy.status, 20);
  const pendingCount = sets.filter((s) => s.status === 'pending').length + bundles.filter((b) => b.status === 'pending').length;
  return {
    settings,
    pendingCount,
    sets: status ? fSets.filter((s) => s.status === status) : fSets,
    allSets: fSets,
    bundles: status ? fBundles.filter((b) => b.status === status) : fBundles,
    vouchers: vouchers.map((v) => ({ id: v.id, scope: v.scope, refId: v.ref_id, kind: v.kind, value: Number(v.value) || 0, label: formatVoucherValue(v), conditions: v.conditions || '', validDays: v.valid_days, setBy: v.set_by, active: v.active })),
    rentReference: rentRows.map((r) => ({ ...r, emptyRentVnd: r.emptyRentVnd != null ? Number(r.emptyRentVnd) : null, furnishedRentVnd: r.furnishedRentVnd != null ? Number(r.furnishedRentVnd) : null })),
    suppliers,
  };
}

export async function adminSaveSettings(ctx, body = {}) {
  needAdmin(ctx);
  const cur = await getComboSettings();
  const next = {
    showOnHome: typeof body.showOnHome === 'boolean' ? body.showOnHome : cur.showOnHome,
    thresholds: {
      room: {
        lowMax: Math.max(1_000_000, int(body.roomLowMax ?? body.thresholds?.room?.lowMax) || cur.thresholds.room.lowMax),
        midMax: Math.max(2_000_000, int(body.roomMidMax ?? body.thresholds?.room?.midMax) || cur.thresholds.room.midMax),
      },
      bath: {
        lowMax: Math.max(1_000_000, int(body.bathLowMax ?? body.thresholds?.bath?.lowMax) || cur.thresholds.bath.lowMax),
        midMax: Math.max(2_000_000, int(body.bathMidMax ?? body.thresholds?.bath?.midMax) || cur.thresholds.bath.midMax),
      },
    },
  };
  for (const [k, label] of [['room', 'phòng'], ['bath', 'nhà tắm']]) {
    if (next.thresholds[k].midMax <= next.thresholds[k].lowMax) fail(400, 'invalid_thresholds', `Ngưỡng ${label}: mức "Cao cấp" phải lớn hơn mức "Tiết kiệm".`);
  }
  await tx(async (t) => {
    await t.q(`insert into app_settings (key, value) values ('combo_settings', $1::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()`, [json(next)]);
    // Tính lại mức cho các bộ & combo không ghi đè
    const sets = await t.q('select id, room, price_vnd, tier_override from combo_sets');
    const tierById = new Map();
    for (const s of sets) {
      const auto = tierOfSet(s.price_vnd, s.room, next.thresholds);
      tierById.set(s.id, { room: s.room, tier: s.tier_override || auto });
      await t.q('update combo_sets set tier = $2 where id = $1', [s.id, auto]);
    }
    const bundles = await t.q('select id, set_ids, tier_override from combo_bundles');
    for (const b of bundles) {
      const auto = tierOfBundle((b.set_ids || []).map((id) => tierById.get(id)).filter(Boolean));
      await t.q('update combo_bundles set tier = $2 where id = $1', [b.id, auto]);
    }
    await audit(t, ctx, 'combo_settings_save', 'combo_settings', next);
  });
  forgetSiteModules();   // cờ showOnHome cũng là công tắc module 'combo' của trang chính
  return { settings: next };
}

export async function adminParseUrl(ctx, body = {}) {
  needStaff(ctx);
  const url = str(body.url, 500);
  if (!url) fail(400, 'url_required', 'Nhập đường dẫn sản phẩm cần lấy thông tin.');
  const settings = await getComboSettings();
  const parsed = await scrapeComboUrl(url, { useGemini: true });
  if (parsed.error) fail(400, 'scrape_failed', parsed.error);
  return { item: { ...parsed, tier: tierOfSet(parsed.priceVnd, parsed.room, settings.thresholds) } };
}

export async function adminSaveSet(ctx, idParam, body = {}) {
  needStaff(ctx);
  const settings = await getComboSettings();
  return tx(async (t) => {
    const name = str(body.name, 180);
    const room = normalizeRoom(body.room, name);
    const supplierKey = str(body.supplierKey, 60).toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'moho';
    const supplierName = str(body.supplierName, 80) || supplierKey.toUpperCase();
    const priceVnd = int(body.priceVnd);
    const listPriceVnd = int(body.listPriceVnd);
    const tierOverride = TIER_IDS.includes(body.tierOverride) ? body.tierOverride : null;
    const status = ['draft', 'pending', 'live', 'hidden', 'rejected'].includes(body.status) ? body.status : 'live';
    const deliveryDays = Math.max(1, Math.min(60, int(body.deliveryDays) || 7));
    if (!name) fail(400, 'name_required', 'Cần tên bộ sản phẩm.');
    const image = cleanImage(body.image) || '';
    const images = (Array.isArray(body.images) ? body.images : [image]).map(cleanImage).filter(Boolean).slice(0, 8);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 40)
      .map((x) => ({ name: str(x?.name, 120), qty: Math.max(1, int(x?.qty) || 1), size: str(x?.size, 80) || '', material: str(x?.material, 80) || '', color: str(x?.color, 40) || '' }))
      .filter((x) => x.name);
    const id = str(idParam || body.id, 80) || `${supplierKey}-${Date.now().toString(36)}`;
    const tier = tierOfSet(priceVnd, room, settings.thresholds);
    const checkedAt = str(body.priceCheckedAt, 20) || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

    await t.q(`insert into combo_sets (id, supplier_key, supplier_name, room, name, image, images, items, price_vnd, list_price_vnd, price_checked_at, tier, tier_override, delivery_days, source_url, description, status, created_by, reviewed_by, reviewed_at)
      values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,'admin',$18,now())
      on conflict (id) do update set supplier_key=excluded.supplier_key, supplier_name=excluded.supplier_name, room=excluded.room, name=excluded.name,
        image=excluded.image, images=excluded.images, items=excluded.items, price_vnd=excluded.price_vnd, list_price_vnd=excluded.list_price_vnd,
        price_checked_at=excluded.price_checked_at, tier=excluded.tier, tier_override=excluded.tier_override, delivery_days=excluded.delivery_days,
        source_url=excluded.source_url, description=excluded.description, status=excluded.status, updated_at=now()`,
      [id, supplierKey, supplierName, room, name, images[0] || image || null, json(images), json(items), priceVnd, listPriceVnd && priceVnd && listPriceVnd > priceVnd ? listPriceVnd : null,
        checkedAt, tier, tierOverride, deliveryDays, str(body.sourceUrl, 500) || null, str(body.description, 1800) || '', status, ctx.account.id]);
    await audit(t, ctx, 'admin_combo_set_save', id, { supplierKey, room, priceVnd, tierOverride, status });
    return { ok: true, id };
  });
}

export async function adminReviewSet(ctx, id, body = {}) {
  needStaff(ctx);
  const approve = body.approve === true;
  const reason = str(body.reason, 400);
  if (!approve && !reason) fail(400, 'reason_required', 'Nhập lý do trả lại để NCC biết cần sửa gì.');
  const info = await tx(async (t) => {
    const s = await t.one('select * from combo_sets where id = $1', [str(id, 80)]);
    if (!s) fail(404, 'not_found');
    await t.q('update combo_sets set status = $2, reject_reason = $3, reviewed_by = $4, reviewed_at = now(), updated_at = now() where id = $1',
      [s.id, approve ? 'live' : 'rejected', approve ? null : reason, ctx.account.id]);
    await audit(t, ctx, approve ? 'combo_set_approve' : 'combo_set_reject', s.id, { reason: approve ? null : reason });
    const acc = s.created_by_account ? await t.one('select email from accounts where id = $1', [s.created_by_account]) : null;
    return { set: s, email: acc?.email || null };
  });
  if (info.email) {
    await sendMail({
      to: info.email,
      subject: approve ? `Bộ combo "${info.set.name}" đã được duyệt trên Flexfit` : `Bộ combo "${info.set.name}" cần chỉnh sửa lại`,
      text: approve
        ? `Chào bạn,\n\nBộ combo "${info.set.name}" đã được Flexfit duyệt và đang hiển thị cho khách hàng.\n\nXem tại: ${mailSiteUrl()}/#/pro/combos\n\nFlexfit`
        : `Chào bạn,\n\nFlexfit chưa duyệt bộ combo "${info.set.name}". Lý do:\n${reason}\n\nBạn chỉnh lại và gửi duyệt tại: ${mailSiteUrl()}/#/pro/combos\n\nFlexfit`,
    }).catch((e) => console.error('combo review mail:', e.message));
  }
  return { ok: true, status: approve ? 'live' : 'rejected' };
}

export async function adminSaveBundle(ctx, idParam, body = {}) {
  needStaff(ctx);
  return tx(async (t) => {
    const unitType = UNIT_TYPE_IDS.includes(body.unitType) ? body.unitType : null;
    const setIds = (Array.isArray(body.setIds) ? body.setIds : []).map((x) => str(x, 80)).filter(Boolean);
    const addonSetIds = (Array.isArray(body.addonSetIds) ? body.addonSetIds : []).map((x) => str(x, 80)).filter(Boolean);
    if (!unitType) fail(400, 'invalid_unit', 'Chọn loại căn nhé.');
    if (!setIds.length) fail(400, 'sets_required', 'Chọn ít nhất 1 bộ phòng.');
    const rows = await t.q('select id, supplier_key, supplier_name, room, tier, tier_override from combo_sets where id = any($1::text[])', [setIds]);
    if (!rows.length) fail(400, 'sets_not_found', 'Không tìm thấy các bộ đã chọn.');
    const sups = [...new Set(rows.map((r) => r.supplier_key.toLowerCase()))];
    if (sups.length > 1) fail(400, 'mixed_suppliers', 'Mỗi combo căn chỉ được ghép từ các bộ của CÙNG một nhà cung cấp.');
    const supplierKey = sups[0];
    const supplierName = rows[0].supplier_name || supplierKey.toUpperCase();
    const map = new Map(rows.map((r) => [r.id, { room: r.room, tier: r.tier_override || r.tier }]));
    const tierAuto = tierOfBundle(setIds.map((id) => map.get(id)).filter(Boolean));
    const tierOverride = TIER_IDS.includes(body.tierOverride) ? body.tierOverride : null;
    const status = ['draft', 'pending', 'live', 'hidden', 'rejected'].includes(body.status) ? body.status : 'live';
    const name = str(body.name, 180) || `Combo ${UNIT_MAP[unitType].label} ${TIER_LABEL[tierOverride || tierAuto]} · ${supplierName}`;
    const id = str(idParam || body.id, 80) || `bundle-${supplierKey}-${unitType}-${Date.now().toString(36)}`;

    await t.q(`insert into combo_bundles (id, supplier_key, supplier_name, unit_type, set_ids, addon_set_ids, tier, tier_override, name, delivery_days, status, created_by, reviewed_by, reviewed_at)
      values ($1,$2,$3,$4,$5::text[],$6::text[],$7,$8,$9,$10,$11,'admin',$12,now())
      on conflict (id) do update set supplier_key=excluded.supplier_key, supplier_name=excluded.supplier_name, unit_type=excluded.unit_type,
        set_ids=excluded.set_ids, addon_set_ids=excluded.addon_set_ids, tier=excluded.tier, tier_override=excluded.tier_override,
        name=excluded.name, delivery_days=excluded.delivery_days, status=excluded.status, updated_at=now()`,
      [id, supplierKey, supplierName, unitType, setIds, addonSetIds, tierAuto, tierOverride, name, int(body.deliveryDays) || 7, status, ctx.account.id]);
    await audit(t, ctx, 'admin_combo_bundle_save', id, { supplierKey, unitType, setIds, tierAuto, tierOverride, status });
    return { ok: true, id, tier: tierOverride || tierAuto };
  });
}

export async function adminReviewBundle(ctx, id, body = {}) {
  needStaff(ctx);
  const approve = body.approve === true;
  const reason = str(body.reason, 400);
  if (!approve && !reason) fail(400, 'reason_required', 'Nhập lý do trả lại.');
  return tx(async (t) => {
    const b = await t.one('select id from combo_bundles where id = $1', [str(id, 80)]);
    if (!b) fail(404, 'not_found');
    await t.q('update combo_bundles set status = $2, reject_reason = $3, reviewed_by = $4, reviewed_at = now(), updated_at = now() where id = $1',
      [b.id, approve ? 'live' : 'rejected', approve ? null : reason, ctx.account.id]);
    await audit(t, ctx, approve ? 'combo_bundle_approve' : 'combo_bundle_reject', b.id, { reason: approve ? null : reason });
    return { ok: true, status: approve ? 'live' : 'rejected' };
  });
}

export async function adminSaveVoucher(ctx, body = {}) {
  needAdmin(ctx);
  const scope = ['set', 'bundle', 'supplier'].includes(body.scope) ? body.scope : null;
  const refId = str(body.refId, 100);
  const kind = ['amount', 'percent', 'pending'].includes(body.kind) ? body.kind : 'pending';
  const value = Math.max(0, Number(body.value) || 0);
  const validDays = Math.max(1, Math.min(365, int(body.validDays) || 30));
  const conditions = str(body.conditions, 300) || null;
  if (!scope || !refId) fail(400, 'invalid_voucher', 'Chọn đối tượng áp dụng voucher.');
  if (kind === 'percent' && (value <= 0 || value > 90)) fail(400, 'invalid_value', 'Phần trăm giảm từ 1% đến 90%.');
  if (kind === 'amount' && value < 10_000) fail(400, 'invalid_value', 'Số tiền giảm tối thiểu 10.000đ.');
  return tx(async (t) => {
    await t.q('update combo_vouchers set active = false, updated_at = now() where scope = $1 and ref_id = $2 and active = true', [scope, refId]);
    const row = await t.one(`insert into combo_vouchers (scope, ref_id, kind, value, conditions, valid_days, set_by, active)
      values ($1,$2,$3,$4,$5,$6,'admin',true) returning id`, [scope, refId, kind, value, conditions, validDays]);
    await audit(t, ctx, 'admin_combo_voucher', `${scope}:${refId}`, { kind, value, validDays });
    return { ok: true, id: row.id };
  });
}

export async function adminRefreshPrices(ctx) {
  needAdmin(ctx);
  const settings = await getComboSettings();
  const rows = await q("select id, room, source_url, tier_override, price_checked_at from combo_sets where source_url is not null and source_url <> ''");
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  // Chạy song song tối đa 4 link, dừng nhận link mới sau ~80 giây (hàm Vercel tối đa 120 giây) — bộ chưa kịp làm báo "skipped", bấm lại để làm tiếp.
  // Bộ kiểm tra lâu nhất được làm trước; giá gốc chỉ ghi khi đọc được (không xóa giá gốc cũ).
  rows.sort((a, b) => String(a.price_checked_at || '').localeCompare(String(b.price_checked_at || '')));
  const deadline = Date.now() + 80_000;
  let updated = 0, failed = 0, skipped = 0, next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const r = rows[next++];
      if (Date.now() > deadline) { skipped++; continue; }
      const parsed = await scrapeComboUrl(r.source_url, { useGemini: false }).catch(() => null);
      if (parsed && !parsed.error && parsed.priceVnd) {
        const tier = tierOfSet(parsed.priceVnd, r.room, settings.thresholds);
        await q('update combo_sets set price_vnd = $2, list_price_vnd = coalesce($3, list_price_vnd), price_checked_at = $4, tier = $5, updated_at = now() where id = $1',
          [r.id, parsed.priceVnd, parsed.listPriceVnd || null, today, tier]);
        updated++;
      } else failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, rows.length) }, worker));
  await tx((t) => audit(t, ctx, 'combo_refresh_prices', 'combo_sets', { total: rows.length, updated, failed, skipped }));
  return { ok: true, total: rows.length, updated, failed, skipped, checkedAt: today };
}

export async function adminSaveRentRef(ctx, body = {}) {
  needAdmin(ctx);
  const province = str(body.province, 80);
  const unitType = UNIT_TYPE_IDS.includes(body.unitType) ? body.unitType : null;
  const emptyRent = int(body.emptyRentVnd);
  const furnishedRent = int(body.furnishedRentVnd);
  if (!province || !unitType) fail(400, 'invalid_rent_ref', 'Chọn tỉnh/thành và loại căn nhé.');
  await tx(async (t) => {
    await t.q(`insert into rent_reference (province, unit_type, empty_rent_vnd, furnished_rent_vnd, note, updated_by, updated_at)
      values ($1,$2,$3,$4,$5,$6,now())
      on conflict (province, unit_type) do update set empty_rent_vnd=excluded.empty_rent_vnd, furnished_rent_vnd=excluded.furnished_rent_vnd,
        note=excluded.note, updated_by=excluded.updated_by, updated_at=now()`,
      [province, unitType, emptyRent, furnishedRent, str(body.note, 200) || null, ctx.account.id]);
    await audit(t, ctx, 'combo_rent_ref', `${province}:${unitType}`, { emptyRent, furnishedRent });
  });
  return { ok: true };
}
