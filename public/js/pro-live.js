// JEGA Pro — chế độ dữ liệu thật (đã đăng nhập email và có hồ sơ đối tác trên server).
// Hộp thư yêu cầu, lead (che định danh đến khi mở khóa), mở khóa bằng credit, phản hồi/báo giá, sổ credit, đồng hồ SLA 4 giờ làm việc.
import * as S from './store.js';
import { A } from './actions.js';
import { api, net, onNet, msgOf, refreshMe } from './api.js';
import { LEAD_MODES, MAX_SLOTS, modeOf } from './lead-access.js';
import { esc, btn, attr, when, vnd } from './ui.js';
import * as PL from './pro-leads.js';
import { stageTrack, stageLabel, canMove, END } from './stages.js';
import { docSlots, proState } from './pro.js';
import { TIERS, GRADES, MIN_COST, priceAt, SIGNALS } from './lead-price.js';
import { PACKS, CREDIT_VND } from './credit-packs.js';

export const PR = { me: null, inbox: null, leads: null, credits: null, loadedAt: 0, loading: false, err: null, q: { leads: '', requests: '', quotes: '', credits: '' } };
let prAccountId = null;
onNet(() => {
  const id = net.me?.id || null;
  if (id === prAccountId) return;
  prAccountId = id;
  PR.me = null; PR.inbox = null; PR.leads = null; PR.credits = null; PR.loadedAt = 0; PR.err = null;
});
// Tài liệu xác minh trên server (pro/me trả kèm; tải lên/xóa trả danh sách mới).
export const docs = () => PR.me?.docs || [];
export const setDocs = (d) => { if (PR.me) PR.me.docs = d; S.touch('ui'); };

// Ô tìm trong danh sách (lọc ngay trên máy, không phân biệt dấu).
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
A.proSearch = ({ k, value }) => { PR.q[k] = value || ''; S.touch('ui'); return {}; };
const searchBox = (k, ph) => `<input type="search" id="pro-q-${k}" class="lsearch" placeholder="${ph}" value="${esc(PR.q[k])}" data-a="proSearch" data-live data-args="${attr({ k })}" aria-label="${ph}">`;
const strs = (o, d = 0) => (o == null ? [] : typeof o !== 'object' ? [String(o)] : d > 3 ? [] : Object.values(o).flatMap((v) => strs(v, d + 1)));
const hit = (k, ...vals) => { const q = norm(PR.q[k]).trim(); return !q || q.split(/\s+/).every((w) => norm(vals.flatMap((v) => strs(v)).join(' ')).includes(w)); };
const none = (k, all) => (PR.q[k] && all ? `<p class="fine">Không có kết quả cho “${esc(PR.q[k])}”.</p>` : '');
export const active = () => net.available && !!net.me?.email && !!PR.me?.pro;
// Chưa biết tài khoản có hồ sơ hay chưa (lần tải đầu): vẫn hiện đủ tab, nội dung hiện “Đang tải…”.
export const pending = () => net.available && !!net.me?.email && !PR.me;

export async function load(force = false) {
  if (S.ui.proReload) { force = true; S.ui.proReload = false; }
  if (!net.me?.email || PR.loading || (!force && Date.now() - PR.loadedAt < 30e3)) return;
  const myId = net.me.id;
  PR.loading = true; PR.loadedAt = Date.now();
  const me = await api('pro/me');
  if (net.me?.id !== myId) { PR.loading = false; return; }
  if (me.ok) { PR.me = me.data; PR.err = null; }
  else { PR.err = msgOf(me); if (me.status === 401 || me.status === 403) PR.me = null; }   // lỗi tạm thời: giữ dữ liệu cũ
  S.touch('ui');   // hiện ngay các tab, phần còn lại tải sau
  if (PR.me?.pro) {
    S.db.pro.remote = { id: PR.me.pro.id };
    // Bản nháp trên máy phải là của đúng hồ sơ này (đổi tài khoản/nhận hồ sơ có sẵn → nạp từ server, không ghi đè bằng nháp trống).
    const d = S.db.pro.profile;
    if (d?.name && !d.serverId) { d.serverId = PR.me.pro.id; S.persist(); }          // nháp vừa xuất bản từ máy này: giữ nguyên (còn logo, ảnh, MST)
    else if (d?.serverId !== PR.me.pro.id) { S.db.pro.profile = draftFrom(PR.me.pro); S.db.pro.published = PR.me.pro.published ? S.db.pro.profile : null; S.persist(); }
    // Đã gỡ / chưa gửi trên server thì máy này cũng không coi là đã công khai.
    if (!PR.me.pro.published && S.db.pro.published) { S.db.pro.published = null; S.persist(); }
    const [ib, ld, cr] = await Promise.all([api('pro/inbox'), api('pro/leads'), api('pro/credits')]);
    if (net.me?.id !== myId) { PR.loading = false; return; }
    if (ib.ok) PR.inbox = ib.data.requests; else PR.inbox ||= [];
    if (ld.ok) PR.leads = ld.data.leads; else PR.leads ||= [];
    if (cr.ok) { PR.credits = cr.data; resumeTopup(); } else PR.credits ||= { balance: 0, ledger: [] };
  } else if (PR.me) {
    const ld = await api('pro/leads');   // chưa có hồ sơ: xem trước bảng lead
    if (net.me?.id !== myId) { PR.loading = false; return; }
    PR.leads = ld.ok ? ld.data.leads : PR.leads || [];
  }
  PR.loading = false;
  S.touch('ui');
}

export function draftFrom(p) {
  const pf = p.profile || {}, b = Array.isArray(p.budget) ? p.budget : null;
  return { serverId: p.id, name: p.name, type: (p.types || [])[0] || '', areas: p.areas || [], styles: p.styles || [], homeTypes: p.homeTypes || [],
    cats: pf.cats || p.fields || [], intro: p.bio || '', strengths: pf.strengths || '', catalog: (pf.catalog || []).map((c, i) => ({ id: 'c' + i, ...c })),
    budgetMin: b ? String(b[0] || '') : '', budgetMax: b && b[1] < 99999 ? String(b[1]) : '',
    logo: p.avatar || null, cover: pf.cover || null, company: pf.company || '', founded: pf.founded || '', team: pf.team || '', website: pf.website || '',
    projectsDone: pf.projectsDone || '', warranty: pf.warranty || '', taxCode: p.taxCode || '', internalNote: p.internalNote || '',
    portfolio: ((p.portfolio || []).length ? p.portfolio : p.projects || []).map((x, i) => {
      const imgs = (x.images || []).length ? x.images : x.img || x.cover ? [x.img || x.cover] : [];
      return { id: 'pf' + i, ...x, imgs, img: imgs[0] || null };
    }), updatedAt: 0 };
}

