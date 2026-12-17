// JEGA Pro: dashboard nghiệp vụ (không dùng bố cục chat hai cột) với "Hồ sơ của tôi" là mục chính.
import { vrUrl } from './vr.js';
import * as S from './store.js';
import { A, allPartners } from './actions.js';
import { PARTNER_TYPES, LOCATIONS, HOME_TYPES, STYLES } from './data.js';
import { validate, toDataUrl, isUrl } from './files.js';
import { esc, btn, attr, fileImg, when, vnd, img } from './ui.js';
import * as Live from './pro-live.js';
import * as Portal from './pro-portal.js';
import * as ProCombo from './pro-combo.js';
import { net, api, msgOf } from './api.js';
import { loginBox } from './flows/home.js';
import { expertCard, expertDetail } from './flows/directory.js';
import { TERMS_VERSION, TERMS_TITLE, TERMS_AGREE, termsSections } from './pro-terms.js';

const P = () => S.db.pro.profile || {};
const CATS = ['Thiết kế nội thất', 'Kiến trúc', 'Thi công trọn gói', 'Đồ gỗ đóng', 'Đồ rời', 'Sàn', 'Sơn', 'Trần', 'Rèm', 'Điện chiếu sáng', 'Thiết bị vệ sinh', 'Hoàn thiện', 'Cải tạo'];
// Cùng danh sách 34 tỉnh/thành với phía khách để ghép đúng tỉnh.
const PROVINCES = LOCATIONS;
// Ảnh hồ sơ được nén ngay khi chọn rồi tải lên JEGA (/api/v1/media/…) — hồ sơ chỉ giữ đường dẫn nên mỗi công trình có nhiều ảnh được.
const SIZES = { logo: [320, 60_000], cover: [1400, 280_000], portfolio: [1400, 300_000] };
export const MAX_PHOTOS = 10;   // ảnh mỗi công trình (server: MAX_PHOTOS)
const pic = (v, alt = '', cls = '') => (!v ? '' : isUrl(v) ? img(v, alt, cls) : fileImg(v, alt, cls));
// Ảnh của một công trình (bản cũ chỉ có img).
export const photosOf = (x) => (Array.isArray(x.imgs) && x.imgs.length ? x.imgs : x.img ? [x.img] : []);
async function upload(f, [max, limit]) {
  const err = validate(f); if (err || !f.type.startsWith('image')) throw new Error(err || `“${f.name}” không phải ảnh JPG/PNG/WEBP.`);
  const data = await toDataUrl(f, max, limit).catch(() => null);
  if (!data) throw new Error(`Ảnh “${f.name}” không đọc được, bạn thử ảnh khác nhé.`);
  const r = await api('pro/media', { method: 'POST', body: { data } });
  if (!r.ok) throw new Error(msgOf(r, 'Chưa tải được ảnh, bạn thử lại nhé.'));
  return r.data.url;
}
const uploadAll = async (files) => { const out = []; for (const f of files) out.push(await upload(f, SIZES.portfolio)); return out; };
const files = (v) => [].concat(v || []).filter((f) => f && f.size);

A.proField = ({ field, value }) => A.proSave({ profile: { [field]: value } });
A.proToggle = ({ field, v }) => { const cur = new Set(P()[field] || []); cur.has(v) ? cur.delete(v) : cur.add(v); return A.proSave({ profile: { [field]: [...cur] } }); };
A.proImage = async ({ field, files: fs }) => {
  try { return A.proSave({ profile: { [field]: await upload(fs[0], SIZES[field]) } }); } catch (e) { return { msg: e.message }; }
};
function editorPhoto(url, title) {
  const match = typeof url === 'string' && /^\/?assets\/pro-works\/([\w-]+\.webp)$/.exec(url);
  return pic(match ? '/assets/pro-works/cards/' + match[1] + '?v=20261201' : url, title);
}

