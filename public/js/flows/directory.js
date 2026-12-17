import { projectCount, projectLabel } from '../flexfit-stats.js';
// Danh bạ chuyên gia (KTS, nhà thầu) và nhà cung cấp — hiển thị trực tiếp thay cho trang nhúng.
// Bộ lọc giữ trong module để lần render lại của workspace không làm mất lựa chọn; gõ/lọc chỉ vẽ lại vùng kết quả.
import { vrUrl } from '../vr.js';
import { partner as PT } from '../partner.js';
import { EXPERTS, residentialProject } from '../directory-data.js';
import { esc, img, attr } from '../ui.js';
import { canBuild } from '../lead-access.js';
import * as S from '../store.js';

const EX_PAGE = 12;
const DEFAULT_PRODUCT_CATEGORY = 'Nội thất';
const F = {
  experts: { q: '', role: '', field: '', loc: '', locAuto: true, sort: 'verified', n: EX_PAGE },
  materials: { q: '', cat: DEFAULT_PRODUCT_CATEGORY, supplier: '', price: '', sort: '', ppage: 1 },
};
const uniq = (xs) => [...new Set(xs)].filter(Boolean);
// Danh sách lọc tính lúc vẽ (danh bạ tải nền, lúc đầu còn rỗng).
const ROLES = () => uniq(EXPERTS.flatMap((e) => e.roles));
const FIELDS = () => uniq(EXPERTS.flatMap((e) => e.fields));
const LOCS = () => uniq(EXPERTS.map((e) => e.location));
const CATALOG_CATS = ['Sàn & ốp', 'Sơn & hoàn thiện', 'Thiết bị bếp', 'Thiết bị vệ sinh', 'Đèn & điện', 'Nội thất', 'Cửa & kính', 'Khác'];
const PRICES = [['lt1', 'Dưới 1 triệu'], ['1-5', '1–5 triệu'], ['5-20', '5–20 triệu'], ['gt20', 'Trên 20 triệu']];
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

