import { projectLabel } from '../flexfit-stats.js';
// Bước 5 — Tìm người làm: khách chọn 1 trong 3 cách, gọi bằng lời của chủ nhà. PA2 "JEGA gợi ý 3 đơn vị" là mặc định, khuyến nghị.
// Phương án khách chọn quyết định đơn vị nào được dùng credit mở lead ở JEGA Pro (luật chung ở lead-access.js).
import * as S from '../store.js';
import { A, run, allPartners, planShare } from '../actions.js';
import { needLogin, needLoginWithPhone } from '../gate.js';
import { appliedArea } from '../engines.js';
import { factInput } from './home.js';
import { LEAD_MODES, MAX_SLOTS, jegaRank, slots, decline, reputation, modeOf } from '../lead-access.js';
import { esc, btn, attr, img } from '../ui.js';
import { stageTrack } from '../stages.js';
import { vote } from '../feedback.js';
import { expertById, directoryPartners, nameOf as prettyName } from './directory.js';
import * as Sync from '../sync.js';
import { api, net, loggedIn, ensureSession } from '../api.js';
import { contactFields, knownPhone, contactMissing, saveContact } from '../contact-form.js';
import { partner as PT } from '../partner.js';
import { putFile, validate as validateFile } from '../files.js';

// Trang đối tác white-label độc quyền nhóm KTS + nhà thầu (B2): chỉ một đơn vị là đối tác, không có 3 cách chọn, không danh bạ.
export const partnerOnly = () => !!(PT?.exclusivePros && PT.proId);
function lockToPartner(e) {
  if (!partnerOnly()) return;
  e.mode = 'self'; e.picked = true;
  if (e.chosen.length !== 1 || e.chosen[0] !== PT.proId) { e.chosen = [PT.proId]; e.declined = (e.declined || []).filter((x) => x !== PT.proId); }
}

// KTS và nhà thầu là một nhóm chung ('any'); giữ 2 loại cũ để lead đã gửi trước đây vẫn đọc được.
const TYPES = { any: 'KTS, nhà thầu', build: 'Đơn vị thi công', architect: 'Kiến trúc sư', contractor: 'Nhà thầu thi công' };

// Lead dựng từ hồ sơ nhà — cùng hình dạng với lead mẫu để Pro và luật slot dùng chung.
export function homeLead(h = S.home()) {
  const f = (k) => h.facts[k]?.value;
  const br = f('budgetRange'), lvl = S.latest('budget', h)?.data?.total;
  const budget = Array.isArray(br) ? br : lvl?.low != null ? [lvl.low, lvl.high] : null;
  const e = h.flows.experts;
  return {
    id: 'KH-' + h.id.slice(-6).toUpperCase(), homeId: h.id, live: true, city: f('location') || '', budget,
    style: S.chosen('style', h)?.data?.portrait?.primary || f('stylePrimary') || '', partnerType: e.partnerType, mode: modeOf(e.mode),
  };
}
// Ảnh chụp nhu cầu gửi kèm lead (đủ để đối tác hiểu, không gồm định danh).
export function leadPayload(h = S.home()) {
  const f = (k) => h.facts[k]?.value, base = homeLead(h);
  return { city: base.city, budget: base.budget, style: base.style, homeType: f('homeType') || null, area: appliedArea(h.facts).value || null, plan: planShare(h),
    bedrooms: Number(f('bedrooms')) || null, timeline: f('timeline') || null, title: f('name') || null, needs: f('needs') || [],
    household: [f('members') && `${f('members')} người`, f('kids') && 'có trẻ nhỏ', f('elderly') && 'có người lớn tuổi'].filter(Boolean).join(', ') || null };
}
// Đơn vị có thể nhận lead: hồ sơ Pro đang soạn/xuất bản trên máy này + chuyên gia trong danh bạ (hoặc hồ sơ mẫu nếu chưa có danh bạ).
export function leadPartners() {
  const pro = S.db.pro.published || S.db.pro.profile;
  const me = pro ? [{ ...pro, id: 'pro-me', self: true, demo: false }] : [];
  const mine = S.db.pro.remote?.id;   // hồ sơ của chính mình đã có dạng 'pro-me' → không đếm hai lần
  const real = directoryPartners().filter((x) => x.id !== mine);   // có danh bạ thật thì dùng danh bạ; chưa tải được thì quay về hồ sơ mẫu
  return [...me, ...real];   // không bao giờ dùng hồ sơ mẫu cho nhu cầu thật của khách
}
const nameOf = (id) => leadPartners().find((p) => p.id === id)?.name || allPartners().find((p) => p.id === id)?.name || expertById(id)?.name || id;