const after = async (r, ok) => { if (!r.ok) return { msg: msgOf(r) }; await load(true); return { msg: ok }; };
A.proLiveUnlock = async ({ id }) => after(await api(`pro/requests/${id}/unlock`, { method: 'POST', body: {} }), 'Đã mở. Liên hệ khách trong 4 giờ làm việc.');
// Báo lead sai (48 giờ sau khi mở) → JEGA duyệt → hoàn credit.
const REPORT_REASONS = { wrong_phone: 'Sai số / không liên lạc được', duplicate: 'Trùng khách đã có', no_need: 'Khách không có nhu cầu' };
A.proLiveReport = async ({ id, reason, note }) => after(await api(`pro/requests/${id}/report`, { method: 'POST', body: { reason, note } }), 'Đã gửi. Flexfit kiểm tra và hoàn credit nếu đúng.');
A.proLiveRespond = async ({ id, message }) => after(await api(`pro/requests/${id}/respond`, { method: 'POST', body: { message } }), 'Đã gửi phản hồi cho khách.');
A.proLiveQuote = async (form) => {
  const lines = {}, notes = {};
  for (const [k, v] of Object.entries(form)) { if (k.startsWith('p_') && v !== '') lines[k.slice(2)] = Number(v); if (k.startsWith('n_') && v) notes[k.slice(2)] = v; }
  const quote = { lines, notes, vat: Number(form.vat) || 0, shipping: Number(form.shipping) || 0, install: Number(form.install) || 0, leadTime: form.leadTime, warranty: form.warranty };
  return after(await api(`pro/requests/${form.id}/respond`, { method: 'POST', body: { message: form.note || null, quote } }), 'Đã gửi báo giá.');
};
A.proLiveStage = async ({ id, stage }) => after(await api(`pro/requests/${id}/stage`, { method: 'POST', body: { stage } }), `Đã chuyển: ${stageLabel(stage, 'lead', 'pro')}.`);
A.proClaim = async ({ proId, consent }) => {
  const r = await api('pro/claim', { method: 'POST', body: { proId, consent: consent !== false } });
  if (r.ok) await refreshMe();
  return after(r, consent === false ? 'Đã ghi nhận. Hồ sơ được ẩn khỏi danh bạ.' : 'Đã nhận hồ sơ. Chào mừng bạn đến Flexfit Pro!');
};
A.proReload = async () => { await load(true); return {}; };

// Email đăng nhập khác email trong danh bạ: tự tìm hồ sơ cũ theo tên hoặc SĐT → xin nhận. JEGA gọi xác nhận rồi gửi link nhận tới email này.
const CF = { q: '', hits: null, sent: {} };
A.proClaimFind = async ({ value }) => {
  const q = (CF.q = String(value || '')).trim();
  if (q.length < 3) { CF.hits = null; S.touch('ui'); return {}; }
  const r = await api('pro/claimable?q=' + encodeURIComponent(q));
  if (CF.q.trim() === q) { CF.hits = r.ok ? r.data.pros : []; S.touch('ui'); }
  return {};
};
A.proClaimRequest = async ({ proId, phone }) => {
  const r = await api('pro/claim-request', { method: 'POST', body: { proId, phone } });
  if (!r.ok) return { msg: msgOf(r) };
  CF.sent[proId] = true; S.touch('ui');
  return { msg: 'Đã gửi. Flexfit sẽ gọi xác nhận rồi gửi link nhận hồ sơ tới email của bạn.' };
};
const pcardOf = (p, act) => `<div class="pcard">${p.avatar ? `<img class="plogo" src="${esc(p.avatar)}" alt="">` : `<span class="plogo ph">${esc(p.name[0])}</span>`}<div><b>${esc(p.name)}</b><small>${esc(p.province || '')}</small></div>${act}</div>`;
function claimFinder() {
  const hits = CF.hits;
  return `<details class="claim-find"${CF.q ? ' open' : ''}><summary>Đã có hồ sơ trên Flexfit nhưng không thấy?</summary>
    <input type="search" id="pro-claim-q" class="lsearch" placeholder="Tên văn phòng / công ty hoặc SĐT" value="${esc(CF.q)}" data-a="proClaimFind" data-live aria-label="Tìm hồ sơ của bạn">
    ${hits === null ? '' : !hits.length ? '<p class="fine">Không thấy hồ sơ nào.</p>' : hits.map((p) => p.requested || CF.sent[p.id] ? pcardOf(p, '<span class="tag ok">Đã gửi yêu cầu</span>')
      : `${pcardOf(p, '')}<form data-form="proClaimRequest" class="claim-req"><input type="hidden" name="proId" value="${esc(p.id)}"><input name="phone" type="tel" inputmode="tel" placeholder="SĐT của bạn" aria-label="SĐT liên hệ"><button class="small primary">Hồ sơ của tôi</button></form>`).join('')}
  </details>`;
}

