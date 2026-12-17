import { MODULES } from './modules.js';
// Luật "đối tác white-label" (living.jega.asia/<slug>) — dùng chung trình duyệt, server và màn quản trị (không gọi mạng, không DOM).
// Một đối tác = { slug, name, kind, exclusivePros, segments[], proId, supplierKeys[], features{}, projects[], ... } (server/partners.mjs).
// Độc quyền: khách đang ở /<slug> không thấy đơn vị/hãng khác CÙNG NGÀNH với đối tác; ngành khác vẫn hiện bình thường.

// Tên không dùng làm đường dẫn đối tác (trùng thư mục/đường dẫn sẵn có của web).
export const RESERVED = new Set(['api', 's', 'admin', 'pro', 'assets', 'css', 'js', 'vendor', 'data', 'collection', 'collections', 'chinh-sach', 'index', 'help',
  'claim', 'home', 'rooms', 'welcome', 'entry', 'jega', 'living', 'www', 'static', 'public', 'login', 'p',
  'leads', 'requests', 'quotes', 'profile', 'credits', 'rules', 'overview', 'portal',
  'tin-tuc']);   // các mục của JEGA Pro (#/pro/<mục>) — không trùng cổng đối tác #/pro/<slug>
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
export const validSlug = (s) => typeof s === 'string' && SLUG_RE.test(s) && !RESERVED.has(s);
// Đường dẫn trang → slug đối tác (chỉ đoạn đầu, không có dấu chấm): "/flexfit" → "flexfit"; "/" hay "/index.html" → null.
export const slugFromPath = (p = '') => { const m = /^\/([a-z0-9-]+)\/?$/.exec(String(p).toLowerCase()); return m && validSlug(m[1]) ? m[1] : null; };

export const KINDS = {
  build: 'Đơn vị thiết kế – thi công',
  brand: 'Hãng vật liệu / thiết bị',
  developer: 'Chủ đầu tư / quản lý dự án',
};

// Tính năng bật/tắt được theo từng đối tác = danh sách module chung (public/js/modules.js), không khai lại ở đây.
export const FEATURES = MODULES.map((m) => [m.id, m.partnerLabel || m.label]);
export const FEATURE_IDS = FEATURES.map(([k]) => k);
// Bộ mặc định theo loại đối tác (C2): bật hết; admin tắt bớt sau.
export const defaultFeatures = () => Object.fromEntries(FEATURE_IDS.map((k) => [k, true]));
export const featureOn = (p, key) => !p || p.features?.[key] !== false;