const setWork = (id, fn) => A.proSave({ profile: { portfolio: (P().portfolio || []).map((x) => (x.id === id ? fn({ ...x, imgs: [...photosOf(x)] }) : x)) } });
const withCover = (x) => ({ ...x, img: x.imgs[0] || null });
A.proPortfolio = async ({ title, desc, homeType, area, year, scope, budget, publishBudget, photos, vr_url }) => {
  if ((P().portfolio || []).length >= 12) return { msg: 'Tối đa 12 công trình — bạn xóa bớt công trình cũ nhé.' };
  const fs = files(photos).slice(0, MAX_PHOTOS);
  if (vr_url && !vrUrl(vr_url)) return { msg: 'Link VR cần dùng http hoặc https.' };
  if (!fs.length && !vr_url) return { msg: 'Thêm ảnh hoặc link VR cho công trình.' };
  let imgs; try { imgs = await uploadAll(fs); } catch (e) { return { msg: e.message }; }
  const list = [...(P().portfolio || []), { id: S.uid('pf'), title, desc, vr_url: vrUrl(vr_url), homeType, area, year, scope, budget, publishBudget: !!publishBudget, imgs, img: imgs[0] }];
  A.proSave({ profile: { portfolio: list } });
  return { msg: imgs.length ? `Đã thêm công trình (${imgs.length} ảnh).` : 'Đã thêm công trình (link VR).' };
};
A.proWorkVr = ({ id, vr_url }) => {
  if (vr_url && !vrUrl(vr_url)) return { msg: 'Link VR cần dùng http hoặc https.' };
  return setWork(id, w => ({ ...w, vr_url: vrUrl(vr_url) }));
};
A.proPhotos = async ({ id, files: fs }) => {
  const x = (P().portfolio || []).find((w) => w.id === id); if (!x) return {};
  const room = MAX_PHOTOS - photosOf(x).length;
  if (room <= 0) return { msg: `Mỗi công trình tối đa ${MAX_PHOTOS} ảnh.` };
  let urls; try { urls = await uploadAll(files(fs).slice(0, room)); } catch (e) { return { msg: e.message }; }
  setWork(id, (w) => withCover({ ...w, imgs: [...w.imgs, ...urls] }));
  return { msg: `Đã thêm ${urls.length} ảnh.` };
};
A.proPhotoDel = ({ id, i }) => setWork(id, (w) => withCover({ ...w, imgs: w.imgs.filter((_, k) => k !== i) }));
A.proPhotoCover = ({ id, i }) => setWork(id, (w) => withCover({ ...w, imgs: [w.imgs[i], ...w.imgs.filter((_, k) => k !== i)] }));
A.proMove = ({ id, d }) => { const l = [...(P().portfolio || [])], i = l.findIndex((x) => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return {}; [l[i], l[j]] = [l[j], l[i]]; return A.proSave({ profile: { portfolio: l } }); };
A.proRemove = ({ field, id }) => A.proSave({ profile: { [field]: (P()[field] || []).filter((x) => x.id !== id) } });
A.proCatalog = ({ sku, name, unit, priceNote, url }) => A.proSave({ profile: { catalog: [...(P().catalog || []), { id: S.uid('c'), sku, name, unit, priceNote, url: /^https?:\/\//.test(url || '') ? url : '' }] } });
// Đồng bộ với website (NCC): JEGA đọc sitemap / trang sản phẩm → tên, mã, ảnh, giá. NCC xem lại, xóa dòng sai rồi gửi duyệt.
A.proSyncSite = async () => {
  const site = String(P().website || '').trim();
  if (!site) { S.ui.scrollTo = '#pf-website'; S.ui.scrollAny = true; return { msg: 'Nhập website công ty trước nhé.' }; }
  S.ui.proSyncing = true; S.touch('ui');
  const r = await api('pro/sync-website', { method: 'POST', body: { url: site, limit: 40 } });
  S.ui.proSyncing = false;
  if (!r.ok) { S.touch('ui'); return { msg: msgOf(r, 'Chưa đọc được website, bạn thử lại hoặc nhập tay nhé.') }; }
  const have = new Set((P().catalog || []).map((c) => String(c.name).toLowerCase()));
  const add = (r.data.products || []).filter((x) => !have.has(String(x.name).toLowerCase())).map((x) => ({ id: S.uid('c'), sku: x.sku || '', name: x.name, unit: '', priceNote: x.price ? Number(x.price).toLocaleString('vi-VN') + ' đ' : '', img: x.img || '', url: x.url || '' }));
  A.proSave({ profile: { catalog: [...(P().catalog || []), ...add].slice(0, 200) } });
  return { msg: add.length ? `Đã lấy ${add.length} sản phẩm từ website. Bạn xem lại rồi bấm “Gửi Flexfit duyệt”.` : 'Chưa tìm thấy sản phẩm mới trên website — bạn nhập tay vài mẫu chính nhé.' };
};

// Tài liệu xác minh lên thẳng server (riêng tư: chỉ bạn và JEGA mở được). Ảnh được nén; PDF ≤ 2,5 MB.
const readUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
A.proDoc = async ({ kind, files: fs }) => {
  let n = 0;
  for (const f of files(fs)) {
    const err = validate(f); if (err) return { msg: err };
    const data = f.type.startsWith('image') ? await toDataUrl(f, 2000, 1_500_000).catch(() => null) : f.size <= 2.6e6 ? await readUrl(f) : null;
    if (!data) return { msg: f.type.startsWith('image') ? `Ảnh “${f.name}” không đọc được.` : `“${f.name}” lớn hơn 2,5 MB — bạn nén PDF hoặc chụp ảnh từng trang nhé.` };
    const r = await api('pro/docs', { method: 'POST', body: { kind, name: f.name, data } });
    if (!r.ok) return { msg: msgOf(r) };
    Live.setDocs(r.data.docs); n++;
  }
  S.ui.proReload = true;
  return { msg: n ? `Đã gửi ${n} tài liệu cho Flexfit.` : '' };
};
A.proDocRemove = async ({ id }) => { const r = await api(`pro/docs/${id}/remove`, { method: 'POST', body: {} }); if (!r.ok) return { msg: msgOf(r) }; Live.setDocs(r.data.docs); return { msg: 'Đã xóa tài liệu.' }; };

// Màn đầu = Lead mới (việc đối tác cần làm nhất); các phần khác nằm ở menu bên trái.
const NAV = [['pro/leads', 'Lead mới', '◎'], ['pro/requests', 'Khách & yêu cầu', '☰'], ['pro/combos', 'Combo của tôi', '❖'], ['pro/quotes', 'Báo giá', '₫'], ['pro/profile', 'Hồ sơ của tôi', '★'], ['pro/credits', 'Credit & giao dịch', '◈'], ['pro/rules', 'Luật lead', '§'], ['pro/overview', 'Tổng quan', '▤']];
const loading = () => `<p class="fine">Đang tải…</p>`;
// Chưa đăng nhập → trang đăng nhập đối tác; đăng nhập nhưng chưa có hồ sơ → nhận/tạo hồ sơ; có hồ sơ → đủ các mục.
// Lần tải đầu (chưa biết có hồ sơ hay chưa) vẫn hiện đủ tab để menu bên trái không nhấp nháy/mất.
export function render(r) {
  if (!net.checked) return `<div class="pro solo"><div class="pro-body">${loading()}</div></div>`;
  if (!net.available) return `<div class="pro solo"><div class="pro-body"><div class="card pro-gate"><h3>Flexfit Pro</h3><p>Khu vực đối tác đang bảo trì. Bạn quay lại sau ít phút nhé.</p></div></div></div>`;
  // Link cũ #/pro/<slug>[/<mã>] → trang quản trị riêng của đối tác /<slug>/admin.
  const portal = Portal.parse(r);
  if (portal) { location.replace(Portal.adminUrl(portal.slug, portal.id || '')); return loading(); }
  if (!net.me?.email) return `<div class="pro solo"><div class="pro-body">${landing()}${Live.gate(loginBox('email'))}</div></div>`;
  // Người được JEGA gán quản trị trang đối tác white-label (không cần hồ sơ JEGA Pro).
  // Chỉ là quản trị đối tác (không phải KTS / nhà thầu / NCC / admin): không hiện lối vào JEGA Pro; #/pro → trang đối tác của mình.
  const proUser = !!(net.me.proAreas?.length || net.me.roles?.includes('pro') || net.me.roles?.includes('admin'));
  const own = net.me.partners || [];
  if (!proUser && own.length && (r === 'pro' || r === 'pro/')) { location.replace(Portal.adminUrl(own[0])); return loading(); }
  Live.load();
  const live = Live.active(), wait = Live.pending();
  const lead = r.startsWith('pro/leads/') && decodeURIComponent(r.slice(10));
  // Chưa có hồ sơ vẫn xem trước được bảng lead (đã che định danh) để thấy quy mô khách trước khi đăng ký.
  const ncc = !!Live.PR.me?.ncc || P().type === 'supplier';
  const views = live || wait
    ? { 'pro/leads': wait ? loading : Live.leads, 'pro/overview': wait ? loading : Live.overview, 'pro/profile': profile, 'pro/requests': Live.requests, 'pro/combos': ProCombo.renderProCombos, 'pro/quotes': Live.quotes, 'pro/credits': Live.credits, 'pro/rules': Live.rules }
    : { 'pro/profile': profile, 'pro/leads': Live.leads, 'pro/rules': Live.rules };
  // NCC chỉ nhận yêu cầu đúng hàng của mình: bỏ bảng lead KTS / nhà thầu và luật lead (C4); đối tác thường ẩn "Combo của tôi".
  if (ncc && live && !net.me.proAreas?.includes('pro')) { delete views['pro/leads']; delete views['pro/rules']; }
  if (!ncc && live) { delete views['pro/combos']; }
  // #/pro (màn đầu) = Lead mới khi đã có hồ sơ (NCC: Khách & yêu cầu); chưa có hồ sơ thì Hồ sơ của tôi.
  const home = live || wait ? (ncc && live ? 'pro/requests' : 'pro/leads') : 'pro/profile';
  const view = lead ? () => Live.leadDetail(lead) : views[r] || views[home];
  const cur = lead ? (location.hash.includes('from=req') ? 'pro/requests' : 'pro/leads') : views[r] ? r : home;
  const nav = NAV.filter(([k]) => views[k]);
  return `<div class="pro"><nav class="pro-nav">${nav.map(([k, l, i]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''} ${k === 'pro/profile' ? 'main' : ''}"><span>${i}</span>${l}</a>`).join('')}${(net.me.partners || []).map((s) => `<a href="${Portal.adminUrl(s)}"><span>⧉</span>Trang đối tác ${esc(s)}</a>`).join('')}
    <p class="fine"><span class="tag ok">${esc(net.me.email)}</span></p></nav><div class="pro-body">${Live.gate(loginBox('email'))}${view()}</div></div>`;
}
// Trang chào đối tác khi chưa đăng nhập: nói rõ JEGA mang lại gì, rồi đăng nhập bằng email.
function landing() {
  return `<section class="pro-landing"><h1>Nhận khách làm nhà từ Flexfit</h1>
    <p>Xem Lead miễn phí. Chỉ cần mở liên hệ khi thấy khách phù hợp</p>
    <iframe class="pro-intro-video" src="https://www.youtube-nocookie.com/embed/m4_2-r3_r3Q" title="Video giới thiệu mô hình Flexfit Pro" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>
    <a class="fine" href="https://youtu.be/m4_2-r3_r3Q" target="_blank" rel="noopener">Xem trên YouTube ↗</a></section>`;
}

function chips(field, opts, max) {
  const cur = P()[field] || [];
  return `<div class="chips">${opts.map((o) => `<button type="button" class="chip ${cur.includes(o) ? 'on' : ''}" data-a="proToggle" data-args="${attr({ field, v: o })}" ${max && !cur.includes(o) && cur.length >= max ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>`;
}
function input(field, label, opts = {}) {
  const v = P()[field] ?? '';
  const a = `id="pf-${field}" data-a="proField" data-args="${attr({ field })}" ${opts.ph ? `placeholder="${esc(opts.ph)}"` : ''} ${opts.max ? `maxlength="${opts.max}"` : ''}`;
  const ctl = opts.area ? `<textarea ${a} rows="${opts.rows || 3}">${esc(v)}</textarea>` : opts.select ? `<select ${a}><option value="">Chọn</option>${Object.entries(opts.select).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : `<input ${a} value="${esc(v)}" ${opts.type ? `type="${opts.type}" min="0"` : ''}>`;
  return `<label class="${opts.cls || ''}"><span>${label}${opts.req ? ' <b class="req">*</b>' : ''}${opts.internal ? ' <span class="tag">Nội bộ</span>' : ''}</span>${ctl}${opts.hint ? `<small class="hint">${opts.hint}</small>` : ''}</label>`;
}
const picker = (field, label, inner) => `<label class="pick-${field}" data-pick>${inner}<input type="file" hidden accept="image/*" data-a="proImage" data-args="${attr({ field })}"><button type="button" class="tiny" data-ui="pick">${label}</button></label>`;

// Hồ sơ nháp → đúng hình dạng thẻ chuyên gia khách thấy trong danh bạ (flows/directory.js).
function asExpert(p) {
  const pf = (p.portfolio || []).filter((x) => x.title);
  return { id: 'pro-me', name: p.name || 'Tên đơn vị của bạn', avatar: isUrl(p.logo) ? p.logo : null, roles: [PARTNER_TYPES[p.type] || 'Đối tác'],
    fields: p.cats || [], location: (p.areas || [])[0] || '', bio: p.intro || '', styles: p.styles || [], homeTypes: p.homeTypes || [], verified: false,
    projectsDone: Math.max(pf.length, Number(p.projectsDone) || 0), views: 0, posts: 0,
    projects: pf.map((x) => { const ims = photosOf(x).filter(isUrl); return { title: x.title, cover: ims[0] || null, images: ims, vr_url: x.vr_url, area: x.area, year: x.year }; }),
    profile: { strengths: p.strengths, cover: isUrl(p.cover) ? p.cover : null, founded: p.founded, team: p.team, warranty: p.warranty } };
}
// Việc còn thiếu để hồ sơ đủ sức thuyết phục (và đủ điều kiện xuất bản).
const hasCapability = () => Live.docs().some((d) => d.kind === 'capability');
// Cam kết Điều khoản dịch vụ & SLA: đã lưu trên server (đúng phiên bản hiện hành) hoặc vừa tích ở máy này (gửi kèm lần gửi duyệt).
const termsOnServer = () => !!Live.PR.me?.pro?.terms?.ok;
export const termsAgreed = () => termsOnServer() || P().termsAccepted === TERMS_VERSION;
A.proTerms = async ({ value }) => {
  A.proSave({ profile: { termsAccepted: value ? TERMS_VERSION : null } });
  if (value && Live.PR.me?.pro && !termsOnServer()) {
    const r = await api('pro/terms', { method: 'POST', body: { version: TERMS_VERSION } });
    if (!r.ok) return { msg: msgOf(r) };
    S.ui.proReload = true;
  }
  return { msg: value ? 'Đã ghi nhận cam kết dịch vụ & SLA.' : '' };
};
function termsCard() {
  const t = Live.PR.me?.pro?.terms, done = termsOnServer();
  return `<section class="card" id="pf-terms"><h3>5 · Cam kết dịch vụ & SLA <b class="req">*</b> <small>đọc và cam kết để gửi duyệt, nhận khách</small></h3>
    <div class="terms-box" tabindex="0" aria-label="${esc(TERMS_TITLE)}"><b>${esc(TERMS_TITLE)}</b> <small class="fine">phiên bản ${esc(TERMS_VERSION)}</small>
      ${termsSections(net.slaHours).map(([h, xs]) => `<h4>${esc(h)}</h4><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>
    ${done ? `<p class="terms-ok">✓ Đã cam kết lúc ${when(Date.parse(t.at))}</p>`
      : `<label class="check terms-agree"><input type="checkbox" data-a="proTerms" ${termsAgreed() ? 'checked' : ''}> ${esc(TERMS_AGREE)}</label>${t?.version ? '<p class="notice">Flexfit đã cập nhật điều khoản — bạn đọc lại và cam kết để tiếp tục nhận khách.</p>' : ''}`}</section>`;
}
const req2 = (p) => (['architect', 'contractor'].includes(p.type) ? '<b class="req">*</b>' : '');
function checklist(p) {
  if (p.type === 'supplier') return [['Tên, khu vực phục vụ', p.name && (p.areas || []).length, true], ['Website công ty', p.website], ['Xác minh: email trùng tên miền website hoặc giấy ĐKKD', domainOk(p) || hasCapability(), true],
    ['Cam kết dịch vụ & SLA', termsAgreed(), true], ['Logo', p.logo], ['Giới thiệu ≥ 80 ký tự', String(p.intro || '').length >= 80], ['Ít nhất 5 sản phẩm', (p.catalog || []).length >= 5]];
  return [['Tên, loại đối tác, khu vực', p.name && p.type && (p.areas || []).length, true], ['Hồ sơ năng lực cho Flexfit xác minh', hasCapability(), true], ['Cam kết dịch vụ & SLA', termsAgreed(), true], ['Logo / ảnh đại diện', p.logo], ['Giới thiệu ≥ 80 ký tự', String(p.intro || '').length >= 80],
    ['Ít nhất 1 hạng mục nhận làm', (p.cats || []).length], ['3 công trình có ảnh', (p.portfolio || []).filter((x) => photosOf(x).length).length >= 3], ['Phong cách & ngân sách', (p.styles || []).length && (p.budgetMin || p.budgetMax), ['architect', 'contractor'].includes(p.type)]];
}
const hostOf = (u) => { try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const domainOk = (p) => { const d = String(net.me?.email || '').split('@')[1] || '', h = hostOf(p.website || ''); return !!(d && h && !/^(gmail|yahoo|hotmail|outlook|icloud)\./.test(d) && (d === h || d.endsWith('.' + h) || h.endsWith('.' + d))); };
// Ô tải tài liệu xác minh (dùng ở “Hồ sơ của tôi” và Tổng quan).
export function docSlots() {
  const ds = Live.docs();
  const slot = (kind, label, req) => { const mine = ds.filter((d) => d.kind === kind);
    return `<div class="vdoc" data-pick><div class="vdoc-head"><b>${label}${req ? ' <b class="req">*</b>' : ''}</b>
      <input type="file" hidden multiple accept="image/*,application/pdf" data-a="proDoc" data-args="${attr({ kind })}"><button type="button" class="small${req && !mine.length ? ' primary' : ''}" data-ui="pick">${mine.length ? '+ Thêm' : 'Tải lên'}</button></div>
      ${mine.map(docRow).join('') || `<small class="fine">PDF hoặc ảnh chụp, tối đa 2,5 MB mỗi tệp.</small>`}</div>`; };
  return slot('capability', 'Hồ sơ năng lực', true) + slot('license', 'Giấy ĐKKD / giấy phép (nếu có)') + (ds.some((d) => d.kind === 'other') ? slot('other', 'Tài liệu khác') : '');
}
const DOCSTAT = { pending: ['Chờ Flexfit xem', 'warn'], approved: ['✓ Đã duyệt', 'ok'], rejected: ['Chưa đạt', 'bad'] };
const docRow = (d) => `<div class="vrow"><a href="/api/v1/pro/docs/${esc(d.id)}" target="_blank" rel="noopener">${esc(d.name)}</a> <small>${when(Date.parse(d.at))}</small>
  <span class="tag ${DOCSTAT[d.status]?.[1] || ''}">${DOCSTAT[d.status]?.[0] || d.status}</span>${d.status !== 'approved' ? btn('✕', 'proDocRemove', { id: d.id }, 'tiny ghost') : ''}</div>`;
// Trạng thái hồ sơ phía khách: bản nháp → chờ JEGA xác minh → đang hiển thị (hoặc cần bổ sung / đã gỡ).
export function proState() {
  const sp = Live.PR.me?.pro, pub = S.db.pro.published;
  if (!sp || !sp.published) return pub && !sp ? { k: 'draft', label: 'Bản nháp', cls: '' } : sp?.verifyStatus === 'approved' ? { k: 'off', label: 'Đã gỡ khỏi danh bạ', cls: '' } : { k: 'draft', label: 'Bản nháp', cls: '' };
  if (sp.visible) return { k: 'live', label: 'Đang hiển thị với khách', cls: 'ok' };
  if (sp.verifyStatus === 'rejected') return { k: 'rejected', label: 'Flexfit cần bổ sung', cls: 'bad', note: sp.verifyNote };
  return { k: 'pending', label: 'Chờ Flexfit xác minh', cls: 'warn' };
}
const normType = (t) => (t === 'brand' ? 'supplier' : t || '');
function typeChangeInfo(p) {
  const sp = Live.PR.me?.pro;
  const from = sp ? normType((sp.types || [])[0]) : '';
  const to = normType(p?.type);
  if (!sp || !from || !to || from === to || !(sp.verified || sp.source !== 'pro')) return null;
  return { from, to };
}
// Hồ sơ nhà cung cấp: gọn nhất có thể — thông tin công ty, sản phẩm (nhập tay vài dòng hoặc đồng bộ website), xác minh, cam kết.
function supplierProfile(p, st, head, tc) {
  const cat = p.catalog || [], n = Live.PR.me?.ncc;
  const row = (c) => `<div class="ncc-item">${c.img && isUrl(c.img) ? img(c.img, c.name) : '<span class="ph"></span>'}<div><b>${esc(c.name)}</b><small>${esc([c.sku, c.unit, c.priceNote || 'giá liên hệ'].filter(Boolean).join(' · '))}</small>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">trang gốc ↗</a>` : ''}</div>${btn('✕', 'proRemove', { field: 'catalog', id: c.id }, 'tiny ghost')}</div>`;
  return `${head}
  <div class="pf-layout"><div class="pro-edit">
    ${n?.count ? `<p class="notice ok">Flexfit đang hiển thị <b>${n.count.toLocaleString('vi-VN')} mẫu</b> của bạn lấy từ website. Khách hỏi giá mẫu nào, yêu cầu về thẳng mục “Khách & yêu cầu”.</p>` : ''}
    <section class="card"><h3>1 · Công ty</h3>
      <div class="pf-id">${picker('logo', p.logo ? 'Đổi logo' : 'Tải logo', p.logo ? pic(p.logo, 'logo', 'plogo') : `<span class="plogo ph">${esc((p.name || '+')[0])}</span>`)}
        <div class="pf-grow">${input('name', 'Tên công ty / thương hiệu', { req: true, max: 120 })}${input('type', 'Loại đối tác', { req: true, select: PARTNER_TYPES, hint: tc ? 'Đổi loại đối tác sẽ cần Flexfit xác minh lại hồ sơ.' : '' })}</div></div>
      <div id="pf-website">${input('website', 'Website công ty', { ph: 'vd. mikado.com.vn', hint: 'Đăng nhập bằng email cùng tên miền (vd. @mikado.com.vn) → Flexfit tự xác minh, khỏi gửi giấy tờ.' })}</div>
      <h4>Tỉnh/thành phục vụ <b class="req">*</b></h4>${chips('areas', PROVINCES, 34)}
      ${input('intro', 'Giới thiệu ngắn', { area: true, rows: 3, max: 1200 })}</section>
    <section class="card" id="pf-products"><div class="row between"><h3>2 · Sản phẩm <small>${cat.length} mẫu</small></h3>
      ${btn(S.ui.proSyncing ? 'Đang đọc website…' : '↻ Đồng bộ từ website', 'proSyncSite', {}, 'small primary')}</div>
      <p class="fine">Bấm “Đồng bộ từ website” để Flexfit tự lấy sản phẩm, hoặc nhập tay vài mẫu chính bên dưới.</p>
      <div class="ncc-items">${cat.map(row).join('') || '<p class="fine">Chưa có sản phẩm.</p>'}</div>
      <form data-form="proCatalog" class="ncc-add"><input name="name" placeholder="Tên sản phẩm *" required><input name="sku" placeholder="Mã"><input name="priceNote" placeholder="Giá"><input name="url" placeholder="Link sản phẩm (nếu có)"><button class="small">+ Thêm</button></form></section>
    <section class="card" id="pf-verify"><h3>3 · Xác minh <small>chỉ Flexfit xem</small></h3>
      ${domainOk(p) ? '<p class="terms-ok">✓ Email đăng nhập trùng tên miền website — Flexfit tự xác minh khi bạn gửi.</p>' : `<p class="fine">Email đăng nhập khác tên miền website → tải giấy ĐKKD để Flexfit xác minh.</p>${docSlots()}`}
      <div class="row3">${input('taxCode', 'Mã số thuế', { internal: true, max: 20 })}</div></section>
    ${termsCard()}
  </div>${previewAside(p, st)}</div>`;
}
function profile() {
  const p = P(), pub = S.db.pro.published, st = proState();
  const dirty = pub && p.updatedAt > (S.db.pro.publishedAt || 0);
  const ck = checklist(p), done = ck.filter((x) => x[1]).length;
  const pf = p.portfolio || [], tc = typeChangeInfo(p);
  const action = tc ? 'Lưu & gửi Flexfit duyệt lại' : st.k === 'draft' || st.k === 'off' || st.k === 'rejected' ? 'Gửi Flexfit duyệt' : 'Cập nhật hồ sơ';
  const head = `<div class="row between"><h1>Hồ sơ của tôi</h1><div class="row">
    <span class="tag ${dirty && st.k !== 'draft' ? 'warn' : st.cls}">${dirty && st.k !== 'draft' ? 'Có thay đổi chưa cập nhật' : st.label}</span>
    ${pub && st.k !== 'draft' ? btn('Gỡ khỏi danh bạ', 'proUnpublish', {}, 'small ghost') : ''}${btn(action, 'proPublish', {}, 'small primary')}</div></div>
    ${st.k === 'rejected' && st.note ? `<p class="notice">Flexfit cần bổ sung: <b>${esc(st.note)}</b></p>` : st.k === 'pending' ? '<p class="notice">Flexfit đang xác minh hồ sơ — khách thấy hồ sơ ngay khi xác minh xong.</p>' : ''}
    ${tc ? `<p class="notice">Bạn đang đổi loại đối tác từ <b>${esc(PARTNER_TYPES[tc.from] || tc.from)}</b> sang <b>${esc(PARTNER_TYPES[tc.to] || tc.to)}</b>. Khi lưu, hồ sơ sẽ tạm ẩn khỏi danh bạ cho tới khi Flexfit xác minh lại.</p>` : ''}`;
  if (p.type === 'supplier') return supplierProfile(p, st, head, tc);
  return `${head}
  <div class="pf-layout"><div class="pro-edit">
    <section class="card"><h3>1 · Thẻ hồ sơ <small>khách thấy đầu tiên trong danh bạ</small></h3>
      <div class="pf-id">${picker('logo', p.logo ? 'Đổi logo' : 'Tải logo', p.logo ? pic(p.logo, 'logo', 'plogo') : `<span class="plogo ph">${esc((p.name || '+')[0])}</span>`)}
        <div class="pf-grow">${input('name', 'Tên hiển thị', { req: true, max: 120, ph: 'VD: Mộc Studio' })}${input('type', 'Loại đối tác', { req: true, select: PARTNER_TYPES, hint: tc ? 'Đổi loại đối tác sẽ cần Flexfit xác minh lại hồ sơ.' : '' })}</div></div>
      <h4>Khu vực phục vụ <b class="req">*</b> <small>tỉnh chọn đầu tiên hiện trên thẻ</small></h4>${chips('areas', PROVINCES, 10)}
      ${input('intro', 'Giới thiệu', { area: true, rows: 4, max: 1200, hint: `${String(p.intro || '').length}/1200 · 3 dòng đầu hiện trên thẻ — nói rõ bạn làm gì, cho ai, ở đâu` })}
      <div class="row3">${input('projectsDone', 'Số công trình đã làm', { type: 'number', ph: '0' })}${input('founded', 'Năm thành lập', { type: 'number', ph: '2018' })}${input('team', 'Quy mô đội ngũ', { ph: '12 người' })}</div></section>
    <section class="card" id="pf-match"><h3>2 · Dịch vụ & ghép khách <small>Flexfit dùng để gửi lead đúng người</small></h3>
      <h4>Hạng mục nhận làm <b class="req">*</b> <small>2 hạng mục đầu hiện thành nhãn trên thẻ</small></h4>${chips('cats', CATS)}
      <h4>Phong cách thế mạnh ${req2(p)} <small>chọn bao nhiêu cũng được</small></h4>${chips('styles', Object.keys(STYLES))}
      <h4>Loại công trình</h4>${chips('homeTypes', HOME_TYPES)}
      <div class="row3">${input('budgetMin', `Ngân sách nhận làm từ (triệu)${['architect', 'contractor'].includes(p.type) ? ' *' : ''}`, { type: 'number' })}${input('budgetMax', 'đến (triệu)', { type: 'number' })}${input('warranty', 'Bảo hành', { ph: '24 tháng phần gỗ' })}</div>
      ${input('strengths', 'Điểm mạnh (mỗi dòng một ý)', { area: true, rows: 3, ph: 'Có xưởng gỗ riêng\nBàn giao đúng hạn' })}</section>
    <section class="card"><h3>3 · Công trình đã làm <small>ảnh đầu mỗi công trình hiện trên thẻ · tối đa 12 công trình, ${MAX_PHOTOS} ảnh/công trình</small></h3>
      ${pf.map((x, i) => { const ims = photosOf(x); return `<div class="pf"><div class="pf-main"><div><b>${esc(x.title)}</b><small>${esc([x.homeType, x.area && x.area + ' m²', x.year, x.scope].filter(Boolean).join(' · '))}${x.budget ? ` · ${x.publishBudget ? `${esc(x.budget)} tr (công khai)` : 'ngân sách ẩn'}` : ''}</small>${x.desc ? `<p>${esc(x.desc)}</p>` : ''}</div>
        <span class="pf-act">${i ? btn('↑', 'proMove', { id: x.id, d: -1 }, 'tiny ghost') : ''}${i < pf.length - 1 ? btn('↓', 'proMove', { id: x.id, d: 1 }, 'tiny ghost') : ''}${btn('✕', 'proRemove', { field: 'portfolio', id: x.id }, 'tiny ghost')}</span></div>
        <form class="mini" data-form="proWorkVr"><input type="hidden" name="id" value="${esc(x.id)}"><label>Link VR <input type="url" name="vr_url" maxlength="4096" placeholder="https://…" value="${esc(x.vr_url || '')}"></label><button class="ghost small">Lưu link VR</button></form>
        <div class="pf-photos">${ims.map((u, k) => `<span class="pf-ph${k ? '' : ' cover'}">${editorPhoto(u, x.title)}${k ? `<button type="button" class="pf-star" data-a="proPhotoCover" data-args="${attr({ id: x.id, i: k })}" title="Đặt làm ảnh đại diện" aria-label="Đặt làm ảnh đại diện">★</button>` : '<i>Ảnh bìa</i>'}<button type="button" class="pf-del" data-a="proPhotoDel" data-args="${attr({ id: x.id, i: k })}" aria-label="Xóa ảnh">✕</button></span>`).join('')}
          ${ims.length < MAX_PHOTOS ? `<label class="pf-ph add" data-pick><input type="file" hidden multiple accept="image/*" data-a="proPhotos" data-args="${attr({ id: x.id })}"><button type="button" class="ghost" data-ui="pick">+ Ảnh</button></label>` : ''}</div></div>`; }).join('')}
      ${pf.length < 12 ? `<form data-form="proPortfolio" class="mini pf-add"><label class="pf-photo"><span>Ảnh công trình <small>chọn nhiều ảnh cùng lúc, tối đa ${MAX_PHOTOS}</small></span><input type="file" name="photos" accept="image/*" multiple></label><label>Link VR <input type="url" name="vr_url" maxlength="4096" placeholder="https://…"></label>
        <input name="title" placeholder="Tên công trình — VD: Căn hộ 3PN Vinhomes Ocean Park" required maxlength="140">
        <div class="row3"><select name="homeType">${HOME_TYPES.map((x) => `<option>${x}</option>`).join('')}</select><input name="area" type="number" min="0" placeholder="Diện tích m²"><input name="year" type="number" min="1990" max="2030" placeholder="Năm"></div>
        <input name="scope" placeholder="Phạm vi: thiết kế + thi công nội thất">
        <textarea name="desc" placeholder="Mô tả ngắn (không bắt buộc)" rows="2" maxlength="400"></textarea>
        <div class="row"><input name="budget" type="number" min="0" placeholder="Khoảng đầu tư (triệu)"><label class="check"><input type="checkbox" name="publishBudget"> Cho khách thấy ngân sách</label></div>
        <button class="primary small">+ Thêm công trình</button></form>` : ''}</section>
    <section class="card"><h3>Ảnh bìa <small>hiện ở trang chi tiết</small></h3>${picker('cover', p.cover ? 'Đổi ảnh bìa' : 'Tải ảnh bìa', p.cover ? pic(p.cover, 'cover', 'cover-thumb') : '<span class="cover-thumb ph"></span>')}</section>
    ${p.type === 'supplier' || p.type === 'brand' || (p.catalog || []).length ? `<section class="card"><h3>Catalog sản phẩm / vật liệu</h3>${(p.catalog || []).map((c) => `<div class="vrow"><code>${esc(c.sku)}</code> ${esc(c.name)} <small>${esc(c.unit)} · ${esc(c.priceNote || 'giá liên hệ')}</small>${btn('✕', 'proRemove', { field: 'catalog', id: c.id }, 'tiny ghost')}</div>`).join('')}
      <form data-form="proCatalog" class="row"><input name="sku" placeholder="Mã SKU" required><input name="name" placeholder="Tên sản phẩm" required><input name="unit" placeholder="Đơn vị"><input name="priceNote" placeholder="Giá / ngày hiệu lực"><button>+ Thêm</button></form></section>` : ''}
    <section class="card" id="pf-verify"><h3>4 · Xác minh với Flexfit <small>chỉ Flexfit xem · khách thấy hồ sơ sau khi Flexfit xác minh</small></h3>
      ${docSlots()}
      <div class="row3">${input('taxCode', 'Mã số thuế', { internal: true, max: 20 })}</div>${input('internalNote', 'Ghi chú cho Flexfit', { internal: true, area: true, rows: 2 })}</section>
    ${termsCard()}
  </div>
  ${previewAside(p, st)}</div>`;
}
function previewAside(p, st) {
  const ck = checklist(p), done = ck.filter((x) => x[1]).length;
  const action = st.k === 'draft' || st.k === 'off' || st.k === 'rejected' ? 'Gửi Flexfit duyệt' : 'Cập nhật hồ sơ';
  return `<aside class="pf-preview">${p.type === 'supplier' ? '' : `<h4>Khách thấy thế này</h4><div class="pf-card" inert>${expertCard(asExpert(p))}</div>
    <details class="pf-more"><summary>Xem trang chi tiết</summary><div class="pf-detail" inert>${expertDetail(asExpert(p))}</div></details>`}
    <div class="pf-check"><b>Hồ sơ ${done}/${ck.length}</b>${ck.map(([l, ok, req]) => `<span class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${l}${req && !ok ? ' <b class="req">*</b>' : ''}</span>`).join('')}
      <small class="fine">Tự lưu nháp khi bạn sửa. Bấm “${action}” để ${st.k === 'live' ? 'khách thấy bản mới' : 'Flexfit xác minh'}.</small></div></aside>`;
}

// ---------- Trang công khai (khách xem) ----------
export function renderPublic(id) {
  const preview = location.hash.includes('preview');
  const p = id === 'pro-me' ? (preview ? { ...P(), id: 'pro-me', self: true } : S.db.pro.published && { ...S.db.pro.published, id: 'pro-me', self: true }) : allPartners().find((x) => x.id === id);
  if (!p) return `<div class="page"><a class="back" href="#/">← Trang chính</a><h1>Hồ sơ chưa công khai</h1></div>`;
  const strengths = String(p.strengths || '').split('\n').filter(Boolean);
  return `<div class="page public">${preview ? `<div class="notice">Bản xem trước — khách chỉ thấy phần công khai sau khi bạn xuất bản. <a href="#/pro/profile">← Quay lại chỉnh sửa</a></div>` : '<a class="back" href="#/">← Trang chính</a>'}
    <div class="cover">${p.cover ? pic(p.cover, '', 'cover-img') : ''}</div>
    <div class="pub-head">${p.logo ? pic(p.logo, '', 'plogo big') : `<span class="plogo big ph">${esc((p.name || '?')[0])}</span>`}
      <div><h1>${esc(p.name || 'Chưa đặt tên')}</h1><p>${PARTNER_TYPES[p.type] || ''} · ${esc((p.areas || []).join(', '))}</p></div>
      <button class="primary" data-ui="consult" data-id="${esc(p.id)}" ${preview ? 'disabled' : ''}>Yêu cầu tư vấn / báo giá</button></div>
    <div class="grid2"><div class="card"><h3>Giới thiệu</h3><p>${esc(p.intro || '')}</p>${strengths.length ? `<h4>Điểm mạnh</h4><ul>${strengths.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</div>
      <div class="card"><h4>Dịch vụ</h4><div class="chips">${(p.cats || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        ${(p.styles || []).length ? `<h4>Phong cách</h4><div class="chips">${p.styles.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : ''}
        ${p.budgetMin || p.budgetMax || p.budget ? `<h4>Ngân sách nhận làm</h4><p>${esc(p.budgetMin ?? p.budget?.[0] ?? '')}–${esc(p.budgetMax ?? p.budget?.[1] ?? '')} triệu</p>` : ''}</div></div>
    ${(p.portfolio || []).length ? `<h3>Dự án</h3><div class="pgrid small">${p.portfolio.map((x) => `<figure>${photosOf(x)[0] ? pic(photosOf(x)[0], x.title) : ''}<figcaption><b>${esc(x.title)}</b><small>${esc([x.homeType, x.area && x.area + ' m²', x.scope].filter(Boolean).join(' · '))}${x.publishBudget && x.budget ? ` · ~${esc(x.budget)} triệu` : ''}</small></figcaption></figure>`).join('')}</div>` : ''}
    ${(p.catalog || []).length ? `<h3>Catalog</h3><table class="tbl">${p.catalog.map((c) => `<tr><td><code>${esc(c.sku)}</code></td><td>${esc(c.name)}</td><td>${esc(c.unit)}</td><td>${esc(c.priceNote || 'Liên hệ')}</td></tr>`).join('')}</table>` : ''}
  </div>`;
}
export { vnd };
