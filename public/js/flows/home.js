import { projectLabel } from '../flexfit-stats.js';
// Màn chọn nhu cầu, gợi ý điểm bắt đầu, hồ sơ "JEGA đã biết", thư viện kết quả, tài khoản và gợi ý đối tác.
import { partner, framed as P_FRAMED, on as isOn, next as nextModule, refreshModules } from '../partner.js';
import { FLEXFIT_PROJECTS } from '../data.js';
import * as S from '../store.js';
import { A, run, allPartners, realPartners, planShare } from '../actions.js';
import { FLOWS, COMBO_FLOWS, FACT_LABELS, HOME_TYPES, HANDOVER, LOCATIONS, TIMELINES, NEED_TAGS, PARTNER_TYPES, MILESTONES, px } from '../data.js';
import { appliedArea, matchPartners, hashOf } from '../engines.js';
import { esc, btn, attr, when, tag, SOURCE_LABEL, fileImg, img, icon } from '../ui.js';
import { expertById, nameOf as prettyName } from './directory.js';
import { briefFor } from './brief.js';
import { fbSummary } from '../feedback.js';
import { contactFields, knownPhone, contactMissing, saveContact, CONSENT_TEXT } from '../contact-form.js';
import * as Sync from '../sync.js';
import { api, net, onNet, loggedIn, ensureSession, loginStart, loginVerify, logout, updateMe, msgOf } from '../api.js';
import * as Gate from '../gate.js';
import { locked, anyLocked } from '../welcome.js';
import { rank } from '../stages.js';
import { LEAD_MODES, modeOf as leadMode } from '../lead-access.js';

// Cột thứ 3 "Trọn gói, dọn vào ngay" hiện theo công tắc module 'combo' (admin: tab Combo hoặc mục Module) — đọc chung ở partner.js.
// Admin vừa đổi công tắc → đọc lại ngay (không chờ lần tải trang sau).
export function refreshComboHomeFlag() { return refreshModules(); }

// ---------- Màn vào ----------
class ProjectGallery extends HTMLElement {
  connectedCallback() {
    this.timer = setInterval(() => {
      if (document.hidden || !this.offsetWidth || matchMedia('(prefers-reduced-motion: reduce)').matches ||
          this.matches(':has(.ff-picker:hover, :focus-visible)')) return;
      const items = [...this.querySelectorAll('input')];
      if (items.length) items[(items.findIndex(item => item.checked) + 1) % items.length].checked = true;
    }, 5000);
  }
  disconnectedCallback() { clearInterval(this.timer); }
}
if (!customElements.get('ff-project-gallery')) customElements.define('ff-project-gallery', ProjectGallery);

function flexfitShowcase() {
  return `<aside class="ff-showcase" aria-label="Công trình Flexfit">
    <ff-project-gallery class="ff-gallery">
      <div class="ff-picker" role="radiogroup" aria-label="Chọn ảnh công trình">
        <button type="button" class="ff-arrow" aria-label="Xem các ảnh công trình"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg></button>
      ${FLEXFIT_PROJECTS.map(({file, caption}, i) => `<label>
        <input type="radio" name="ff-gallery" aria-label="${esc(caption)}" ${i === 0 ? 'checked' : ''}>
        <img class="ff-thumb" title="${esc(caption)}" loading="lazy" src="/${file}" alt="">
        <span class="ff-slide"><img loading="lazy" src="/${file}" alt=""><span>${esc(caption)}</span></span>
      </label>`).join('')}
    </div>
    </ff-project-gallery>
    <div class="ff-contact"><h2>Chúng tôi đã thực hiện ${projectLabel}</h2>
      <p>Flexfit là thương hiệu nội thất bán lẻ trọn gói, chuyên thiết kế và thi công theo tư duy module hóa – linh hoạt, chính xác, dễ cá nhân hóa cho từng căn hộ. Với hệ thống sản xuất quy mô lớn và tiêu chuẩn đồng bộ, Flexfit mang đến giải pháp nội thất hiện đại – tối ưu không gian sống thực tế và bền vững theo thời gian.</p>
      <a href="tel:1900633588">Hotline 1900 633 588</a>
      <a href="https://zalo.me/1873248033629737093" target="_blank" rel="noopener noreferrer">Chat qua Zalo ↗</a>
    </div>
  </aside>`;
}

const welcomeKey = 'flexfit.welcome.v1';
const needs = {
  design: {
    photo: 'japandi', title: 'Thiết kế', hint: 'Mình muốn hình dung ngôi nhà tương lai.',
    story: 'Mình cùng lên ý tưởng cho tổ ấm của bạn nhé! Bạn muốn bắt đầu từ đâu?',
    choices: [
      ['space', 'Mình muốn sắp xếp các phòng cho hợp lý', 'Tư vấn mặt bằng'],
      ['style', 'Mình chưa biết hợp phong cách nào', 'Khám phá gu qua ảnh công trình'],
      ['render', 'Mình muốn xem nhà mình trông sẽ thế nào', 'Tạo ảnh 3D từ mặt bằng 2D'],
      ['experts', 'Mình muốn trao đổi với nhà thiết kế', 'Gửi nhu cầu cho Flexfit']
    ]
  },
  build: {
    photo: 'modern', title: 'Thi công', hint: 'Mình muốn tính chi phí và chọn đồ cho nhà.',
    story: 'Trước khi chốt thi công, bạn có thể tải bản vẽ 3D để nhận giá sơ bộ hoặc thử đặt đồ vào ảnh phòng để xem có hợp không. Bạn đang cân nhắc điều gì nhất?',
    choices: [
      ['estimate3d', 'Mình muốn nhận giá sơ bộ từ bản vẽ 3D', 'Tính giá sơ bộ từ 3D'],
      ['tryon', 'Mình muốn xem món đồ nào hợp với phòng', 'Tìm sản phẩm và thử đồ'],
      ['experts', 'Mình muốn Flexfit tư vấn thi công', 'Gửi nhu cầu cho Flexfit']
    ]
  },
  combo: {
    photo: 'mid-century-modern', title: 'Chọn combo nội thất', hint: 'Mình muốn chọn đồ đồng bộ, tiết kiệm thời gian.',
    story: 'Nếu bạn thích một bộ bàn ăn nhưng chưa biết phối với ghế nào, hãy xem các món đã được kết hợp sẵn. Bạn có thể chọn theo phòng hoặc xem trọn bộ cho căn hộ.',
    choices: [['combo', 'Mình muốn xem các bộ nội thất và giá', 'Chọn combo nội thất trọn gói']]
  }
};

A.ffGuide = ({step, flow}) => {
  S.ui.ffGuide = flow ? 'done' : step;
  if (flow) return A.openFlow({flow});
  return {};
};