// Ngành hàng sản phẩm (độc quyền theo ngành chi tiết — B1). Ghép theo danh mục + ngành hàng JEGA + tên mẫu trong catalog.
// kw: chữ khóa (không dấu) để nhận ra NCC/đơn vị cùng ngành trong danh bạ (tên, lĩnh vực, nhóm hàng).
const n = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
export const SEGMENTS = [
  { key: 'gach', label: 'Gạch ốp lát', kw: /\bgach\b|ceramic|porcelain|mosaic|granite/, item: (c, g, t) => (c === 'Sàn & ốp' && !g && !/^san (go|nhua|spc|vinyl)/.test(t)) || /^gach\b/.test(t) },
  { key: 'tbvs', label: 'Thiết bị vệ sinh', kw: /ve sinh|phong tam|bon cau|lavabo|sen tam|voi sen|chau rua/, item: (c, g, t) => c === 'Thiết bị vệ sinh' || g === 'Thiết bị vệ sinh' || /\b(bon cau|lavabo|sen tam|voi lavabo|bon tam|bon tieu|chau rua mat)\b/.test(t) },
  { key: 'san', label: 'Sàn gỗ, sàn nhựa', kw: /san go|san nhua|spc|vinyl|laminate/, item: (c, g, t) => /Sàn gỗ|Sàn nhựa/.test(g) || /^san (go|nhua|spc|vinyl)/.test(t) },
  { key: 'go', label: 'Gỗ công nghiệp & vật liệu tủ', kw: /go cong nghiep|mdf|hdf|van go|laminate/, item: (c, g) => /Gỗ công nghiệp & vật liệu tủ/.test(g) && !/Sàn gỗ/.test(g) },
  { key: 'da', label: 'Đá tự nhiên, đá nhân tạo', kw: /\bda (tu nhien|nhan tao|thach anh|marble|granite|op)/, item: (c, g) => /Đá tự nhiên|Mặt bàn bếp & đá/.test(g) },
  { key: 'bep', label: 'Thiết bị bếp', kw: /thiet bi bep|bep tu|may hut mui|chau rua bat/, item: (c) => c === 'Thiết bị bếp' },
  { key: 'den', label: 'Đèn & điện, nhà thông minh', kw: /\bden\b|chieu sang|thiet bi dien|cong tac|nha thong minh/, item: (c, g) => c === 'Đèn & điện' || /Đèn /.test(g) },
  { key: 'cua', label: 'Cửa, khóa & kính', kw: /\bcua\b|khoa cua|nhom kinh|kinh cuong luc/, item: (c) => c === 'Cửa & kính' },
  { key: 'son', label: 'Sơn, chống thấm, keo', kw: /\bson\b|chong tham|keo dan/, item: (c, g) => c === 'Sơn & hoàn thiện' || /Sơn nội|Chống thấm|Keo dán/.test(g) },
  { key: 'noithat', label: 'Nội thất rời', kw: /noi that|sofa|giuong|ban an/, item: (c) => c === 'Nội thất' },
  { key: 'dienmay', label: 'Điện máy, điều hòa, máy lọc nước', kw: /dieu hoa|may loc nuoc|may giat|tu lanh|nuoc nong/, item: (c, g) => /Máy lọc nước|Điều hòa|Máy giặt|Tủ lạnh/.test(g) },
];
export const SEGMENT_KEYS = SEGMENTS.map((s) => s.key);
const SEG = Object.fromEntries(SEGMENTS.map((s) => [s.key, s]));
// Ngành của một mẫu catalog. it: { cat, _g (ngành hàng JEGA), _t (tên không dấu) } hoặc { cat, grp, name }.
export function segmentsOfItem(it) {
  const c = it.cat || it.category || '', g = it._g ?? it.grp ?? '', t = it._t ?? n(it.name);
  return SEGMENTS.filter((s) => s.item(c, g, t)).map((s) => s.key);
}
// Mẫu bị ẩn ở trang đối tác: thuộc ngành độc quyền và không phải hàng của chính đối tác.
export function hidesItem(p, it) {
  if (!p?.segments?.length) return false;
  if ((p.supplierKeys || []).includes(it.supplierKey ?? it.source_key)) return false;
  const segs = segmentsOfItem(it);
  return segs.some((k) => p.segments.includes(k));
}
// Đơn vị trong danh bạ (KTS/nhà thầu/NCC) bị ẩn ở trang đối tác.
// exclusivePros: nhóm KTS + nhà thầu chỉ còn mỗi đối tác. segments: NCC có lĩnh vực trùng ngành độc quyền bị ẩn.
export function hidesPro(p, pro) {
  if (!p) return false;
  if (p.proId && pro.id === p.proId) return false;
  const types = pro.types || [];
  if (p.exclusivePros && (types.includes('architect') || types.includes('contractor') || !types.length)) return true;
  if (p.segments?.length) {
    const text = n([pro.name, ...(pro.roles || []), ...(pro.fields || [])].join(' '));
    if (p.segments.some((k) => SEG[k]?.kw.test(text))) return true;
  }
  return false;
}
// NCC tham khảo (danh sách tĩnh directory-data.js): [tên, lĩnh vực, nhóm hàng[]] → ẩn nếu nhóm hàng trùng ngành độc quyền.
export function hidesSupplierText(p, text) {
  if (!p?.segments?.length) return false;
  if ((p.supplierNames || []).some((x) => n(text).includes(n(x)))) return false;
  return p.segments.some((k) => SEG[k]?.kw.test(n(text)));
}

// Ô nhập cấu hình từ admin → dạng chuẩn (bỏ khóa lạ). Dùng ở server trước khi lưu.
export function cleanConfig(b = {}) {
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const arr = (v, max, len) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]/)).map((x) => str(x, len)).filter(Boolean).slice(0, max);
  const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color.toLowerCase() : '';
  const logo = typeof b.logo === 'string' && (/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(b.logo) && b.logo.length <= 300_000 || /^https:\/\/[\w.-]+\/[\w\-./%]+$/.test(b.logo)) ? b.logo : '';
  const features = defaultFeatures();
  for (const k of FEATURE_IDS) if (b.features && b.features[k] === false) features[k] = false;
  return {
    name: str(b.name, 60), kind: KINDS[b.kind] ? b.kind : 'build', active: b.active !== false,
    logo, color, tagline: str(b.tagline, 120),
    exclusivePros: !!b.exclusivePros, segments: arr(b.segments, 20, 20).filter((k) => SEG[k]),
    proId: str(b.proId, 80) || null, supplierKeys: arr(b.supplierKeys, 10, 60).map((x) => x.toLowerCase()), supplierNames: arr(b.supplierNames, 10, 60),
    features, projects: arr(b.projects, 60, 80), province: str(b.province, 40),
    embed: { mode: b.embed?.mode === 'iframe' ? 'iframe' : 'link', domains: arr(b.embed?.domains, 10, 100).filter((d) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(d)) },
    plan: str(b.plan, 60), contractEnd: /^\d{4}-\d{2}-\d{2}$/.test(b.contractEnd || '') ? b.contractEnd : null, note: str(b.note, 1000),
    ...(b.contact ? { contact: { name: str(b.contact.name, 120), email: str(b.contact.email, 255), phone: str(b.contact.phone, 50) } } : {}),
  };
}
// Còn hiệu lực: đang bật và chưa quá hạn hợp đồng (F4: hết hạn → /<slug> về bản chung).
export const isLive = (p, now = new Date()) => !!p && p.active !== false && (!p.contractEnd || new Date(p.contractEnd + 'T23:59:59+07:00') >= now);