// ---------- Hành động ----------
// Chưa bấm phương án nào thì chưa hiện gì bên dưới 3 lựa chọn. Bấm xong cuộn thẳng tới phần của phương án đó:
// 1 Tự chọn → danh bạ chuyên gia; 2 JEGA chọn giúp → 3 đơn vị được đề xuất; 3 Nhận đề nghị → form gửi.
export const expertsPicked = (e = S.home().flows.experts) => !!(e.picked || e.confirmed);
export const showDirectory = (e = S.home().flows.experts) => !partnerOnly() && expertsPicked(e) && modeOf(e.mode) === 'self';
A.expertsChooseAgain = () => { S.home().flows.experts.picked = false; S.touch(); return {}; };
A.expertsMode = ({ mode }, via) => {
  const h = S.home(), e = h.flows.experts;
  if (!LEAD_MODES[mode]) return {};
  if (e.confirmed && !e.serverId && !e.pushError) return { msg: 'Yêu cầu trước đang chờ gửi.' };
  S.ui.scrollTo = mode === 'self' ? '#pro-directory' : '.lead-panel'; S.ui.scrollAny = true;
  if (e.mode === mode && expertsPicked(e)) { S.touch(); return {}; }
  S.mutate('Chọn cách tìm người làm', { via, target: LEAD_MODES[mode].label }, () => { if (e.mode !== mode) { e.mode = mode; e.confirmed = false; } e.picked = true; });
  if (!partnerOnly() && via === 'button' && mode !== 'self' && knownPhone() && !e.confirmed) {
    return A.expertsConfirm({ consent: 'on', phone: knownPhone() }, via);
  }
  return {};
};
A.expertsType = ({ type }) => { const e = S.home().flows.experts; if (TYPES[type]) { e.partnerType = type; S.touch(); } return {}; };
// Chốt phương án: từ lúc này lead hiện cho JEGA Pro theo đúng luật của phương án.
A.expertsConfirm = async ({ consent, ...form }, via) => {
  const h = S.home(), e = h.flows.experts;
  lockToPartner(e);
  const attachment = form.attachment?.size ? form.attachment : null;
  const note = String(form.note || '').trim().slice(0, 1000);
  const followUp = partnerOnly() && !!(e.serverId || e.pushError || form.followUp);
  if (followUp && !note && !attachment) return { msg: 'Hãy nhập mô tả mới hoặc chọn ảnh/mặt bằng.' };
  if (attachment) { const invalid = validateFile(attachment); if (invalid) return { msg: invalid }; }
  // Kiểm tra form trước, rồi mới xác thực SĐT: khách đã gõ SĐT ở form thì hộp đăng nhập chỉ hỏi mã 6 số (gửi qua Zalo).
  if (!consent) return { msg: 'Bạn tick “Đồng ý” trước nhé.' };
  if (e.mode === 'self' && !e.chosen.length) return { msg: 'Bạn chọn ít nhất 1 đơn vị nhé.' };
  { const miss = contactMissing(form); if (miss) return { msg: miss }; }
  if (PT?.slug !== 'flexfit') { const miss = placeMissing(h); if (miss) { S.ui.scrollTo = '.place-box'; S.ui.scrollAny = true; return { msg: miss }; } }
  if (partnerOnly()) {
    // Trang Flexfit gửi lead bằng phiên khách ẩn danh; SĐT liên hệ vẫn bắt buộc nhưng không xác thực OTP.
    if (net.available && !await ensureSession()) return { msg: 'Chưa kết nối được máy chủ. Bạn thử lại khi có mạng nhé.' };
  } else {
    if (!loggedIn()) saveContact(form);   // giữ tên/SĐT khách vừa gõ, đăng nhập xong form vẽ lại vẫn còn
    { const g = await needLoginWithPhone('connect', () => run('expertsConfirm', { consent, ...form }, via), form.phone || S.db.account.phone); if (g) return g; }
  }
  if (S.home() !== h) return { msg: 'Hồ sơ nhà đã thay đổi. Bạn mở lại hồ sơ muốn gửi nhé.' };
  if (e.confirmed && !e.serverId && !e.pushError) return { msg: 'Yêu cầu trước đang chờ gửi.' };
  const contact = saveContact(form);
  const attachmentMeta = attachment ? { docId: S.uid('lead-file'), name: String(attachment.name || 'Ảnh mặt bằng').slice(0, 120) } : null;
  if (attachmentMeta) { try { await putFile(attachmentMeta.docId, attachment); } catch { return { msg: 'Chưa lưu được tệp đính kèm. Bạn thử chọn lại nhé.' }; } }
  S.mutate('Đăng nhu cầu tìm người làm', { via, target: LEAD_MODES[e.mode].label, undoable: false }, () => {
    if (PT?.slug === 'flexfit' && form.location !== undefined && form.location !== h.facts.location?.value)
      S.setFact('location', form.location, 'user', {}, h);
    if (e.serverId || e.pushError) {
      // Lần gửi đã được tiếp nhận. Yêu cầu mới dùng mã riêng, còn thử lại khi mất mạng giữ nguyên mã.
      delete e.code;
      delete e.serverId;
      delete e.remote;
      e.registered = [];
      e.declined = [];
    }
    e.code ||= 'LD-' + crypto.randomUUID().slice(0, 18).toUpperCase();
    e.confirmed = true; e.at = Date.now(); e.payload = { ...leadPayload(h), note, followUp, hasAttachment: !!attachment }; e.attachment = attachmentMeta; e.pushError = null; e.contact = contact;
  });
  S.track('send', 'experts', { mode: e.mode });
  if (Sync.canSend()) await Sync.flush(h, { quiet: true });
  if (partnerOnly() && S.home() === h && (e.serverId || e.pushError)) {
    S.ui.scrollTo = e.serverId ? '.lead-panel .sent-box' : '.lead-panel .notice';
    S.ui.scrollAny = true;
  }
  return { msg: e.serverId ? `Đã gửi. Mã yêu cầu: ${e.code}`
    : e.pushError || 'Đã lưu yêu cầu và đang chờ gửi.' };
};
A.expertsRetry = () => { const h = S.home(); h.flows.experts.pushError = null; S.touch(); if (Sync.canSend()) Sync.flush(h); return {}; };
// PA1: khách tự chỉ định đơn vị (từ danh sách gợi ý hoặc danh bạ).
A.expertsChoose = ({ id }, via) => {
  const e = S.home().flows.experts;
  if (e.chosen.includes(id)) return {};
  S.mutate('Chọn đơn vị', { via, target: nameOf(id) }, () => { e.chosen.push(id); e.declined = e.declined.filter((x) => x !== id); });
  if (e.confirmed && e.serverId && net.me) api(`requests/${e.serverId}/choose`, { method: 'POST', body: { proId: id } }).then((r) => {
    if (r.ok && e.confirmed && e.serverId === r.data.request.id) { Sync.applyLead(e, r.data); S.touch(); }
  });
  return { msg: `Đã chọn ${nameOf(id)}.` };
};
// Từ chối: slot mở lại cho bên khác (jega: đơn vị kế tiếp được chỉ định; open: bên khác được đăng ký; self: bạn chọn bên khác).
A.expertsDecline = ({ id }, via) => {
  const h = S.home(), e = h.flows.experts;
  S.mutate('Từ chối đơn vị', { via, target: nameOf(id) }, () => Object.assign(e, decline(e, id)));
  if (e.serverId) Sync.declineLead(h, id).then((ok) => ok && S.touch());
  S.track('feedback', 'experts', { v: -1, ref: id });
  return { msg: e.mode === 'jega' ? `Đã bỏ ${nameOf(id)} — Flexfit thay đơn vị phù hợp khác.` : `Đã bỏ ${nameOf(id)}.` };
};

