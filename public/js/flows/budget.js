// Luồng 3 — Dự trù ngân sách (ước tính sơ bộ theo giả định, không phải báo giá).
import * as S from '../store.js';
import { SCOPES, LEVELS, FACT_LABELS, LOCATIONS, px, BUDGET_HOME_TYPES, HANDOVER, HANDOVER_TIERED, isTiered } from '../data.js';
import { appliedArea, budgetCompute } from '../engines.js';
import { esc, btn, attr, tag, money, approx, when, img, autoSaved } from '../ui.js';
import { factInput, srcBadge, areaConflict } from './home.js';
import { A } from '../actions.js';
import { fbBar, vote } from '../feedback.js';
import { nextStep } from '../cta.js';
import { shareBtn } from '../share.js';

// Khách bấm ♥ mức đầu tư hợp túi tiền → ghi ngân sách dự kiến vào hồ sơ (làm lead rõ tầm tiền cho đối tác).
// Chỉ một mức được thích; bấm lại để bỏ. Bỏ thích thì gỡ ngân sách JEGA đã ghi từ lựa chọn này (không đụng số khách tự nhập).
A.budgetLike = ({ level }, via) => {
  const h = S.home(), b = h.flows.budget, r = budgetCompute(h.facts, b);
  if (!r.ready || !LEVELS[level]) return {};
  const cur = vote('budget', level, h)?.v > 0, lv = r.levels[level];
  S.mutate(cur ? 'Bỏ thích mức đầu tư' : 'Thích mức đầu tư', { via, target: LEVELS[level].label }, (hh) => {
    hh.feedback ||= {};
    for (const k of Object.keys(LEVELS)) delete hh.feedback['budget:' + k];
    if (cur) { if (hh.facts.budgetRange?.via === 'like') { delete hh.facts.budgetRange; delete hh.facts.budgetHint; } return; }
    hh.feedback['budget:' + level] = { kind: 'budget', ref: level, v: 1, label: `Dòng ${LEVELS[level].label} · ${approx(lv.mid)}`, reason: null, at: Date.now() };
    b.level = level;
    S.setFact('budgetRange', [lv.mid, lv.mid], 'user', { via: 'like', note: `Từ dòng ước tính “${LEVELS[level].label}” bạn thích` }, hh);
    S.setFact('budgetHint', approx(lv.mid), 'user', { via: 'like', note: `Từ dòng ước tính “${LEVELS[level].label}” bạn thích` }, hh);
  });
  S.track('feedback', 'budget', { v: cur ? 0 : 1, ref: level });
  return { msg: cur ? '' : `Đã lưu ngân sách ${approx(lv.mid)}.` };
};

// Câu hỏi chia 2 nhánh (duyệt 17/12): chọn loại nhà trước, rồi mới hiện câu của nhánh đó.
const ASK_FLAT = ['homeType', 'areaApartment', 'bedrooms', 'bathrooms', 'location', 'handover', 'timeline'];
const ASK_TIERED = ['homeType', 'floors', 'areaApartment', 'areaWork', 'bedrooms', 'bathrooms', 'location', 'handover', 'timeline'];
// Giá trị cũ ("Nhà phố", "Biệt thự", "Studio"…) vẫn hiện nguyên; nhà phố/shophouse/biệt thự đi nhánh nhà tầng, studio đi nhánh căn hộ.
const typeInput = (h) => factInput('homeType', { unknown: 'loại nhà', options: BUDGET_HOME_TYPES });
function homeSentence(h, r, f) {
  const ht = h.facts.homeType?.value;
  if (!ht) return `<span class="sl">Nhà tôi là ${typeInput(h)}</span>`;
  const areaPh = h.facts.areaApartment?.value ? 'diện tích' : `≈${r.area.value}`;
  const area = `<span class="${r.area.assumed ? 'ask-area' : ''}">${f('areaApartment', areaPh)}</span>`;
  const tail = `<span class="sl">có ${f('bedrooms', 'số')} phòng ngủ, ${f('bathrooms', 'số')} WC, ở ${f('location', 'khu vực')}</span>`;
  const done = `<span class="sl">Tôi muốn làm ${f('timeline', 'khi nào')}</span>`;
  if (isTiered(ht)) return `<span class="sl">Nhà tôi là ${typeInput(h)}, ${f('floors', 'số')} tầng</span>
      <span class="sl">tổng diện tích các tầng ${area} m², trong đó cần làm ${f('areaWork', 'diện tích')} m²</span>
      ${tail}<span class="sl">hiện trạng ${factInput('handover', { unknown: 'hiện trạng', options: HANDOVER_TIERED })}</span>${done}`;
  return `<span class="sl">Nhà tôi là ${typeInput(h)}, rộng ${area} m² (thông thủy)</span>
      ${tail}<span class="sl">bàn giao ${factInput('handover', { unknown: 'hiện trạng', options: HANDOVER })}</span>${done}`;
}