function welcomeChat(showCombo) {
  const available = id => id === 'combo' ? showCombo : FLOWS.some(f => f.id === id) && isOn(id);
  const rawBranch = needs[S.ui.ffGuide];
  const branch = S.ui.ffGuide === 'build' && !isOn('estimate3d') ? {
    ...rawBranch,
    story: 'Trước khi chốt thi công, bạn có thể ước tính chi phí hoặc thử đặt đồ vào ảnh phòng để xem có hợp không. Bạn đang cân nhắc điều gì nhất?',
    choices: [
      ['budget', 'Mình cần chuẩn bị bao nhiêu tiền?', 'Ước tính chi phí'],
      ...rawBranch.choices.filter(([id]) => id !== 'estimate3d')
    ]
  } : rawBranch;
  const choice = (title, hint, args) => `<button class="ff-answer" data-a="ffGuide" data-args="${attr(args)}">
    ${args.step ? `<img alt="" src="/assets/flexfit-style-projects/${needs[args.step].photo}.webp">` : ''}
    <span><b>${esc(title)}</b><small>${esc(hint)}</small></span><span aria-hidden="true">→</span></button>`;
  return `<section class="ff-chat" aria-label="Trợ lý Flexfit">
    <header>
      <svg aria-hidden="true" viewBox="0 0 200 150" fill="none" stroke="currentColor" stroke-width="1.4">
        <path d="M0 140h200M15 140V67L95 8l83 59v73M7 69 95 3l92 66M95 8v132M15 67h163M118 67V41h21v26M30 67V46h34v21M47 46v21M30 56h34M28 135v-17q0-6 7-6h44q7 0 7 6v17zm6-23V98q0-5 5-5h36q5 0 5 5v14m-23-19v19m-24 23v5m48-5v5M110 140V82h56v58m-28-58v58m-28-33h56M57 67v12m-10 9q10-19 20 0z"/>
      </svg>
      <span>Xin chào, mình là trợ lý cùng bạn làm nhà.</span>
      <strong>Bạn đang có nhu cầu gì?</strong>
    </header>
    <div class="ff-talk" aria-live="polite">

      ${branch ? `<div class="ff-reply">${branch.title}</div><p>${branch.story}</p>` : ''}
      ${branch ? branch.choices.filter(([id]) => available(id)).map(([flow,title,hint]) => choice(title,hint,{flow})).join('') :
        Object.entries(needs).filter(([,n]) => n.choices.some(([id]) => available(id))).map(([step,n]) => choice(n.title,n.hint,{step})).join('')}
    </div>
    <footer>${branch ? btn('← Đổi nhu cầu','ffGuide',{step:'intro'},'ghost small') : ''}
      ${btn('Xem tất cả tính năng','ffGuide',{step:'done'},'ghost small')}</footer>
  </section>`;
}

export function renderEntry() {
  const h = S.home(), j = S.journey();
  const doing = j.filter((m) => ['doing', 'stale', 'done'].includes(m.status));
  // “Bạn đang làm dở” chỉ hiện khi bước đó thật sự còn dở (đã xong, đã lưu thì không nhắc).
  const lastM = h.lastFlow && j.find((m) => m.flow === h.lastFlow);
  const last = h.lastFlow && (!lastM || ['doing', 'stale'].includes(lastM.status)) && FLOWS.find((f) => f.id === h.lastFlow);
  const showCombo = isOn('combo') && COMBO_FLOWS.length > 0;
  if (partner?.slug === 'flexfit') {
    if (!S.ui.ffGuide) {
      let seen = !!h.lastFlow || loggedIn();
      try {
        seen ||= !!localStorage.getItem(welcomeKey);
        localStorage.setItem(welcomeKey, '1');
      } catch {}
      S.ui.ffGuide = seen ? 'done' : 'intro';
    }
    if (S.ui.ffGuide !== 'done') {
      return `<div class="entry-desktop"><div class="entry">${welcomeChat(showCombo)}${POWERED}</div>${flexfitShowcase()}</div>`;
    }
  }
  const featured = partner?.slug === 'flexfit' ? [] : ['style', 'render', 'experts', 'tryon', 'combo'];
  const card = (f) => {
    const flexfitRenderCta = partner?.slug === 'flexfit' && f.id === 'render';
    const lk = flexfitRenderCta ? false : locked(f.id);
    const title = flexfitRenderCta ? 'Nhận 3D miễn phí qua Zalo' : f.title;
    const value = flexfitRenderCta ? 'Tải mặt bằng 2D, tạo ảnh 3D miễn phí' : f.value;
    const index = featured.indexOf(f.id);
    const star = index < 0 ? '' : `<svg class="feature-star" style="--star-delay:${index}s" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><image href="assets/feature-star.webp" width="32" height="32"/>
      <path class="feature-glint" d="m25 2 1.3 4.7L31 8l-4.7 1.3L25 14l-1.3-4.7L19 8l4.7-1.3Z" fill="white"/></svg>`;
    return `<button class="need-card need-${f.id}${lk ? ' locked' : ''}" data-a="openFlow" data-args="${attr({ flow: f.id })}">
      <span class="nc-img-frame"><span class="nc-img">${img(f.img || px(f.photo, 500), '')}</span>${star}</span><span class="nc-body"><b>${esc(title)}</b><small>${esc(value)}</small>${lk ? '<em class="nc-lock">Đăng nhập để mở</em>' : ''}</span></button>`;
  };
  const known = Object.keys(h.facts).filter((k) => FACT_LABELS[k] && k !== 'name').length;
  // Nhóm không còn ô nào (module tắt hết) → bỏ cả nhóm, không để tiêu đề trống.
  const pre = FLOWS.filter((f) => f.group === 'pre'), post = FLOWS.filter((f) => f.group === 'post');
  return `<div class="entry-desktop"><div class="entry">
    ${last ? `<div class="resume"><div><small>Bạn đang làm dở</small><b>${esc(last.name)}</b></div>${btn('Tiếp tục →', 'openFlow', { flow: last.id }, 'primary')}</div>` : ''}
    ${anyLocked() && partner?.slug !== 'flexfit' ? `<div class="unlock-bar"><span>Một số tính năng đang ẩn</span>${btn('Đăng nhập để mở hết', 'welcomeLogin', {}, 'small primary')}</div>` : ''}
    <h1 class="hello">Cùng bạn làm nhà</h1>
    <p class="sub">Hôm nay bạn muốn làm gì? ${partner?.slug === 'flexfit' ? btn('Gợi ý cho tôi','ffGuide',{step:'intro'},'small ghost') : ''}</p>
    <div class="groups${showCombo ? ' has-combo' : ''}">
      ${pre.length ? `<section class="need-group pre"><div class="group-heading"><div><h2>Chưa có thiết kế</h2></div></div><div class="cards">${pre.map(card).join('')}</div></section>` : ''}
      ${post.length ? `<section class="need-group post"><div class="group-heading"><div><h2>Đã có thiết kế</h2></div></div><div class="cards">${post.map(card).join('')}</div>
        </section>` : ''}
      ${showCombo ? `<section class="need-group combo"><div class="group-heading"><div><h2>Trọn gói, dọn vào ngay</h2></div></div><div class="cards">${COMBO_FLOWS.map(card).join('')}</div></section>` : ''}
    </div>
    ${partner?.slug !== 'flexfit' ? `<div class="entry-foot">
      <a class="button" href="#/start">Tôi chưa biết bắt đầu từ đâu</a>
      <a class="button ghost hide-m" href="#/home">Hồ sơ nhà</a>
    </div>` : ''}
    ${partner ? POWERED : `<p class="entry-pro fine">Bạn là KTS, nhà thầu, nhà cung cấp? <a href="#/pro">Vào khu vực đối tác →</a></p>`}
  </div>${partner?.slug === 'flexfit' ? flexfitShowcase() : ''}</div>`;
}