// Chỉ tỉnh/thành là bắt buộc khi kết nối người làm (02/12: bỏ ô dự án/địa chỉ cho khách đỡ phải điền) (đối tác cần biết nhà ở đâu; JEGA dùng để ghép đúng địa bàn).
export function placeMissing(h = S.home()) {
  if (!h.facts.location?.value) return 'Bạn chọn tỉnh/thành nhà bạn nhé.';
  return '';
}
// Dòng "Nhà bạn ở đâu?" — dòng đầu của khối hỏi thông tin (app.js briefBar). Đã khai (vd. chọn mặt bằng thư viện tự ra tỉnh) thì hiện sẵn, sửa được.
// Tỉnh tự lấy theo dự án của mặt bằng mẫu (nguồn 'doc') là giá trị ĐOÁN, chưa phải khách khai → hỏi xác nhận một lần.
export const locGuess = (h = S.home()) => { const l = h.facts.location; return !!(l?.value && l.source !== 'user' && !l.confirmed); };
A.locationConfirm = (_, via) => { const v = S.home().facts.location?.value; if (!v) return {}; S.mutate('Xác nhận tỉnh/thành', { via, target: v }, (hh) => S.setFact('location', v, 'user', {}, hh)); return {}; };
A.locationChange = () => { setTimeout(() => document.querySelector('.place-box select')?.focus(), 0); return {}; };
// Đối tác là chủ đầu tư (A5, vd. Vinhomes): gợi ý sẵn tên các dự án + tỉnh mặc định (khách xác nhận một lần, vẫn sửa được).
function partnerPlace(h) {
  if (!PT) return { list: '', attr: '' };
  if (PT.province && !h.facts.location?.value) S.setFact('location', PT.province, 'doc', { note: `Theo dự án ${PT.name}` }, h);
  if (!PT.projects?.length) return { list: '', attr: '' };
  return { attr: ' list="partner-projects"', list: `<datalist id="partner-projects">${PT.projects.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>` };
}
// Đã khai tỉnh rồi thì không ghim khối vàng nữa: chỉ còn một dòng nhỏ “📍 Hà Nội · Đổi”.
export const placeDone = (h = S.home()) => !!h.facts.location?.value && !locGuess(h);
export function placeBox(h = S.home()) {
  partnerPlace(h);
  const f = h.facts;
  if (placeDone(h) && S.ui.placeEdit !== f.location.value) return `<div class="place-mini">📍 ${esc(f.location.value)} ${btn('Đổi', 'placeEdit', {}, 'tiny ghost')}</div>`;
  const ask = locGuess(h) ? `<div class="loc-guess">${esc(f.location.note || 'Lấy theo mặt bằng bạn chọn')} — đúng không? ${btn('Đúng', 'locationConfirm', {}, 'tiny primary')} ${btn('Đổi', 'locationChange', {}, 'tiny ghost')}</div>` : '';
  return `<div class="fix-row place-box ${ask ? 'guess' : ''}"><b>Nhà bạn ở tỉnh/thành nào? <em class="req" aria-hidden="true">*</em></b>${ask}
    <div class="place-row one">${factInput('location', { unknown: 'Chọn tỉnh/thành' })}</div></div>`;
}
A.placeEdit = () => { S.ui.placeEdit = S.home().facts.location?.value;   // đổi sang tỉnh khác là tự thu gọn lại
  S.touch(); setTimeout(() => document.querySelector('.place-box select')?.focus(), 0); return {}; };
