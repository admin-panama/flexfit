// Luồng 1 — Bác sĩ không gian.
import * as S from '../store.js';
import { A, spaceResult, hasPlan } from '../actions.js';
import { PLANS } from '../plans-index.js';
import { typeOf, bedsOf, planArea, planLabel } from '../plan-lib.js';
export { typeOf, bedsOf, planArea, planLabel };
import { NEED_TAGS, NEED_PHOTOS, STORAGE_ITEMS, PURPOSES, RENT_TYPES, px } from '../data.js';
import { appliedArea, schematic, guessBedrooms, round, readPlanName } from '../engines.js';
import { esc, btn, attr, tag, img, fileImg, when, autoSaved } from '../ui.js';
import { factInput, srcBadge, areaConflict } from './home.js';
import { fbBar } from '../feedback.js';
import { nextStep } from '../cta.js';
import { shareBtn } from '../share.js';


export function render(h) {
  S.settleSpace(h);
  const st = h.flows.space;
  // 3 bước: có bản vẽ thì AI tự đọc số phòng/WC/diện tích, khách không phải kê khai trước.
  const steps = [['source', 'Mặt bằng'], ['needs', 'Nhu cầu'], ['result', 'Gợi ý']];
  const cur = st.step === 'analyzing' ? 'result' : st.step === 'confirm' ? 'needs' : st.step;
  const idx = steps.findIndex(([k]) => k === cur);
  const nav = `<ol class="stepper">${steps.map(([k, l], i) => `<li class="${i < idx ? 'done' : i === idx ? 'on' : ''}"><button class="link" data-a="spaceStep" data-args="${attr({ step: k })}" ${i <= idx || (k === 'result' && st.analyzedAt) ? '' : 'disabled'}>${l}</button></li>`).join('')}</ol>`;
  const body = { source, confirm: needs, needs, analyzing, result }[st.step] || source;
  return nav + body(h);
}

// Nút tải mặt bằng dùng chung (bước Mặt bằng, banner gợi ý chung, bước Ảnh 3D).
export const planPick = (cls = 'primary', label = 'Tải mặt bằng') => `<input type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" data-a="spaceUpload"><button class="${cls}" data-ui="pick">${label}</button>`;
function source(h) {
  const back = S.ui.planFor === 'render' ? `<div class="space-banner plan-for"><b>Chọn mặt bằng để tạo ảnh 3D</b>${btn('← Quay lại ảnh 3D', 'openFlow', { flow: 'render' }, 'small ghost')}</div>` : '';
  return `${back}<div class="opt-card up-card" data-pick><div><b>Tải mặt bằng nhà bạn</b><p>Ảnh chụp hoặc file bản vẽ. Ảnh hoặc PDF, tối đa 15 MB.</p></div>
      ${planPick()}</div>
  ${library()}`;
}