export function render(h) {
  const b = h.flows.budget;
  const r = budgetCompute(h.facts, b);
  const missing = (isTiered(h.facts.homeType?.value) ? ASK_TIERED : ASK_FLAT).filter((k) => h.facts[k] == null);
  // Câu điền chỗ trống: mọi ô luôn nằm đúng chỗ, điền xong không nhảy vị trí.
  const f = (k, ph) => factInput(k, { unknown: ph, ph });
  return `
  <div class="card"><h3>1. Bạn muốn tính phần nào?</h3>
    <div class="scopes">${Object.entries(SCOPES).map(([k, s]) => `<button class="scope ${b.scopes.includes(k) ? 'on' : ''} ${s.supported ? '' : 'off'}" data-a="budgetScope" data-args="${attr({ scope: k })}" ${s.supported ? '' : 'aria-disabled="true"'}>
      <b>${b.scopes.includes(k) ? '✓ ' : ''}${s.label}</b><small>${s.desc}</small>${s.supported ? '' : '<em>Sắp có</em>'}</button>`).join('')}</div>
    </div>
  ${areaConflict()}
  <div class="card"><h3>2. Thông tin nhà ${missing.length ? '' : '<small>✓ đã đủ</small>'}</h3>
    <p class="sentence">
      ${homeSentence(h, r, f)}</p>
  </div>
  ${r.ready && !h.facts.location?.value ? `<div class="card" id="budget-result"><h3>Nhà bạn ở đâu?</h3><p class="fine">Giá mỗi vùng khác nhau, chọn để tính đúng.</p>
    ${factInput('location', { unknown: 'Chọn tỉnh/thành' })}</div>`
    : r.ready ? result(h, r) : `<div class="card empty"><p>Chọn ít nhất một phần ở bước 1 là có kết quả ngay.</p></div>`}`;
}