// Ngân sách: hỏi trong cùng khối thông tin khi khách chưa từng khai (dùng để ghép đúng tầm tiền).
export function budgetRow(h = S.home()) {
  const br = h.facts.budgetRange?.value;
  return `<div class="fix-row"><b>Ngân sách khoảng?</b><div class="chips">${BUDGET_PICK.map(([lo, hi, l]) => { const on = Array.isArray(br) && br[0] === lo && br[1] === hi;
    return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-a="expertsBudget" data-args="${attr({ lo, hi })}">${l}</button>`; }).join('')}</div></div>`;
}
export const needsBudget = (h = S.home()) => !homeLead(h).budget;

// ---------- Giao diện ----------
// Màn cho chủ nhà: chỉ nút, tên, sao. Luật chọn/slot giải thích ở JEGA Pro, không đưa lên đây.
export function renderChoice(h = S.home()) {
  if (partnerOnly()) { lockToPartner(h.flows.experts); return `<section class="experts-choice" aria-label="Kết nối ${esc(PT.name)}">${consultSent(h)}<div class="lead-panel">${panelPartner(h)}</div></section>`; }
  const e = h.flows.experts, mode = modeOf(e.mode), picked = expertsPicked(e);
  const card = (k) => { const on = picked && mode === k, m = LEAD_MODES[k]; return `<button class="lead-mode ${on ? 'on' : ''}" data-a="expertsMode" data-args="${attr({ mode: k })}" aria-pressed="${on}">
      <span class="lm-t"><b>${esc(k === 'open' ? 'Để đơn vị phù hợp tự đăng ký' : m.label)}${m.recommended ? ' <em class="lm-rec">Khuyến nghị</em>' : ''}</b><small>${esc(knownPhone() ? (k === 'jega' ? 'Gửi yêu cầu tư vấn đến tối đa 3 đơn vị phù hợp' : 'Gửi nhu cầu để các đơn vị phù hợp liên hệ') : m.ask)}</small></span></button>`; };
  const panel = picked ? { self: panelSelf, jega: panelJega, open: panelOpen }[mode](h) : '';
  return `<section class="experts-choice" aria-label="Cách tìm chuyên gia">
    ${consultSent(h)}
    ${picked ? (e.confirmed ? '' : btn('← Chọn cách khác', 'expertsChooseAgain', {}, 'ghost small')) : `<h3>Bạn muốn kết nối theo cách nào?</h3><div class="lead-modes">${['jega', 'open'].map(card).join('')}</div>`}
    ${panel.trim() ? `<div class="lead-panel">${panel}</div>` : ''}
  </section>`;
}

// Yêu cầu gửi thẳng 1 đơn vị (nút “Nhận tư vấn” trên thẻ) trong 3 ngày gần đây → thẻ xác nhận ở đầu bước, không lẫn với 3 cách tìm.
export const HOURS_LINE = 'T2–T6 8:00–17:30, T7 sáng';
function consultSent(h) {
  const list = (h.requests || []).filter((r) => r.kind === 'consult' && r.status !== 'cancelled' && Date.now() - r.at < 3 * 864e5);
  if (!list.length) return '';
  return list.slice(-3).reverse().map((r) => { const n = prettyName(r.recipients?.[0]?.name || 'Chuyên gia'), ph = r.contact?.phone;
    return `<div class="sent-box consult-sent"><b>✓ Đã gửi tới ${esc(n)}</b> <small class="fine">· Mã ${esc(r.id)}</small>
      <p>${esc(n)} sẽ gọi ${ph ? `số <b>${esc(ph)}</b>` : 'bạn'} trong <b>4 giờ làm việc</b> (${HOURS_LINE}).</p>
      <div class="row"><a class="button tiny ghost" href="#/home">Xem trong Hồ sơ nhà</a></div></div>`; }).join('');
}

// Gửi xong: nói rõ ai gọi, gọi số nào, trong bao lâu — khách không phải đoán (SLA 4 giờ làm việc, server/sla.mjs).
const status = (e) => {
  if (!e.confirmed) return '';
  if (e.pushError && partnerOnly()) return `<p class="notice" role="alert">${esc(e.pushError)}</p>${consentForm('Gửi cho Flexfit tư vấn', true, true)}`;
  if (e.pushError) return `<p class="notice">${esc(e.pushError)} ${btn('Gửi lại', 'expertsRetry', {}, 'small')}</p>`;
  // Sau khi gửi chỉ còn một việc: chờ chuyên gia liên hệ. Không chèn lời mời sang bước khác ở đây.
  const c = e.contact || {}, via = c.phone ? `số <b>${esc(c.phone)}</b>` : c.email ? `email <b>${esc(c.email)}</b>` : 'thông tin bạn để lại';
  const who = partnerOnly() ? esc(PT.name) : 'chuyên gia';
  return `<div class="sent-box"><b>${e.serverId ? '✓ Đã gửi nhu cầu của bạn' : '✓ Đã lưu · đang gửi'}</b>
    ${e.serverId && e.code ? `<p>Mã yêu cầu: <strong>${esc(e.code)}</strong></p>` : ''}
    <p>Bạn hãy chờ ${who} liên hệ qua ${via} trong <b>4 giờ làm việc</b>.</p>
    <p class="fine">Giờ làm việc: T2–T6 8:00–17:30, T7 8:00–12:00.${partnerOnly() ? '' : ' Nếu chưa ai nhận, Flexfit sẽ liên hệ bạn.'}</p></div>
    ${e.serverId ? `<details class="card" data-key="new-lead-${esc(e.serverId)}"><summary>Gửi nhu cầu mới</summary>${consentForm('Gửi yêu cầu', partnerOnly(), partnerOnly())}</details>` : ''}`;
};
// Phản hồi đơn vị gửi về (từ server).
const replies = (e) => (e.remote?.responses || []).length ? `<div class="replies">${e.remote.responses.map((x) => `<div class="reply"><b>${esc(x.name)}</b><p>${esc(x.body?.message || 'Đã gửi báo giá')}</p></div>`).join('')}</div>` : '';
// Lộ trình với từng đơn vị (stages.js): Đã gửi → Đã nhận thông tin → Đã liên hệ → Đang tư vấn → Ký hợp đồng.
const track = (e, id) => { const r = (e.remote?.recipients || []).find((x) => x.proId === id || (id === 'pro-me' && x.proId === S.db.pro.remote?.id)); return r ? stageTrack(r, 'lead', 'customer') : ''; };
const consentForm = (label, flexfit = false, followUp = false) => `<form data-form="expertsConfirm" class="lead-consent">
  ${followUp ? '<input type="hidden" name="followUp" value="1"><strong>Nhập mô tả mới hoặc đính kèm ảnh/mặt bằng để gửi yêu cầu.</strong>' : ''}
  ${contactFields({ forcePhone: flexfit, leadDetails: flexfit, followUp })}
  <button type="submit" class="primary" ${followUp ? 'disabled' : ''}>${flexfit ? 'Gửi cho Flexfit tư vấn' : label}</button></form>`;
const stars = (p) => p.rating ? `<small class="rep">★ ${p.rating} · ${p.projectsDone || 0} công trình</small>` : '';
// Bấm logo/tên → mở hồ sơ chuyên gia (chỉ với đơn vị có hồ sơ trong danh bạ).
export const flexfitPhotos = Array.from({ length: 13 }, (_, i) => `/assets/flexfit-lead/${i + 1}.webp`);
export function flexfitWork(index) {
  return { cover: flexfitPhotos[index], title: 'Công trình thực tế Flexfit' };
}
const row = (p, act, below = '') => {
  const profile = expertById(p.id);
  const work = PT?.slug === 'flexfit' ? flexfitWork(0) : profile?.projects?.find(project => project.cover);
  const open = profile ? ` data-ui="expert" data-id="${esc(p.id)}" role="button" tabindex="0" aria-label="Xem hồ sơ ${esc(prettyName(p.name))}"` : '';
  const logo = p.avatar ? `<span class="plogo">${img(p.avatar, p.name)}</span>` : `<span class="plogo ph">${esc((p.name || '?')[0])}</span>`;
  return `<div class="pcard${open ? ' link' : ''}"><span class="pp"${open}>${logo}</span><div class="pp"${open}><b>${esc(prettyName(p.name))}</b> ${stars(p)} ${p.verified ? '<small class="ex-ok">✓ Đã xác minh</small>' : ''}<small class="why1">${p.id === 'ex-3373' ? projectLabel + ' · Thiết kế & thi công trọn gói' : esc([...(p.styles || []).slice(0, 2), p.projectsDone ? `${p.projectsDone} dự án` : ''].filter(Boolean).join(' · '))}</small>${open ? '<small class="why1">Xem hồ sơ →</small>' : ''}
  ${(p.reasons || []).length ? `<small class="why1">${p.reasons.map(esc).join(' · ')}</small>` : ''}</div><div class="pact">${act}</div>${work ? `<div class="ptrack" ${open}><img src="${esc(work.cover)}" loading="lazy" alt="" class="brief-cover"><small>${esc(work.title || "Công trình tiêu biểu")}</small></div>` : ""}${below ? `<div class="ptrack">${below}</div>` : ''}</div>`;
};
// Đơn vị mới tạo hồ sơ chưa có trong danh bạ tĩnh → lấy tên server trả về.
const partner = (id) => leadPartners().find((p) => p.id === id) || { name: (S.home().flows.experts.remote?.recipients || []).find((x) => x.proId === id)?.name || nameOf(id) };

// Trang đối tác: một thẻ đối tác + nút chính “Gửi cho <đối tác> tư vấn” (không có nút Bỏ).
function panelPartner(h) {
  const e = h.flows.experts, p = { name: PT.name, avatar: PT.logo || '', ...partner(PT.proId), id: PT.proId };
  if (!p.name || p.name === PT.proId) p.name = PT.name;
  const progress = track(e, PT.proId);
  const profile = `<div class="plist">${row(p, '', PT.slug === 'flexfit' ? '' : progress)}</div>`;
  const form = `${replies(e)}${status(e)}${!e.confirmed ? consentForm(`Gửi cho ${esc(PT.name)} tư vấn`, true) : ''}`;
  return PT.slug === 'flexfit' ? `<div class="ff-inquiry"><div class="ff-inquiry-form"><h1 class="ff-inquiry-title">Gửi nhu cầu cho Flexfit</h1>${progress}${form}</div>${profile}</div>` : profile + form;
}
// Tự chọn: không gợi ý sẵn — khách tìm trong danh bạ bên dưới; ở đây chỉ hiện các đơn vị khách đã chọn.
function panelSelf(h) {
  const e = h.flows.experts;
  const list = e.chosen.map((id) => row(partner(id), btn('Bỏ', 'expertsDecline', { id }, 'tiny ghost'), track(e, id)));
  return `${list.length ? `<div class="plist">${list.join('')}</div>` : ''}
    ${replies(e)}${status(e)}${!e.confirmed && e.chosen.length ? consentForm('Nhận tư vấn miễn phí') : ''}`;
}

// Mốc ngân sách (triệu) để khách bấm chọn nhanh khi chưa từng khai — dùng cho xếp hạng "đúng tầm tiền".
const BUDGET_PICK = [[0, 200, 'Dưới 200 tr'], [200, 500, '200 – 500 tr'], [500, 1000, '500 tr – 1 tỷ'], [1000, 3000, 'Trên 1 tỷ']];
A.expertsBudget = ({ lo, hi }, via) => {
  const p = BUDGET_PICK.find((x) => x[0] === lo && x[1] === hi); if (!p) return {};
  S.mutate('Chọn ngân sách', { via, target: 'Hồ sơ nhà' }, (h) => {
    S.setFact('budgetRange', [lo, hi], 'user', { via: 'experts' }, h);
    S.setFact('budgetHint', p[2], 'user', { via: 'experts' }, h);
  });
  return { msg: `Đã lưu ngân sách ${p[2]}.` };
};

function panelJega(h) {
  const e = h.flows.experts, lead = homeLead(h);
  const assigned = e.remote ? e.remote.recipients.filter((x) => ['pending', 'responded'].includes(x.status)).map((x) => ({ ...partner(x.proId), id: x.proId, name: x.name })) : null;
  const top = assigned || jegaRank(lead, leadPartners(), { exclude: e.declined });
  // Thông tin còn thiếu (ngân sách, phong cách…) hỏi gộp một chỗ ở khối phía trên 3 lựa chọn (app.js briefBar).
  return `${top.length ?`<div class="plist jega-briefs">${top.map((p) => row(p, thumbs(p), track(e, p.id))).join('')}</div>${replies(e)}` : ''}
    ${status(e)}${!e.confirmed && top.length ? consentForm('Nhận tư vấn miễn phí') : ''}`;
}

// 👍 / 👎 trên từng đơn vị JEGA chọn: 👍 ghi nhận (gửi kèm hồ sơ cho đơn vị đó), 👎 bỏ và JEGA tự thay đơn vị phù hợp kế tiếp.
const thumbs = (p) => { const on = vote('experts', p.id)?.v > 0, n = prettyName(p.name);
  return `<span class="pthumbs"><button class="fb-btn ${on ? 'on' : ''}" data-a="feedback" data-args="${attr({ kind: 'experts', ref: p.id, v: 1, label: n })}" aria-pressed="${on}" aria-label="Thích ${esc(n)}" title="Thích">👍</button>
    <button class="fb-btn" data-a="expertsDecline" data-args="${attr({ id: p.id })}" aria-label="Đổi đơn vị khác thay ${esc(n)}" title="Đổi đơn vị khác">👎</button></span>`; };

function panelOpen(h) {
  const e = h.flows.experts, lead = homeLead(h), s = slots(lead, e, leadPartners());
  return `${s.active.length ? `<div class="plist">${s.active.map((id) => row(partner(id), btn('Từ chối', 'expertsDecline', { id }, 'tiny ghost'), track(e, id))).join('')}</div>${replies(e)}` : ''}
    ${status(e)}${!e.confirmed ? consentForm('Nhận tư vấn miễn phí') : ''}`;
}
