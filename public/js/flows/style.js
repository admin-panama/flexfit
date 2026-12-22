// Luồng 2 — Hiểu mình, tìm không gian phù hợp. 7 màn: cảm giác → ảnh → phong thủy → bảng màu → không thích → gu của bạn → kết quả.
// Chỉ hỏi gu thẩm mỹ; nhu cầu sinh hoạt hỏi ở bước Nhu cầu của Tư vấn mặt bằng.
import { lookbookFor, roomPhoto } from '../lookbook.js?v=20261218-rooms1';
import * as S from '../store.js';
import { A, AUTO } from '../actions.js';
import { STYLE_QUESTIONS, STYLE_STEPS as SEQ, INSPIRATION, FLEXFIT_PROJECTS, palettesFor, STYLES, STYLE_DETAIL, px } from '../data.js';
import { stylePortrait, briefText, homeLine, FENGSHUI, fengshuiFor, menhOf } from '../engines.js';
import { esc, btn, attr, img, when, download, iconBtn, autoSaved } from '../ui.js';
import { fbBar } from '../feedback.js';
import { nextStep } from '../cta.js?v=20261217-style-label';
import { shareBtn } from '../share.js';
import { homeMap, dobInputs } from './homemap.js';
import { partner } from '../partner.js';

const Q = Object.fromEntries(STYLE_QUESTIONS.map((q) => [q.id, q]));
const photo = (id) => INSPIRATION.find((x) => x.id === id);

A.styleDownload = () => {
  const h = S.home(), st = h.flows.style;
  const p = stylePortrait(st.answers, h.facts, st.overrides);
  if (!p) return {};
  download('chan-dung-khong-gian.txt', briefText(p, h.facts), 'text/plain;charset=utf-8');
  return { msg: 'Đã tải về.' };
};
// Tự lưu từ khi khách tới bước Chân dung (hoặc đã có bản lưu); nhu cầu ưu tiên được ghi vào hồ sơ nhà để các luồng khác dùng lại.
AUTO.style = (h, { manual } = {}) => {
  const st = h.flows.style;
  if (!manual && st.step < SEQ.length - 1 && !h.results.style.length) return null;
  const p = stylePortrait(st.answers, h.facts, st.overrides);
  if (!p) return null;
  return {
    data: { portrait: p, answers: structuredClone(st.answers), overrides: structuredClone(st.overrides) },
    label: `${p.primary}${p.secondary ? ' + ' + p.secondary : ''}`,
    apply: () => {
      S.setFact('needs', [...new Set([...(h.facts.needs?.value || []), ...p.priorities])], 'user', {}, h);
      S.setFact('stylePrimary', p.primary, 'ai', { confidence: 0.7 }, h);
    },
  };
};
A.styleGoto = ({ step }) => { const h = S.home(); h.flows.style.step = SEQ.indexOf(step); S.touch(); return {}; };

export function render(h) {
  const st = h.flows.style;
  const step = Math.min(st.step, SEQ.length - 1);
  const key = SEQ[step];
  prefetchNext(key);
  const pct = key === 'portrait' ? 100 : Math.round(((step + 1) / (SEQ.length - 1)) * 100);
  const head = key === 'portrait' ? '' : `<div class="progress"><i style="width:${pct}%"></i></div>`;
  let body;
  if (key === 'portrait') body = portrait(h);
  else body = question(h, Q[key]);
  return head + body + versions(h);
}

// Tải trước ảnh nhỏ của bước kế tiếp khi trình duyệt rảnh — khách bấm “Tiếp tục” là ảnh đã có sẵn.
const fetched = new Set();
const small = (f) => (/^assets\/styles3d\/[\w-]+\.jpg$/.test(f) ? f.replace(/\.jpg$/, '-sm.webp') : f);
function prefetchNext(key) {
  if (typeof window === 'undefined' || fetched.has(key)) return;
  fetched.add(key);
  const files = key === 'feeling' ? STYLE_QUESTIONS[0].options.map((p) => p.file || px(p.photo))
    : key === 'photos' ? FLEXFIT_PROJECTS.map((p) => p.file)
    : key === 'palette' ? PALETTES.map((p) => p.file || px(p.photo))
    : key === 'dislike' ? Object.values(STYLES).map((x) => x.moodboard).filter(Boolean) : [];
  if (!files.length) return;
  const go = () => files.forEach((f) => { const i = new Image(); i.decoding = 'async'; i.src = key === 'feeling' ? f : small(f); });
  (window.requestIdleCallback || ((fn) => setTimeout(fn, 600)))(go);
}