// ---------- Chuyên gia ----------
// Khớp bộ lọc; `skip` = bỏ qua một bộ lọc (để đếm số đơn vị cho từng lựa chọn của chính bộ lọc đó).
const HIT = {
  role: (e, v) => e.roles.includes(v),
  field: (e, v) => e.fields.includes(v),
  loc: (e, v) => e.location === v || (e.areas || []).includes(v),
};
// Khách bấm “Nhà thầu báo giá” (hạng mục đóng tại chỗ) → chỉ hiện đơn vị có thi công / cải tạo.
const buildOnly = () => { try { return S.home()?.flows?.experts?.partnerType === 'build'; } catch { return false; } };
function expertMatch(e, skip) {
  const f = F.experts, q = norm(f.q.trim());
  return (!buildOnly() || canBuild(e)) && (!q || norm(e.name).includes(q)) && Object.keys(HIT).every((k) => k === skip || !f[k] || HIT[k](e, f[k]));
}
function expertList() {
  const f = F.experts;
  const xs = EXPERTS.filter((e) => expertMatch(e));
  if (f.sort === 'views') return [...xs].sort((a, b) => b.views - a.views);
  if (f.sort === 'posts') return [...xs].sort((a, b) => b.posts - a.posts);
  return [...xs].sort((a, b) => (b.verified - a.verified) || ((b.projectsDone || 0) - (a.projectsDone || 0)) || (b.views - a.views));
}
// Mô tả nhập từ nhiều nguồn: nơi viết HOA toàn bộ, nơi viết thường. Đưa về một kiểu câu thường để thẻ nhìn đồng đều.
export function tidy(t = '') {
  if (t == null || /^\s*(null|undefined|nan|n\/a|-)\s*$/i.test(String(t))) return ''; // dữ liệu nhập thiếu → coi là trống, không in “Null”
  // Lỗi dính chữ hay gặp khi nhập liệu ("vàthi công", "vàxây dựng") và dấu cách trước dấu câu.
  const s = String(t).replace(/\s+/g, ' ').replace(/(\p{L})và(?=thi|xây|thiết|nội|cải|sửa|tư)/gu, '$1 và ').replace(/\bvà(?=thi|xây|thiết|nội|cải|sửa|tư)/gu, 'và ').replace(/\s+([,.;:!?])/g, '$1').trim();
  const L = s.replace(/[^\p{L}]/gu, '');
  const up = L ? (L.match(/\p{Lu}/gu) || []).length / L.length : 0;
  const x = up > 0.5 ? s.toLowerCase() : s;
  return x.charAt(0).toUpperCase() + x.slice(1);
}
// Tên đơn vị: viết HOA toàn bộ → viết hoa chữ đầu mỗi từ; “Kts”/“kts” → “KTS”. Không đổi tên đã viết đúng kiểu.
export function nameOf(n = '') {
  let s = String(n).replace(/\s+/g, ' ').trim();
  const L = s.replace(/[^\p{L}]/gu, ''), up = L ? (L.match(/\p{Lu}/gu) || []).length / L.length : 0;
  if (up > 0.7) s = s.toLowerCase().replace(/(^|[\s\-–(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return s.replace(/\bkts\b/giu, 'KTS');
}
export function expertCard(e) {
  const ini = esc((e.name || '?').trim().charAt(0).toUpperCase());
  const ps = (e.projects || []).slice(0, 3);
  const tags = e.fields.slice(0, 2), more = e.fields.length - tags.length;
  return `<article class="ex-card" data-ui="expert" data-id="${esc(e.id)}" role="button" tabindex="0" aria-label="Xem hồ sơ ${esc(e.name)}">
    <div class="ex-top">
      <span class="ex-ava">${e.avatar ? img(e.avatar, e.name) : `<span class="ex-ini" aria-hidden="true">${ini}</span>`}${e.verified ? '<i>Pro</i>' : ''}</span>
      <div class="ex-id"><div class="ex-name"><b title="${esc(nameOf(e.name))}">${esc(nameOf(e.name))}</b>${e.verified ? '<span class="ex-ok">✓ Đã xác minh</span>' : ''}</div>
        <small>${esc(e.fields[0] || e.roles[0] || 'Chuyên gia')}${e.location ? ` · <span class="ex-loc">${esc(e.location)}</span>` : ''}</small></div>
    </div>
    <div class="ex-photos">${[0, 1, 2].map((i) => `<span>${ps[i]?.cover ? img(ps[i].cover.replace(/^assets\/pro-works\//, 'assets/pro-works/cards/'), ps[i].title) : ''}</span>`).join('')}</div>
    <p class="ex-bio">${esc(tidy(e.bio) || 'Chưa có mô tả')}</p>
    <p class="ex-stats">${e.id === 'ex-3373' ? projectLabel : e.projectsDone ? `${e.projectsDone} công trình` : 'Chưa đăng công trình'}</p>
    <p class="ex-tags">${tags.map((f) => `<span>${esc(f)}</span>`).join('')}${more > 0 ? `<span class="more">+${more}</span>` : ''}</p>
    <div class="ex-acts"><button class="primary" data-ui="consult" data-id="${esc(e.id)}">Nhận tư vấn</button></div>
  </article>`;
}
// Hồ sơ chi tiết: mở khi bấm vào thẻ.
export function expertDialog(id) {
  const e = expertById(id); return e ? expertDetail(e) : '';
}
// Nội dung hồ sơ chi tiết (dùng cả cho bản xem trước trong JEGA Pro). Hồ sơ đối tác tự tạo có thêm ảnh bìa, điểm mạnh, năm thành lập, quy mô, bảo hành.
function workGallery(p, interactive) {
  const photos = [...new Set([p.cover, ...(p.images || [])].filter(Boolean))];
  if (!photos.length) return '';
  const cover = interactive ? `<button type="button" class="zoomable exp-open" aria-label="Xem ảnh toàn màn hình: ${esc(p.title)}">${img(photos[0], p.title)}</button>` : img(photos[0], p.title);
  if (photos.length < 2) return cover;
  return `<div class="exp-gallery" data-photos="${attr(photos)}">${cover}
    <button type="button" data-step="-1" aria-label="Ảnh trước">‹</button>
    <button type="button" data-step="1" aria-label="Ảnh sau">›</button></div>`;
}

export function expertDetail(e) {
  const flexfit = e.id === 'ex-3373';
  if (flexfit) e = { ...e, projects: (e.projects || []).filter(residentialProject),
    roles: ['Thiết kế & thi công nội thất trọn gói'], location: '', views: 0, posts: 0,
    homeTypes: (e.homeTypes || []).filter(t => t !== 'Shophouse') };
  const x = e.profile || {};
  const strengths = String(x.strengths || '').split(/\n/).map((s) => s.trim()).filter(Boolean);
  const ini = esc((e.name || '?').trim().charAt(0).toUpperCase());
  const chips = (xs) => xs?.length ? `<p class="ex-tags">${xs.map((f) => `<span>${esc(f)}</span>`).join('')}</p>` : '';
  const stat = (n, l) => n ? `<div><b>${n.toLocaleString('vi-VN')}</b><small>${l}</small></div>` : '';
  return `<div class="exp-head">
      <span class="ex-ava lg">${e.avatar ? img(e.avatar, e.name) : `<span class="ex-ini" aria-hidden="true">${ini}</span>`}${e.verified && !flexfit ? '<i>Pro</i>' : ''}</span>
      <div class="ex-id"><h2>${esc(nameOf(e.name))}</h2>
        <small>${esc(e.roles.join(' · '))}${e.location ? ` · ${esc(e.location)}` : ''}</small>
        ${e.verified ? '<span class="ex-ok">✓ Đã xác minh</span>' : ''}</div>
      <button class="ghost small" data-ui="close" aria-label="Đóng">✕</button>
    </div>
    <div class="exp-stats">${stat(flexfit ? projectCount : e.projectsDone, 'công trình')}${stat(e.views, 'lượt xem')}${stat(e.posts, 'bài viết')}${x.founded ? `<div><b>${esc(x.founded)}</b><small>năm thành lập</small></div>` : ''}${x.team ? `<div><b>${esc(x.team)}</b><small>quy mô</small></div>` : ''}</div>
    ${x.cover ? `<div class="exp-cover">${img(x.cover, '')}</div>` : ''}
    ${e.bio ? `<p class="exp-bio">${esc(tidy(e.bio))}</p>` : ''}
    ${strengths.length ? `<ul class="exp-str">${strengths.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${x.warranty ? `<p class="fine">Bảo hành: ${esc(x.warranty)}</p>` : ''}
    <div class="exp-chips">${chips(e.fields)}${chips(e.homeTypes)}${chips(e.styles)}</div>
    ${e.projects?.length ? `<div class="exp-works">${e.projects.map((p) =>
      `<figure>${workGallery(p, flexfit)}<figcaption>${esc(flexfit ? p.title : tidy(p.title))}${vrUrl(p.vr_url) ? ` <a class="exp-vr" href="${esc(vrUrl(p.vr_url))}" target="_blank" rel="noopener noreferrer" aria-label="Xem VR công trình ${esc(p.title)} (mở tab mới)">🥽 Xem VR ↗</a>` : ''}${p.area || p.year ? `<small>${[p.area && `${p.area} m²`, p.year].filter(Boolean).join(' · ')}</small>` : ''}</figcaption></figure>`).join('')}</div>` : ''}
    <button class="primary big exp-cta" data-ui="consult" data-id="${esc(e.id)}">Nhận tư vấn</button>`;
}
// Bộ lọc giống phần Sản phẩm: nút xổ xuống Vai trò / Lĩnh vực / Khu vực, mỗi lựa chọn kèm số đơn vị khớp.
function expertFacets() {
  const f = F.experts;
  const list = (k, all) => { const base = EXPERTS.filter((e) => expertMatch(e, k));
    return all.map((v) => ({ key: v, name: v, n: base.filter((e) => HIT[k](e, v)).length })).sort((a, b) => b.n - a.n); };
  const build = buildOnly() ? `<button class="pr-chip on" data-a="expertsType" data-args="${attr({ type: 'any' })}" title="Bỏ lọc">Có thi công ✕</button>` : '';
  return `<div class="pr-filters">${build}${dropdown('experts.role', 'Vai trò', list('role', ROLES()), f.role)}${dropdown('experts.field', 'Lĩnh vực', list('field', FIELDS()), f.field, true)}${dropdown('experts.loc', 'Khu vực', list('loc', LOCS()), f.loc, true)}</div>`;
}
const expertFiltered = () => { const f = F.experts; return !!(f.q.trim() || f.role || f.field || f.loc); };
function expertResults() {
  const f = F.experts, xs = expertList();
  const clear = expertFiltered() ? ' <button class="ghost small" data-dir-reset="experts">Xóa lọc</button>' : '';
  const sort = `<label class="dir-sort"><select data-dir="experts.sort" aria-label="Sắp xếp">${[['verified', 'Đã xác thực'], ['views', 'Nhiều lượt xem'], ['posts', 'Nhiều bài viết']].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const body = !xs.length ? `<div class="dir-empty">Không có chuyên gia khớp bộ lọc. <button class="ghost small" data-dir-reset="experts">Xóa bộ lọc</button></div>`
    : `<div class="ex-grid">${xs.slice(0, f.n).map(expertCard).join('')}</div>${xs.length > f.n ? `<div class="dir-more"><button class="ghost" data-dir-more="1">Xem thêm (${(xs.length - f.n).toLocaleString('vi-VN')})</button></div>` : ''}`;
  const n = xs.length ? `${xs.length.toLocaleString('vi-VN')} đơn vị` : '';
  // Luôn cho thấy đang lọc theo tỉnh nào (kể cả tỉnh tự lấy theo hồ sơ nhà) — bấm ✕ để xem toàn quốc.
  const lf = S.home().facts.location, guess = f.locAuto && lf?.value === f.loc && lf.source !== 'user' && !lf.confirmed;
  const locChip = f.loc ? `<button class="pr-chip on" data-dd="experts.loc" data-val="" title="Xem toàn quốc">Đang xem: ${esc(f.loc)}${guess ? ' (theo mặt bằng)' : ''} ✕</button>` : '';
  return `<div class="pr-bar">${expertFacets()}</div><div class="su-meta pr-count"><span>${n}</span>${locChip}${clear}${sort}</div>${body}`;
}
// Khách đã khai tỉnh/thành → danh bạ mở sẵn đúng khu vực đó (khách tự đổi được; đã đổi tay thì không tự đặt lại).
function autoLoc() {
  const f = F.experts, loc = S.home().facts.location?.value;
  if (f.locAuto && loc && LOCS().includes(loc)) f.loc = loc;
}
export function renderExperts() {
  autoLoc();
  const f = F.experts;
  return `<section class="dir" id="pro-directory" aria-label="Danh sách chuyên gia">
    <h2 class="dir-title">Danh sách chuyên gia</h2>
    <form class="dir-filter wide" data-dir-form="experts">
      <input type="search" data-dir="experts.q" value="${esc(f.q)}" placeholder="Tìm tên kiến trúc sư, nhà thầu" aria-label="Tìm chuyên gia">
      <button class="primary">Tìm kiếm</button>
    </form>
    <div id="dir-results" data-dir-view="experts">${expertResults()}</div>
  </section>`;
}

// ---------- Sản phẩm (CSDL catalog: /api/catalog) ----------
// Lấy từng trang qua API (~19k mẫu đủ điều kiện hiển thị). Ba bộ lọc gọn dạng xổ xuống: Thương hiệu / Ngành hàng / Giá,
// mỗi lựa chọn kèm số mẫu theo từ khóa đang gõ (facets từ API). Bấm thẻ → mở màn chi tiết (thông số thu thập từ trang hãng).
const C = { key: null, data: null, facets: null, busy: false, err: false };
const qs = () => {
  const f = F.materials, u = new URLSearchParams();
  if (f.q.trim()) u.set('q', f.q.trim()); if (f.cat) u.set('cat', f.cat); if (f.supplier) u.set('supplier', f.supplier);
  if (f.price) u.set('price', f.price); if (f.sort) u.set('sort', f.sort); if (f.ppage > 1) u.set('page', f.ppage);
  return u.toString();
};
async function loadProducts(scroll) {
  const key = qs(); if (C.busy === key) return;
  C.busy = key; C.err = false; redraw('products');
  const r = await fetch('/api/catalog' + (key ? '?' + key : '')).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (C.busy !== key) return; // đã có lượt lọc mới hơn
  C.busy = false; C.key = key; C.data = r; C.err = !r; if (r?.facets) C.facets = r.facets; redraw('products', scroll);
}
const quoteQ = (title) => esc(JSON.stringify({ type: 'supplier', title }));
const brandLine = (p) => (p.brand && p.brand !== p.supplier ? `${p.brand} · ${p.supplier}` : p.supplier);
function productCard(p) {
  const meta = [brandLine(p), p.size].filter(Boolean).join(' · ');
  return `<article class="pr-card" data-ui="product" data-id="${esc(p.id)}" role="button" tabindex="0" aria-label="Xem chi tiết ${esc(p.name)}">
    <div class="pr-visual">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="pr-cat">${esc(p.cat)}</span></div>
    <div class="pr-body">
      <h3 title="${esc(p.name)}">${esc(tidy(p.name))}</h3>
      <p class="pr-meta" title="${esc(meta)}">${esc(meta)}</p>
      ${p.price === 'Liên hệ' ? '' : `<p class="pr-price">${esc(p.price)}</p>`}
      <div class="pr-acts">${tryButton(p, 'ghost small pr-try')}
        <button class="primary small" data-ui="quoteProduct" data-id="${esc(p.id)}">Nhận báo giá</button></div>
    </div></article>`;
}
function pagerHtml(p, pages, attr) {
  return pages > 1 ? `<div class="su-pager">
    <button class="ghost small" ${attr}="${p - 1}" ${p <= 1 ? 'disabled' : ''}>← Trước</button>
    <span>Trang ${p.toLocaleString('vi-VN')}/${pages.toLocaleString('vi-VN')}</span>
    <button class="ghost small" ${attr}="${p + 1}" ${p >= pages ? 'disabled' : ''}>Tiếp →</button></div>` : '';
}
// Bộ lọc xổ xuống: nút chỉ ghi tên bộ lọc (hoặc lựa chọn đang chọn); bấm mới hiện danh sách.
// Lựa chọn 0 mẫu bị ẩn (trừ cái đang chọn) để không bấm vào ra trang trống. API chưa có facets thì hiện danh sách tĩnh không số.
const num = (n) => (n == null ? '' : `<small>${n.toLocaleString('vi-VN')}</small>`);
function dropdown(field, label, options, cur, search) {
  const sel = options.find((o) => o.key === cur);
  const list = options.filter((o) => o.n !== 0 || o.key === cur);
  return `<details class="pr-dd ${cur ? 'on' : ''}">
    <summary>${esc(sel ? sel.name : label)}<span class="pr-caret" aria-hidden="true"></span></summary>
    <div class="pr-menu" aria-label="${esc(label)}">
      ${search ? `<input type="search" class="pr-menu-q" placeholder="Tìm ${esc(label.toLowerCase())}" aria-label="Tìm ${esc(label.toLowerCase())}">` : ''}
      <div class="pr-opts">
        <button class="pr-opt ${cur ? '' : 'on'}" data-dd="${field}" data-val="">Tất cả</button>
        ${list.map((o) => `<button class="pr-opt ${o.key === cur ? 'on' : ''}" data-dd="${field}" data-val="${esc(o.key)}" data-find="${esc(norm(o.name))}"><span>${esc(o.name)}</span>${num(o.n)}</button>`).join('')}
      </div>
    </div></details>`;
}
function productFacets() {
  const f = F.materials, fc = C.facets;
  let brands = fc?.suppliers?.map((s) => ({ key: s.key, name: s.name, n: s.n })) || [];
  if (f.supplier && !brands.some((s) => s.key === f.supplier)) brands = [{ key: f.supplier, name: C.supName || f.supplier, n: 0 }, ...brands];
  const cats = fc ? fc.cats.map((c) => ({ key: c.key, name: c.key, n: c.n })) : CATALOG_CATS.map((key) => ({ key, name: key }));
  const prices = fc ? fc.prices : PRICES.map(([key, name]) => ({ key, name }));
  return `<div class="pr-filters">${dropdown('materials.supplier', 'Thương hiệu', brands, f.supplier, true)}${dropdown('materials.cat', 'Ngành hàng', cats, f.cat)}${dropdown('materials.price', 'Giá', prices, f.price)}</div>`;
}
// Đang lọc theo một NCC → thẻ NCC (tên, số mẫu, ngành, đã kích hoạt) + nút báo giá gửi thẳng NCC (/api/v1/suppliers/<mã>).
const NCC = new Map();
function nccHead(key) {
  if (!key || PT) return '';
  if (!NCC.has(key)) { NCC.set(key, null); fetch('/api/v1/suppliers/' + encodeURIComponent(key)).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => { NCC.set(key, d?.supplier || false); redraw('products'); }); return ''; }
  const s = NCC.get(key); if (!s) return '';
  return `<div class="ncc-head">${s.avatar ? `<img src="${esc(s.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<div><b>${esc(s.name)}</b>${s.verified ? ' <span class="tag ok">✓ NCC đã xác thực</span>' : ''}
    <small>${s.count.toLocaleString('vi-VN')} mẫu · ${esc(s.cats.slice(0, 3).join(', '))}</small></div>
    <button class="primary small" data-ui="quoteSupplier" data-key="${esc(s.key)}" data-name="${esc(s.name)}">Nhận báo giá từ ${esc(s.name)}</button></div>`;
}
const hasFilter = () => { const f = F.materials; return !!(f.q.trim() || f.cat || f.supplier || f.price); };
function productResults() {
  const f = F.materials, d = C.key === qs() ? C.data : null;
  const clear = hasFilter() ? ' <button class="ghost small" data-dir-reset="products">Xóa lọc</button>' : '';
  const sort = `<label class="dir-sort"><select data-dir="materials.sort" aria-label="Sắp xếp">${[['', 'Phù hợp'], ['asc', 'Giá thấp → cao'], ['desc', 'Giá cao → thấp']].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  // Trang đối tác: khách tìm đúng ngành đối tác độc quyền mà đối tác chưa có mẫu → nhờ chính đối tác tìm (B4), không hiện hãng khác.
  const gap = d?.partnerGap && PT ? `<div class="dir-empty partner-only"><b>${esc(PT.name)} chưa có sẵn mẫu này.</b>
    ${PT.proId ? `<button class="primary small" data-ui="consult" data-id="${esc(PT.proId)}">Nhờ ${esc(PT.name)} tìm mẫu tương tự</button>` : `<button class="primary small" data-ui="partners" data-q="${quoteQ('Nhờ tìm mẫu: ' + f.q)}">Nhờ ${esc(PT.name)} tìm mẫu tương tự</button>`}</div>` : '';
  let body;
  if (!d) body = C.err ? `<div class="dir-empty">Chưa tải được sản phẩm. <button class="ghost small" data-dir-retry>Thử lại</button></div>`
    : `<div class="pr-grid">${'<div class="pr-card skel"><div class="pr-visual"></div><div class="pr-body"><i></i><i></i></div></div>'.repeat(8)}</div>`;
  // Trang đối tác: khách tìm đúng ngành đối tác độc quyền mà đối tác chưa có mẫu → nhờ chính đối tác tìm (B4), không hiện hãng khác.
  else if (!d.total && gap) body = gap;
  else if (!d.total) body = `<div class="dir-empty">Không thấy mẫu phù hợp. <button class="ghost small" data-dir-reset="products">Xóa bộ lọc</button></div>`;
  else body = `${gap}<div class="pr-grid">${d.items.map(productCard).join('')}</div>${pagerHtml(d.page, d.pages, 'data-dir-ppage')}`;
  const n = d?.total ? `${d.total.toLocaleString('vi-VN')} mẫu` : '';
  return `<div class="pr-bar">${productFacets()}</div>${nccHead(f.supplier)}<div class="su-meta pr-count"><span>${n}</span>${clear}${sort}</div>${body}`;
}
export function renderMaterials() {
  const f = F.materials;
  setTimeout(() => { if (C.key !== qs() || C.err) loadProducts(); });
  return `<section class="dir" id="catalog-products" aria-label="Sản phẩm nội thất Flexfit">
    <h2 class="dir-title">Sản phẩm</h2>
    <form class="dir-filter wide" data-dir-form="products">
      <input type="search" data-dir="materials.q" value="${esc(f.q)}" placeholder="Tìm tên, mã sản phẩm hoặc thương hiệu" aria-label="Tìm sản phẩm">
      <button class="primary">Tìm kiếm</button>
    </form>
    <div data-dir-view="products">${productResults()}</div>
  </section>`;
}

// ---------- Màn chi tiết sản phẩm ----------
// Mở ngay với thông tin trên thẻ, rồi nạp thêm ảnh phụ, thông số, mô tả (/api/catalog?view=product).
const DETAIL = new Map();
const cardItem = (id) => C.data?.items?.find((p) => p.id === id);
// Mẫu theo mã (bản chi tiết nếu đã nạp) — cho nút "Nhận báo giá" đúng mẫu (flows/tryon.js quoteProduct).
function tryButton(p, classes) {
  if (!p.img || !['Nội thất', 'Sàn & ốp'].includes(p.cat)) return '';
  return `<button class="${classes}" data-ui="tryOpen" data-id="${esc(p.id)}">Thử vào không gian</button>`;
}
export const productById = (id) => DETAIL.get(id) || cardItem(id) || null;
export function productDialog(id) {
  const p = DETAIL.get(id) || cardItem(id); if (!p) return '';
  const full = DETAIL.has(id), gal = p.gallery?.length ? p.gallery : p.img ? [p.img] : [];
  const specs = full ? p.specs : null;
  return `<div class="pd">
    <div class="pd-gal">
      <div class="pd-main">${gal[0] ? `<img src="${esc(gal[0])}" alt="${esc(p.name)}" referrerpolicy="no-referrer">` : ''}</div>
      ${gal.length > 1 ? `<div class="pd-thumbs">${gal.map((u, i) => `<button class="${i ? '' : 'on'}" data-pd-img="${esc(u)}" aria-label="Ảnh ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}
    </div>
    <div class="pd-info">
      <div class="pd-top"><span class="pd-cat">${esc(p.cat)}</span><button class="ghost small" data-ui="close" aria-label="Đóng">✕</button></div>
      <h2>${esc(tidy(p.name))}</h2>
      <p class="pd-brand">${esc(brandLine(p))}${p.code ? ` · Mã ${esc(p.code)}` : ''}</p>
      <p class="pd-price">${p.price === 'Liên hệ' ? 'Giá: liên hệ' : esc(p.price)}</p>
      <div class="pd-acts"><button class="primary" data-ui="quoteProduct" data-id="${esc(p.id)}">Nhận báo giá</button>
        ${tryButton(p, 'ghost')}</div>
      ${!full ? '<div class="pd-load" aria-busy="true"><i></i><i></i><i></i></div>'
        : `${specs.length ? `<dl class="pd-specs">${specs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
        ${p.desc ? `<p class="pd-desc">${esc(p.desc)}</p>` : ''}
        ${p.failed ? '<p class="fine">Chưa tải được thông số, thử lại sau.</p>' : !specs.length && !p.desc ? '<p class="fine">Hãng chưa công bố thông số.</p>' : ''}`}
    </div></div>`;
}
// Trả true khi đã có bản đầy đủ (để app vẽ lại hộp thoại nếu khách vẫn đang xem mẫu đó).
export async function loadProductDetail(id) {
  if (DETAIL.has(id) && !DETAIL.get(id).failed) return true;
  const r = await fetch('/api/catalog?view=product&id=' + encodeURIComponent(id)).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  DETAIL.set(id, r || { ...cardItem(id), specs: [], desc: '', failed: true }); // lỗi mạng: vẫn mở được, lần sau thử nạp lại
  return true;
}

export const expertById = (id) => EXPERTS.find((e) => e.id === id);
// Chuyên gia trong danh bạ dưới dạng "đơn vị" để xếp hạng/ghép lead. Chưa có điểm sao thật: uy tín chỉ dựa trên số công trình đã đăng.
export const directoryPartners = () => EXPERTS.map((e) => ({ id: e.id, name: e.name, type: (e.types || ['architect'])[0], types: e.types || ['architect'], areas: e.areas || [], styles: e.styles || [], homeTypes: e.homeTypes || [], budget: e.budget || null, build: canBuild(e), rating: 0, projectsDone: e.projectsDone || 0, slaMisses: 0, demo: false, real: true, verified: !!e.verified, avatar: e.avatar }));

// ---------- Sự kiện (ủy quyền một lần trên document) ----------
function redraw(view, scroll) {
  const box = document.querySelector(`[data-dir-view="${view}"]`); if (!box) return;
  box.innerHTML = view === 'experts' ? expertResults() : productResults();
  if (scroll) box.closest('.dir')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// Đổi bộ lọc sản phẩm → về trang 1 và tải lại (chip nằm trong vùng kết quả nên được vẽ lại theo).
function searchProducts(scroll) {
  F.materials.ppage = 1;
  loadProducts(scroll);
}
let typing = 0;
function onField(e) {
  const el = e.target.closest?.('[data-dir]'); if (!el) return;
  const [view, key] = el.dataset.dir.split('.');
  F[view][key] = el.value;
  if (view === 'experts') { F.experts.n = EX_PAGE; if (key === 'loc') F.experts.locAuto = false; }
  if (view === 'materials' && key === 'sort') { if (e.type === 'change') searchProducts(); return; }
  if (view === 'materials' && key === 'q') { clearTimeout(typing); if (e.type === 'input') typing = setTimeout(searchProducts, 450); return; }
  redraw(view);
}
document.addEventListener('input', onField);
document.addEventListener('change', onField);
document.addEventListener('submit', (e) => {
  if (e.target.matches?.('[data-dir-form="experts"]')) { e.preventDefault(); redraw('experts'); return; }
  if (!e.target.matches?.('[data-dir-form="products"]')) return;
  e.preventDefault(); clearTimeout(typing); searchProducts();
});
document.addEventListener('click', (e) => {
  const arrow = e.target.closest('.exp-gallery [data-step]');
  if (arrow) {
    const gallery = arrow.parentElement;
    const photos = JSON.parse(gallery.dataset.photos);
    const index = (Number(gallery.dataset.index || 0) + Number(arrow.dataset.step) + photos.length) % photos.length;
    gallery.dataset.index = index;
    const current = gallery.querySelector('img');
    current.outerHTML = img(photos[index], current.alt);
    return;
  }
  // Bấm ra ngoài bộ lọc xổ xuống → đóng nó.
  document.querySelectorAll('.pr-dd[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  const t = e.target.closest('[data-dir-more],[data-dir-ppage],[data-dir-reset],[data-dd],[data-dir-retry],[data-pd-img]'); if (!t || t.disabled) return;
  e.preventDefault();
  if (t.dataset.dirMore) { F.experts.n += EX_PAGE; redraw('experts'); }
  else if (t.dataset.dirPpage) { F.materials.ppage = +t.dataset.dirPpage; loadProducts(true); }
  else if (t.dataset.dirRetry !== undefined) loadProducts();
  else if (t.dataset.dirReset === 'experts') { Object.assign(F.experts, { q: '', role: '', field: '', loc: '', locAuto: false, n: EX_PAGE }); rerender(t); }
  else if (t.dataset.dirReset === 'products') {
    Object.assign(F.materials, { q: '', cat: DEFAULT_PRODUCT_CATEGORY, supplier: '', price: '', sort: '' });
    const inp = document.querySelector('[data-dir="materials.q"]'); if (inp) inp.value = '';
    searchProducts();
  } else if (t.dataset.dd) {
    // Chọn trong bộ lọc xổ xuống → đóng danh sách. Sản phẩm: tải lại trang 1; chuyên gia: lọc ngay tại máy.
    const [view, key] = t.dataset.dd.split('.');
    const dd = t.closest('details'); if (dd) dd.open = false;
    if (view === 'experts') { Object.assign(F.experts, { [key]: t.dataset.val, n: EX_PAGE }); if (key === 'loc') F.experts.locAuto = false; redraw('experts'); return; }
    if (key === 'supplier') C.supName = t.querySelector('span')?.textContent || '';
    F.materials[key] = t.dataset.val; searchProducts();
  } else if (t.dataset.pdImg) {
    // Màn chi tiết: bấm ảnh nhỏ → đổi ảnh lớn.
    const box = t.closest('.pd'); box.querySelector('.pd-main img')?.setAttribute('src', t.dataset.pdImg);
    box.querySelectorAll('.pd-thumbs button').forEach((b) => b.classList.toggle('on', b === t));
  }
});
// Mở một bộ lọc thì đóng bộ lọc kia; ô tìm thương hiệu được focus ngay.
document.addEventListener('toggle', (e) => {
  const d = e.target; if (!d.matches?.('.pr-dd') || !d.open) return;
  document.querySelectorAll('.pr-dd[open]').forEach((x) => { if (x !== d) x.open = false; });
  d.querySelector('.pr-menu-q')?.focus();
}, true);
// Gõ trong ô tìm thương hiệu: lọc danh sách ngay (không gọi API).
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('.pr-menu-q')) return;
  const q = norm(e.target.value.trim());
  e.target.closest('.pr-menu').querySelectorAll('.pr-opt[data-find]').forEach((b) => { b.hidden = !!q && !b.dataset.find.includes(q); });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.pr-dd[open]').forEach((d) => { d.open = false; }); });
// Ảnh lấy thẳng từ trang hãng: link hỏng thì ẩn ảnh, để lại nền màu.
document.addEventListener('error', (e) => { if (e.target.matches?.('.pr-visual img, .pd-main img, .pd-thumbs img')) e.target.remove(); }, true);
// Xóa bộ lọc: đưa ô nhập/ô chọn của khối đó về trống rồi vẽ lại kết quả.
function rerender(t) {
  const view = t.dataset.dirReset;
  document.querySelectorAll(`[data-dir^="${view}."]`).forEach((el) => { el.value = F[view][el.dataset.dir.split('.')[1]]; });
  redraw(view);
}
// Thẻ chuyên gia là role=button: Enter/Space mở hồ sơ như khi bấm.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.ex-card, .pr-card, .pcard .pp[role=button]')) { e.preventDefault(); e.target.click(); }
});
