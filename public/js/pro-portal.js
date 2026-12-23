// Trang quản trị đối tác living.jega.asia/<slug>/admin (server/v1/portal.mjs, server/partner-page.mjs portalPage):
// khách đến từ living.jega.asia/<slug> — chân dung đầy đủ khách đã chia sẻ, tiến trình xử lý từng yêu cầu, số lượt dùng AI theo tính năng
// (không hiện chi phí), giai đoạn chăm sóc, ghi chú, xuất Excel. Ai được JEGA gán ở Admin → Đối tác nhúng mới mở được.
// Trang chạy riêng (không có khung app của khách): app.js thấy thẻ #portal-config → bootPortal → page().
import * as S from './store.js';
import { A } from './actions.js';
import { api, msgOf, net } from './api.js';
import { esc, attr } from './ui.js';
import { validSlug } from './partner-rules.js';
import * as PL from './pro-leads.js';
import { styleTaste } from './lead-profile.js';
import { stageTrack } from './stages.js';

// Cấu hình trang quản trị do server chèn ({ slug, name, logo }) — null ở mọi trang khác.
export const cfg = (() => { try { return JSON.parse(document.getElementById('portal-config')?.textContent || 'null'); } catch { return null; } })();
export const PO = { mine: null, mineAt: 0, key: null, data: null, detail: null, err: null, loginError: '', loading: false, f: { days: 30, stage: '', q: '', contact: '' } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const adminUrl = (slug, id = '') => `/${slug}/admin${id ? '#/' + id : ''}`;

// Link cũ "#/pro/flexfit[/<mã hồ sơ nhà>]" → { slug, id } (app chuyển sang /flexfit/admin); các mục khác của JEGA Pro → null.
export function parse(r) {
  const [a, slug, id] = String(r || '').split('/');
  return a === 'pro' && validSlug(slug || '') ? { slug, id: UUID.test(id || '') ? id : null } : null;
}

// Các trang đối tác tài khoản này quản trị (admin JEGA: tất cả) — để chuyển nhanh giữa các trang.
export async function loadMine(email, force) {
  if (PO.mineFor !== email) { PO.mine = null; PO.mineAt = 0; PO.mineFor = email; }
  if (!force && (PO.mine || Date.now() - PO.mineAt < 60e3)) return PO.mine || [];
  PO.mineAt = Date.now();
  const r = await api('portal');
  PO.mine = r.ok ? r.data.partners : [];
  S.touch('ui');
  return PO.mine;
}

const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
async function load(slug, id, force) {
  const key = `${slug}|${id || ''}|${qs(PO.f)}|${net.me?.id || ''}`;   // đổi tài khoản → tải lại, không hiện dữ liệu của tài khoản trước
  if (!force && (PO.key === key || PO.loading)) return;
  PO.key = key; PO.loading = true; PO.err = null;
  const r = await api(id ? `portal/${slug}/homes/${id}` : `portal/${slug}?${qs(PO.f)}`);
  PO.loading = false;
  if (PO.key !== key) return;
  if (id) PO.detail = r.ok ? r.data : null; else PO.data = r.ok ? r.data : null;
  PO.err = r.ok ? null : msgOf(r);
  S.touch('ui');
}

A.poFilter = ({ k, value }) => { PO.f[k] = value === true ? '1' : value === false ? '' : value ?? ''; S.touch('ui'); return {}; };
A.poStage = async ({ slug, id, value }) => {
  const r = await api(`portal/${slug}/homes/${id}`, { method: 'POST', body: { stage: value } });
  if (!r.ok) return { msg: msgOf(r) };
  PO.key = null; S.touch('ui');
  return { msg: 'Đã cập nhật giai đoạn.' };
};
A.poNote = async ({ slug, id, note, stage }) => {
  const r = await api(`portal/${slug}/homes/${id}`, { method: 'POST', body: { note: note || '', ...(stage ? { stage } : {}) } });
  if (!r.ok) return { msg: msgOf(r) };
  PO.key = null; S.touch('ui');
  return { msg: 'Đã lưu.' };
};

const ROUTE_VI = { collection: 'Thay combo vào ảnh phòng', estimate3d: 'Khái toán từ ảnh 3D', 'combo-plan': 'Dựng combo từ mặt bằng', copilot: 'Trợ lý chat', space: 'Đọc mặt bằng', render: 'Ảnh 3D', boq: 'Bóc tách khối lượng', detect: 'Nhận diện bản vẽ', match: 'Tìm mẫu tương tự', tryon: 'Thử nội thất' };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const timeFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const day = (t) => (t ? dateFormat.format(new Date(t)) : '—');
const sentAt = (t) => (t ? timeFormat.format(new Date(t)) : '—');
const tile = (n, label) => `<div class="po-tile"><b>${n}</b><span>${label}</span></div>`;
// Đội vận hành JEGA (ops) vào xem như đối tác thấy, không đổi giai đoạn / ghi chú / xuất Excel (lead thuộc đối tác).
const stageSel = (labels, slug, id, cur, ro) => ro ? `<span class="tag">${esc((labels.find(([k]) => k === cur) || [, cur])[1])}</span>` : `<select class="po-stage" data-a="poStage" data-args="${attr({ slug, id })}" aria-label="Giai đoạn">${labels.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const tel = (p) => (p ? (p.includes('•') ? esc(p) : `<a href="tel:${esc(p)}">${esc(p)}</a>`) : '<span class="fine">chưa để lại SĐT</span>');
// Hundredths of a đồng
const rates = { space: 62863, render: 302500, boq: 44879, estimate3d: 44879, collection: 289515, tryon: 37500 };
const money = n => (n / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' đ';
function usageTable(rows, days) {
  let total = 0;
  const lines = rows.map(({ route, calls, units, unknown }) => {
    const price = Object.hasOwn(rates, route) ? rates[route] : null;
    const priced = price != null && Number.isInteger(units);
    const cost = priced ? price * units : 0;
    total += cost;
    const unit = route === 'space' ? 'lượt' : 'ảnh';
    return `<tr><td>${esc(ROUTE_VI[route] || route)}${unknown ? `<br><small>${unknown} lượt chưa rõ số ảnh</small>` : ''}</td>
      <td>${calls}</td><td>${priced ? units + ' ' + unit : '—'}</td>
      <td>${price != null ? money(price) : route === 'copilot' ? 'Trong phí duy trì' : 'Chưa có giá'}</td>
      <td>${priced ? money(cost) : '—'}</td></tr>`;
  }).join('');
  return `<div style="overflow-x:auto"><table class="tbl" style="white-space:nowrap">
    <thead><tr><th>Tính năng</th><th>Lượt</th><th>Số lượng tính phí</th><th>Giá/lượt hoặc ảnh</th><th>Thành tiền</th></tr></thead>
    <tbody>${lines}</tbody><tfoot><tr><th colspan="4">Tổng tiền sử dụng · ${days} ngày (chưa VAT)</th><th>${money(total)}</th></tr>
    ${days === 30 ? `<tr><td colspan="4">Phí duy trì 1 tháng (gồm trợ lý chat)</td><td>${money(350000000)}</td></tr>
    <tr><th colspan="4">Tổng tháng ước tính (chưa VAT)</th><th>${money(total + 350000000)}</th></tr>` : ''}</tfoot></table></div>
    <p class="fine">Chỉ tính lượt thành công có đơn giá và xác định được số lượng. Ảnh 3D không tính bước đọc bố cục.
    ${days === 30 ? '' : 'Chưa gồm phí duy trì 3.500.000 đ/tháng (gồm trợ lý chat).'}</p>`;
}
const aiTable = (rows, withLast) => `<table class="tbl"><tr><th>Tính năng</th><th>Lượt</th>${withLast ? '<th>Lần gần nhất</th>' : ''}</tr>
  ${rows.map((x) => `<tr><td>${esc(ROUTE_VI[x.route] || x.route)}</td><td>${x.calls}</td>${withLast ? `<td>${day(x.lastAt)}</td>` : ''}</tr>`).join('')}</table>`;

// Cả trang /<slug>/admin. sub: phần sau "#/" — '' là danh sách khách, mã hồ sơ nhà là chi tiết một khách.
export function page(sub) {
  const slug = cfg.slug, id = UUID.test(sub || '') ? sub : null;
  if (!net.checked) return '<p class="fine">Đang tải…</p>';
  if (!net.available) return '<div class="card pro-gate"><p>Trang quản trị đang bảo trì. Bạn quay lại sau ít phút nhé.</p></div>';
  const canAdmin = net.me?.adminLogin && net.me?.roles?.some((r) => ['admin', 'ops', 'partner_admin'].includes(r));
  if (!canAdmin) return `<div class="card pro-gate"><h3>Quản trị trang ${esc(cfg.name)}</h3>
    <p class="fine">Đăng nhập bằng tài khoản quản trị Flexfit.</p>
    ${PO.loginError ? `<p class="notice" role="alert">${esc(PO.loginError)}</p>` : ''}
    <form data-form="portalAdminLogin" class="portal-login" autocomplete="on">
      <label><span>Tên tài khoản</span><input name="username" required maxlength="32" autocomplete="username" autocapitalize="none"></label>
      <label><span>Mật khẩu</span><input name="password" type="password" required maxlength="128" autocomplete="current-password"></label>
      <button class="primary">Đăng nhập</button>
    </form></div>`;
  PO.loginError = '';
  loadMine(net.me.id);
  load(slug, id);
  const others = (PO.mine || []).filter((p) => p.slug !== slug);
  const sw = others.length ? `<p class="fine po-switch">Trang khác: ${others.map((p) => `<a href="${adminUrl(p.slug)}">${esc(p.name)}</a>`).join(' · ')}</p>` : '';
  if (PO.err && PO.key?.startsWith(slug + '|')) return `<p class="notice">${esc(PO.err)}</p>${sw}`;
  return (id ? detail(slug, id) : list(slug)) + sw;
}

function list(slug) {
  const d = PO.data;
  if (!d || d.partner.slug !== slug) return '<p class="fine">Đang tải…</p>';
  const s = d.stats, labels = d.stageLabels, f = PO.f;
  return `<div class="po">
  <div class="row between po-head"><h1>Khách của ${esc(d.partner.name)}</h1></div>
  ${d.viewOnly ? '<p class="notice">Bạn đang xem với vai trò Vận hành Flexfit: chỉ xem, SĐT đã che (xem số ở Quản trị Flexfit → Nhu cầu khách).</p>' : ''}
  ${d.partner.live ? '' : '<p class="notice">Trang đối tác đang tắt hoặc đã hết hạn hợp đồng — khách không vào được trang.</p>'}
  <div class="row po-period">${[7, 30, 90].map((n) => `<button class="tiny ${+f.days === n ? 'primary' : 'ghost'}" data-a="poFilter" data-args="${attr({ k: 'days', value: n })}">${n} ngày</button>`).join('')}</div>
  <div class="po-tiles">${tile(s.visitors, 'Khách vào trang')}${tile(s.accounts, 'Tài khoản mới')}${tile(s.contacts, 'Để lại liên hệ')}${tile(s.homes, 'Hồ sơ nhà')}${tile(s.requests, 'Yêu cầu gửi')}${tile(s.aiCalls, 'Lượt dùng AI')}</div>
  ${s.ai.length ? `<details class="po-ai"><summary>Lượt dùng AI theo tính năng</summary>${usageTable(s.ai, d.days)}</details>` : ''}
  <div class="row po-filter">
    <div class="chips">${[['', 'Tất cả'], ...labels].map(([k, l]) => `<button class="chip ${f.stage === k ? 'on' : ''}" data-a="poFilter" data-args="${attr({ k: 'stage', value: k })}">${esc(l)}${k ? ` <small>${d.stages[k] || 0}</small>` : ''}</button>`).join('')}</div>
    <input type="search" id="po-q" class="lsearch" placeholder="Tìm tên, SĐT, khu vực" value="${esc(f.q)}" data-a="poFilter" data-live data-args="${attr({ k: 'q' })}" aria-label="Tìm khách">
    <label class="row fine"><input type="checkbox" ${f.contact ? 'checked' : ''} data-a="poFilter" data-args="${attr({ k: 'contact' })}"> Chỉ khách có liên hệ</label>
    ${d.viewOnly ? '' : `<a class="button small" href="/api/v1/portal/${esc(slug)}/export?${qs({ stage: f.stage, q: f.q, contact: f.contact })}" download>Xuất Excel</a>`}</div>
  <div style="overflow-x:auto"><table class="tbl po-list"><tr><th>Khách</th><th>Xác thực</th><th>Ngôi nhà</th><th>Gu &amp; ngân sách</th><th>Yêu cầu</th><th>Lượt AI</th><th>Giai đoạn</th><th>Gửi gần nhất</th></tr>
  ${d.customers.map((c) => `<tr><td><b>${esc(c.customerName || 'Khách')}</b><br>${tel(c.phone)}<br><a href="${adminUrl(slug, c.id)}">Xem hồ sơ</a></td>
    <td><span class="tag ${c.verified ? 'ok' : 'warn'}">${c.verified ? 'Đã xác thực' : 'Chưa xác thực'}</span></td>
    <td>${esc([c.homeType, c.area && c.area + ' m²', c.city].filter(Boolean).join(' · ') || c.name || '—')}</td>
    <td>${esc([c.style, c.budget].filter(Boolean).join(' · ') || '—')}</td><td>${c.requests || '—'}</td><td>${c.aiCalls || '—'}</td>
    <td>${stageSel(labels, slug, c.id, c.stage, d.viewOnly)}${c.note ? `<small class="who" title="${esc(c.note)}">📝 ${esc(c.note.slice(0, 40))}</small>` : ''}</td><td>${sentAt(c.lastRequestAt)}</td></tr>`).join('')
  || `<tr><td colspan="8" class="fine">Chưa có khách gửi nhu cầu hoặc lưu hồ sơ nhà. ${s.visitors} lượt truy cập và ${s.accounts} tài khoản mới phía trên là số liệu thống kê riêng.</td></tr>`}</table></div></div>`;
}

const KIND = { lead: 'Tìm đơn vị làm nhà', consult: 'Nhờ tư vấn', quote: 'Xin báo giá' };
const REQ_STATUS = { cancelled: 'Khách đã hủy' };
function requestCard(r) {
  const who = r.recipients || [];
  return `<div class="po-req"><div class="row between"><div><b>${esc(r.code || r.id.slice(0, 8))}</b> · ${esc(KIND[r.kind] || r.kind)} <small class="fine">gửi ${sentAt(r.createdAt)}</small></div>
    ${REQ_STATUS[r.status] ? `<span class="tag">${esc(REQ_STATUS[r.status])}</span>` : ''}</div>
    ${r.note ? `<p>${esc(r.note)}</p>` : ''}
    ${who.length ? who.map((x) => `<div class="po-rec"><b>${esc(x.name)}</b>${x.respondedAt ? ` <small class="fine">· phản hồi ${day(x.respondedAt)}</small>` : x.deadlineAt && x.status === 'pending' ? ` <small class="fine">· hạn phản hồi ${new Date(x.deadlineAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</small>` : ''}
      ${stageTrack({ stage: x.stage, stageLog: x.stageLog, status: x.status }, r.kind, 'customer')}</div>`).join('')
    : '<p class="fine">Chưa giao cho đơn vị nào.</p>'}</div>`;
}

function detail(slug, id) {
  const d = PO.detail;
  if (!d || d.customer.id !== id) return '<p class="fine">Đang tải…</p>';
  const c = d.customer;
  const facts = c.facts || {};
  const brief = c.brief && typeof c.brief === 'object' ? { ...c.brief } : {};
  if (!brief.style && c.styleAnswers) {
    const answers = c.styleAnswers;
    const taste = styleTaste({ flows: { style: { answers: { ...answers,
      photos: Array.isArray(answers.photos) ? answers.photos : [],
      rejected: Array.isArray(answers.rejected) ? answers.rejected : [],
      dislike: Array.isArray(answers.dislike) ? answers.dislike : [],
    } } } });
    if (taste.liked.length || taste.feeling || taste.palette || taste.dislike.length) brief.style = { primary: facts.stylePrimary, ...taste };
  }
  const latestLead = d.requests.find((r) => r.kind === 'lead' && r.lead);
  const lead = { ...latestLead?.lead, needs: [...new Set([...(latestLead?.lead.needs || []), ...(Array.isArray(facts.needs) ? facts.needs : [])])] };
  const n = PL.fromServer({ id, code: latestLead?.code, createdAt: latestLead?.createdAt || c.createdAt, lead, note: d.requests[0]?.note,
    home: { facts, brief, media: c.media || [] } });
  const aiTotal = d.ai.reduce((x, r) => x + r.calls, 0);
  return `<div class="po"><a class="back" href="${adminUrl(slug)}">← Danh sách khách</a>
  <div class="row between"><div class="row"><h1>${esc(c.customerName || 'Khách')}</h1><span class="tag ${c.verified ? 'ok' : 'warn'}">${c.verified ? 'Đã xác thực' : 'Chưa xác thực'}</span></div>${stageSel(d.stageLabels, slug, id, c.stage, d.viewOnly)}</div>
  <p>${esc(c.name || n.title)} · <small class="fine">Tạo hồ sơ ${day(c.createdAt)} · Cập nhật ${day(c.updatedAt)}</small></p>
  <div class="ldetail"><div>
    ${PL.profileBody(n)}
    ${typeof c.brief === 'string' ? `<section class="card"><h3>Tóm tắt</h3><p>${esc(c.brief)}</p></section>` : ''}
  </div><aside>
    <section class="card"><h3>Thông tin liên hệ</h3>${PL.contactHtml({ contact: { name: c.customerName, phone: c.phone, email: c.email, masked: d.viewOnly } })}</section>
    <section class="card"><h3>Tiến trình yêu cầu</h3>${d.requests.map(requestCard).join('') || '<p class="fine">Khách chưa gửi yêu cầu nào — có thể chủ động gọi tư vấn.</p>'}</section>
    <section class="card"><h3>Lượt dùng AI${aiTotal ? ` · ${aiTotal}` : ''}</h3>${d.ai.length ? aiTable(d.ai, true) : '<p class="fine">Chưa ghi nhận lượt AI nào của khách trên trang của bạn.</p>'}</section>
    ${d.viewOnly ? (c.note ? `<section class="card"><h3>Ghi chú của đối tác</h3><p>${esc(c.note)}</p></section>` : '') : `<form data-form="poNote" class="card"><input type="hidden" name="slug" value="${esc(slug)}"><input type="hidden" name="id" value="${esc(id)}">
      <label><span>Ghi chú nội bộ</span><textarea name="note" rows="4" maxlength="2000" placeholder="Đã gọi lúc…, khách hẹn…">${esc(c.note || '')}</textarea></label>
      <button class="small primary">Lưu ghi chú</button></form>`}
  </aside></div></div>`;
}