// ---------- tiện ích hiển thị ----------
// Lead khóa vì khách/JEGA đã chọn đơn vị khác → ghi rõ trên thẻ (không chỉ ở tooltip).
const LOCK = { direct: 'Khách đã chỉ định đơn vị', not_chosen: 'Khách đã chỉ định đơn vị', not_picked: 'Flexfit đã chọn 3 đơn vị', full: 'Đủ 3 đơn vị' };
const KIND = { consult: 'Tư vấn', quote: 'Báo giá', lead: 'Tìm chuyên gia', combo_voucher: 'Combo · Voucher', combo_b2b: 'Combo B2B' };
const MESTAT = { pending: ['Chờ bạn phản hồi', 'warn'], responded: ['Đã phản hồi', 'ok'], expired: ['Quá hạn — mất slot', 'bad'], declined: ['Khách đã chọn bên khác', ''], withdrawn: ['Khách đã hủy', ''] };
function sla(me) {
  if (!me || me.status !== 'pending' || !me.deadlineAt) return '';
  const left = (Date.parse(me.deadlineAt) - Date.now()) / 36e5;
  const d = new Date(me.deadlineAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  return `<span class="sla ${left < 0 ? 'late' : left < 1 ? 'soon' : ''}" title="SLA ${net.slaHours} giờ làm việc">⏱ Hạn phản hồi ${d}</span>`;
}
// Giá mở liên hệ do server tính (core.mjs leadCost / DIRECT_UNLOCK_COST) và gửi kèm từng yêu cầu — không tính lại ở đây.
const unlockCost = (r) => r.cost ?? '…';
const budgetText = (b) => (Array.isArray(b) ? `${b[0]}–${b[1]} triệu` : 'Chưa rõ');
const meTag = (r) => (r.me ? `<span class="tag ${MESTAT[r.me.status]?.[1] || ''}">${MESTAT[r.me.status]?.[0] || r.me.status}</span>` : '');
const contactBlock = (r) => !r.contact ? '<p class="fine">Khách chưa để thông tin liên hệ — Flexfit sẽ kết nối.</p>'
  : r.contact.masked || !r.unlocked ? `<p class="fine">Liên hệ: <b>${esc(r.contact.name || 'Khách hàng')}</b>${[r.contact.phone, r.contact.email].filter(Boolean).map((x) => ` · ${esc(x)}`).join('')} <span class="lmask">đã che</span></p>`
  : r.contact.note ? `<p class="fine">${esc(r.contact.note)}</p>`
  : `<p>Liên hệ: <b>${esc(r.contact.name || '')}</b> · ${r.contact.phone ? `<a href="tel:${esc(r.contact.phone)}">${esc(r.contact.phone)}</a>` : ''} ${esc(r.contact.email || '')}</p>`;
const respondForm = (r) => r.me && ['pending', 'responded'].includes(r.me.status) ? `<form data-form="proLiveRespond" class="mini"><input type="hidden" name="id" value="${esc(r.id)}">
  <textarea name="message" rows="2" required placeholder="${r.me.status === 'pending' ? 'Chào anh/chị, em là … — em gọi lại lúc …' : 'Nhắn thêm cho khách'}"></textarea><button class="primary small">${r.me.status === 'pending' ? 'Gửi phản hồi' : 'Gửi thêm'}</button></form>` : '';

// Lộ trình với khách + nút chuyển bước kế tiếp (đã mở liên hệ mới bấm được "Đã liên hệ").
const KINDK = (r) => (r.kind === 'quote' ? 'quote' : r.kind === 'consult' ? 'consult' : 'lead');
function stageBox(r) {
  if (!r.me) return '';
  const st = r.me.stage || 'sent', k = KINDK(r), live = ['pending', 'responded'].includes(r.me.status) && !END.includes(st);
  const next = st === 'sent' || st === 'seen' ? (r.unlocked ? 'contacted' : null) : st === 'contacted' ? 'consulting' : st === 'consulting' ? 'won' : null;
  const acts = live ? [next && canMove(st, next) ? btn(next === 'contacted' ? '✓ Đã gọi khách' : `✓ ${stageLabel(next, k, 'pro')}`, 'proLiveStage', { id: r.id, stage: next }, 'small primary') : '',
    ['contacted', 'consulting'].includes(st) ? btn('Thất bại', 'proLiveStage', { id: r.id, stage: 'lost' }, 'small ghost') : '',
    !r.unlocked && (st === 'sent' || st === 'seen') ? '<span class="fine">Mở liên hệ để gọi khách.</span>' : ''].join('') : '';
  return `${stageTrack({ ...r.me, status: r.me.status }, k, 'pro')}${acts ? `<div class="stage-acts">${acts}</div>` : ''}`;
}

function head(title) {
  return `<div class="row between"><h1>${title}</h1><span class="row">${btn('Tải lại', 'proReload', {}, 'small ghost')}</span></div>`;
}

// Trạng thái hồ sơ + xác minh luôn nằm ở Tổng quan (không còn tab Xác minh riêng).
function verifyCard() {
  const st = proState(), p = PR.me.pro;
  const say = { draft: 'Tải hồ sơ năng lực rồi bấm “Gửi Flexfit duyệt” — khách thấy hồ sơ sau khi Flexfit xác minh.', off: 'Hồ sơ đã gỡ khỏi danh bạ. Bấm “Gửi Flexfit duyệt” ở Hồ sơ của tôi để hiện lại.',
    pending: 'Flexfit đang kiểm tra tài liệu. Khách thấy hồ sơ ngay khi xác minh xong.', rejected: st.note ? `Flexfit cần bổ sung: ${st.note}` : 'Flexfit cần bổ sung tài liệu.', live: '' }[st.k];
  const terms = p.terms?.ok ? '' : `<p class="notice">Chưa cam kết Điều khoản dịch vụ & SLA. <a href="#/pro/profile">Đọc và cam kết →</a></p>`;
  const body = `${say ? `<p class="${st.k === 'rejected' ? 'notice' : 'fine'}">${esc(say)}</p>` : ''}${terms}${docSlots()}`;
  return `<section class="card vstate ${st.k}"><div class="row between"><div><small>Hồ sơ · ${esc(p.name)}</small><h3><span class="tag ${st.cls}">${st.label}</span>${p.verified ? ' <span class="tag ok">✓ Đã xác minh</span>' : ''}</h3></div>
    <a class="button small${st.k === 'draft' || st.k === 'rejected' ? ' primary' : ''}" href="#/pro/profile">${st.k === 'draft' || st.k === 'rejected' || st.k === 'off' ? 'Hoàn thiện & gửi duyệt →' : 'Sửa hồ sơ →'}</a></div>
    ${st.k === 'live' ? `<details class="vdocs"><summary>Tài liệu xác minh (${docs().length})</summary>${body}</details>` : body}</section>`;
}
export function overview() {
  const p = PR.me.pro, ib = PR.inbox || [];
  const pending = ib.filter((r) => r.me?.status === 'pending');
  return `${head('Tổng quan')}
  ${verifyCard()}
  <div class="kpis"><div><small>Chờ bạn phản hồi</small><b>${pending.length}</b><span>trong ${net.slaHours} giờ làm việc</span></div>
    <div><small>Phản hồi đúng hạn</small><b>${p.responses || 0}</b><span>${p.slaMisses ? `${p.slaMisses} lần trễ` : 'chưa trễ lần nào'}</span></div>
    <div><small>Lead đang mở</small><b>${(PR.leads || []).length}</b><span><a href="#/pro/leads">Xem hồ sơ khách →</a></span></div>
    <div><small>Credit</small><b>${PR.credits?.balance ?? 0}</b><span><a href="#/pro/credits">Sổ credit →</a></span></div></div>
  <p class="notice">Phản hồi khách trong <b>${net.slaHours} giờ làm việc</b> (T2–T6 8:00–17:30, T7 8:00–12:00). Quá hạn: mất slot và giảm điểm uy tín khi Flexfit chọn đơn vị cho khách.</p>
  <div class="card"><h3>Cần phản hồi</h3>${pending.map((r) => `<div class="vrow"><b>${esc(r.code || r.id.slice(0, 8))}</b> ${KIND[r.kind]} ${sla(r.me)} <a href="#/pro/leads/${esc(r.id)}?from=req">Mở →</a></div>`).join('') || '<p class="fine">Không có yêu cầu đang chờ.</p>'}</div>`;
}

export function requests() {
  const all = PR.inbox || [];
  const ib = all.filter((r) => hit('requests', r.code, KIND[r.kind], MESTAT[r.me?.status]?.[0], r.lead, r.home?.facts, r.contact, r.note));
  return `${head('Khách & yêu cầu')}
  ${all.length ? `<div class="dir-filter">${searchBox('requests', 'Tìm mã, khu vực, loại nhà, tên khách…')}</div>${none('requests', !ib.length)}` : ''}
  ${ib.map((r) => { const n = PL.fromServer(r); const vcode = r.scope?.voucherCode; return `<div class="card req"><div class="row between"><div><b>${esc(r.code || r.id.slice(0, 8))}</b> · ${vcode ? `<span class="tag ok">Combo · Voucher ${esc(vcode)}</span>` : KIND[r.kind] || r.kind}${r.kind === 'lead' ? ` · ${esc(LEAD_MODES[modeOf(r.mode)].label)}` : ''} <small>${when(Date.parse(r.createdAt))}</small></div>
      <span class="row">${sla(r.me)} ${meTag(r)}</span></div>
    ${reqSummary(n)}
    ${productsBox(r)}
    ${stageBox(r)}
    ${contactBlock(r)}
    <div class="row">${!r.unlocked && r.me && ['pending', 'responded'].includes(r.me.status) ? btn(`Mở liên hệ (${unlockCost(r)} credit)`, 'proLiveUnlock', { id: r.id }, 'small') : ''}
      <a class="button small" href="#/pro/leads/${esc(r.id)}?from=req">Xem hồ sơ khách →</a>${r.items.length && r.me && ['pending', 'responded'].includes(r.me.status) ? '<a class="button small ghost" href="#/pro/quotes">Báo giá theo danh mục →</a>' : ''}</div>
    ${r.myResponses.map((x) => `<div class="reply mine"><small>${when(Date.parse(x.at))}</small><p>${esc(x.body?.message || 'Đã gửi báo giá')}${x.amount_vnd ? ` · ${vnd(x.amount_vnd)}` : ''}</p></div>`).join('')}
    ${respondForm(r)}</div>`; }).join('') || (all.length ? '' : '<p class="fine">Chưa có yêu cầu mới gửi tới hồ sơ của bạn.</p>')}`;
}
// Yêu cầu báo giá theo sản phẩm (thử đồ, thẻ sản phẩm): ảnh, mã, link từng mẫu + ảnh khách đã thử trong phòng (C3).
function productsBox(r) {
  const its = (r.items || []).filter((i) => i.img || i.url || i.supplierKey);
  if (r.kind !== 'quote' || (!its.length && !r.tryon)) return '';
  return `<div class="rprods">${r.tryon ? `<figure class="rtry"><img src="/api/v1/pro/requests/${esc(r.id)}/tryon" alt="Ảnh khách đã thử" loading="lazy"><figcaption>Khách đã thử trong phòng</figcaption></figure>` : ''}
    ${its.map((i) => `<div class="rprod">${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ph"></span>'}<div><b>${esc(i.desc || '')}</b>
      <small>${esc([i.sku, i.brand && i.brand !== i.supplier ? i.brand : ''].filter(Boolean).join(' · '))}</small>${/^https?:\/\//.test(i.url || '') ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">Xem trang sản phẩm ↗</a>` : ''}</div></div>`).join('')}</div>`;
}
// Tóm tắt hồ sơ khách trong thẻ yêu cầu: ảnh + thông số chính + lời khách.
function reqSummary(n) {
  const sp = PL.specs(n).slice(0, 6), im = (n.images || []).slice(0, 4);
  return `<div class="rsum">${im.length ? `<div class="rimgs">${im.map((m) => `<img src="${esc(m.src)}" alt="${esc(m.label || '')}" title="${esc(m.label || '')}" loading="lazy">`).join('')}</div>` : ''}
    <div><p><b>${esc(n.homeType || 'Nhà ở')} · ${esc(n.title)}</b></p>${sp.length ? `<p class="fine">${sp.map(([, v]) => esc(v)).join(' · ')}</p>` : ''}${n.quote ? `<p>“${esc(n.quote)}”</p>` : ''}</div></div>`;
}

export function quotes() {
  const open = (PR.inbox || []).filter((r) => r.items.length && r.me && ['pending', 'responded'].includes(r.me.status));
  const ib = open.filter((r) => hit('quotes', r.code, r.lead, r.home?.facts, r.items.map((i) => [i.desc, i.room])));
  return `${head('Báo giá')}<p class="fine">Báo giá theo đúng danh mục khách gửi. Khách so sánh từng dòng với các bên khác.</p>
  ${open.length > 1 ? `<div class="dir-filter">${searchBox('quotes', 'Tìm mã yêu cầu, hạng mục, phòng…')}</div>${none('quotes', !ib.length)}` : ''}
  ${ib.map((r) => { const prev = r.myResponses.at(-1)?.body?.quote || {}; return `<form class="card" data-form="proLiveQuote"><input type="hidden" name="id" value="${esc(r.id)}">
    <div class="row between"><b>${esc(r.code || r.id.slice(0, 8))}</b>${sla(r.me)}</div>
    <table class="tbl"><tr><th>Hạng mục</th><th>SL</th><th>Đơn giá (đ)</th><th>Ghi chú</th></tr>${r.items.map((i) => `<tr><td>${esc(i.desc || '')} <small>${esc(i.room || '')}</small></td><td>${i.qty ?? '?'} ${esc(i.unit || '')}</td><td><input name="p_${esc(i.id)}" type="number" min="0" value="${prev.lines?.[i.id] ?? ''}"></td><td><input name="n_${esc(i.id)}" value="${esc(prev.notes?.[i.id] || '')}" placeholder="vật liệu, quy cách…"></td></tr>`).join('')}</table>
    <div class="row"><label>VAT (đ)<input name="vat" type="number" min="0" value="${prev.vat || ''}"></label><label>Vận chuyển (đ)<input name="shipping" type="number" min="0" value="${prev.shipping || ''}"></label><label>Lắp đặt (đ)<input name="install" type="number" min="0" value="${prev.install || ''}"></label>
      <label>Thời gian thực hiện<input name="leadTime" value="${esc(prev.leadTime || '')}"></label><label>Bảo hành<input name="warranty" value="${esc(prev.warranty || '')}"></label></div>
    <label>Lời nhắn <input name="note"></label><button class="primary">${r.myResponses.length ? 'Cập nhật báo giá' : 'Gửi báo giá'}</button></form>`; }).join('') || (open.length ? '' : '<p class="fine">Chưa có yêu cầu báo giá đang mở.</p>')}`;
}

export function leads() {
  const every = (PR.leads || []).map((l) => ({ l, n: PL.fromServer(l) }));
  const all = every.filter(({ l, n }) => hit('leads', l.code, n, l.lead));
  const blocked = !PR.me?.pro ? 'Bạn đang xem trước — tạo hồ sơ, tải hồ sơ năng lực và gửi Flexfit duyệt để mở liên hệ khách. <a href="#/pro/profile">Tạo hồ sơ →</a>'
    : !PR.me.pro.verified && (PR.me.pro.source === 'pro' || ['pending', 'rejected'].includes(PR.me.pro.verifyStatus)) ? 'Hồ sơ của bạn chưa được Flexfit xác minh — xác minh xong mới mở được liên hệ khách. <a href="#/pro">Xem trạng thái →</a>'
    : !PR.me.pro.terms?.ok ? 'Bạn chưa cam kết Điều khoản dịch vụ & SLA — cam kết xong mới mở được liên hệ khách. <a href="#/pro/profile">Đọc và cam kết →</a>' : '';
  return `${head('Khách hàng tiềm năng')}
  <p class="fine">Xem miễn phí toàn bộ hồ sơ khách. Số điện thoại, email, địa chỉ được che — dùng credit để mở.</p>
  ${blocked ? `<p class="notice">${blocked}</p>` : ''}
  <div class="dir-filter">${searchBox('leads', 'Tìm khu vực, loại nhà, phong cách, mã…')}</div>
  <h2 class="lsec">Đang mở <small>${all.length}${PR.q.leads && every.length ? ` / ${every.length}` : ''}</small></h2>
  <div class="lgrid">${all.map(({ l, n }) => PL.card(n, `<span class="row">${meTag(l)}${l.unlocked ? '<span class="tag ok">Đã mở</span>' : `<span class="lmode m-${modeOf(l.mode)}" title="${esc(l.access.reason || '')}">${l.access.ok ? `✓ ${l.price?.grade ? `Hạng ${l.price.grade} · ` : ''}${l.cost} credit` : LOCK[l.access.code] ? `🔒 ${LOCK[l.access.code]}` : `🔒 ${l.cost} credit`}</span>`}</span>`)).join('') || '<p class="fine">Chưa có nhu cầu mới đang mở. Flexfit báo bạn ngay khi có khách phù hợp.</p>'}</div>`;
}

export function leadDetail(id) {
  const l = (PR.leads || []).find((x) => x.id === id) || (PR.inbox || []).find((x) => x.id === id);
  const back = location.hash.includes('from=req') ? ['#/pro/requests', 'Khách & yêu cầu'] : ['#/pro/leads', 'Khách hàng tiềm năng'];
  if (!l) return `<a class="back" href="${back[0]}">← ${back[1]}</a><h1>${PR.loading ? 'Đang tải…' : 'Không tìm thấy'}</h1>`;
  const n = PL.fromServer(l);
  const acc = l.access || { ok: !!l.me, reason: '' };
  const aside = l.unlocked ? '' : acc.ok ? `<div class="lunlock"><b>${l.cost ?? unlockCost(l)} credit</b><small>Số dư: ${PR.credits?.balance ?? 0}${acc.reason ? ` · ${esc(acc.reason)}` : ''}</small></div>${priceWhy(l)}${(PR.credits?.balance ?? 0) < (l.cost ?? 0) ? `<p class="notice">Thiếu ${l.cost - (PR.credits?.balance ?? 0)} credit để mở lead này. <a href="#/pro/credits">Nạp credit →</a></p>` : btn(`Mở liên hệ (−${l.cost ?? unlockCost(l)} credit)`, 'proLiveUnlock', { id: l.id }, 'primary')}
      <p class="fine">Mở một lần, xem lại không trừ thêm. Sau khi mở, bạn có ${net.slaHours} giờ làm việc để liên hệ khách.</p>`
      : `<div class="lunlock locked"><b>🔒 Chưa được mở</b><small>${esc(acc.reason || '')}</small></div>${priceWhy(l)}<p class="fine">Không trừ credit khi chưa đủ quyền mở.</p>`;
  return `<a class="back" href="${back[0]}">← ${back[1]}</a>
  <div class="lhead"><span class="lid">${esc(n.code)}</span> ${meTag(l)} ${sla(l.me)}<h1>${esc(n.homeType || 'Nhà ở')} · ${esc(n.title)}</h1>
    <p class="lloc">📍 ${esc([n.district, n.city].filter(Boolean).join(', ') || 'Chưa rõ')}${l ? ` · ${when(Date.parse(l.createdAt))}` : ''}</p></div>
  <div class="ldetail"><div>${PL.profileBody(n)}${l ? respondForm(l) : ''}</div>
  <aside class="card lcontact"><h3>Thông tin liên hệ</h3>${PL.contactHtml(n)}${aside}${l?.unlocked ? reportBox(l) : ''}${l?.me ? `<h3>Tiến độ</h3>${stageBox(l)}` : ''}</aside></div>`;
}
const REPORT_STATUS = { pending: 'Đã báo lead sai · Flexfit đang kiểm tra', refunded: 'Đã hoàn credit', rejected: 'Flexfit không hoàn credit cho lead này' };
function reportBox(l) {
  if (l.report) return `<p class="fine report-st ${esc(l.report.status)}">⚑ ${esc(REPORT_STATUS[l.report.status] || '')} (${esc(REPORT_REASONS[l.report.reason] || '')})</p>`;
  if (!l.canReport) return '';
  return `<details class="report-lead"><summary>Lead sai? Báo Flexfit để hoàn credit</summary>
    <form data-form="proLiveReport"><input type="hidden" name="id" value="${esc(l.id)}">
      ${Object.entries(REPORT_REASONS).map(([k, v], i) => `<label class="check"><input type="radio" name="reason" value="${k}" ${i ? '' : 'required'}> ${esc(v)}</label>`).join('')}
      <input name="note" maxlength="300" placeholder="Ghi chú (không bắt buộc)">
      <button class="small">Gửi báo cáo</button><p class="fine">Trong 48 giờ sau khi mở. <a href="#/pro/rules">Luật lead</a></p></form></details>`;
}

// Luật lead (JL-31/32): khi nào là lead đủ điều kiện, giá tính thế nào, báo sai & hoàn credit — công khai cho đối tác.
export function rules() {
  return `<h1>Luật lead</h1>
  <div class="card"><h3>Lead đủ điều kiện</h3><ul>
    <li>Khách đã xác thực số điện thoại qua Zalo.</li><li>Có tỉnh/thành và tên dự án / địa chỉ.</li><li>Có hạng mục cần làm (thiết kế, thi công, báo giá…).</li>
    <li>Mỗi lead tối đa <b>${MAX_SLOTS} đơn vị</b> cùng nhận.</li></ul></div>
  <div class="card"><h3>Giá mở liên hệ</h3><p class="fine">Lead càng rõ nhu cầu, giá càng cao. Giá = bậc ngân sách × hạng lead.</p>
    <div class="tblwrap"><table class="tbl"><tr><th>Ngân sách khách</th>${GRADES.map((g) => `<th>Hạng ${g.id}<br><small>${esc(g.label)}</small></th>`).join('')}</tr>
    ${TIERS.map((t) => `<tr><td>${esc(t.label)}</td>${GRADES.map((g) => `<td>${priceAt(t, g.id)} credit</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="fine">Hạng tính theo điểm (tối đa 10): A từ ${GRADES[0].min} điểm, B từ ${GRADES[1].min} điểm.</p>
    <ul class="fine">${SIGNALS.map(([pt, label]) => `<li>+${pt} · ${esc(label)}</li>`).join('')}</ul>
    <p class="fine">1 credit = ${CREDIT_VND.toLocaleString('vi-VN')}đ. Đối tác mới được tặng 20 credit khi tạo hồ sơ.</p></div>
  <div class="card"><h3>Báo lead sai & hoàn credit</h3><ul>
    <li>Trong <b>48 giờ</b> sau khi mở, bấm “Lead sai?” ở màn chi tiết khách.</li>
    <li>Lý do được nhận: ${Object.values(REPORT_REASONS).map(esc).join(' · ')}.</li>
    <li>Flexfit kiểm tra và <b>hoàn đủ số credit</b> đã trừ nếu đúng.</li></ul></div>
  <div class="card"><h3>Hạn phản hồi</h3><p>Liên hệ khách trong <b>${net.slaHours} giờ làm việc</b> (T2–T6 8:00–17:30, T7 8:00–12:00). Quá hạn: mất slot và giảm điểm uy tín.</p></div>`;
}

// Vì sao lead có giá này: bậc ngân sách × hạng chất lượng (public/js/lead-price.js).
function priceWhy(l) {
  const p = l.price; if (!p) return '';
  return `<div class="lprice"><small>Ngân sách ${esc(p.tier.toLowerCase())} · hạng ${p.grade}: <b>${l.cost}</b> credit</small>
    <span class="tag ${p.grade === 'A' ? 'ok' : p.grade === 'B' ? 'warn' : ''}">Hạng ${p.grade} · ${esc(p.gradeLabel)}</span>
    ${p.hits.length ? `<small class="fine">${p.hits.map((h) => '✓ ' + esc(h)).join(' · ')}</small>` : ''}</div>`;
}
// Bảng giá đầy đủ (trang Credit) — cùng số liệu server dùng để trừ.
const priceTable = () => `<details class="card lprices"><summary><b>Cách tính giá mở liên hệ</b> <small class="fine">tối thiểu ${MIN_COST} credit</small></summary>
  <table class="tbl"><tr><th>Ngân sách khách</th>${GRADES.slice().reverse().map((g) => `<th>Hạng ${g.id}</th>`).join('')}</tr>
    ${TIERS.map((t) => `<tr><td>${esc(t.label)}</td>${GRADES.slice().reverse().map((g) => `<td>${priceAt(t, g.id)}</td>`).join('')}</tr>`).join('')}</table>
  <p class="fine">Hồ sơ khách càng rõ (có mặt bằng, cần làm sớm, cho số điện thoại…) thì hạng càng cao.</p></details>`;

const REASON = { lead_refund: 'Hoàn credit lead sai', welcome: 'Tặng khi tạo hồ sơ', lead_unlock: 'Mở lead', request_unlock: 'Mở yêu cầu', admin_grant: 'Flexfit tặng', admin_transfer: 'Nạp chuyển khoản', admin_debit: 'Flexfit điều chỉnh', payos_topup: 'Nạp qua QR', plan_month: 'Gói NCC tháng', plan_reset: 'Thu credit gói tháng trước', plan_expire: 'Hết hạn gói tháng' };

// ---------- Nạp credit qua QR PayOS ----------
// TU.order: đơn đang chờ thanh toán (có mã QR); TU.hidden: đơn đã đóng bảng QR; TU.done: vừa cộng xong (hiện 1 thông báo).
const TU = { order: null, hidden: null, done: null, busy: false, tick: 0 };
const QR_JS = 'vendor/qrcode-generator-1.4.4/qrcode.min.js';   // bản chép từ cdnjs, xem public/vendor/README.md
let qrLib = null;
const loadQr = () => (qrLib ||= window.qrcode ? Promise.resolve(window.qrcode) : new Promise((res, rej) => {
  const sc = document.createElement('script'); sc.src = QR_JS; sc.onload = () => res(window.qrcode); sc.onerror = () => { qrLib = null; rej(); }; document.head.appendChild(sc);
}));
function qrSvg(text) {
  const lib = window.qrcode;
  if (!lib) { loadQr().then(() => S.touch('ui')).catch(() => {}); return '<div class="qr-wait">Đang tạo mã QR…</div>'; }
  lib.stringToBytes = lib.stringToBytesFuncs['UTF-8'];
  const qr = lib(0, 'M'); qr.addData(text); qr.make();
  return qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true, alt: 'Mã QR chuyển khoản' });
}
const isLive = (o) => o && o.status === 'pending' && o.qr && Date.parse(o.expiresAt) > Date.now();
function resumeTopup() {
  const os = PR.credits?.orders || [];
  if (TU.order && !os.some((o) => o.code === TU.order.code && isLive(o))) TU.order = null;
  if (!TU.order) TU.order = os.find(isLive) || null;
}
const left = (exp) => {
  const s = Math.max(0, Math.round((Date.parse(exp) - Date.now()) / 1000));
  return s ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : 'đã hết hạn';
};
// Hỏi server đơn đã được thanh toán chưa (server tra thẳng PayOS).
async function check() {
  const o = TU.order;
  if (!o || TU.busy) return;
  TU.busy = true;
  const r = await api(`pro/credits/orders/${o.code}`);
  TU.busy = false;
  if (!r.ok || TU.order?.code !== o.code) return;
  const n = r.data.order;
  if (n.status === 'paid') { TU.order = null; TU.done = { credits: n.credits, code: n.code }; await load(true); }
  else if (n.status !== 'pending') { TU.order = null; await load(true); }
}
// Một nhịp mỗi giây: đếm ngược trên bảng QR; mỗi 5 giây kiểm tra thanh toán khi đang ở JEGA Pro.
if (typeof window !== 'undefined') setInterval(() => {
  const el = document.getElementById('qr-left');
  if (el) el.textContent = left(el.dataset.exp);
  if (TU.order && ++TU.tick % 5 === 0 && !document.hidden && /^#\/?pro/.test(location.hash)) check();
}, 1000);

A.proTopup = async ({ pack }) => {
  const r = await api('pro/credits/orders', { method: 'POST', body: { pack } });
  if (!r.ok) return { msg: msgOf(r) };
  TU.order = r.data.order; TU.hidden = null; TU.done = null;
  const os = PR.credits?.orders || [];
  if (PR.credits && !os.some((o) => o.code === TU.order.code)) PR.credits.orders = [TU.order, ...os];
  loadQr().then(() => S.touch('ui')).catch(() => {});
  S.touch('ui');
  return {};
};
// Gói NCC tháng (nhà cung cấp): cùng bảng QR với nạp credit, trả xong → đặt lại credit gói + thêm 1 tháng.
A.proPlanBuy = async () => {
  const r = await api('pro/plan/order', { method: 'POST', body: {} });
  if (!r.ok) return { msg: msgOf(r) };
  TU.order = r.data.order; TU.hidden = null; TU.done = null;
  const os = PR.credits?.orders || [];
  if (PR.credits && !os.some((o) => o.code === TU.order.code)) PR.credits.orders = [TU.order, ...os];
  loadQr().then(() => S.touch('ui')).catch(() => {});
  S.touch('ui');
  return {};
};
A.proTopupShow = ({ code }) => { const o = (PR.credits?.orders || []).find((x) => x.code === code); if (o) { TU.order = o; TU.hidden = null; S.touch('ui'); } return {}; };
A.proTopupHide = () => { TU.hidden = TU.order?.code || null; S.touch('ui'); return {}; };
A.proTopupCancel = async ({ code }) => {
  const r = await api(`pro/credits/orders/${code}/cancel`, { method: 'POST', body: {} });
  if (!r.ok) return { msg: msgOf(r) };
  const paid = r.data.order.status === 'paid';
  TU.order = null; if (paid) TU.done = { credits: r.data.order.credits, code };
  await load(true);
  return { msg: paid ? 'Tiền đã vào — đã cộng credit.' : 'Đã hủy mã QR.' };
};
A.proTopupCheck = async () => { await check(); return TU.order ? { msg: 'Chưa nhận được tiền. Flexfit tự kiểm tra lại mỗi vài giây.' } : {}; };

const vn = (n) => Number(n).toLocaleString('vi-VN') + ' đ';
// Nạp credit cạnh số dư: 3 gói chia đều ô, nội dung đủ (tên, giảm giá, số credit, giá) nhưng cỡ nhỏ.
function packs(c) {
  return `<div class="topup mini"><small>Nạp credit <span class="fine">· 1 credit = ${vn(CREDIT_VND)} · quét QR, cộng ngay khi nhận tiền</span></small>
    <div class="packs">${(c.packs || PACKS).map((p) => `<div class="pack ${p.id === 'vip' ? 'hot' : ''}">
      <div class="pack-h"><b>${esc(p.name)}</b>${p.discount ? `<span class="tag ok">−${Math.round(p.discount * 100)}%</span>` : ''}</div>
      <div class="pack-c"><b>${p.credits.toLocaleString('vi-VN')}</b> credit</div>
      <div class="pack-p">${p.discount ? `<s>${vn(p.list)}</s>` : ''}<b>${vn(p.price)}</b></div>
      ${c.payReady ? btn('Nạp', 'proTopup', { pack: p.id }, `small${p.id === 'vip' ? ' primary' : ''}`) : ''}</div>`).join('')}</div>
    ${c.payReady ? '' : '<small class="fine">Nạp qua QR đang tạm tắt — liên hệ Flexfit để nạp bằng chuyển khoản.</small>'}</div>`;
}
function qrPanel() {
  const o = TU.order;
  if (!isLive(o) || TU.hidden === o.code) return '';
  const row = (k, v, copy) => `<div><small>${k}</small><b>${esc(v)}</b>${copy && v ? `<button type="button" class="small ghost" data-a="proCopy" data-args="${attr({ text: v })}">Chép</button>` : ''}</div>`;
  return `<div class="qr-overlay" role="dialog" aria-modal="true" aria-label="Quét mã QR để nạp credit"><div class="card qrbox">
    <div class="qr-h"><h3>Gói ${esc(o.name)} · ${o.credits.toLocaleString('vi-VN')} credit</h3>${btn('×', 'proTopupHide', {}, 'small ghost')}</div>
    <div class="qr-body"><div class="qr-img">${qrSvg(o.qr)}</div>
      <div class="qr-info">${row('Số tiền', vn(o.amount))}${row('Nội dung', o.description, true)}${row('Số tài khoản', o.bank?.accountNumber || '', true)}${row('Chủ tài khoản', o.bank?.accountName || '')}
        <p class="fine">Mở app ngân hàng → quét mã. Giữ nguyên số tiền và nội dung.</p>
        <p class="qr-exp">Mã còn hiệu lực <b id="qr-left" data-exp="${esc(o.expiresAt)}">${left(o.expiresAt)}</b></p>
        <p class="qr-wait-line"><span class="dot"></span> Đang chờ thanh toán…</p></div></div>
    <div class="row">${btn('Tôi đã chuyển khoản', 'proTopupCheck', {}, 'primary')}${o.checkoutUrl ? `<a class="button ghost small" href="${esc(o.checkoutUrl)}" target="_blank" rel="noopener">Trang thanh toán PayOS ↗</a>` : ''}${btn('Hủy mã', 'proTopupCancel', { code: o.code }, 'small ghost')}</div>
  </div></div>`;
}
A.proCopy = async ({ text }) => { try { await navigator.clipboard.writeText(text); return { msg: 'Đã chép.' }; } catch { return { msg: text }; } };
const OSTAT = { pending: ['Chờ thanh toán', 'warn'], paid: ['Đã cộng', 'ok'], cancelled: ['Đã hủy', ''], expired: ['Hết hạn', ''] };
function orderList(c) {
  const os = c.orders || [];
  if (!os.length) return '';
  return `<details class="card" ${os.some(isLive) ? 'open' : ''}><summary><b>Lệnh nạp gần đây</b></summary><table class="tbl"><tr><th>Thời gian</th><th>Gói</th><th>Số tiền</th><th>Credit</th><th>Trạng thái</th></tr>
    ${os.map((o) => `<tr><td>${when(Date.parse(o.createdAt))}</td><td>${esc(o.name)}</td><td>${vn(o.amount)}</td><td>+${o.credits}</td>
      <td><span class="tag ${OSTAT[o.status]?.[1] || ''}">${OSTAT[o.status]?.[0] || esc(o.status)}</span>${isLive(o) ? ' ' + btn('Hiện QR', 'proTopupShow', { code: o.code }, 'small ghost') : ''}</td></tr>`).join('')}</table></details>`;
}

// Nhà cung cấp: gói tháng (giá JEGA đặt) gồm N credit, mỗi yêu cầu mở liên hệ trừ cố định. Chưa có gói → chưa mở được liên hệ khách.
export function planBox() {
  const n = PR.me?.ncc; if (!n) return '';
  const s = PR.me.planSettings || {}, pl = n.plan || {};
  const until = pl.paidUntil ? new Date(pl.paidUntil).toLocaleDateString('vi-VN') : '';
  const t = s.today || { price: s.priceVnd, list: s.priceVnd }, d = (x) => (x ? x.split('-').reverse().join('/') : '');
  const vn = (x) => Number(x).toLocaleString('vi-VN') + ' đ';
  const price = !t.price ? 'Flexfit sẽ báo giá' : t.promo ? `<s>${vn(t.list)}</s> ${vn(t.price)} / tháng<small class="fine">ưu đãi tới ${d(s.promoTo)}</small>`
    : `${vn(t.price)} / tháng${t.upcoming ? `<small class="fine">từ ${d(s.promoFrom)}: ${vn(s.promoVnd)}/tháng</small>` : ''}`;
  return `<section class="card ncc-plan ${pl.active ? 'on' : ''}"><div class="row between"><div><small>Gói nhà cung cấp</small>
      <h3>${pl.active ? `Còn hạn tới ${esc(until)} · còn ${pl.left} credit gói` : 'Chưa có gói tháng'}</h3>
      <p class="fine">${s.credits || 100} credit mỗi tháng · ${s.perRequest || 5} credit mỗi yêu cầu · credit gói không cộng dồn sang tháng sau${pl.active ? '' : ' · cần gói để mở liên hệ khách'}</p></div>
    <div class="ncc-buy"><b>${price}</b>${t.price && PR.credits?.payReady !== false ? btn(pl.active ? 'Gia hạn' : 'Mua gói tháng', 'proPlanBuy', {}, 'small primary') : ''}</div></div></section>`;
}
export function credits() {
  const c = PR.credits || { balance: 0, ledger: [] };
  const code = (ref) => (PR.inbox || []).concat(PR.leads || []).find((r) => r.id === ref)?.code || '';
  const rows = c.ledger.filter((t) => hit('credits', REASON[t.reason] || t.reason, t.ref, code(t.ref), when(Date.parse(t.at))));
  const done = TU.done ? `<p class="notice ok">✓ Đã nhận tiền — cộng ${TU.done.credits.toLocaleString('vi-VN')} credit vào tài khoản.</p>` : '';
  return `${head('Credit & giao dịch')}${done}${planBox()}<div class="credit-top"><div class="kpis"><div><small>Số dư</small><b>${c.balance}</b><span>credit</span></div></div>${packs(c)}</div>
  ${qrPanel()}${orderList(c)}
  ${PR.me?.ncc ? '' : priceTable()}
  ${c.ledger.length > 5 ? `<div class="dir-filter">${searchBox('credits', 'Tìm loại giao dịch, mã yêu cầu…')}</div>` : ''}
  <table class="tbl"><tr><th>Thời gian</th><th>Loại</th><th>Yêu cầu</th><th>Credit</th><th>Số dư</th></tr>${rows.map((t) => `<tr><td>${when(Date.parse(t.at))}</td><td>${esc(REASON[t.reason] || t.reason)}</td><td>${code(t.ref) ? `<a href="#/pro/leads/${esc(t.ref)}?from=req">${esc(code(t.ref))}</a>` : esc(/^[0-9a-f-]{36}$/.test(t.ref || '') ? '' : t.ref || '')}</td><td>${t.delta > 0 ? '+' : ''}${t.delta}</td><td>${t.balance}</td></tr>`).join('') || `<tr><td colspan="5" class="fine">${PR.q.credits ? 'Không có kết quả.' : 'Chưa có giao dịch.'}</td></tr>`}</table>`;
}

// Đăng nhập / chưa có hồ sơ: lời mời + hồ sơ có thể nhận (email trùng hồ sơ trong danh bạ).
export function gate(loginHtml) {
  if (!net.available) return '';
  // Email đã có mật khẩu: không có mã gửi về → nói rõ để đối tác không tưởng bị lỗi.
  if (!net.me?.email) return S.ui.login?.step === 'password'
    ? `<div class="card pro-gate"><h3>Nhập mật khẩu</h3>${loginHtml}</div>`
    : `<div class="card pro-gate"><h3>Đăng nhập Flexfit Pro</h3><p class="fine">Đã có hồ sơ Flexfit? Dùng email đã đăng ký.</p>${loginHtml}</div>`;
  const cl = PR.me?.claimable || [];
  if (PR.me && !PR.me.pro) return `<div class="card pro-gate"><h3>Chào ${esc(net.me.email)}</h3>
    ${cl.length ? `<p>Hồ sơ này có phải của bạn?</p>${cl.map((p) => `<div class="pcard">${p.avatar ? `<img class="plogo" src="${esc(p.avatar)}" alt="">` : `<span class="plogo ph">${esc(p.name[0])}</span>`}<div><b>${esc(p.name)}</b><small>${esc(p.province || '')}</small></div>
      <div class="pact">${btn('Đúng, nhận hồ sơ', 'proClaim', { proId: p.id }, 'small primary')}${btn('Không đồng ý hiển thị', 'proClaim', { proId: p.id, consent: false }, 'small ghost')}</div></div>`).join('')}
      <p class="fine">Nhận hồ sơ = đồng ý để Flexfit giới thiệu khách và liên hệ bạn. Không đồng ý thì hồ sơ được ẩn khỏi danh bạ.</p>` : ''}
    ${claimFinder()}
    <p class="fine">${cl.length ? 'Hoặc tạo' : 'Tạo'} hồ sơ mới ở “Hồ sơ của tôi”, tải hồ sơ năng lực rồi bấm “Gửi Flexfit duyệt”. <a href="#/pro/leads">Xem trước khách đang tìm người làm${PR.leads?.length ? ` (${PR.leads.length})` : ''} →</a></p></div>`;
  return '';
}