// ---------- Gợi ý điểm bắt đầu: 3 câu ngắn ----------
const TRI = [
  { id: 'have', q: 'Bạn đang có gì?', opts: [['none', 'Chưa có gì'], ['plan', 'Mặt bằng chủ đầu tư'], ['photo', 'Ảnh hiện trạng'], ['design', 'Bản thiết kế']] },
  { id: 'worry', q: 'Bạn lo nhất điều gì?', opts: [['layout', 'Bố trí có ổn không'], ['taste', 'Không biết mình thích gì'], ['money', 'Cần bao nhiêu tiền'], ['pick', 'Chọn đồ, vật liệu'], ['who', 'Liên hệ Flexfit']] },
  { id: 'when', q: 'Khi nào bạn bắt đầu làm?', opts: [['soon', 'Trong 1–3 tháng'], ['later', 'Sau 3 tháng'], ['unknown', 'Chưa biết']] },
];
A.triage = ({ q, v }) => { S.ui.tri = { ...(S.ui.tri || {}), [q]: v }; S.touch(); return {}; };
export function renderStart() {
  const t = S.ui.tri || {};
  const rec = recommend(t);
  return `<div class="page narrow"><a class="back" href="#/">← Các nhu cầu</a><h1>Nên bắt đầu từ đâu?</h1>
    ${TRI.map((x) => `<div class="tri"><b>${x.q}</b><div class="opts">${x.opts.map(([v, l]) => `<button class="opt ${t[x.id] === v ? 'on' : ''}" data-a="triage" data-args="${attr({ q: x.id, v })}">${l}</button>`).join('')}</div></div>`).join('')}
    ${rec ? `<div class="rec"><small>Gợi ý cho bạn</small><b>${esc(rec.f.title)}</b><p>${esc(rec.why)}</p>${btn('Bắt đầu →', 'openFlow', { flow: rec.f.id }, 'primary')}</div>` : '<p class="fine">Chọn 1 câu là mình gợi ý được.</p>'}</div>`;
}
function recommend(t) {
  if (!t.have && !t.worry) return null;
  // Bước gợi ý đang tắt → module thay thế (modules.js); lý do khi đó lấy theo bước thay thế. Không còn gì → không gợi ý.
  const pick = (id, why) => {
    const to = nextModule(id), f = to && FLOWS.find((x) => x.id === to);
    return f ? { f, why: to === id ? why : f.value } : null;
  };
  if (t.worry === 'money') return pick('budget', 'Vài lựa chọn là biết khoảng chi phí.');
  if (t.worry === 'who') return pick('experts', 'Flexfit tư vấn theo nhu cầu của bạn.');
  if (t.have === 'design') return pick('boq', 'Gửi bản vẽ, Flexfit bóc tách và hỏi giá giúp bạn.');
  if (t.worry === 'pick' || t.have === 'photo') return pick('tryon', 'Thử đồ ngay trên ảnh phòng bạn.');
  if (t.worry === 'taste') return pick('style', 'Chọn vài ảnh, Flexfit cho biết gu của bạn.');
  return pick('space', 'Bắt đầu từ mặt bằng để các bước sau chính xác hơn.');
}

