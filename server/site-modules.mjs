// Công tắc module của trang chính (living.jega.asia) — admin JEGA bật/tắt, có hiệu lực không cần deploy.
// Lưu app_settings 'site_modules' = { <id>: false, ... } (chỉ ghi khóa đã đổi; khóa thiếu theo defaultOn → module mới thêm tự bật).
// Riêng combo: dùng chung cờ showOnHome của app_settings 'combo_settings' (tab Combo trọn gói) — một nguồn, hai chỗ bật/tắt.
// Đọc kèm bộ nhớ đệm 30 giây. Lỗi CSDL → trả mặc định (bật hết), không bao giờ ném lỗi ở đường đọc.
import { q, one, tx, configured } from './db.mjs';
import { MODULE_IDS, moduleOf, normalizeSite, siteDefaults } from '../public/js/modules.js';

const TTL = 30e3;
let cache = { at: 0, val: null };
let ready = null;
const ensure = () => (ready ||= q(`create table if not exists app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz not null default now())`)
  .catch((e) => { ready = null; throw e; }));

export const forgetSiteModules = () => { cache = { at: 0, val: null }; };

export async function siteModules() {
  if (cache.val && Date.now() - cache.at < TTL) return cache.val;
  if (!configured()) return siteDefaults();
  try {
    await ensure();
    const rows = await q("select key, value from app_settings where key in ('site_modules', 'combo_settings')");
    const by = Object.fromEntries(rows.map((r) => [r.key, r.value || {}]));
    const val = normalizeSite({ ...(by.site_modules || {}), combo: by.combo_settings?.showOnHome === true });
    cache = { at: Date.now(), val };
    return val;
  } catch (e) {
    console.error('[site-modules]', e.message);
    return siteDefaults();
  }
}
export const siteModuleOn = async (id) => (await siteModules())[id] !== false;

// Bật/tắt một module ở trang chính. ctx phải là admin (kiểm ở route). Ghi nhật ký quản trị.
export async function setSiteModule(ctx, id, on, audit) {
  if (!MODULE_IDS.includes(id)) return { status: 400, body: { error: 'bad_module', message: 'Module không tồn tại.' } };
  on = on === true;
  await ensure();
  await tx(async (t) => {
    if (id === 'combo') {
      await t.q(`insert into app_settings (key, value) values ('combo_settings', jsonb_build_object('showOnHome', $1::boolean))
        on conflict (key) do update set value = app_settings.value || jsonb_build_object('showOnHome', $1::boolean), updated_at = now()`, [on]);
    } else {
      await t.q(`insert into app_settings (key, value) values ('site_modules', jsonb_build_object($1::text, $2::boolean))
        on conflict (key) do update set value = app_settings.value || jsonb_build_object($1::text, $2::boolean), updated_at = now()`, [id, on]);
    }
    if (audit) await audit(t, ctx, 'site_module_set', id, { on });
  });
  forgetSiteModules();
  return { modules: await siteModules() };
}

// Màn quản trị: danh sách module + trạng thái + lần đổi gần nhất.
export async function adminModules() {
  const mods = await siteModules();
  let updatedAt = null;
  try { updatedAt = (await one("select updated_at from app_settings where key = 'site_modules'"))?.updated_at || null; } catch { /* chưa có */ }
  return { modules: mods, updatedAt, list: MODULE_IDS.map((id) => ({ id, label: moduleOf(id).label, ai: !!moduleOf(id).ai, lead: moduleOf(id).lead || null, soft: !!moduleOf(id).soft, on: mods[id] })) };
}