function navBar(qid, canNext = true) {
  return `<div class="actions-bar">${btn(qid === 'palette' ? 'Xem gợi ý →' : 'Tiếp tục →', 'styleNav', { dir: 1 }, canNext ? 'primary' : '')}</div>`;
}

// Câu hỏi bằng ảnh: khách chọn theo cảm giác, không phải đọc chữ.
function question(h, q) {
  const a = h.flows.style.answers[q.id];
  const on = (v) => (Array.isArray(a) ? a.includes(v) : a === v);
  let opts = '';
  if (q.kind === 'cards') {
    const options = q.options;
    opts = `<p class="img-note">Chọn một cảm giác gần với bạn nhất.</p><div class="qcards feeling-grid">${options.map((o) => `
      <div class="feeling-option">
        <button class="qcard photo ${on(o.v) ? 'on' : ''}" aria-pressed="${on(o.v)}" data-a="styleAnswer" data-args="${attr({ q: q.id, v: o.v })}">
          <img draggable="false" title="Nhấn giữ để xem ảnh lớn" src="${esc(o.file || px(o.photo))}" alt="" decoding="async">
          <span>${esc(o.label)}</span>
        </button>

      </div>`).join('')}</div>`;
  }
  if (q.kind === 'photos') {
    const n = Array.isArray(a) ? a.length : 0;
    opts = `<p class="img-note">Chọn 1–3 công trình thật của Flexfit.</p><div class="pgrid flexfit-project-grid">${FLEXFIT_PROJECTS.map((p) => `<button class="pick ${on(p.id) ? 'on' : ''}" data-a="styleAnswer" data-args="${attr({ q: 'photos', v: p.id, multi: true })}" aria-pressed="${on(p.id)}">${img(p.file, p.caption)}<span>${esc(p.caption)}</span></button>`).join('')}</div>
      ${n ? `<p class="pick-count" aria-live="polite">Đã chọn ${n}/3 công trình</p>` : ''}`;
  }
  if (q.kind === 'multi') opts = `<div class="chips">${q.options.map((o) => `<button class="chip ${on(o.v) ? 'on' : ''}" data-a="styleAnswer" data-args="${attr({ q: q.id, v: o.v, multi: true })}" aria-pressed="${on(o.v)}">${esc(o.label)}</button>`).join('')}</div>`;
  if (q.kind === 'palette') {
    const palettes = palettesFor(h.flows.style.answers.photos);
    opts = `<p class="img-note">Màu lấy từ công trình cùng phong cách bạn vừa chọn.</p>
      <div class="pals project-palettes ${palettes.length === 6 ? 'six' : ''}">${palettes.map(p => `
        <button class="pal ${on(p.v) ? 'on' : ''}" aria-pressed="${on(p.v)}" data-a="styleAnswer" data-args="${attr({ q: 'palette', v: p.v })}">
          <img src="${esc(p.file)}" alt="" width="900" height="600" decoding="async">
          <span class="sw">${p.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>
          <b>${esc(p.label)}</b>
        </button>`).join('')}</div>`;
  }
  const stepNum = SEQ.indexOf(q.id) + 1;
  const back = stepNum > 1 ? `<div class="row">${btn('Quay lại', 'styleNav', { dir: -1 }, 'small')}</div>` : '';
  return `<div class="qbox">${back}<small class="eyebrow">Bước ${stepNum} / 3</small><h2>${esc(q.q)}</h2>${opts}</div>${navBar(q.id)}`;
}

const fsOf = (h) => { const f = h.flows.style.answers.fengshui; return f && f.on ? fengshuiFor(f.element, f.year) : null; };
const elImg = (e) => img(px(FENGSHUI[e].photo), `Mệnh ${e}`);
// Kết quả mệnh: ảnh đại diện mệnh + màu hợp (bản mệnh + tương sinh) và màu nên tránh (tương khắc). Dùng chung khung thẻ trắng của app.
const fsCard = (fs, edit = false) => `<div class="fs-card">
  <figure class="fs-pic">${elImg(fs.element)}</figure>
  <div class="fs-info"><div class="fs-head"><div><small class="eyebrow">Mệnh của gia chủ</small><h3>${esc(fs.element)}</h3>${fs.canChi ? `<small class="fine">${esc(fs.canChi)} · ${fs.year}</small>` : ''}</div>${edit ? btn('Đổi', 'styleGoto', { step: 'fengshui' }, 'tiny ghost') : ''}</div>
    <div class="fs-row"><small>Hợp</small>${swatch(fs.colors)}<span class="fine">${esc(fs.goodNames)}</span></div>
    <div class="fs-row avoid"><small>Nên tránh</small>${swatch(fs.avoidColors)}<span class="fine">${esc(fs.avoidNames)}</span></div></div></div>`;

// Trạm phong thủy (tự nguyện, có “Bỏ qua”): nhập ngày tháng năm sinh (dương lịch) + giới tính → JEGA tự đổi sang âm lịch, ra mệnh và cung.
// Mỗi lúc chỉ một nút chính: chưa có ngày sinh → “Xem mệnh”; đã có → “Tiếp tục” (nút của form lùi thành nút phụ “Cập nhật”).
export const fsDone = (h) => { const f = h.flows.style.answers.fengshui; return !!(f && f.on && f.dob); };
function fengshui(h) {
  const f = h.flows.style.answers.fengshui, fs = fsOf(h), done = fsDone(h);
  // Một ảnh chung minh họa ngũ hành (không phải nút) — khách không tưởng là phải bấm chọn mệnh như các bước trước.
  const banner = done ? '' : `<figure class="fs-banner">${img('assets/fengshui/ngu-hanh.jpg', 'Ngũ hành: Kim, Thủy, Mộc, Hỏa, Thổ')}</figure>`;
  return `<div class="qbox"><h2>Ngày sinh gia chủ</h2><p class="fine">Để chọn màu và hướng hợp mệnh</p>
    ${dobInputs(f && f !== 'skip' ? f : {}, 'fs', done ? 'Cập nhật' : 'Xem mệnh', done ? 'ghost small' : 'primary')}
    ${banner}
    ${done && fs ? fsCard(fs) : ''}
  </div><div class="actions-bar">${iconBtn('Quay lại', 'styleNav', { dir: -1 }, 'back', 'ghost')}${done ? btn('Tiếp tục →', 'styleNav', { dir: 1 }, 'primary') : btn('Bỏ qua', 'styleSkip', { q: 'fengshui' }, 'ghost small')}</div>`;
}

// Vật liệu/màu của phong cách trùng nhóm màu nên tránh theo mệnh → nói rõ cách dung hòa, không để hai lời khuyên ngược nhau.
const CLASH = { Thổ: /gỗ|be\b|nâu|đất|mây|tre|cói/i, Mộc: /gỗ|xanh lá|mây|tre|cói|lá/i, Kim: /kim loại|inox|đồng|ánh kim|trắng|ghi/i, Hỏa: /đỏ|cam|hồng|gạch nung/i, Thủy: /đen|xanh dương|navy|kính|gương/i };
function clashNote(p) {
  const fs = p.fengshui, re = CLASH[fs.avoid];
  if (!re) return '';
  const hit = [...p.materials, STYLES[p.primary]?.desc || ''].filter((m) => re.test(m));
  if (!hit.length) return '';
  return `<p class="fs-clash">Phong cách ${esc(p.primary)} hay dùng ${esc(p.materials.filter((m) => re.test(m)).join(', ') || 'tông ' + fs.avoidNames)} — thuộc nhóm màu nên tránh (${esc(fs.avoidNames)}). Bạn vẫn dùng được nếu chỉ làm điểm nhấn nhỏ, phần lớn bề mặt chọn ${esc(fs.goodNames)}.</p>`;
}

// Ảnh của một phong cách mà khách chưa thấy ở câu chọn ảnh, để mỗi màn đều có hình mới.
function fresh(style, seen, n) {
  const ids = STYLES[style].photos;
  return [...ids.filter((id) => !seen.includes(id)), ...ids.filter((id) => seen.includes(id))].slice(0, n).map(photo).filter(Boolean);
}
// Dải màu theo tỉ lệ dùng (nền → chủ đạo → phụ → nhấn), không chia đều — đúng luật phối màu trong bộ nghiên cứu.
const RATIO = { 4: [60, 25, 10, 5], 5: [50, 25, 12, 8, 5], 3: [60, 30, 10] };
function swatch(colors) { const r = RATIO[colors.length]; return `<span class="sw">${colors.map((c, i) => `<i style="background:${c}${r ? `;flex:${r[i]} 1 0` : ''}"></i>`).join('')}</span>`; }
// Thẻ ảnh một phong cách: dùng chung ở màn “Gu của bạn” và màn kết quả (khách lowtech chọn bằng hình, không dùng ô chọn).
const styleCard = (x, on = false) => `<button class="altcard ${on ? 'on' : ''}" data-a="styleOverride" data-args="${attr({ field: 'primary', value: x })}" aria-pressed="${on}">${img(FLEXFIT_PROJECTS.find(p => p.caption === x)?.file || photo(STYLES[x].photos[0]).file, x)}<span>${esc(x)}</span></button>`;

// Sau ảnh và bảng màu: cho khách “gặp” phong cách của mình bằng một moodboard mới, và lối rẽ nếu chưa đúng gu.
function insight(h) {
  const st = h.flows.style;
  const p = stylePortrait(st.answers, h.facts, st.overrides);
  if (!p) return `<div class="qbox"><h2>Chọn vài ảnh bạn thích nhé</h2>${btn('← Chọn ảnh', 'styleGoto', { step: 'photos' }, 'primary')}</div>`;
  const seen = INSPIRATION.filter((x) => x.pick).map((x) => x.id);
  // Moodboard của phong cách (ô lớn) + 2 ảnh 3D khách chưa thấy.
  const mb = p.moodboard;
  const mood = [...(mb ? [{ file: mb, caption: `Moodboard ${p.primary}` }] : []), ...fresh(p.primary, seen, mb ? 2 : 3)];
  const alts = Object.keys(STYLES).filter((x) => x !== p.primary).sort((x, y) => (x === p.secondary ? -1 : y === p.secondary ? 1 : 0));
  return `<div class="reveal">
    <div class="reveal-txt"><div class="eyebrow">Gu của bạn</div><h2>${esc(p.primary)}${p.secondary ? ` <span>+ ${esc(p.secondary)}</span>` : ''}</h2><p class="lead">${esc(STYLES[p.primary].desc)}</p>
      ${swatch(p.colors)}<div class="chips">${STYLES[p.primary].materials.map((m) => `<span class="chip">${esc(m)}</span>`).join('')}</div></div>
    <div class="mood${mb ? ' has-mb' : ''}">${mood.map((r, i) => img(r.file, r.caption, mb && i === 0 ? 'mb' : '')).join('')}</div>
  </div>
  <div class="alts"><b>Chưa đúng? Chọn kiểu khác:</b><div class="altrow scroll">${alts.map((x) => styleCard(x)).join('')}</div></div>
  <div class="actions-bar">${iconBtn('Quay lại', 'styleNav', { dir: -1 }, 'back', 'ghost')}${btn('Đúng gu rồi →', 'styleConfirm', {}, 'primary')}</div>`;
}

function portrait(h) {
  const st = h.flows.style;
  const p = stylePortrait(st.answers, h.facts, st.overrides);
  if (!p) return `<div class="qbox"><h2>Chưa đủ thông tin</h2><p>Bạn chọn vài ảnh yêu thích nhé.</p>${btn('Làm lại từ đầu', 'styleRestart', {}, 'primary')}</div>`;
  const styles = FLEXFIT_PROJECTS.map(p => p.caption);
  const album = lookbookFor(p.primary, st.answers.photos);
  return `<div class="portrait">
    ${album ? `<section class="ff-lookbook" aria-label="Công trình Flexfit · ${esc(album.caption)}">
      ${album.fallback ? `<small>Công trình cùng nhóm với ảnh bạn chọn · ${esc(album.caption)}</small>` : ''}
      ${album.photos.slice(0, 3).map((src, i) => `<button type="button" class="zoomable exp-gallery"
        data-photos="${attr(album.photos)}" data-index="${i}" aria-label="Xem toàn màn hình · ${esc(album.caption)} · ảnh ${i + 1}">
        ${img(src, 'Công trình Flexfit · ' + album.caption)}</button>`).join('')}
    </section>` : ''}
    <div class="card hero-p"><div class="eyebrow">Phong cách của bạn</div>
      <h2>${esc(p.primary)}${p.secondary ? ` <span>+ ${esc(p.secondary)}</span>` : ''}</h2>
      <p class="lead">${esc(STYLES[p.primary].desc)}</p>
      <div class="hero-meta"><div><small>Màu chủ đạo</small>${swatch(p.colors)}</div>
        <div><small>Vật liệu</small><div class="chips">${p.materials.map((m) => `<span class="chip">${esc(m)}</span>`).join('')}</div></div></div>
      ${p.fengshui ? fsCard(p.fengshui) + clashNote(p) : ''}
      <details class="restyle"><summary>Đổi phong cách</summary>
        <div class="altrow all">${styles.map((x) => styleCard(x, x === p.primary)).join('')}</div>
        <div class="qgroup"><b>Pha thêm</b><div class="chips">${[...styles.filter((s) => s !== p.primary), ''].map((s) => `<button class="chip ${(p.secondary || '') === s ? 'on' : ''}" data-a="styleOverride" data-args="${attr({ field: 'secondary', value: s })}">${s ? esc(s) : 'Không'}</button>`).join('')}</div></div>
      </details>
</div>
    ${birthDetails(st.answers.fengshui)}
    ${p.destiny ? homeMap(p.destiny, p.fengshui) : ''}
    <div class="card"><h4>Gợi ý từng phòng</h4><ul class="rooms">${p.rooms.map((r) => { 
      const file = roomPhoto(album, r.room) || (r.photo && photo(r.photo)?.file);
      const pic = file ? img(file, r.room + ' · ' + p.primary, 'room-pic zoomable') : `<span class="room-pic room-sw" aria-hidden="true">${p.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`; return `<li class="has-pic">${pic}<span><b>${esc(r.room)}</b> ${esc(r.tip)}</span></li>`; }).join('')}</ul></div>
    ${briefCard(p, h)}
  </div>
  <div class="row between">${fbBar('style', 'portrait', { q: 'Đúng gu?', label: p.primary })}${shareBtn('style', { title: `Gu nhà tôi: ${p.primary}${p.secondary ? ' + ' + p.secondary : ''}`, sub: STYLES[p.primary].desc })}</div>
  ${nextStep('style', h)}`;
}

function birthDetails(f) {
  const hasDob = !!f?.dob;
  return `<details class="card style-birth-details" id="style-birth-details"><summary>${hasDob ? 'Ngày sinh và mệnh gia chủ' : 'Thêm ngày sinh để xem mệnh (không bắt buộc)'}</summary>
    <p class="fine">Bạn có thể bỏ qua. Ngày sinh chỉ dùng để bổ sung gợi ý màu và hướng trong kết quả.</p>${dobInputs(f || {}, 'style-result-dob', hasDob ? 'Cập nhật kết quả' : 'Xem gợi ý bổ sung')}</details>`;
}

// Bản tóm tắt cho khách xem: mỗi mục một dòng có nhãn, màu là ô màu (không phải mã hex), chỉ hiện mục đã có.
function briefCard(p, h) {
  const f = (k) => h.facts[k]?.value, home = homeLine(h.facts);
  const sendNote = partner?.slug === 'flexfit' ? 'Gửi kèm khi bạn gửi nhu cầu cho Flexfit' : 'Gửi kèm khi bạn nhờ KTS, nhà thầu';
  const chips = (xs) => `<div class="chips">${xs.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>`;
  const row = (label, body) => `<div class="bc-row"><dt>${label}</dt><dd>${body}</dd></div>`;
  const pal = p.paletteBasis?.startsWith('Bảng màu') ? p.paletteBasis.replace('Bảng màu bạn chọn: ', '') : '';
  return `<details class="card brief-card"><summary><b>Xem bản tóm tắt</b><small>${sendNote}</small></summary>
    <dl class="bc">
      ${home ? row('Nhà', esc(home)) : ''}
      ${row('Phong cách', `<b>${esc(p.primary)}</b>${p.secondary ? ` <span class="fine">pha ${esc(p.secondary)}</span>` : ''}`)}
      ${p.reasons.length ? row('Vì sao hợp', `<ul class="bc-why">${p.reasons.slice(0, 3).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`) : ''}
      ${row('Màu chủ đạo', `${swatch(p.colors)}${pal ? `<small class="fine">${esc(pal)}</small>` : ''}`)}
      ${row('Vật liệu', chips(p.materials))}
      ${STYLE_DETAIL[p.primary] ? row('Đường nét', esc(STYLE_DETAIL[p.primary].lines)) + row('Decor', esc(STYLE_DETAIL[p.primary].decor)) + row('Ánh sáng', esc(STYLE_DETAIL[p.primary].light)) : ''}
      ${p.priorities.length ? row('Ưu tiên', chips(p.priorities)) : ''}
      ${p.fengshui ? row('Phong thủy', `Mệnh <b>${esc(p.fengshui.element)}</b> · hợp ${esc(p.fengshui.goodNames)}`) : ''}
      ${f('budgetHint') ? row('Ngân sách', esc(f('budgetHint'))) : ''}
    </dl></details>`;
}

function versions(h) {
  const vs = h.results.style;
  if (vs.length < 2) return '';
  return `<details class="card versions"><summary><b>Bản đã lưu (${vs.length})</b></summary>${vs.slice().reverse().map((v) => `<div class="vrow"><b>v${v.n}</b> ${esc(v.label)} <small>${when(v.at)}</small>${btn('Dùng lại', 'revert', { kind: 'style', id: v.id }, 'tiny')}</div>`).join('')}</details>`;
}
