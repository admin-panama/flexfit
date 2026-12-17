// Danh bạ chuyên gia đọc từ CSDL. CHỈ select bảng công khai (pros, pro_projects) — không bao giờ trả SĐT/email (pro_private).
import { q, configured } from './db.mjs';
import { hasSavedPortfolio } from './portfolio.mjs';
import { hidesPro } from '../public/js/partner-rules.js';
export { configured };

// Cùng hình dạng với một phần tử trong public/data/experts.json để giao diện dùng lại nguyên.
// hasWebsite chỉ là cờ true/false; claimed = đối tác đã nhận hồ sơ (có tài khoản, tự phản hồi khách); slaMisses = số lần trễ SLA.
const select = (cards = false) => `
  select p.id, p.name, p.avatar, p.roles, p.fields, p.province, p.types, p.areas, p.styles, p.home_types as "homeTypes", p.budget,
         p.projects_done as "projectsDone", p.bio, p.is_company as company, p.verified, p.consulting, p.posts, p.views, p.source,
         p.sla_misses as "slaMisses", p.responses,
         exists (select 1 from pro_members m where m.pro_id = p.id) as claimed,
         exists (select 1 from pro_private x where x.pro_id = p.id and x.website is not null) as "hasWebsite",
         ${cards ? `case when p.source='pro' or jsonb_array_length(p.portfolio)>0 or p.profile->>'portfolioSaved'='true' or (p.profile ? 'strengths' and p.profile ? 'intro')
           then coalesce((select jsonb_agg(jsonb_build_object('title',w->>'title','cover',coalesce(w->>'cover',w->'images'->>0))) from
             (select w from jsonb_array_elements(p.portfolio) w where coalesce(w->>'cover',w->'images'->>0,'') <> '' limit 3) covers),'[]'::jsonb)
           else coalesce((select jsonb_agg(to_jsonb(covers)) from (select j.title,j.cover from pro_projects j where j.pro_id=p.id and j.cover is not null order by j.sort limit 3) covers),'[]'::jsonb) end as projects` : `coalesce((select json_agg(json_build_object('id', j.id, 'title', j.title, 'year', j.year::text, 'area', j.area_m2::float8,
                    'homeTypes', j.home_types, 'houseName', j.house_name, 'cover', j.cover) order by j.sort)
                   from pro_projects j where j.pro_id = p.id), '[]') as projects,
         p.portfolio, p.profile`}
  from pros p where (p.published and (p.verified or (p.source <> 'pro' and coalesce(p.verify_status, 'none') not in ('pending', 'rejected')))`;   // = VISIBLE_SQL (v1/core.mjs): hồ sơ tự đăng ký hoặc đang chờ/cần duyệt lại phải được JEGA xác minh
// Hồ sơ của đối tác white-label luôn hiện ở trang của chính họ (kể cả chưa công khai trong danh bạ chung): "… or p.id = <proId>)".
const vis = (partner, args) => { if (!partner?.proId) return ')'; args.push(partner.proId); return ` or p.id = $${args.length})`; };

// Hồ sơ đối tác tự tạo (JEGA Pro): dự án nằm trong portfolio → đưa về cùng dạng projects để thẻ khách xem hiện ảnh công trình.
function shape(e) {
  const pf = Array.isArray(e.portfolio) ? e.portfolio.filter((x) => x.title) : [];
  if (hasSavedPortfolio(e)) e.projects = pf.map((x, i) => ({ id: `${e.id}-${i}`, title: x.title, year: x.year || null, area: x.area || null, homeTypes: x.homeType ? [x.homeType] : [],
    cover: x.cover || (x.images || [])[0] || null, images: (x.images || []).length ? x.images : x.cover ? [x.cover] : [], vr_url: x.vr_url || null, desc: x.desc || null, scope: x.scope || null }));
  if (e.source !== 'pro') {
    e.profile = {};
    e.portfolio = [];
  }
  return e;
}

// partner: đối tác white-label đang xem (server/partners.mjs) → bỏ đơn vị cùng ngành (public/js/partner-rules.js hidesPro).
export async function listExperts({ province, type, cards } = {}, partner = null) {
  const where = [], args = [];
  const open = vis(partner, args);
  if (province) { args.push(province); where.push(`p.province = $${args.length}`); }
  if (type) { args.push(type); where.push(`$${args.length} = any(p.types)`); }
  else where.push(`coalesce(p.profile->>'supplierKey', '') = ''`);   // NCC có hàng trong catalog hiện ở phần Sản phẩm (lọc theo NCC), không lặp 73 thẻ trong danh bạ KTS / nhà thầu
  const rows = (await q(`${select(cards)}${open}${where.length ? ' and ' + where.join(' and ') : ''} order by p.verified desc, p.views desc nulls last, p.name`, args))
    .filter((e) => !hidesPro(partner, e));
  const experts = cards ? rows.map(e => ({ ...e, cardOnly: true })) : rows.map(shape);
  return { status: 200, body: { asOf: new Date().toISOString().slice(0, 10), count: rows.length, experts } };
}

export async function getExpert(id, partner = null) {
  const args = [String(id)], open = vis(partner, args);
  const rows = (await q(`${select()}${open} and p.id = $1`, args)).filter((e) => !hidesPro(partner, e));
  return rows[0] ? { status: 200, body: shape(rows[0]) } : { status: 404, body: { error: 'not_found' } };
}

export const guard = async (fn) => {
  if (!configured()) return { status: 503, body: { error: 'db_not_configured' } };
  try { return await fn(); } catch (e) { console.error('experts:', e.message); return { status: 500, body: { error: 'db_error' } }; }
};