// ---------- Thư viện mặt bằng có bộ lọc ----------
const fold = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'vi'));
const BEDS = [[0, 'Studio'], [1, '1 PN'], [2, '2 PN'], [3, '3 PN'], [4, '4+ PN']];
const AREAS = [['0-50', '< 50 m²'], ['50-70', '50–70 m²'], ['70-90', '70–90 m²'], ['90-120', '90–120 m²'], ['120-9999', '> 120 m²']];
const has = (v) => v !== undefined && v !== null && v !== '';
// Loại nhà và năm bàn giao: thư viện có cả căn hộ lẫn nhà phố/biệt thự/shophouse thấp tầng.
const HANDOVER = [[2025, '2025'], [2026, '2026'], [2027, '2027'], [2028, '2028+']];
// Tìm kiểu người dùng gõ: không dấu, nhiều từ không theo thứ tự ("springbay 2 ngu", "2pn ocean park").
// Mỗi từ phải khớp; cụm số phòng ngủ ("2 ngu", "2pn", "2 phong ngu", "studio") được hiểu thành bộ lọc số PN.
function parseQuery(raw) {
  let q = ' ' + fold(raw).replace(/[^a-z0-9.]+/g, ' ') + ' ';
  let beds = null;
  const m = q.match(/ (\d) ?(?:pn|br|bed|ngu|phong ngu|phong) /);
  if (m) { beds = Number(m[1]); q = q.replace(m[0], ' '); }
  else if (/ studio /.test(q)) { beds = 0; q = q.replace(' studio ', ' '); }
  const tokens = q.split(' ').filter((t) => t && !['can', 'ho', 'chung', 'cu', 'du', 'an', 'mat', 'bang', 'nha', 'toi'].includes(t));
  return { tokens, beds };
}
export function filterPlans(f = {}, list = PLANS) {
  const { tokens, beds: qBeds } = parseQuery(f.q);
  return list.filter((p) => {
    if (f.dev && p.developer !== f.dev) return false;
    if (f.city && p.city !== f.city) return false;
    if (f.project && p.project !== f.project) return false;
    if (f.type && typeOf(p) !== f.type) return false;
    if (has(f.ho) && (Number(f.ho) >= 2028 ? !(p.handover >= 2028) : p.handover !== Number(f.ho))) return false;
    if (has(f.beds)) { const b = bedsOf(p); if (b == null || (Number(f.beds) >= 4 ? b < 4 : b !== Number(f.beds))) return false; }
    if (f.area) { const [lo, hi] = f.area.split('-').map(Number), a = planArea(p)?.value; if (!a || a < lo || a >= hi) return false; }
    if (qBeds != null) { const b = bedsOf(p); if (b == null || (qBeds >= 4 ? b < 4 : b !== qBeds)) return false; }
    if (tokens.length) { const hay = fold([p.project, p.name, planLabel(p), p.developer, p.city, p.district, typeOf(p), p.floor, ...(p.towers || [])].join(' ')).replace(/[^a-z0-9.]+/g, ' '); if (!tokens.every((t) => hay.includes(t))) return false; }
    return true;
  });
}
export function library() {
  const f = S.ui.plib || {};
  // Bộ lọc dạng nút tròn xổ xuống, giống bộ lọc Sản phẩm (dùng chung class .pr-dd; đóng khi bấm ra ngoài/Esc ở directory.js).
  const dd = (k, all, items, search = false) => {
    const cur = items.find(([v]) => String(f[k] ?? '') === String(v) && has(f[k]));
    return `<details class="pr-dd ${cur ? 'on' : ''}"><summary>${esc(cur ? cur[1] : all)}<span class="pr-caret" aria-hidden="true"></span></summary>
      <div class="pr-menu" aria-label="${esc(all)}">${search ? `<input type="search" class="pr-menu-q" placeholder="Tìm ${esc(all.toLowerCase())}" aria-label="Tìm ${esc(all.toLowerCase())}">` : ''}
        <div class="pr-opts"><button class="pr-opt ${cur ? '' : 'on'}" data-a="planFilter" data-args="${attr({ k, value: '' })}">Tất cả</button>
        ${items.map(([v, l]) => `<button class="pr-opt ${cur && cur[0] === v ? 'on' : ''}" data-a="planFilter" data-args="${attr({ k, value: String(v) })}" data-find="${esc(fold(l))}"><span>${esc(l)}</span></button>`).join('')}</div>
      </div></details>`;
  };
  const same = (a) => a.map((x) => [x, x]);
  const inDev = PLANS.filter((p) => (!f.dev || p.developer === f.dev) && (!f.type || typeOf(p) === f.type));
  const cities = uniq(inDev.map((p) => p.city));
  const projects = uniq(inDev.filter((p) => !f.city || p.city === f.city).map((p) => p.project));
  const list = filterPlans(f);
  const limit = S.ui.plibLimit || 12;
  const active = ['dev', 'type', 'city', 'project', 'beds', 'area', 'q'].some((k) => has(f[k]));
  return `<section class="plib"><div class="row between"><h3>Chọn mặt bằng có sẵn</h3><small class="fine">${PLANS.length} mặt bằng · ${uniq(PLANS.map((p) => p.project)).length} dự án</small></div>
    <input class="plib-q" id="plib-q" type="search" value="${esc(f.q || '')}" placeholder="Gõ tên dự án, vd: springbay 2 ngủ" aria-label="Tìm mặt bằng" data-a="planFilter" data-live data-args="${attr({ k: 'q' })}">
    <div class="pr-filters plib-f">
      ${dd('project', 'Dự án', same(projects), true)}
      ${dd('beds', 'Phòng ngủ', BEDS)}
      ${dd('area', 'Diện tích', AREAS)}
      ${dd('type', 'Loại nhà', same(uniq(PLANS.map(typeOf))))}
      ${dd('dev', 'Chủ đầu tư', same(uniq(PLANS.map((p) => p.developer))))}
      ${cities.length > 1 ? dd('city', 'Tỉnh/thành', same(cities)) : ''}
    </div>
    <div class="su-meta pr-count"><span>${list.length ? `Hiển thị ${Math.min(limit, list.length)} / ${list.length} mặt bằng` : 'Không có mặt bằng phù hợp'}</span>${active ? btn('Xóa lọc', 'planFilter', { k: 'reset' }, 'ghost small') : ''}</div>
    <div class="plans">${list.slice(0, limit).map(planCard).join('') || '<p class="fine">Chưa có mặt bằng phù hợp. Bỏ bớt bộ lọc hoặc tải mặt bằng của bạn lên.</p>'}</div>
    ${list.length > limit ? `<div class="plib-more">${btn('Xem thêm mặt bằng', 'planShowMore', {}, 'ghost')}</div>` : ''}
  </section>`;
}
function planSpec(p) {
  const b = bedsOf(p), t = typeOf(p), a = planArea(p);
  return [t !== 'Căn hộ' ? t : null, b != null ? (b === 0 ? 'Studio' : `${b} PN`) : null, a ? `${a.est ? '~' : ''}${a.value} m²` : null, p.floor || null].filter(Boolean).join(' · ');
}
function planCard(p) {
  const spec = planSpec(p), label = planLabel(p);
  return `<button class="plan" data-a="spaceLibrary" data-args="${attr({ id: p.id })}">${img(p.file, `${p.project} ${label}`)}<b>${esc(spec || 'Mặt bằng mẫu')}</b><small>${esc(p.project)}</small></button>`;
}