function result(h, r) {
  const b = h.flows.budget, t = r.totals;
  const groups = {};
  r.items.filter((i) => i.inScope).forEach((i) => ((groups[i.scope] ||= []).push(i)));
  const versions = h.results.budget;
  const prev = versions.at(-1);
  const liked = Object.keys(LEVELS).some((k) => vote('budget', k, h)?.v > 0);
  return `
  <div class="card total" id="budget-result">
    <div class="tot-main"><small>Tổng ước tính ${tag('estimate', 'Đã gồm VAT')}</small><b>${approx(t.total.mid)}</b>
      ${areaLine(h, r.area)}
      <span>Dòng ${LEVELS[b.level].label} · đã bao gồm VAT</span>
      <span class="fine">Giá ước tính đã bao gồm VAT. Chưa phải báo giá chính thức.</span>
      ${prev && prev.data.total && Math.round(t.total.mid - prev.data.total.mid) ? `<span class="delta">So với lần trước: ${diff(t.total.mid - prev.data.total.mid)}</span>` : ''}
      ${t.nodata.length ? `<span class="warnline">Chưa tính ${t.nodata.length} mục vì thiếu số đo</span>` : ''}</div>
    <p class="like-hint fine">${liked ? `♥ Ngân sách của bạn: <b>${esc(h.facts.budgetHint?.value || '')}</b>` : 'Bấm ♡ dòng hợp túi tiền'}</p>
    <div class="levels">${Object.entries(LEVELS).map(([k, l]) => { const on = vote('budget', k, h)?.v > 0; return `<div class="lvl-wrap"><button class="lvl ${b.level === k ? 'on' : ''}" data-a="budgetLevel" data-args="${attr({ level: k })}">${img(px(l.photo, 400), '')}<small>${l.label} · ${esc(l.hint)}</small><b>${approx(r.levels[k].mid)}</b>${k !== b.level ? `<em>${diff(r.levels[k].mid - t.total.mid)}</em>` : '<em>Đang xem</em>'}</button>
      <button class="lvl-like ${on ? 'on' : ''}" data-a="budgetLike" data-args="${attr({ level: k })}" aria-pressed="${on}" aria-label="${on ? 'Bỏ thích' : 'Thích'} dòng ${esc(l.label)}" title="${on ? 'Bỏ thích' : 'Dòng này hợp với tôi'}">${on ? '♥' : '♡'}</button></div>`; }).join('')}</div>
  </div>
  <div class="card"><h3>Chi tiết</h3><p class="fine">Tắt mục bạn không làm. Bấm mũi tên để xem khối lượng &amp; đơn giá.</p>
    ${Object.entries(groups).map(([sc, items]) => `<h4>${SCOPES[sc].label} <small>${approx(sum(items, 'mid'))}</small></h4>
    <div class="tblwrap"><table class="tbl budget"><tbody>
    ${items.map((i) => `<tr class="${i.on ? '' : 'off'} ${i.nodata ? 'nodata' : ''}">
      <td><label class="switch"><input type="checkbox" id="bt-${i.id}" data-a="budgetToggle" data-args="${attr({ id: i.id })}" ${i.on ? 'checked' : ''} aria-label="Tính ${esc(i.name)}"><i></i></label></td>
      <td><b>${esc(i.name)}</b>${i.nodata || i.id === 'n-ac'
        ? `<small class="bmeta">${esc(i.room)} · <input class="qty" id="bq-${i.id}" type="number" min="0" step="any" placeholder="nhập" value="${i.qty ?? ''}" data-a="budgetQty" data-args="${attr({ id: i.id })}" aria-label="Số lượng ${esc(i.name)}"> ${esc(i.unit)}</small>${!i.nodata ? `<details class="bdetail"><summary aria-label="Xem chi tiết ${esc(i.name)}">Chi tiết</summary><small class="bdetail-body">${i.qty.toLocaleString('vi-VN')} ${esc(i.unit)} × ${i.rateK.toLocaleString('vi-VN')} tr${i.assume ? ` · ${esc(i.assume)}` : ''}</small></details>` : ''}`
        : `<details class="bdetail"><summary aria-label="Xem chi tiết ${esc(i.name)}"><span>${esc(i.room)}</span></summary><small class="bdetail-body">${i.qty.toLocaleString('vi-VN')} ${esc(i.unit)} × ${i.rateK.toLocaleString('vi-VN')} tr${i.assume ? ` · ${esc(i.assume)}` : ''}</small></details>`}${!i.on && i.offNote ? `<small class="boff">${esc(i.offNote)}</small>` : ''}</td>
      <td>${i.nodata ? '<small>Nhập số để tính</small>' : approx(i.mid)}</td></tr>`).join('')}</tbody></table></div>`).join('')}
  </div>
  <details class="card howcalc"><summary>Đã gồm / chưa gồm những gì?</summary>
    <p class="fine"><b>Đã gồm:</b> ${esc(Object.keys(groups).map((sc) => SCOPES[sc].label).join(', ') || '—')} (vật tư + công lắp đặt, đã bao gồm VAT).</p>
    <p class="fine"><b>Chưa gồm:</b></p>
    <ul class="fine">${r.excluded.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="fine">${esc(r.source.note)} Cập nhật ${esc(r.source.asOf)}.</p>
  </details>
  <div class="actions-bar">
    ${fbBar('budget', 'estimate', { q: 'Sát dự kiến?', label: 'Ước tính tổng' })}
    ${btn('Tải bảng Excel', 'budgetExport')}
    ${shareBtn('budget', { title: `Chi phí làm nhà tôi: ${approx(t.total.mid)}`, sub: `Dòng ${LEVELS[b.level].label} · ${r.area.value} m² · ước tính đã gồm VAT` })}
  </div>
  ${nextStep('budget', h)}
  ${versions.length > 1 ? `<details class="card versions"><summary><b>Bản đã lưu (${versions.length})</b></summary>${versions.slice().reverse().map((v) => `<div class="vrow"><b>v${v.n}</b> ${esc(v.label)} <small>${when(v.at)}</small>${btn('Dùng lại', 'revert', { kind: 'budget', id: v.id }, 'tiny')}</div>`).join('')}</details>` : ''}`;
}
// Con số tổng luôn nói rõ nó tính cho bao nhiêu m²; số giả định/đọc từ mặt bằng có nút “sửa” nhảy tới ô diện tích.
const areaLine = (h, a) => a.assumed
  ? `<span class="area-basis assumed">Giả định ${a.value} m² — <label for="f-areaApartment" class="linklike">sửa</label></span>`
  : a.fromDoc ? `<span class="area-basis">Theo mặt bằng ${a.value} m² — <label for="f-areaApartment" class="linklike">sửa</label></span>`
  : `<span class="area-basis">Cho ${a.value} m²</span>`;
const sum = (items, k) => { const c = items.filter((i) => i.on && !i.nodata); return c.length ? c.reduce((s, i) => s + i[k], 0) : null; };
const diff = (d) => `${d >= 0 ? '+' : '−'}${money(Math.abs(d))}`;
export { srcBadge };