// ---------- JEGA đã biết về nhà bạn ----------
const SELECTS = { homeType: HOME_TYPES, handover: HANDOVER, location: LOCATIONS, timeline: TIMELINES, orientation: ['Đông', 'Tây', 'Nam', 'Bắc', 'Đông Nam', 'Đông Bắc', 'Tây Nam', 'Tây Bắc'] };
const NUMBERS = ['areaApartment', 'areaWork', 'floors', 'bedrooms', 'bathrooms', 'members', 'adults', 'children'];
export function factInput(key, opts = {}) {
  const f = S.home().facts[key]; const v = f?.value ?? '';
  const id = 'f-' + key;
  const args = attr({ fact: key, label: (FACT_LABELS[key] || key).toLowerCase() });
  // Giá trị cũ không còn trong danh sách (vd. "Tỉnh/thành khác" trước khi có đủ 34 tỉnh) vẫn hiện, không mất dữ liệu khách đã khai.
  // opts.options: danh sách riêng cho một màn (vd. khái toán chỉ có Căn hộ / Nhà tầng).
  const list = opts.options || SELECTS[key];
  if (list) return `<select id="${id}" data-a="setFact" data-args="${args}"><option value="">${opts.unknown || 'Chưa rõ'}</option>${(v && !list.includes(v) ? [v, ...list] : list).map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  if (['kids', 'elderly', 'pets'].includes(key)) return `<label class="check"><input id="${id}" type="checkbox" data-a="setFact" data-args="${args}" ${v ? 'checked' : ''}> Có</label>`;
  return `<input id="${id}" ${NUMBERS.includes(key) ? 'type="number" min="0" step="any" inputmode="decimal"' : ''} value="${esc(v)}" placeholder="${opts.ph || 'Chưa rõ'}" data-a="setFact" data-args="${args}">`;
}
export function srcBadge(key) {
  const f = S.home().facts[key]; if (!f) return '';
  // Bạn tự nhập thì không cần nhãn; chỉ nhắc khi JEGA tự đoán mà bạn chưa xác nhận.
  if (f.source === 'user' || f.confirmed) return f.source === 'doc' ? `<span class="src doc">${SOURCE_LABEL.doc}</span>` : '';
  return `<span class="src ${f.source}">${SOURCE_LABEL[f.source]}</span>${btn('Đúng rồi', 'confirmFact', { key }, 'tiny')}${f.note ? `<small class="fnote">${esc(f.note)}</small>` : ''}`;
}
export function areaConflict() {
  const a = appliedArea(S.home().facts);
  if (!a.conflict) return '';
  return `<div class="conflict"><b>Diện tích nào đúng?</b><p>Bạn nhập ${a.conflict.user} m², mặt bằng ghi ${a.conflict.fromDoc} m².</p>
    ${btn(`${a.conflict.user} m² (tôi nhập)`, 'chooseArea', { which: 'user' }, 'small')} ${btn(`${a.conflict.fromDoc} m² (theo mặt bằng)`, 'chooseArea', { which: 'doc' }, 'small')}</div>`;
}
export function renderKnown() {
  const h = S.home(); const a = appliedArea(h.facts);
  const rows = ['name', 'homeType', 'location', 'areaApartment', 'bedrooms', 'bathrooms', 'members', 'kids', 'elderly', 'pets', 'handover', 'budgetHint', 'timeline'];
  const kinds = { needs: 'Nhu cầu', space: 'Bố trí nhà', style: 'Phong cách', render: 'Ảnh 3D', budget: 'Ước tính chi phí', estimate3d: 'Tính giá sơ bộ từ 3D', tryon: 'Ảnh thử đồ' };
  const flowOf = { needs: 'style', space: 'space', style: 'style', render: 'render', budget: 'budget', estimate3d: 'estimate3d', tryon: 'tryon' };
  const fb = fbSummary(h);
  return `<div class="page"><a class="back hide-m" href="#/">← Các nhu cầu</a>
  <div class="row between home-head"><div><h1>Hồ sơ nhà</h1><p class="sub">Sửa ở đây, các phần khác tự cập nhật.</p></div>
    <button type="button" class="share-btn" data-ui="shareDossier" aria-label="Chia sẻ hồ sơ nhà" title="Tạo link chia sẻ tổng thể mặt bằng, phong cách, 3D sơ bộ và dự toán">${icon('share')}<span>Chia sẻ hồ sơ</span></button></div>
  ${areaConflict()}
  <div class="grid2">
    <section class="card"><h3>Thông tin ngôi nhà</h3>
      <table class="facts">${rows.map((k) => `<tr><th>${FACT_LABELS[k]}</th><td>${factInput(k)}</td><td>${srcBadge(k)}</td></tr>`).join('')}
      <tr><th>Diện tích dùng để tính</th><td colspan="2"><b>${a.value ? a.value + ' m²' : 'Chưa có'}</b></td></tr></table>
      <h4>Nhu cầu</h4><div class="chips">${NEED_TAGS.map((n) => `<button class="chip ${(h.facts.needs?.value || []).includes(n) ? 'on' : ''}" data-a="toggleNeed" data-args="${attr({ tag: n })}">${n}</button>`).join('')}</div>
      <div class="row">${btn('Lưu nhu cầu', 'saveNeeds', {}, 'primary small')}</div>
    </section>
    <section>
      ${reqBox(h)}
      ${(h.recoveredResults || []).length?`<section class="card"><h3>Kết quả từ đầu vào trước</h3>${h.recoveredResults.map(r=>`<p>${r.kind==='space'?'Phân tích mặt bằng':'Bóc tách hồ sơ'} <button class="ghost small" data-ui="viewRecovered" data-id="${esc(r.jobId)}">Xem kết quả</button></p>`).join('')}</section>`:''}
      <section class="card"><h3>Sở thích cá nhân</h3><p class="fine">Các sở thích bạn chọn lưu được dùng cho những ngôi nhà sau.</p>${(S.db.personalPreferences || []).map(p=>`<div class="lib-row"><span>${esc(p.text)}</span><button class="ghost small" data-ui="preferenceEdit" data-id="${esc(p.id)}">Sửa</button><button class="ghost small" data-ui="preferenceRemove" data-id="${esc(p.id)}">Xóa</button></div>`).join('') || `<p class="fine">Bạn có thể nhờ ${partner?.name || 'Flexfit'} lưu sở thích chung trong trò chuyện.</p>`}</section>
      <div class="card"><h3>Đã lưu</h3>${Object.entries(kinds).filter(([k]) => isOn(flowOf[k])).map(([k, l]) => {
        const vs = h.results[k] || []; if (!vs.length) return `<div class="lib-row"><b>${l}</b><small>Chưa có</small>${btn('Bắt đầu', 'openFlow', { flow: flowOf[k] }, 'tiny primary')}</div>`;
        const stale = S.isStale(k);
        return `<div class="lib-row"><b>${l}</b><small>${esc(vs.at(-1).label)}</small>${stale ? '<span class="tag warn">Có thay đổi</span>' : '<span class="tag ok">✓</span>'}${btn('Mở', 'openFlow', { flow: flowOf[k] }, 'tiny primary')}</div>`;
      }).join('')}</div>
      ${fb.list.length ? `<details class="card"><summary><b>Bạn đã phản hồi (${fb.list.length})</b> <small class="fine">giúp đối tác hiểu đúng ý bạn</small></summary><ul class="log">${fb.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}
      <div class="card" id="home-documents"><h3>Tài liệu (${h.docs.length})</h3>${h.docs.length ? h.docs.map((d) => `<div class="doc-row">${d.type.startsWith('image') ? fileImg(d.id, d.name, 'thumb') : `<span class="pdf">${d.type === 'sheet' ? 'XLS' : 'PDF'}</span>`}<div><b>${esc(d.name)}</b><small>${(d.size / 1024 / 1024).toFixed(1)} MB · ${when(d.at)}</small></div></div>`).join('') : '<p class="fine">Chưa có tệp nào.</p>'}</div>
      <details class="card"><summary><b>Lịch sử thay đổi</b></summary><ul class="log">${h.changelog.slice(-12).reverse().map((c) => `<li><small>${when(c.at)} · ${c.via === 'chat' ? 'chat' : 'thao tác'}</small> ${esc(c.label)}${c.target ? ` <em>${esc(c.target)}</em>` : ''}</li>`).join('') || '<li class="fine">Chưa có.</li>'}</ul></details>
    </section>
  </div></div>`;
}

// Box “Yêu cầu của bạn” — mục quan trọng nhất của hồ sơ, mỗi yêu cầu một dòng, trạng thái nói bằng lời khách hiểu:
// Đã gửi → [Đơn vị] đã nhận → [Đơn vị] đã liên hệ. Quá hạn 4 giờ làm việc mà chưa ai nhận → Đang xử lý yêu cầu.
const firstWord = (s) => String(s || '').split(' ').slice(0, 3).join(' ');
export function reqState(recipients = [], { quote = false } = {}) {
  const live = recipients.filter((p) => !['declined', 'withdrawn'].includes(p.rawStatus || p.status));
  const got = recipients.filter((p) => p.status === 'responded').length;
  if (quote && got) return ['ok', `${got}/${recipients.length} đã báo giá`];
  const best = live.slice().sort((x, y) => rank(y.stage) - rank(x.stage))[0];
  if (best && rank(best.stage) >= rank('contacted') && best.stage !== 'lost') return ['ok', `${firstWord(best.name)} đã liên hệ`];
  if (best && best.stage === 'seen') return ['ok', `${firstWord(best.name)} đã nhận`];
  if (recipients.length && recipients.every((p) => ['expired', 'declined'].includes(p.rawStatus || p.status) || (p.deadlineAt && new Date(p.deadlineAt) < new Date() && (p.stage || 'sent') === 'sent'))) return ['warn', 'Đang xử lý yêu cầu'];
  return ['', 'Đã gửi · chờ gọi'];
}
export function leadRequestState(lead) {
  if (lead.pushError) return ['warn', 'Gửi chưa thành công'];
  if (!lead.serverId) return ['warn', 'Đã lưu · đang gửi'];
  return reqState(lead.remote?.recipients);
}
function reqBox(h) {
  const reqs = h.requests.slice().reverse();
  const short = (s) => String(s || '').split(' ').slice(0, 4).join(' ');
  const row = (r) => {
    const n = r.recipients.length;
    const title = r.kind === 'consult' ? `Tư vấn${n ? ' · ' + short(r.recipients[0].name) : ''}`
      : (r.items.slice(0, 2).map((i) => i.desc).join(', ') || 'Báo giá') + (r.items.length > 2 ? ` +${r.items.length - 2}` : '');
    const st = r.status === 'cancelled' ? ['', 'Đã hủy'] : r.status === 'local' ? ['warn', 'Chưa gửi'] : reqState(r.recipients, { quote: r.kind !== 'consult' });
    const sub = [r.kind === 'consult' ? null : `${r.items.length} mục`, n ? `${n} nơi` : 'Flexfit xử lý', when(r.at)].filter(Boolean).join(' · ');
    return `<a class="req-row ${r.status}" href="#/requests"><div><b>${esc(title)}</b><small>${esc(sub)}</small></div><span class="tag ${st[0]}">${st[1]}</span></a>`;
  };
  const lead = h.flows.experts;
  const total = reqs.length + (lead.confirmed ? 1 : 0);
  const [leadTone, leadStatus] = leadRequestState(lead);
  const leadRow = lead.confirmed ? `<a class="req-row" href="#/requests"><div><b>Tìm người làm · ${esc(LEAD_MODES[leadMode(lead.mode)].label)}</b><small>${lead.at ? esc(when(lead.at)) : ''}</small></div><span class="tag ${leadTone}">${esc(leadStatus)}</span></a>` : '';
  const sent = (lead.confirmed && lead.serverId && !lead.pushError) || reqs.some((r) => r.status !== 'local' && r.status !== 'cancelled');
  return `<div class="card req-box"><div class="row between"><h3>Yêu cầu của bạn (${total})</h3>${total ? '<a class="button tiny primary" href="#/requests">Xem tất cả</a>' : ''}</div>
    ${total ? `${sent ? '<p class="fine">Đơn vị sẽ gọi bạn trong 4 giờ làm việc.</p>' : ''}${leadRow}${reqs.map(row).join('')}` : `<p class="fine">Chưa có yêu cầu nào.</p><div class="row">${btn('Nhận tư vấn miễn phí →', 'openFlow', { flow: 'experts' }, 'primary small')}</div>`}</div>`;
}

// ---------- Chỉ số luồng (demo) ----------
export function renderMetrics() {
  const m = S.db.metrics;
  const flows = ['space', 'style', 'render', 'budget', 'experts', 'estimate3d', 'tryon', 'boq'].filter((id) => FLOWS.some((f) => f.id === id));
  const stat = flows.map((f) => {
    const ev = m.filter((x) => x.flow === f);
    const opens = ev.filter((x) => x.ev === 'open');
    const firstVal = opens.map((o) => { const v = ev.find((x) => x.ev === 'value' && x.t >= o.t && x.home === o.home); return v ? (v.t - o.t) / 1000 : null; }).filter((x) => x != null);
    return { f, opens: opens.length, values: ev.filter((x) => x.ev === 'value').length, saves: ev.filter((x) => x.ev === 'save').length + ev.filter((x) => x.ev === 'send').length, skips: ev.filter((x) => x.ev === 'skip').length, ttv: firstVal.length ? Math.round(firstVal.sort((a, b) => a - b)[Math.floor(firstVal.length / 2)]) : null };
  });
  return `<div class="page"><a class="back" href="#/">← Trang chính</a><h1>Chỉ số theo luồng</h1><p class="sub">Đo trên trình duyệt này. Không tối ưu số tin nhắn hay thời gian ở lại.</p>
  <table class="tbl"><tr><th>Luồng</th><th>Lượt mở</th><th>Thời gian đến giá trị đầu tiên (trung vị)</th><th>Lần có giá trị</th><th>Lưu/gửi</th><th>Bỏ qua câu hỏi</th></tr>
  ${stat.map((s) => `<tr><td>${FLOWS.find((f) => f.id === s.f).name}</td><td>${s.opens}</td><td>${s.ttv != null ? s.ttv + ' giây' : '—'}</td><td>${s.values}</td><td>${s.saves}</td><td>${s.skips}</td></tr>`).join('')}</table></div>`;
}

// ---------- Hộp thoại ----------
export function homesDialog() {
  return `<h2>Ngôi nhà của bạn</h2>
  <div class="hint homes-guide">
    <p><b>Mẹo tạo nhiều hồ sơ nhà:</b> Bạn có thể tạo riêng từng hồ sơ cho mỗi ngôi nhà (ví dụ: <i>Nhà A cho thuê</i>, <i>Nhà B để ở</i>, ...) để lưu tách biệt mặt bằng, phong cách và ngân sách. Nhờ đó, bạn dễ dàng gửi nhu cầu riêng cho từng ngôi nhà đến Flexfit.</p>
  </div>
  <div class="list">${S.homes().filter(h=>!h.cloud?.owner || (loggedIn() && h.cloud.owner===net.me?.id)).map((h) => `<button class="list-row ${h.id === S.db.activeHomeId ? 'on' : ''}" data-a="switchHome" data-args="${attr({ id: h.id })}"><b>${esc(h.facts.name?.value || 'Ngôi nhà')}</b><small>Cập nhật ${when(h.updatedAt)}</small></button>`).join('')}</div>
  <label>Đổi tên nhà đang mở ${factInput('name')}</label>
  <form data-form="newHome" class="row"><input name="name" placeholder="VD: Nhà A cho thuê, Nhà B để ở..."><button>+ Tạo nhà mới</button></form>
  <div class="row end"><button class="ghost" data-ui="close">Đóng</button></div>`;
}
// Đăng nhập: khách nhập SĐT → nhận mã 6 số qua Zalo; JEGA Pro / Quản trị nhập email → mã qua email.
// Mã đầu tiên là mật khẩu cho các lần sau (không phải chờ tin nữa). Phiên giữ 1 năm, tự gia hạn.
// Khách chưa đăng nhập vẫn dùng được toàn bộ app.
const ID = {
  phone: { label: 'Số điện thoại', input: 'type="tel" inputmode="tel" autocomplete="tel" placeholder="VD: 0912 345 678"', change: 'Đổi số', via: 'tới' },
  email: { label: 'Email', input: 'type="email" autocomplete="email"', change: 'Đổi email', via: 'tới' },
};
function loginBox(mode = 'phone') {
  if (!net.available) return '';
  const me = net.me, L = S.ui.login || {}, err = L.error ? `<p class="warnline" role="alert">${esc(L.error)}</p>` : '';
  const signedIn = mode === 'email' ? !!me?.email : loggedIn();
  if (Gate.contactLogin && mode === 'phone' && !signedIn) {
    const a = S.db.account;
    return `<form data-form="contactLogin" class="login">
      <label>Họ và tên<input name="name" required maxlength="80" autocomplete="name" value="${esc(L.name ?? a.name ?? '')}"></label>
      <label>Số điện thoại<input name="phone" type="tel" required autocomplete="tel" placeholder="VD: 0912 345 678" value="${esc(L.phone ?? a.phone ?? '')}"></label>
      <label>Email<input name="email" type="email" required autocomplete="email" placeholder="VD: ten@email.com" value="${esc(L.email ?? a.email ?? '')}"></label>
      <label>Mã giới thiệu<input name="referralCode" maxlength="64" autocomplete="off" placeholder="Không bắt buộc (nếu có mã voucher)" value="${esc(L.referralCode ?? a.referralCode ?? '')}"></label>
      ${err}<button class="primary">Đăng nhập</button>
      <p class="agree-note">Khi đăng nhập, bạn đồng ý chia sẻ thông tin với Flexfit để được tư vấn theo <a href="/chinh-sach.html" target="_blank" rel="noopener">Chính sách bảo mật và Điều khoản</a>.</p>
    </form>`;
  }
  if (signedIn) return `<div class="acct-in"><p>Đã đăng nhập <b>${esc(mode === 'email' ? me.email : me.phone || me.email)}</b></p><div class="row">
      ${me.roles?.includes('admin') || me.roles?.includes('ops') ? '<a class="button small" href="#/admin" data-ui="close">Quản trị Flexfit</a>' : ''}
      ${me.roles?.includes('pro') ? '<a class="button small ghost" href="#/pro" data-ui="close">Flexfit Pro</a>' : ''}${btn('Đăng xuất', 'logout', {}, 'small ghost')}</div></div>`;
  const m = L.mode && L[L.mode] ? L.mode : mode, T = ID[m], val = L[m] || '';
  // Ô ẩn username + ô mật khẩu: trình duyệt/điện thoại tự đề nghị lưu mật khẩu, lần sau tự điền.
  const user = `<input name="${m}" value="${esc(val)}" autocomplete="username" hidden readonly>`;
  const again = (label) => btn(label, 'loginStart', { [m]: val, resend: true }, 'small ghost') + btn(T.change, 'loginReset', {}, 'small ghost');
  if (L.step === 'choose') return `<div class="login"><p>Chọn mật khẩu cho lần đăng nhập sau</p>
      <form data-form="loginVerify">${user}<button class="primary">Dùng mã 6 số vừa nhập</button></form>
      <form data-form="loginVerify">${user}<label>Tự đặt mật khẩu <input name="newPassword" type="password" autocomplete="new-password" minlength="6" maxlength="64" required placeholder="Từ 6 ký tự"></label>
      <button>Lưu mật khẩu và đăng nhập</button></form></div>${err}`;
  if (L.step === 'password') return `<form data-form="loginVerify" class="login"><p>Mật khẩu của <b>${esc(val)}</b></p>
      ${user}<input name="code" type="password" autocomplete="current-password" maxlength="64" placeholder="Mật khẩu" required aria-label="Mật khẩu">
      <div class="row"><button class="primary">Đăng nhập</button>${again(m === 'email' ? 'Quên mật khẩu? Gửi mã qua email' : 'Quên mật khẩu? Gửi mã qua Zalo')}</div></form>${err}`;
  const sentTo = m === 'phone'
    ? L.deliveryChannel === 'sms'
      ? `<p>${L.smsSent ? 'Đang gửi lại mã qua SMS' : 'Chưa gửi được mã' } tới <b>${esc(val)}</b>.</p>`
      : `<p>Hãy check Zalo để lấy mã xác thực (gửi tới <b>${esc(val)}</b>).</p>`
    : `<p>Mã đã gửi ${T.via} <b>${esc(val)}</b></p>`;
  // Không nhận được mã Zalo → đăng nhập bằng Google (thay SMS, đã bỏ 05/12/2026). Nút SMS chỉ còn khi máy chủ bật lại OTP_SMS_FALLBACK.
  const smsFallback = m === 'phone' && L.smsFallbackAvailable
    ? btn(L.deliveryChannel === 'sms' || L.smsSends ? 'Gửi lại mã qua SMS' : 'Chưa nhận được mã? Nhận mã qua SMS', 'loginSmsFallback', {}, 'small ghost')
    : '';
  const gAlt = m === 'phone' ? googleAlt() : '';
  if (L.step === 'code') return `<form data-form="loginChoose" class="login">${sentTo}
      ${user}<input name="code" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Mã 6 số" required aria-label="Mã đăng nhập">
      <div class="row"><button class="primary">Tiếp tục</button>${again(m === 'phone' ? 'Gửi mã mới qua Zalo' : 'Gửi lại mã')}${smsFallback}</div></form>${err}${gAlt}`;
  const pre = L.mode === mode ? val : (mode === 'phone' ? S.db.account.phone : S.db.account.email) || '';
  return `<form data-form="loginStart" class="login"><label>${T.label} <input name="${mode}" ${T.input} required value="${esc(pre)}"></label>
    <button class="primary">Tiếp tục</button>${mode === 'phone' ? privacy() : ''}</form>${err}${mode === 'phone' && ZALO_DOWN.has(L.errorCode) ? googleAlt() : ''}`;
}
// Nút "Đăng nhập bằng Google" khi khách không nhận được mã Zalo. Google chặn đăng nhập trong trình duyệt của Zalo/Facebook
// → ở đó chỉ hướng dẫn mở bằng Chrome/Safari. Trang đối tác white-label iframe: Google không cho mở trong khung → ẩn.
// Zalo không gửi được mã (lỗi phía Zalo/OA, không phải khách gõ sai số) → mời đăng nhập Google ngay ở bước nhập số.
const ZALO_DOWN = new Set(['zalo_failed', 'zalo_not_configured', 'too_many']);
const IN_APP = /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|TikTok|musical_ly|BytedanceWebview/i;
const G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function googleAlt() {
  if (!net.google || P_FRAMED) return '';
  if (IN_APP.test(navigator.userAgent)) return `<p class="google-alt fine">Chưa nhận được mã? Bấm <b>⋯</b> góc trên → <b>Mở bằng trình duyệt</b> (Chrome/Safari) để đăng nhập bằng Google.</p>`;
  return `<div class="google-alt"><small>Chưa nhận được mã Zalo?</small>${btn(G_ICON + '<span>Đăng nhập bằng Google</span>', 'loginGoogle', {}, 'google-btn').replace('<button ', '<button type="button" ')}</div>`;
}
A.loginGoogle = () => {
  Gate.saveGooglePending();
  const back = location.pathname + location.search + location.hash;
  location.assign(`/api/v1/auth/google/start?back=${encodeURIComponent(back)}${partner ? `&p=${encodeURIComponent(partner.slug)}` : ''}`);
  return {};
};
// Một dòng trấn an ngay dưới nút (NĐ 13/2023 — thông báo xử lý dữ liệu), bấm mới mở thêm chi tiết; không làm rào cản nhập SĐT.
// Trang đối tác white-label (D4): đăng nhập ở đây = đồng ý chia sẻ hồ sơ nhà (kèm tên, SĐT) với đối tác để được tư vấn — nói rõ trong 1 dòng.
const privacy = () => (partner ? `<details class="privacy-note"><summary>🔒 Số của bạn dùng để gửi mã và để ${esc(partner.name)} tư vấn cho bạn.</summary>
  <p>Muốn xóa dữ liệu, email <a href="mailto:${partner.slug === 'flexfit' ? 'cskh@flexfit.vn' : 'info@jega.asia'}">${partner.slug === 'flexfit' ? 'cskh@flexfit.vn' : 'info@jega.asia'}</a>.</p></details>
  <p class="agree-note">Bấm Tiếp tục là bạn đồng ý chia sẻ hồ sơ nhà với ${esc(partner.name)} để được tư vấn, cùng <a href="/chinh-sach.html#dieu-khoan" target="_blank" rel="noopener">Điều khoản</a> và <a href="/chinh-sach.html#bao-mat" target="_blank" rel="noopener">Chính sách bảo mật</a>.</p>` : PRIVACY);
// Cuối trang đối tác: “Powered by JEGA Living” (bấm mở bản chung ở tab mới, phiên đăng nhập dùng chung).
export const POWERED = '<a class="powered-jega" href="/" target="_blank" rel="noopener">Powered by <b>JEGA Living</b></a>';
const PRIVACY = `<details class="privacy-note"><summary>🔒 Số của bạn chỉ dùng để gửi mã và để Flexfit gọi khi bạn yêu cầu.</summary>
  <p>Hệ thống không gửi số cho đơn vị nào khi bạn chưa bấm đồng ý. Muốn xóa dữ liệu, email <a href="mailto:info@jega.asia">info@jega.asia</a>.</p></details>
  <p class="agree-note">Bấm Tiếp tục là bạn đồng ý <a href="/chinh-sach.html#dieu-khoan" target="_blank" rel="noopener">Điều khoản</a> và <a href="/chinh-sach.html#bao-mat" target="_blank" rel="noopener">Chính sách bảo mật</a>.</p>`;
const idOf = (o) => (o.phone ? { phone: o.phone } : { email: o.email });
const modeOf = (o) => (o.phone ? 'phone' : 'email');
A.loginStart = async ({ resend, channel, ...o }) => {
  const id = idOf(o), mode = modeOf(o);
  const r = await loginStart(id, !!resend, channel || 'zalo');
  S.ui.login = r.ok
    ? { mode, step: r.data.password ? 'password' : 'code', [mode]: r.data[mode], deliveryChannel: r.data.channel || 'zalo', smsSent: !!r.data.smsSent,
      smsSends: Number(r.data.smsSends) || 0, smsFallbackAvailable: !!r.data.smsFallbackAvailable, error: r.data.deliveryError || '' }
    : { mode, step: 'id', [mode]: o[mode], error: msgOf(r), errorCode: r.data?.error || '' };
  if (Gate.pending()) Gate.savePending(S.ui.login);
  if (S.ui.fromDialog) S.ui.reopen = back(); return {};
};
A.loginSmsFallback = async () => {
  const current = S.ui.login;
  if (current?.mode !== 'phone' || current.step !== 'code' || !current.smsFallbackAvailable) return {};
  const r = await loginStart({ phone: current.phone }, false, 'sms');
  S.ui.login = r.ok
    ? { ...current, deliveryChannel: 'sms', smsSent: !!r.data.smsSent, smsSends: Number(r.data.smsSends) || 0,
      smsFallbackAvailable: !!r.data.smsFallbackAvailable, error: r.data.deliveryError || '' }
    : { ...current, error: msgOf(r) };
  if (Gate.pending()) Gate.savePending(S.ui.login);
  if (S.ui.fromDialog) S.ui.reopen = back();
  return r.ok && r.data.smsSent ? { msg: 'Đã gửi mã qua SMS.' } : {};
};
A.loginChoose = ({ code }) => {
  if (!/^\d{6}$/.test(code)) S.ui.login.error = 'Mã gồm 6 chữ số.';
  else S.ui.login = { ...S.ui.login, step: 'choose', pendingCode: code, error: '' };
  if (S.ui.fromDialog) S.ui.reopen = back();
  return {};
};
export function clearAccountContact() {
  const acc = S.db.account;
  acc.name = '';
  acc.phone = '';
  acc.email = '';
  acc.referralCode = '';
  acc.ownerId = null;
  acc.mode = 'guest';
  for (const h of Object.values(S.db.homes || {})) {
    if (h?.contactDraft) h.contactDraft = null;
  }
  if (S.db.pro) {
    S.db.pro.profile = null;
    S.db.pro.published = null;
    S.db.pro.remote = null;
  }
  S.persist(true);
}
export function syncAccountFromMe(me) {
  if (!me || me.guest) return;
  const acc = S.db.account;
  acc.ownerId = me.id;
  acc.mode = 'member';
  acc.name = me.name || '';
  acc.phone = me.phone || '';
  acc.email = me.email || me.contactEmail || '';
  acc.referralCode = me.referralCode || '';
  S.persist(true);
}
A.contactLogin = async ({ name, phone, email, referralCode }) => {
  if (!Gate.contactLogin) return {};
  const me = await ensureSession();
  const ref = String(referralCode || '').trim().slice(0, 64);
  const r = me?.guest && await updateMe({ name: name.trim(), phone: phone.trim(), contactEmail: email.trim(), referralCode: ref, contactLogin: true });
  if (!r?.ok || r.data.account?.guest) {
    S.ui.login = { name, phone, email, referralCode: ref, error: r && !r.ok ? msgOf(r) : 'Không thể đăng nhập. Vui lòng thử lại.' };
    S.ui.reopen = back();
    return {};
  }
  return finishLogin(r);
};
A.loginVerify = async ({ code, newPassword, ...o }) => {
  const id = idOf(o), mode = modeOf(o);
  const choosing = S.ui.login?.step === 'choose';
  const r = await loginVerify(id, choosing ? S.ui.login.pendingCode : code,
    choosing ? { newPassword: newPassword ?? S.ui.login.pendingCode } : { passwordLogin: true });
  if (!r.ok) { S.ui.login = { mode, step: S.ui.login?.step === 'password' ? 'password' : 'code', [mode]: o[mode], error: msgOf(r) }; if (S.ui.fromDialog) S.ui.reopen = back(); return {}; }
  return finishLogin(r);
};
async function finishLogin(r) {
  S.ui.login = null;
  syncAccountFromMe(r.data.account);
  await Sync.flush(S.home(), { quiet: true }); Sync.pull();
  if (S.ui.gate) S.track('login', Gate.GATE_FLOW[S.ui.gate.kind] || 'account'); // chỉ tính khách bị chặn rồi đăng nhập (không tính admin/đối tác)
  Gate.resume();
  return { msg: 'Đã đăng nhập.' };
};
A.loginReset = () => { S.ui.login = null; if (S.ui.fromDialog) S.ui.reopen = back(); return {}; };
const back = () => (Gate.pending() ? 'gate' : 'account');
A.logout = async () => { await logout(); S.ui.login = null; clearAccountContact(); S.touch(); return { msg: 'Đã đăng xuất.' }; };
export { loginBox };
// Hộp “lưu hồ sơ” khi khách bấm việc cần đăng nhập: một dòng lợi ích + ô email.
export function gateDialog() {
  const k = S.ui.gate?.kind;
  const isFlexfit = partner?.slug === 'flexfit';
  const title = isFlexfit && k === 'unlock' ? 'Đăng nhập để sử dụng tính năng' : Gate.GATE_TEXT[k] || 'Lưu hồ sơ công trình của bạn';
  return `<div class="gate"><h2>${esc(title)}</h2>
  ${Gate.contactLogin ? '' : '<p class="fine">Flexfit gửi mã 6 số qua Zalo.</p>'}
  ${loginBox()}
  <div class="row end"><button class="ghost" data-ui="close">Để sau</button></div></div>`;
}
export function accountDialog() {
  const a = S.db.account, phoneLocked = loggedIn() && !!net.me?.phoneVerified, emailLocked = loggedIn() && !!net.me?.email;
  return `<h2>Tài khoản</h2>
  <h4>Thông tin liên hệ</h4>
  ${Gate.contactLogin && !loggedIn() ? '' : `<label>Tên <input id="acc-name" value="${esc(a.name)}" placeholder="Nhập họ tên của bạn" data-a="account" data-args="${attr({ field: 'name' })}"></label>
  <label>Số điện thoại${phoneLocked ? ' <small>(đã xác thực Zalo)</small>' : ''} <input id="acc-phone" value="${esc(a.phone)}" placeholder="VD: 0912 345 678" ${phoneLocked ? 'readonly' : `data-a="account" data-args="${attr({ field: 'phone' })}"`} inputmode="tel"></label>
  <label>Email${emailLocked ? ' <small>(email đăng nhập)</small>' : ' <small>(liên hệ)</small>'} <input id="acc-email" value="${esc(a.email)}" placeholder="VD: ten@email.com" ${emailLocked ? 'readonly' : `data-a="account" data-args="${attr({ field: 'email' })}"`} type="email"></label>
  <label>Mã giới thiệu <small>(nếu có mã voucher)</small> <input id="acc-ref" value="${esc(a.referralCode || '')}" maxlength="64" autocomplete="off" placeholder="Không bắt buộc" data-a="account" data-args="${attr({ field: 'referralCode' })}"></label>
  ${loggedIn() ? "" : "<h4>Đăng nhập</h4>"}`}${loginBox()}
  <div class="row"><a class="button small ghost" href="#/home" data-ui="close">Hồ sơ nhà</a></div>
  <details><summary>Xóa toàn bộ dữ liệu</summary>${btn('Xóa và bắt đầu lại', 'resetAll', {}, 'small danger')}</details>
  <p class="agree-note"><a href="/chinh-sach.html" target="_blank" rel="noopener">Chính sách bảo mật & Điều khoản</a></p>
  <div class="row end"><button class="ghost" data-ui="close">Đóng</button></div>`;
}

// Gợi ý đối tác: nêu rõ vì sao phù hợp; chỉ chuyển thông tin sau khi khách chọn kết nối.
export function partnersDialog({ type, cats = [], style, title }) {
  const h = S.home();
  const list = matchPartners(realPartners(), { type, cats, facts: h.facts, style: style || h.facts.stylePrimary?.value });
  return `<h2>${esc(title || 'Đối tác phù hợp')}</h2>
  <div class="plist">${list.map((p) => partnerCard(p)).join('') || `<p class="jega-take"><b>Flexfit hỗ trợ bạn</b>Gửi danh sách đồ cần mua, Flexfit tìm nơi báo giá và gọi lại trong 4 giờ làm việc.</p>
    <div class="row">${btn('Gửi danh sách cho Flexfit →', 'openFlow', { flow: 'boq' }, 'primary')}</div>`}</div>
  <div class="row end"><button class="ghost" data-ui="close">Đóng</button></div>`;
}
// Mốc 5 — "Để JEGA chọn": top 3 KTS hoặc nhà thầu xếp theo khu vực, loại nhà, phong cách và ngân sách đã lưu, mỗi đơn vị kèm lý do.
export function top3Dialog(type = 'architect') {
  const h = S.home(), style = S.latest('style')?.data?.portrait?.primary || h.facts.stylePrimary?.value;
  const list = matchPartners(realPartners(), { type, facts: h.facts, style, budget: S.latest('budget')?.data?.total?.mid }).slice(0, 3);
  const brief = briefFor(h);
  const tab = (t, l) => `<button class="${t === type ? 'primary' : 'ghost'} small" data-ui="top3" data-type="${t}">${l}</button>`;
  return `<h2>3 đơn vị hợp với nhà bạn</h2>
  <div class="row">${tab('architect', 'Kiến trúc sư')}${tab('contractor', 'Thi công nội thất')}</div>
  
  <div class="plist">${list.map((p) => partnerCard(p)).join('') || '<p>Chưa có đơn vị ở khu vực của bạn.</p>'}</div>
  <div class="row end"><button class="ghost" data-ui="close">Đóng</button></div>`;
}
// Hai lối kết nối KTS / tổng thầu, đặt ở cuối các luồng đã có kết quả để khách có bước tiếp theo rõ ràng.
export function leadCtas() {
  return `<div class="lead-ctas">
    <div class="lead-cta"><span class="lead-ic" aria-hidden="true">⌂</span><div><h3>Cần kiến trúc sư?</h3><p>Thiết kế hoàn chỉnh cho nhà bạn.</p>
      <button class="primary" data-ui="partners" data-q="${attr({ type: 'architect', title: 'Kiến trúc sư phù hợp' })}">Tìm kiến trúc sư</button></div></div>
    <div class="lead-cta warm"><span class="lead-ic" aria-hidden="true">▥</span><div><h3>Cần người thi công?</h3><p>Flexfit tư vấn thi công trọn gói cho nhà bạn.</p>
      <button class="primary" data-ui="partners" data-q="${attr({ type: 'contractor', title: 'Tư vấn thi công' })}">Liên hệ Flexfit</button></div></div>
  </div>`;
}
export function partnerCard(p, selectable) {
  return `<div class="pcard">${p.logo ? fileImg(p.logo, '', 'plogo') : `<span class="plogo ph">${esc(p.name[0])}</span>`}<div><b>${esc(p.name)}</b> 
    <small>${PARTNER_TYPES[p.type] || ''} · ${esc((p.areas || []).join(', '))}</small>
    <ul class="why">${(p.reasons || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>
    <div class="pact">${p.self ? `<a class="button tiny ghost" href="#/partner/pro-me" data-ui="close">Xem hồ sơ</a>` : ''}${selectable ? selectable : `<button class="tiny" data-ui="consult" data-id="${esc(p.id)}" data-kind="consult">Nhận tư vấn</button>`}</div></div>`;
}
// Chuyên gia trong danh bạ (Happynest) chưa là đối tác JEGA nhưng vẫn gửi kết nối qua cùng luồng yêu cầu.
const partnerOrExpert = (id) => allPartners().find((x) => x.id === id) || expertById(id);
export function consultDialog(id) {
  const p = partnerOrExpert(id); if (!p) return '';
  const style = S.latest('style');
  return `<h2>Nhận tư vấn từ ${esc(prettyName(p.name))}</h2>
  <p>Sẽ gửi kèm:</p><ul class="fine"><li>Thông tin nhà: ${esc([S.F('homeType'), appliedArea(S.home().facts).value && appliedArea(S.home().facts).value + ' m²', S.F('location')].filter(Boolean).join(' · ') || 'chưa có')}</li>
  ${style ? `<li>Phong cách bạn đã chọn: ${esc(style.label)}</li>` : ''}${briefFor() ? '<li>Bản tóm tắt nhu cầu (nhà, nhu cầu, phong cách, bố trí)</li>' : ''}</ul>
  <form data-form="consult" class="lead-consent"><input type="hidden" name="id" value="${esc(id)}">
    ${placeFields()}
    ${contactFields()}
    <div class="row end"><button type="button" class="ghost" data-ui="close">Hủy</button><button class="primary">Nhận tư vấn miễn phí</button></div></form>`;
}
// Chỉ tỉnh/thành bắt buộc khi nhờ tư vấn (không hỏi dự án/địa chỉ); đã khai thì không hỏi lại.
function placeFields() {
  const loc = S.home().facts.location?.value;
  if (loc) return '';
  return `<div class="contact-fields place-fields">
    ${loc ? '' : `<label>Tỉnh/thành <select name="location" required data-msg="Bạn chọn tỉnh/thành nhà bạn nhé."><option value="">Chọn tỉnh/thành</option>${LOCATIONS.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`}
  </div>`;
}
A.consult = async ({ id, note, consent, location, address, ...form }) => {
  if (!consent) return { msg: 'Cần bạn đồng ý trước khi gửi.' };
  // Đã gõ SĐT trong form → không hỏi lại, hộp đăng nhập mở thẳng ở bước nhập mã 6 số (gửi qua Zalo).
  { const g = await Gate.needLoginWithPhone('connect', () => run('consult', { id, note, consent, location, address, ...form }, 'button'), form.phone || knownPhone()); if (g) return g; }
  const p = partnerOrExpert(id); if (!p) return { msg: 'Không tìm thấy hồ sơ này.' };
  if (location || address) S.mutate('Cập nhật khu vực', { target: 'Hồ sơ nhà' }, (hh) => {
    if (location && LOCATIONS.includes(location)) S.setFact('location', location, 'user', {}, hh);
    if (address) S.setFact('address', String(address).trim().slice(0, 200), 'user', {}, hh);
  });
  if (!S.F('location')) return { msg: 'Bạn chọn tỉnh/thành nhà bạn nhé.' };
  { const miss = contactMissing(form); if (miss) return { msg: miss }; }
  const contact = saveContact(form);
  const style = S.latest('style');
  const req = { id: 'RQ-' + Date.now().toString(36).toUpperCase(), at: Date.now(), kind: 'consult', status: 'local', homeName: S.F('name'), itemIds: [], items: [], itemsHash: hashOf([]),
    recipients: p.demo ? [] : [{ id: p.id, name: p.name, status: 'local' }], jegaItemIds: p.demo ? ['consult'] : [], note: note || '', brief: briefFor() ||(style?.data.portrait ? `${style.label}` : null),
    scope: { facts: { 'Loại nhà': S.F('homeType'), 'Khu vực': S.F('location'), 'Diện tích áp dụng': appliedArea(S.home().facts).value }, address: S.F('address') || null, plan: planShare(), docs: [], contact: 'Tên, SĐT, email' },
    contact, consentAt: Date.now(), consentText: CONSENT_TEXT, responses: [] };
  // Yêu cầu riêng cho 1 đơn vị: KHÔNG thêm vào danh sách “Tôi tự chọn” (trước đây làm hiện lại form “Gửi cho 1 đơn vị” như thể chưa gửi).
  S.mutate('Gửi yêu cầu kết nối', { target: p.name, undoable: false }, (h) => { h.requests.push(req); });
  S.ui.scrollTo = '.consult-sent'; S.ui.scrollAny = true;
  S.track('send', 'consult');
  if (!Sync.canSend()) return { msg: 'Đã lưu yêu cầu, sẽ gửi khi có mạng.' };
  Sync.flush();
  return { msg: `Đã gửi. Hãy chờ ${p.name} liên hệ bạn.` };
};
export { MILESTONES };