function planImage(src, cls = 'planimg') {
  if (!src) return '';
  if (src.type === 'library') return img(src.file, src.name, cls);
  if (src.type === 'upload') return src.isPdf ? `<div class="pdfbox">PDF: ${esc(src.name)}<small>Không xem trước được PDF</small></div>` : fileImg(src.docId, src.name, cls);
  return '';
}

export function viewPlan(src, cls) {
  const image = planImage(src, cls);
  if (!image || src.isPdf) return image;
  return `<button type="button" class="${cls === 'pinned' ? 'plan-view-pinned' : 'planzoom'} zoomable" aria-label="Xem mặt bằng gốc toàn màn hình">${image}${cls === 'pinned' ? '' : '<span>Xem toàn màn hình</span>'}</button>`;
}

function needs(h) {
  const ns = h.facts.needs?.value || [];
  const src = h.flows.space.source, hasPlan = src && src.type !== 'manual';
  const rent = h.facts.purpose?.value === 'Cho thuê';
  const seg = (key, opts, cur) => `<div class="seg" role="group">${opts.map((o) => `<button class="${cur === o ? 'on' : ''}" aria-pressed="${cur === o}" data-a="setChoice" data-args="${attr({ key, value: o })}">${esc(o)}</button>`).join('')}</div>`;
  const tile = (n) => `<button class="needtile ${ns.includes(n) ? 'on' : ''}" data-a="toggleNeed" data-args="${attr({ tag: n })}" aria-pressed="${ns.includes(n)}">${NEED_PHOTOS[n] ? img(px(NEED_PHOTOS[n], 400), '') : '<i class="needph" aria-hidden="true"></i>'}<span>${esc(n)}</span></button>`;
  return `${areaConflict()}
    ${hasPlan ? `<div class="card plan-thumb">${viewPlan(src)}<div class="row between"><small class="fine">${esc(src.name)}</small>${btn('Đổi', 'spaceStep', { step: 'source' }, 'tiny ghost')}</div></div>` : ''}
    <div class="card"><h3>Bạn làm nội thất để làm gì?</h3>
      ${seg('purpose', PURPOSES, h.facts.purpose?.value)}
      ${rent ? `<label>Cho thuê kiểu nào? ${seg('rentType', RENT_TYPES, h.facts.rentType?.value)}</label>` : ''}</div>
    ${rent ? '' : `<div class="card"><h3>Gia đình bạn</h3>
      <div class="row"><label>Người lớn ${factInput('adults')}</label><label>Trẻ em ${factInput('children')}</label></div>
      </div>`}
    ${!appliedArea(h.facts).value && !(src?.type === 'upload') ? `<div class="card"><h3>Nhà rộng khoảng bao nhiêu?</h3>${areaChips()}</div>` : ''}
  <div class="card"><h3>Bạn cần gì?</h3><p class="fine">Chọn bao nhiêu cũng được.</p>
    <div class="needtiles">${NEED_TAGS.map(tile).join('')}</div>
    ${ns.includes('Muốn thêm lưu trữ') ? `<div class="qgroup"><b>Cần cất nhiều…</b><div class="chips">${STORAGE_ITEMS.map((o) => { const on = (h.facts.storageItems?.value || []).includes(o.v); return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-a="toggleStorage" data-args="${attr({ v: o.v })}">${esc(o.label)}</button>`; }).join('')}</div></div>` : ''}
    <label>Kể thêm (không bắt buộc)<textarea id="space-note" rows="2" maxlength="1500" data-a="spaceNote" placeholder="vd: 2 vợ chồng làm việc ở nhà, bé 3 tuổi, bà nội ở cùng…">${esc(h.flows.space.note || '')}</textarea></label>
    <div class="row">${btn('Xem gợi ý →', 'spaceAnalyze', {}, 'primary')}${btn('Lưu nhu cầu', 'saveNeeds', {}, 'ghost')}</div></div>`;
}
// Chọn nhanh diện tích bằng nút (không bắt gõ số); chọn xong là có gợi ý ngay.
const AREA_PICK = [45, 60, 75, 90, 110, 140];
export function areaChips() {
  return `<div class="chips area-pick">${AREA_PICK.map((v, i) => `<button class="chip" data-a="spaceAreaPick" data-args="${attr({ value: v })}">${i === 0 ? 'Dưới 50' : i === AREA_PICK.length - 1 ? 'Trên 120' : `Khoảng ${v}`} m²</button>`).join('')}</div>
    <p class="fine">Hoặc gõ đúng số: ${factInput('areaApartment')}</p>`;
}
function analyzing() { return `<div class="card center"><span class="spin big"></span><p>Đang xem mặt bằng nhà bạn…</p><small class="fine">Khoảng 30 giây.</small></div>`; }

function result(h) {
  const st = h.flows.space;
  const r = spaceResult(h);
  const area = appliedArea(h.facts).value;
  if (!area && !r.hasImage) return `<div class="card"><h3>Nhà bạn rộng khoảng bao nhiêu?</h3>${areaChips()}</div>`;
  const opt = r.options.find((o) => o.id === st.option) || r.options[0];
  const versions = h.results.space;
  const badge = r.ai ? `<span class="tag ok">Phân tích bởi AI</span>` : `<span class="tag warn">Gợi ý cơ bản</span>`;
  return `${areaConflict()}
  ${r.ai ? '' : hasPlan(h) ? `<div class="space-banner">Đây là gợi ý chung, chưa đọc bản vẽ của bạn. ${btn('Thử lại', 'spaceAnalyze', {}, 'small')}</div>`
    : `<div class="space-banner" data-pick>Gợi ý chung — chưa có mặt bằng. ${planPick('small')}</div>`}
  <div class="split wide">
    <div class="card">
      <div class="row between"><h3>${r.hasImage ? 'Mặt bằng của bạn' : `Phương án ${opt.id} · ${esc(opt.name)}`}</h3><span>${badge}</span></div>
      ${readBox(h, r)}
      ${planView(h, r, opt)}
    </div>
    <div>
      ${r.summary ? `<div class="card"><h3>Tóm lại</h3><p>${esc(r.summary)}</p></div>` : ''}
      <div class="card"><h3>Điểm cần chú ý</h3><ol class="issues">${r.issues.map((i, n) => `<li class="p${i.pri} ${i.nodata ? 'nodata' : ''}"><span class="num">${n + 1}</span><div><b>${esc(i.title)}</b>${r.ai && i.room ? `<small>${esc(i.room)}</small>` : ''}<p>${esc(i.detail)}</p></div></li>`).join('')}</ol></div>
    </div></div>
  <div class="seg opt-tabs" role="tablist" aria-label="Chọn phương án bố trí">${r.options.map((o) => `<button type="button" role="tab" class="${o.id === opt.id ? 'on' : ''}" aria-selected="${o.id === opt.id}" data-a="spaceOption" data-args="${attr({ id: o.id })}">PA ${esc(o.id)}${o.recommended ? ' ★' : ''}</button>`).join('')}</div>
  <div class="opts3 has-tabs">${r.options.map((o) => `<div class="card optc ${o.id === opt.id ? 'on' : ''}"><div class="row between"><b>${o.id} · ${esc(o.name)}</b>${o.recommended ? '<span class="tag ok">Nên chọn</span>' : ''}</div>
      ${o.idea ? `<p>${esc(o.idea)}</p>` : ''}
      ${o.changes.length ? `<ol class="changes">${o.changes.map((c) => `<li><b>${esc(c.room)}:</b> ${esc(c.change)}</li>`).join('')}</ol>` : ''}
      <ul class="pros">${o.pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><ul class="cons">${o.cons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${o.id === opt.id ? `<span class="fine">Đang xem</span>` : btn('Xem', 'spaceOption', { id: o.id }, 'small')}</div>`).join('')}</div>
  <div class="row between">${fbBar('space', opt.id, { q: 'Hợp nhà bạn?', label: `Phương án ${opt.id} · ${opt.name}` })}${shareBtn('space', { title: `Mặt bằng nhà tôi · Phương án ${opt.id} ${opt.name}`, sub: opt.idea || r.summary || '' })}</div>
  ${fork(h, opt)}
  ${nextStep(st.mode === 'renovate' ? 'spaceRenovate' : 'space', h)}
  ${versions.length > 1 ? `<details class="card versions"><summary><b>Bản đã lưu (${versions.length})</b></summary>${versions.slice().reverse().map((v) => `<div class="vrow"><b>v${v.n}</b> ${esc(v.label)} <small>${when(v.at)}</small>${v.data.option !== st.option ? btn('Dùng lại', 'revert', { kind: 'space', id: v.id }, 'tiny') : ''}</div>`).join('')}</details>` : ''}`;
}

// Giữ nguyên mặt bằng → được xem 3D; cải tạo → chỉ dẫn sang KTS/nhà thầu, AI không vẽ mặt bằng cải tạo.
function fork(h, opt) {
  const m = h.flows.space.mode;
  const c = (mode, title, sub) => `<button class="fork ${m === mode ? 'on' : ''}" data-a="spaceMode" data-args="${attr({ mode })}" aria-pressed="${m === mode}"><b>${title}</b><small>${sub}</small></button>`;
  return `<section class="card space-fork"><h3>Bạn định làm gì với mặt bằng này?</h3>
    <div class="grid2">${c('keep', 'Giữ nguyên mặt bằng', `Chỉ kê lại nội thất theo phương án ${esc(opt.id)}`)}${c('renovate', 'Cải tạo mặt bằng', 'Đập, dời tường · đổi chỗ WC, bếp')}</div>
    ${m === 'renovate' ? `<div class="why-pro"><b>Cải tạo cần khảo sát thực tế, không nên chỉ dựa vào AI</b><ul>
      <li>Tường có thể chịu lực — đục sai ảnh hưởng cả tòa nhà.</li>
      <li>Dời WC, bếp phải làm lại ống thoát, độ dốc, chống thấm, điện nước.</li>
      <li>Căn hộ cần ban quản lý duyệt; có thể mất bảo hành chủ đầu tư.</li>
      <li>Làm sai có thể ảnh hưởng lối thoát hiểm, PCCC.</li></ul>
      <p>Đội ngũ Flexfit sẽ khảo sát tại nhà và vẽ mặt bằng mới cho bạn.</p></div>` : ''}
  </section>`;
}

// Số AI đọc từ bản vẽ (đã ghi vào hồ sơ): khách bấm "Đúng rồi" hoặc sửa tại chỗ, không phải kê khai trước.
function readBox(h, r) {
  const p = r.read; if (!p) return '';
  if (!p.readable) return `<p class="fine">Chưa đọc được bản vẽ — gợi ý dựa trên thông tin bạn nhập.</p>`;
  const f = h.facts, v = (k) => f[k]?.value, a = appliedArea(f).value;
  const bits = [v('bedrooms') != null && `${v('bedrooms')} phòng ngủ`, v('bathrooms') != null && `${v('bathrooms')} WC`, a && `~${a} m²`].filter(Boolean);
  if (!bits.length) return '';
  const ok = ['bedrooms', 'bathrooms', 'areaFromPlan'].every((k) => !f[k] || f[k].source === 'user' || f[k].confirmed);
  return `<div class="readok"><span>${ok ? '✓ ' : 'Đọc từ bản vẽ: '}${esc(bits.join(' · '))}</span>${ok ? '' : btn('Đúng rồi', 'spaceReadOk', {}, 'tiny primary')}
    <details><summary>Sửa</summary><div class="row"><label>Phòng ngủ ${factInput('bedrooms')}</label><label>WC ${factInput('bathrooms')}</label><label>m² ${factInput('areaApartment')}</label></div></details></div>`;
}

// Mặt bằng thật + chấm số điểm cần chú ý và thay đổi của phương án đang xem; không có ảnh thì dùng sơ đồ ước tính.
function planView(h, r, opt) {
  const st = h.flows.space;
  if (r.hasImage && st.source) {
    const at = (o) => `left:${o.x * 100}%;top:${o.y * 100}%`;
    const pins = r.issues.map((i, n) => i.x != null && i.y != null ? `<button type="button" class="pin p${i.pri}" style="${at(i)}" data-pin-issue="${n}" title="${esc(i.title)}" aria-label="Điểm ${n + 1}: ${esc(i.title)}">${n + 1}</button>` : '').join('')
      + opt.changes.map((c, n) => c.x != null && c.y != null ? `<button type="button" class="pin chg" style="${at(c)}" data-pin-note="${esc(c.room + ': ' + c.change)}" title="${esc(c.room + ': ' + c.change)}" aria-label="Thay đổi ${opt.id}${n + 1}: ${esc(c.room + ': ' + c.change)}">${opt.id}${n + 1}</button>` : '').join('');
    return `<div class="planpins">${viewPlan(st.source, 'pinned')}${pins}</div>
      <p class="fine">Số tròn: điểm cần chú ý · Ô vuông: thay đổi của phương án ${opt.id}.</p>`;
  }
  const area = appliedArea(h.facts).value;
  const beds = r.read?.bedrooms || h.facts.bedrooms?.value || guessBedrooms(area);
  const sch = schematic(area, beds, r.read?.bathrooms || h.facts.bathrooms?.value || (beds >= 2 ? 2 : 1));
  return `${planSvg(sch, opt, r.ai ? [] : r.issues)}
    <p class="fine">${tag('schematic')} Sơ đồ minh họa ${area} m².</p>
    ${st.source && st.source.type !== 'manual' ? `<details><summary>Mặt bằng gốc</summary>${viewPlan(st.source)}</details>` : ''}`;
}

// ---------- Vẽ mặt bằng 2D ----------
function planSvg(sch, opt, issues = [], mini = false) {
  const s = 100, W = sch.W * s, D = sch.D * s;
  const R = Object.fromEntries(sch.rooms.map((r) => [r.id, r]));
  const fill = { bed: '#f5efe4', bath: '#e7eef0', kitchen: '#efe9df', living: '#f8f5ef', balcony: '#eef0e6' };
  let g = sch.rooms.map((r) => `<rect x="${r.x * s}" y="${r.y * s}" width="${r.w * s}" height="${r.h * s}" fill="${fill[r.kind]}" stroke="#2c3b45" stroke-width="${mini ? 10 : 7}"/>`).join('');
  if (opt.focus === 'open') { const k = R.kitchen; g += `<line x1="${(k.x + k.w) * s}" y1="${k.y * s + 4}" x2="${(k.x + k.w) * s}" y2="${(k.y + k.h) * s - 4}" stroke="${fill.living}" stroke-width="10"/>`; }
  g += furniture(sch, opt, s);
  // Nhãn vẽ sau đồ đạc để không bị che.
  if (!mini) g += sch.rooms.map((r) => `<text x="${(r.x + r.w / 2) * s}" y="${(r.y + r.h / 2) * s}" class="rl">${esc(r.name)}</text><text x="${(r.x + r.w / 2) * s}" y="${(r.y + r.h / 2 + 0.32) * s}" class="ra">~${round(r.area)} m²</text>`).join('');
  const ent = sch.entrance;
  g += `<path d="M${ent.x * s} ${D + 60}l40 -50l40 50" fill="none" stroke="#c5a579" stroke-width="10"/>${mini ? '' : `<text x="${ent.x * s + 40}" y="${D + 105}" class="ra">Cửa vào</text>`}`;
  if (!mini) issues.forEach((i, n) => {
    const r = R[i.room] || R.living; if (!r) return;
    const cx = (r.x + r.w * (0.78 - (n % 3) * 0.12)) * s, cy = (r.y + r.h * (0.3 + (n % 2) * 0.35)) * s;
    g += `<g class="mark p${i.pri}"><circle cx="${cx}" cy="${cy}" r="34"/><text x="${cx}" y="${cy + 12}">${n + 1}</text></g>`;
  });
  return `<svg class="plansvg ${mini ? 'mini' : ''}" viewBox="-40 -40 ${W + 80} ${D + 160}" role="img" aria-label="Sơ đồ phương án ${opt.id}">${g}</svg>`;
}
function furniture(sch, opt, s) {
  const f = [], R = Object.fromEntries(sch.rooms.map((r) => [r.id, r]));
  const box = (x, y, w, h, cls = 'fu', rx = 6) => f.push(`<rect class="${cls}" x="${x * s}" y="${y * s}" width="${w * s}" height="${h * s}" rx="${rx}"/>`);
  const L = R.living, K = R.kitchen;
  // phòng khách
  box(L.x + L.w / 2 - 1.1, L.y + L.h - 1.2, 2.2, 0.85);
  box(L.x + L.w / 2 - 0.5, L.y + L.h - 2.1, 1, 0.55);
  box(L.x + L.w / 2 - 0.9, L.y + 0.15, 1.8, 0.4, 'fu wood');
  // bếp
  box(K.x + 0.1, K.y + 0.1, 0.6, K.h - 0.2, 'fu wood'); box(K.x + 0.1, K.y + 0.1, K.w - 0.2, 0.6, 'fu wood');
  const dining = opt.focus === 'open' ? [L.x + 0.3, L.y + L.h / 2 - 0.45] : [K.x + K.w / 2 - 0.4, K.y + K.h / 2];
  box(dining[0], dining[1], 1.2, 0.8, 'fu table', 40);
  if (opt.focus === 'storage') { box(L.x + 0.05, L.y + 0.1, 0.4, Math.min(2.2, L.h - 0.4), 'fu store'); box(dining[0] - 0.1, dining[1] + 0.95, 1.4, 0.4, 'fu store'); }
  // phòng ngủ
  sch.rooms.filter((r) => r.kind === 'bed').forEach((r, i) => {
    const work = opt.focus === 'work' && i === 1;
    const bw = work ? 1.2 : i === 0 ? 1.8 : 1.6;
    box(r.x + r.w / 2 - bw / 2, r.y + 0.1, bw, 2);
    const wardrobe = opt.focus === 'storage' ? r.h - 0.2 : Math.min(1.8, r.h - 0.4);
    box(r.x + r.w - 0.68, r.y + 0.1, 0.6, wardrobe, 'fu store');
    if (work) box(r.x + 0.1, r.y + r.h - 0.75, 1.3, 0.6, 'fu desk');
  });
  if (opt.focus === 'work' && !R.bed2) box(L.x + L.w - 1.5, L.y + 0.8, 1.2, 0.6, 'fu desk');
  sch.rooms.filter((r) => r.kind === 'bath').forEach((r) => f.push(`<circle class="fu" cx="${(r.x + r.w / 2) * s}" cy="${(r.y + r.h * 0.65) * s}" r="${0.25 * s}"/>`));
  return f.join('');
}

// Chạm ghim trên mặt bằng (mobile không có hover title): ghim số → cuộn tới & nhấn mạnh mục tương ứng; ghim thay đổi → hiện toast.
globalThis.document?.addEventListener('click', (e) => {
  const pin = e.target.closest?.('.planpins .pin');
  if (!pin) return;
  e.preventDefault();
  e.stopPropagation();
  if (pin.dataset.pinIssue != null) {
    const idx = Number(pin.dataset.pinIssue);
    const items = document.querySelectorAll('#ws .issues > li');
    const li = items[idx];
    if (li) {
      items.forEach((x) => x.classList.remove('is-focus'));
      li.classList.add('is-focus');
      li.scrollIntoView({ behavior: 'smooth', block: 'center' });
      clearTimeout(li._ft);
      li._ft = setTimeout(() => li.classList.remove('is-focus'), 2200);
    }
    return;
  }
  if (pin.dataset.pinNote) {
    S.ui.toast = pin.dataset.pinNote;
    S.touch('ui');
  }
});

export { guessBedrooms };
