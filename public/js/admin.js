// Màn quản trị JEGA (#/admin): đối tác, tài khoản, nhu cầu khách, yêu cầu & SLA 4 giờ làm việc, nhật ký thao tác.
// Mọi dữ liệu lấy từ API v1 (vai trò admin). Xem SĐT/chi tiết đối tác, mở tài liệu xác minh được server ghi nhật ký.
// Ô "Tìm mọi thứ" trên đầu: mã yêu cầu (RQ-…), mã khách AI (8 ký tự), email, SĐT, tên đối tác, mã hồ sơ → ra đúng màn chi tiết.
import * as S from './store.js';
import { A } from './actions.js';
import { api, net, onNet, msgOf } from './api.js';
import { loginBox } from './flows/home.js';
import { esc, btn, attr } from './ui.js';
import { KINDS as PKINDS, FEATURES as PFEATURES, SEGMENTS as PSEGMENTS } from './partner-rules.js';
import { renderAdminCombos, bindReload } from './admin-combo.js';
import { MODULES, resolveFlow } from './modules.js';
import { refreshModules } from './partner.js';

const LIMIT = 50;
// Đội JEGA = admin + ops (Vận hành, 05/12/2026). Ops không thấy chi phí AI, không cộng credit tay, không đổi vai trò; SĐT/email khách bị che.
const isAdm = () => !!net.me?.roles?.includes('admin');
const OPS = () => !isAdm() && !!net.me?.roles?.includes('ops');
const STAFF = () => isAdm() || OPS();
const ADMIN_ONLY = new Set(['admin/ai', 'admin/modules']);
const AD = {
  key: null, data: null, dataRoute: null, loading: false, err: null, flash: null,
  f: {
    pros: { q: '', ptype: '', field: '', role: '', source: '', contact: '', claimed: '', phone: '', verify: '', visible: '', offset: 0 },
    requests: { q: '', state: 'pending', kind: '', src: '', offset: 0 },
    homes: { q: '', src: '', offset: 0 }, accounts: { q: '', src: '', offset: 0 }, audit: { q: '', offset: 0 }, credits: { q: '', offset: 0 },
    ai: { days: '7' }, search: { q: '' },
  },
};
let adAccountId = null;
onNet(() => {
  const id = net.me?.id || null;
  if (id === adAccountId) return;
  adAccountId = id;
  AD.key = null; AD.data = null; AD.dataRoute = null; AD.err = null; AD.flash = null; AD.rev = {}; AD.cTarget = null;
});
const NAV_ALL = [['admin', 'Tổng quan', '▤'], ['admin/requests', 'Yêu cầu & SLA', '⏱'], ['admin/pros', 'KTS / Nhà thầu', '★'], ['admin/suppliers', 'Nhà cung cấp', '▦'], ['admin/combos', 'Combo trọn gói', '❖'], ['admin/partners', 'Đối tác white-label', '⧉'], ['admin/modules', 'Module trang chính', '⚙'], ['admin/homes', 'Hồ sơ nhu cầu khách', '⌂'], ['admin/accounts', 'Tài khoản', '◎'], ['admin/credits', 'Credit & nạp tiền', '◈'], ['admin/reports', 'Báo lead sai', '⚑'], ['admin/funnel', 'Phễu khách', '▽'], ['admin/renders', 'Ảnh AI', '▣'], ['admin/sla', 'Uy tín & SLA', '✓'], ['admin/ai', 'Chi phí AI', '$'], ['admin/audit', 'Nhật ký', '☰']];
const CONTACT = { chua_lien_he: 'Chưa liên hệ', da_lien_he: 'Đã liên hệ', dong_y: 'Đồng ý', tu_choi: 'Từ chối', sai_so: 'Sai số' };
const RSTAT = { pending: 'Đang chờ', responded: 'Đã phản hồi', expired: 'Quá hạn', declined: 'Khách bỏ', withdrawn: 'Đã hủy' };
const KIND = { consult: 'Tư vấn', quote: 'Báo giá', lead: 'Tìm người làm', combo_voucher: 'Combo voucher', combo_b2b: 'Combo B2B' };
const MODE = { self: 'PA1 Tự chọn', jega: 'PA2 Flexfit chọn', open: 'PA3 Nhận đề nghị' };
const VSTAT = { none: ['Chưa gửi', ''], pending: ['Chờ xác minh', 'warn'], approved: ['Đã xác minh', 'ok'], rejected: ['Cần bổ sung', 'bad'] };
const PTYPE = { architect: 'KTS/Thiết kế', contractor: 'Nhà thầu', supplier: 'Nhà cung cấp', brand: 'Thương hiệu' };
const DKIND = { capability: 'Hồ sơ năng lực', license: 'ĐKKD / giấy phép', other: 'Khác' };
const DSTAT = { pending: ['Chờ xem', 'warn'], approved: ['Đã duyệt', 'ok'], rejected: ['Chưa đạt', 'bad'] };
const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== 0).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
const dt = (v) => (v ? new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—');
const kb = (n) => (n ? (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB') : '');

// Đường dẫn API tương ứng với màn đang xem.
function source(r) {
  const [, view, id] = r.split('/');
  if (!view) return 'admin/overview';
  const list = (v) => `admin/${v}?${qs({ ...AD.f[v], limit: LIMIT })}`;
  if (view === 'pros') return id ? `admin/pros/${id}` : list('pros');
  if (view === 'requests') return id ? `admin/requests/${id}` : list('requests');
  if (view === 'homes') return id ? `admin/homes/${id}` : list('homes');
  if (view === 'accounts' || view === 'audit' || view === 'credits') return list(view);
  if (view === 'ai') return `admin/ai-cost?${qs(AD.f.ai)}`;
  if (view === 'visitors' && id) return `admin/visitors/${id}`;
  if (view === 'search') return `admin/search?${qs(AD.f.search)}`;
  if (view === 'partners') return 'admin/partners' + (id ? '?for=' + encodeURIComponent(id) : '');   // khóa riêng cho màn chi tiết → nạp lại khi chuyển màn
  if (view === 'funnel') return `admin/funnel?days=${AD.funnelDays || 7}`;
  if (view === 'suppliers') return 'admin/suppliers';
  if (view === 'combos') return 'admin/combos';
  if (view === 'modules') return 'admin/modules';
  if (view === 'renders') return `admin/renders?${qs({ fb: AD.rfb || '', page: AD.rpage || 1 })}`;
  return { sla: 'admin/sla', reports: 'admin/lead-reports' }[view] || 'admin/overview';
}
async function load(r, force) {
  const key = source(r);
  if (!force && (AD.key === key || AD.loading)) return;
  const myId = net.me?.id || null;
  AD.key = key; AD.loading = true; AD.err = null;
  const res = await api(key);
  AD.loading = false;
  if (AD.key !== key || (net.me?.id || null) !== myId) return;
  AD.data = res.ok ? res.data : null; AD.dataRoute = r; AD.err = res.ok ? null : msgOf(res);
  S.touch('ui');
}
export function mount() {
  const r = currentRoute();
  if (STAFF() && !(OPS() && (ADMIN_ONLY.has(r) || r.startsWith('admin/visitors')))) load(r);
}
const currentRoute = () => (location.hash.replace(/^#\/?/, '') || '').split('?')[0];
const reload = async (msg) => { AD.flash = msg || null; AD.flashRoute = currentRoute(); await load(currentRoute(), true); return {}; };
bindReload(reload);
const done = (r, ok) => (r.ok ? reload(ok) : { msg: msgOf(r) });

// ---------- hành động ----------
A.adNav = ({ value }) => {
  if (value && currentRoute() !== value) location.hash = '#/' + value;
  return {};
};
// go: link sang màn danh sách khác kèm bộ lọc (vd. "3 yêu cầu →" của một tài khoản).
A.adFilter = ({ view, k, value, go }) => {
  AD.f[view][k] = value ?? ''; if (k !== 'offset' && 'offset' in AD.f[view]) AD.f[view].offset = 0;
  if (go && currentRoute() !== 'admin/' + view) location.hash = '#/admin/' + view; else mount();
  return {};
};
A.adSearch = ({ value }) => {
  AD.f.search.q = String(value ?? '').trim();
  if (currentRoute() !== 'admin/search') location.hash = '#/admin/search'; else mount();
  return {};
};
A.adProPatch = async ({ id, ...body }) => {
  if (OPS() && body.published !== undefined && !body.reason) {
    const why = window.prompt('Lý do ẩn/hiện hồ sơ này (bắt buộc):', '');
    if (!why?.trim()) return { msg: 'Cần ghi lý do để ẩn/hiện hồ sơ.' };
    body.reason = why.trim();
  }
  if (body.published !== undefined) body.published = body.published === true || body.published === 'true';
  if (body.verified !== undefined) body.verified = body.verified === true || body.verified === 'true';
  return done(await api(`admin/pros/${id}`, { method: 'PATCH', body }), 'Đã lưu.');
};
A.adVerify = async ({ id, note, approve }) => {
  const ok = approve === true || approve === 'true';
  return done(await api(`admin/pros/${id}/verify`, { method: 'POST', body: { approve: ok, note: note || null } }), ok ? 'Đã xác minh — hồ sơ hiện cho khách, đã email đối tác.' : 'Đã gửi yêu cầu bổ sung cho đối tác.');
};
A.adProContact = async ({ id, value }) => done(await api(`admin/pros/${id}`, { method: 'PATCH', body: { contactStatus: value } }), 'Đã cập nhật trạng thái liên hệ.');
A.adProNote = async ({ id, note }) => done(await api(`admin/pros/${id}`, { method: 'PATCH', body: { note: note || '' } }), 'Đã lưu ghi chú.');
const splitAdminList = (value) => String(value || '').split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
const proContactFields = (x) => ({
  phones: [...new Set([x.phone, ...(x.phones_all || [])].filter(Boolean))].join(', '),
  emails: (x.emails || []).join(', '), address: x.address || '', website: x.website || '', facebook: x.facebook || '',
});
A.adProProfile = async ({ id, areas, ...profile }) => done(await api(`admin/pros/${encodeURIComponent(id)}/details`, {
  method: 'PATCH', body: { profile: { ...profile, areas: splitAdminList(areas) } },
}), 'Đã cập nhật hồ sơ.');
A.adProDetailsContact = async ({ id, ...data }) => {
  const before = proContactFields(AD.data?.private || {});
  const contact = {};
  for (const [key, value] of Object.entries(data)) {
    if (value.trim() !== before[key].trim()) contact[key] = ['phones', 'emails'].includes(key) ? splitAdminList(value) : value;
  }
  if (!Object.keys(contact).length) return { msg: 'Thông tin liên hệ chưa thay đổi.' };
  return done(await api(`admin/pros/${encodeURIComponent(id)}/details`, { method: 'PATCH', body: { contact } }), 'Đã cập nhật liên hệ nội bộ.');
};
A.adReplaceManager = async ({ kind, id, account, email, previous }) => {
  if (!window.confirm(`Chuyển quyền quản lý từ ${previous} sang ${email}? Tài khoản cũ sẽ mất quyền quản lý tại đây.`)) return {};
  return done(await api(`admin/${kind}/${encodeURIComponent(id)}/members/${encodeURIComponent(account)}`, {
    method: 'PUT', body: { email },
  }), 'Đã chuyển quyền. Người mới có thể đăng nhập bằng email vừa gán.');
};
A.adCredits = async ({ id, amount, note, kind, vnd }) => {
  let n = Math.abs(Number(amount)) || 0;
  if (kind === 'debit') n = -n; else if (!kind) n = Number(amount);   // form cũ ở chi tiết đối tác: nhập +/− trực tiếp
  return done(await api(`admin/pros/${id}/credits`, { method: 'POST', body: { amount: n, note, kind: kind === 'transfer' ? 'transfer' : undefined, vnd: vnd ? Number(vnd) : undefined, idem: 'adm-' + Date.now() } }),
    n > 0 ? `Đã cộng ${n} credit.` : `Đã trừ ${-n} credit.`);
};
// Chọn đối tác để cộng/trừ tay ở trang Credit.
A.adCreditPick = ({ id, name }) => { AD.cTarget = { id, name }; S.touch('ui'); window.scrollTo({ top: 0, behavior: 'smooth' }); return {}; };
A.adCreditUnpick = () => { AD.cTarget = null; S.touch('ui'); return {}; };
A.adOrderCheck = async ({ code }) => {
  const r = await api(`admin/credits/orders/${code}/check`, { method: 'POST', body: {} });
  if (!r.ok) return { msg: msgOf(r) };
  const st = r.data.order.status;
  return reload(st === 'paid' ? 'PayOS báo đã nhận tiền — credit đã được cộng.' : st === 'pending' ? 'PayOS chưa nhận được tiền cho đơn này.' : 'Đơn đã ' + (OST[st]?.[0] || st).toLowerCase() + '.');
};
A.adInvite = async ({ id, email }) => {
  const r = await api(`admin/pros/${id}/invite`, { method: 'POST', body: { email } });
  if (!r.ok) return { msg: msgOf(r) };
  await reload(r.data.sent ? `Đã gửi lời mời tới ${email}.` : 'Chưa gửi được email — copy link bên dưới gửi qua Zalo.');
  AD.flash = { text: AD.flash, link: r.data.link };
  return {};
};
A.adContactNote = async ({ id, note }) => done(await api(`admin/requests/${encodeURIComponent(id)}/contact-notes`, { method: 'POST', body: { note } }), 'Đã lưu trao đổi.');
A.adRespond = async ({ id, proId, message }) => done(await api(`admin/requests/${id}/recipients/${encodeURIComponent(proId)}/respond`, { method: 'POST', body: { message } }), 'Đã ghi phản hồi.');
A.adAssign = async ({ id, proId }) => done(await api(`admin/requests/${id}/assign`, { method: 'POST', body: { proId } }), 'Đã giao thêm đơn vị.');
A.adCreateAccount = async ({ name, email, role }) => {
  const r = await api('admin/accounts', { method: 'POST', body: { name, email, role } });
  if (!r.ok) return { msg: msgOf(r) };
  AD.f.accounts = { q: r.data.account.email, src: '', offset: 0 };
  return reload('Đã tạo tài khoản. Người dùng có thể đăng nhập bằng mã gửi đến email.');
};
A.adRoles = async ({ id, admin, ops, pro, disabled }) => {
  const roles = ['customer', ...(pro ? ['pro'] : []), ...(ops ? ['ops'] : []), ...(admin ? ['admin'] : [])];
  return done(await api(`admin/accounts/${id}`, { method: 'PATCH', body: { roles, disabled: !!disabled } }), 'Đã cập nhật tài khoản.');
};
A.adAccountInfo = async ({ id, name, phone }) => done(await api(`admin/accounts/${id}`, { method: 'PATCH', body: { name, phone } }), 'Đã cập nhật thông tin tài khoản.');
A.adReveal = async ({ kind, id }) => {
  const r = await api(`admin/contact/${kind}/${id}`);
  if (!r.ok) return { msg: msgOf(r) };
  AD.rev = { ...(AD.rev || {}), [kind + ':' + id]: r.data }; S.touch('ui');
  return {};
};
A.adLock = async ({ id, disabled, reason }) => done(await api(`admin/accounts/${id}`, { method: 'PATCH', body: { disabled: disabled === true || disabled === 'true', reason: reason || '' } }), 'Đã cập nhật tài khoản.');
A.adSweep = async () => done(await api('admin/sla'), 'Đã quét SLA.');
A.adKeys = async () => { const r = await api('admin/key-health/run', { method: 'POST', body: {} }); if (!r.ok) return { msg: msgOf(r) }; const bad = r.data.report.failed.length; return reload(bad ? `Có ${bad} key/dịch vụ đang lỗi.` : 'Mọi key đều chạy tốt.'); };

// ---------- Nhà cung cấp (NCC = hồ sơ Pro loại supplier gắn mã nguồn catalog; khác Đối tác white-label) ----------
A.adNccSync = async () => { const r = await api('admin/suppliers/sync', { method: 'POST', body: {} }); return r.ok ? reload(`Đã đồng bộ ${r.data.total} NCC từ catalog (mới ${r.data.created}, cập nhật ${r.data.updated}).`) : { msg: msgOf(r) }; };
A.adNccPatch = async ({ id, ...body }) => {
  const current = AD.data?.suppliers?.find((s) => s.id === id);
  if (current) {
    if (body.email === (current.emails?.[0] || '')) delete body.email;
    if (body.phone === (current.phone || '')) delete body.phone;
    if (body.note === (current.note || '')) delete body.note;
  }
  if (!Object.keys(body).length) return { msg: 'Thông tin liên hệ chưa thay đổi.' };
  return done(await api(`admin/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body }), 'Đã lưu.');
};
A.adNccPlan = async ({ priceVnd, credits, perRequest, promoVnd, promoFrom, promoTo }) => done(await api('admin/suppliers/settings', { method: 'PUT',
  body: { priceVnd: Number(priceVnd) || 0, credits: Number(credits) || 100, perRequest: Number(perRequest) || 5, promoVnd: Number(promoVnd) || 0, promoFrom: promoFrom || null, promoTo: promoTo || null } }), 'Đã lưu giá gói NCC.');
A.adNccScan = async ({ id }) => {
  AD.nccScan = { ...(AD.nccScan || {}), [id]: { busy: true } }; S.touch('ui');
  const r = await api(`admin/suppliers/${encodeURIComponent(id)}/scan`, { method: 'POST', body: {} });
  AD.nccScan[id] = r.ok ? r.data : { err: msgOf(r) }; S.touch('ui');
  return r.ok && !r.data.emails.length && !r.data.phones.length ? { msg: 'Không thấy email/SĐT trên website — nhập tay nhé.' } : {};
};
A.adNccScanAll = async () => {
  const xs = (AD.data?.suppliers || []).filter((s) => !s.claimed && !(s.emails || []).length && s.website);
  for (const s of xs.slice(0, 80)) await A.adNccScan({ id: s.id });
  return { msg: `Đã quét ${Math.min(80, xs.length)} website. Bấm gợi ý để điền.` };
};
A.adNccStatus = ({ id, value }) => A.adNccPatch({ id, status: value });
A.adNccFilter = ({ value }) => { AD.nccF = value || ''; S.touch('ui'); return {}; };
A.adNccCat = ({ value }) => { AD.nccCat = value || ''; S.touch('ui'); return {}; };

// Bật/tắt module trang chính (server/site-modules.mjs). Lưu xong đọc lại ngay để trang chủ ở tab này đổi theo.
A.adModule = async ({ id, value }) => {
  const on = value === true || value === 'true';
  const r = await api(`admin/modules/${encodeURIComponent(id)}`, { method: 'PUT', body: { on } });
  if (!r.ok) return { msg: msgOf(r) };
  void refreshModules();
  const label = MODULES.find((m) => m.id === id)?.label.replace(/\s*\(.*$/, '') || id;
  return reload(on ? `Đã bật “${label}”.` : `Đã tắt “${label}”. Khách đang mở trang sẽ thấy thay đổi trong khoảng 1 phút.`);
};

// ---------- giao diện ----------
export function render(r) {
  if (AD.flash && AD.flashRoute !== r) AD.flash = null;   // thông báo chỉ hiện ở màn vừa thao tác
  const NAV = NAV_ALL.filter(([k]) => !OPS() || !ADMIN_ONLY.has(k));
  // Menu trái chia 3 nhóm; nhóm chứa màn đang mở tự xổ ra. Mục nào không thuộc nhóm nào vẫn hiện ở nhóm cuối (không bao giờ mất lối vào).
  const groups = [
    ['Khách hàng', ['requests', 'homes', 'reports', 'sla']],
    ['Đối tác & NCC', ['pros', 'suppliers', 'combos', 'partners', 'credits']],
    ['Hệ thống', ['accounts', 'modules', 'funnel', 'renders', 'ai', 'audit']],
  ];
  const grouped = new Set(groups.flatMap(([, keys]) => keys.map((k) => 'admin/' + k)));
  const stray = NAV.filter(([k]) => k !== 'admin' && !grouped.has(k)).map(([k]) => k.slice(6));
  if (stray.length) groups[groups.length - 1][1].push(...stray);
  const active = (key) => r === key || r.startsWith(key + '/');
  const link = ([path, label, icon]) => `<a href="#/${path}" class="${(path === 'admin' ? r === 'admin' : active(path)) ? 'on' : ''}"><span>${icon}</span>${label}</a>`;
  const nav = `<nav class="pro-nav admin-side" aria-label="Menu vận hành">${link(NAV[0])}${groups.map(([title, keys]) => {
    const links = keys.map((key) => NAV.find(([path]) => path === 'admin/' + key)).filter(Boolean);
    if (!links.length) return '';
    return `<details ${links.some(([path]) => active(path)) ? 'open' : ''}><summary>${title}</summary>${links.map(link).join('')}</details>`;
  }).join('')}</nav>`;
  const navMobile = `<label class="admin-nav-mobile"><select data-a="adNav" aria-label="Chọn mục quản trị">${NAV.map(([k, l, i]) => `<option value="${k}" ${r === k || (k !== 'admin' && r.startsWith(k)) ? 'selected' : ''}>${i} ${l}</option>`).join('')}</select></label>`;
  let body;
  if (!net.available) body = '<h1>Quản trị Flexfit</h1><p class="notice">Máy chủ chưa kết nối CSDL.</p>';
  else if (!net.me?.email) body = `<h1>Quản trị Flexfit</h1><div class="card pro-gate">${loginBox('email')}</div>`;
  else if (!STAFF()) body = '<h1>Quản trị Flexfit</h1><p class="notice">Tài khoản này không có quyền quản trị.</p>';
  else if (OPS() && (ADMIN_ONLY.has(r) || r.startsWith('admin/visitors') || r === 'admin/partners/new')) body = '<h1>Quản trị Flexfit</h1><p class="notice">Mục này chỉ dành cho admin.</p>';
  else {
    // Đổi bộ lọc/ô tìm trên cùng màn: giữ dữ liệu cũ đến khi có kết quả mới (ô tìm không mất chữ đang gõ).
    const fresh = AD.data && AD.dataRoute === r;
    const [, view, id] = r.split('/');
    const page = AD.err ? `<p class="notice">${esc(AD.err)}</p>` : !fresh ? '<p class="fine">Đang tải…</p>'
      : (id ? { pros: proDetail, requests: reqDetail, homes: homeDetail, visitors: visitorDetail, partners: partnerForm }[view] : { pros, requests, homes, accounts, credits, sla, ai, audit, search, reports, funnel, renders, partners, suppliers, modules: modulesPage, combos: renderAdminCombos }[view] || overview)?.(AD.data, id) || '';
    body = `${searchBar(view)}${page}`;
  }
  const fl = AD.flash ? `<div class="notice">${esc(AD.flash.text ?? AD.flash)}${typeof AD.flash === 'object' && AD.flash.link ? `<br><input readonly value="${esc(AD.flash.link)}" onclick="this.select()" aria-label="Link nhận hồ sơ">` : ''}</div>` : '';
  // Chưa đăng nhập / không phải admin: không hiện menu quản trị (chỉ thông báo hoặc hộp đăng nhập).
  if (!STAFF()) return `<div class="pro solo"><div class="pro-body">${body}</div></div>`;
  return `<div class="pro admin">${nav}${navMobile}<div class="pro-body">${fl}${body}</div></div>`;
}
// Màn "Module trang chính": một công tắc cho mỗi module. Tắt ở đây = tắt ở mọi nơi (kể cả trang đối tác); đối tác tắt riêng ở màn Đối tác white-label.
function modulesPage(d) {
  const st = d.modules || {};
  const isOn = (id) => st[id] !== false;
  const name = (id) => MODULES.find((m) => m.id === id)?.label.replace(/\s*\(.*$/, '') || id;
  const row = (m) => {
    const on = isOn(m.id);
    const to = on || m.id === 'chat' ? null : resolveFlow(m.id, isOn);
    const tags = [m.ai ? '<span class="tag">Tốn phí AI</span>' : '', m.lead ? `<span class="tag ok">Ra lead ${m.lead === 'pro' ? 'KTS/nhà thầu' : 'NCC'}</span>` : ''].join(' ');
    const when = !on ? (m.id === 'chat' ? 'Khách vào thẳng công cụ, không có khung chat.'
      : m.soft ? 'Ẩn khỏi trang chủ và các nút dẫn; link trực tiếp vẫn mở.'
      : `Ẩn khỏi trang chủ, hồ sơ nhà, trợ lý; link cũ chuyển sang <b>${esc(to ? name(to) : 'trang chủ')}</b>.${m.ai ? ' Server chặn lệnh AI của module này.' : ''}`) : '';
    return `<tr><td><b>${esc(m.label)}</b><br>${tags}</td>
      <td><label class="check"><input type="checkbox" ${on ? 'checked' : ''} data-a="adModule" data-args="${attr({ id: m.id })}"> ${on ? 'Đang BẬT' : '<b>Đang TẮT</b>'}</label></td>
      <td><small>${when}</small></td></tr>`;
  };
  return `<h1>Module trang chính</h1>
  <p class="fine">Bật/tắt có hiệu lực ngay, không cần deploy. Tắt ở đây là tắt ở mọi nơi, kể cả trang đối tác. Đối tác muốn tắt riêng thì vào <a href="#/admin/partners">Đối tác white-label</a>.
    Nút “Bước tiếp theo” cuối mỗi bước tự bỏ module đang tắt, chuyển sang bước hợp lý kế tiếp hoặc bước ra lead. Không bao giờ chặn khách gửi yêu cầu.</p>
  <div class="tblwrap"><table class="tbl"><tr><th>Module</th><th>Trạng thái</th><th>Khi tắt</th></tr>${MODULES.map(row).join('')}</table></div>`;
}
function searchBar(view) {
  return `<form class="ad-search" data-form="adSearch" role="search"><input type="search" id="ad-q" name="value" value="${esc(view === 'search' ? AD.f.search.q : '')}"
    placeholder="Tìm theo mã tài khoản, email, SĐT, mã yêu cầu, đối tác…" aria-label="Tìm trong quản trị"><button class="small">Tìm</button></form>`;
}
// Ô lọc trong danh sách: lọc khi đang gõ (server), giữ con trỏ nhờ id cố định.
const filterBox = (view, ph) => `<input type="search" id="ad-f-${view}" placeholder="${ph}" value="${esc(AD.f[view].q)}" data-a="adFilter" data-live data-args="${attr({ view, k: 'q' })}" aria-label="${ph}">`;
const sel = (view, k, opts, cur, label) => `<select data-a="adFilter" data-args="${attr({ view, k })}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
function pager(view, n, total) {
  const off = Number(AD.f[view].offset) || 0;
  if (!off && n < LIMIT) return '';
  const to = off + n;
  return `<div class="pager"><span>${off + 1}–${to}${total != null ? ` / ${total}` : ''}</span>
    ${off ? btn('← Trước', 'adFilter', { view, k: 'offset', value: Math.max(0, off - LIMIT) }, 'small ghost') : ''}
    ${(total != null ? to < total : n === LIMIT) ? btn('Sau →', 'adFilter', { view, k: 'offset', value: off + LIMIT }, 'small ghost') : ''}</div>`;
}
// Email/mã bấm được → mở tìm kiếm chung với giá trị đó.
const masked = (v) => typeof v === 'string' && v.includes('•');
// Giá trị đã mở bằng "Xem số" (ops) thay cho bản che. kind: account | home | request.
const rv = (kind, id, field, v) => AD.rev?.[kind + ':' + id]?.[field] ?? v;
const revealBtn = (kind, id, ...vals) => (vals.some(masked) && !AD.rev?.[kind + ':' + id] ? ' ' + btn('Xem số', 'adReveal', { kind, id }, 'tiny ghost') : '');
// Lọc sang màn khác theo tài khoản: luôn dùng khóa chính của tài khoản.
const acctKey = (a) => a.id;
const find = (v, label = v) => (masked(v) ? esc(label) : v ? `<a href="#/admin/search" data-a="adSearch" data-args="${attr({ value: v })}">${esc(label)}</a>` : '');
const vtag = (s) => `<span class="tag ${VSTAT[s]?.[1] || ''}">${VSTAT[s]?.[0] || esc(s || '')}</span>`;

const NSTAT = { chua_lien_he: ['Chưa liên hệ', ''], da_lien_he: ['Đã mời', 'warn'], kich_hoat: ['Đã kích hoạt', 'ok'], tu_choi: ['Từ chối', 'bad'] };
function suppliers(d) {
  const st = d.settings || {}, f = AD.nccF || '';
  const all = d.suppliers || [];
  const cat = AD.nccCat || '';
  const xs = all.filter((s) => (!f || s.status === f || (f === 'pending' && s.pending)) && (!cat || (s.cats || []).includes(cat)));
  const cats = Object.entries(all.flatMap((s) => s.cats || []).reduce((m, c) => ((m[c] = (m[c] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  const cnt = (k) => all.filter((s) => s.status === k).length;
  const scan = (s) => { const x = AD.nccScan?.[s.id]; if (!x) return ''; if (x.busy) return '<small class="fine">Đang quét…</small>'; if (x.err) return `<small class="fine">${esc(x.err)}</small>`;
    return [...x.emails.map((e) => btn(e, 'adNccPatch', { id: s.id, email: e }, 'tiny ghost')), ...x.phones.map((p) => btn(p, 'adNccPatch', { id: s.id, phone: p }, 'tiny ghost'))].join(' ') || '<small class="fine">Không thấy liên hệ</small>'; };
  const row = (s) => `<tr><td><div class="row">${s.avatar ? `<img src="${esc(s.avatar)}" alt="" class="ad-thumb" referrerpolicy="no-referrer">` : ''}<div><b>${esc(s.name)}</b><br><small>${esc(s.key || '')}${s.website ? ` · <a href="${esc(s.website)}" target="_blank" rel="noopener">web ↗</a>` : ''}</small></div></div></td>
    <td><small>${esc((s.cats || []).slice(0, 2).join(', '))}</small><br>${(s.count || 0).toLocaleString('vi-VN')} mẫu</td>
    <td>${s.pending ? `<b class="tag warn">${s.pending} đang chờ</b>` : '<small class="fine">0</small>'}${s.total ? `<br><small>${s.total} tổng</small>` : ''}</td>
    <td>${s.claimed ? `<span class="tag ok">Đã kích hoạt</span>` : ''}${s.claimed ? `<br><small>${s.planActive ? `Gói tới ${dt(s.paid_until)} · ${s.plan_left} cr` : 'Chưa trả gói'}</small>` : s.invited_at ? `<br><small>mời ${dt(s.invited_at)}</small>` : ''}
      ${s.claimed ? '' : `<select data-a="adNccStatus" data-args="${attr({ id: s.id })}" aria-label="Trạng thái liên hệ">${['chua_lien_he', 'da_lien_he', 'tu_choi'].map((k) => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${NSTAT[k][0]}</option>`).join('')}</select>`}</td>
    <td><form data-form="adNccPatch" class="ncc-contact"><input type="hidden" name="id" value="${esc(s.id)}">
      <input name="email" type="email" value="${esc((s.emails || [])[0] || '')}" placeholder="Email người phụ trách"><input name="phone" value="${esc(s.phone || '')}" placeholder="SĐT">
      <input name="note" value="${esc(s.note || '')}" placeholder="Ghi chú, người phụ trách Flexfit"><button class="tiny">Lưu</button></form>
      ${s.claimed ? '' : `<div class="row">${s.website ? btn('Tìm liên hệ từ web', 'adNccScan', { id: s.id }, 'tiny ghost') : ''}${scan(s)}</div>`}</td>
    <td><a class="button tiny" href="#/admin/pros/${encodeURIComponent(s.id)}">Hồ sơ →</a>
      ${!s.claimed && (s.emails || [])[0] ? btn('Mời nhận tài khoản', 'adInvite', { id: s.id, email: s.emails[0] }, 'tiny primary') : ''}</td></tr>`;
  return `<div class="row between"><h1>Nhà cung cấp <small>${all.length}</small></h1><div class="row">${btn('Quét liên hệ từ website', 'adNccScanAll', {}, 'small ghost')}${d.ops ? '' : btn('Đồng bộ từ catalog', 'adNccSync', {}, 'small primary')}</div></div>
  <p class="fine">NCC = thành viên nền tảng chung: listing sản phẩm, trả gói tháng để được quảng bá và nhận báo giá đúng hàng của mình. Khác <a href="#/admin/partners">Đối tác white-label</a> (white-label trên kênh riêng, chỉ độc quyền ở kênh đó).
    Khách hỏi giá mẫu của NCC chưa kích hoạt → Flexfit nhận, gọi lại khách; NCC có email thì tự nhận thư mời kèm số khách đang chờ.</p>
  ${d.ops ? '' : `<form data-form="adNccPlan" class="card row ncc-plan-set"><b>Gói NCC tháng</b>
    <label>Giá (đ/tháng) <input name="priceVnd" type="number" min="0" step="1000" value="${st.priceVnd || ''}" placeholder="chưa mở bán"></label>
    <label>Credit / tháng <input name="credits" type="number" min="1" value="${st.credits || 100}"></label>
    <label>Credit / yêu cầu <input name="perRequest" type="number" min="1" value="${st.perRequest || 5}"></label>
    <label>Giá khuyến mãi (đ/tháng) <input name="promoVnd" type="number" min="0" step="1000" value="${st.promoVnd || ''}"></label>
    <label>Từ ngày <input name="promoFrom" type="date" value="${esc(st.promoFrom || '')}"></label><label>Đến hết ngày <input name="promoTo" type="date" value="${esc(st.promoTo || '')}"></label><button class="small">Lưu giá</button>
    <small class="fine">Hôm nay NCC trả: <b>${st.today?.price ? Number(st.today.price).toLocaleString('vi-VN') + ' đ' : 'chưa mở bán'}</b>${st.today?.promo ? ' (giá khuyến mãi)' : ''}.</small>
    <small class="fine">Credit gói không cộng dồn: gia hạn / hết hạn thì phần dư bị thu lại. Chưa trả gói thì NCC không mở được liên hệ khách.</small></form>`}
  <div class="chips">${[['', `Tất cả ${all.length}`], ['pending', `Có khách chờ ${all.filter((s) => s.pending).length}`], ['chua_lien_he', `Chưa liên hệ ${cnt('chua_lien_he')}`], ['da_lien_he', `Đã mời ${cnt('da_lien_he')}`], ['kich_hoat', `Đã kích hoạt ${cnt('kich_hoat')}`], ['tu_choi', `Từ chối ${cnt('tu_choi')}`]]
    .map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-a="adNccFilter" data-args="${attr({ value: k })}">${l}</button>`).join('')}
    <select data-a="adNccCat" aria-label="Ngành hàng"><option value="">Mọi ngành hàng</option>${cats.map(([c, n]) => `<option value="${esc(c)}" ${cat === c ? 'selected' : ''}>${esc(c)} (${n})</option>`).join('')}</select></div>
  ${cat || f ? `<p class="fine">${xs.length} NCC khớp bộ lọc.</p>` : ''}
  ${all.length ? `<div class="tblwrap"><table class="tbl ncc-tbl"><tr><th>NCC</th><th>Ngành · mẫu</th><th>Báo giá</th><th>Trạng thái</th><th>Liên hệ</th><th></th></tr>${xs.map(row).join('')}</table></div>`
    : `<p class="notice">Chưa có NCC nào. Bấm “Đồng bộ từ catalog” để tạo sẵn hồ sơ cho mọi NCC trong catalog.</p>`}`;
}

// Ô xanh/đỏ từng key dịch vụ (server/key-health.mjs; cron kiểm 8h & 20h, lỗi thì email info@jega.asia).
const KEY_TAG = { ok: ['ok', 'Chạy tốt'], fail: ['bad', 'Lỗi'], missing: ['warn', 'Chưa có'] };
function keyHealth(rep) {
  const rows = rep?.results || [];
  const bad = rows.filter((r) => r.state === 'fail').length;
  return `<div class="card"><div class="row between"><h3>Tình trạng key <small class="fine">${rep ? `kiểm lúc ${dt(rep.at)}` : 'chưa kiểm lần nào'}${bad ? ` · <b class="tag bad">${bad} lỗi</b>` : ''}</small></h3>${btn('Kiểm tra ngay', 'adKeys', {}, 'small ghost')}</div>
    ${rows.length ? `<table class="tbl"><tr><th>Dịch vụ</th><th>Trạng thái</th><th>Tắt gì nếu lỗi</th><th>Ghi chú</th></tr>
    ${rows.map((r) => { const [cls, txt] = KEY_TAG[r.state] || KEY_TAG.fail; return `<tr class="${r.state === 'fail' ? 'late' : ''}"><td>${esc(r.name)}</td><td><span class="tag ${cls}">${txt}</span></td><td class="fine">${esc(r.feature)}</td><td class="fine">${esc(r.note || '')}</td></tr>`; }).join('')}</table>` : ''}</div>`;
}

// "Việc hôm nay" (F2-B): mỗi dòng có số + lối vào đúng màn.
function todayCard(t) {
  if (!t) return '';
  const go = (view, k, value, label) => `<a href="#/admin/${view}" data-a="adFilter" data-args="${attr({ view, k, value, go: true })}">${label}</a>`;
  const rows = [
    t.calls.length && `<li><b>${t.calls.length}${t.calls.length >= 10 ? '+' : ''}</b> yêu cầu Flexfit phải gọi khách: ${t.calls.map((x) => `<a class="${x.hoursLeft < 0 ? 'tag bad' : x.hoursLeft < 1 ? 'tag warn' : ''}" href="#/admin/requests/${x.requestId}">${esc(x.code || x.requestId.slice(0, 8))}</a>`).join(' ')}</li>`,
    t.unassigned && `<li><b>${t.unassigned}</b> yêu cầu chưa có ai nhận · ${go('requests', 'state', 'unassigned', 'Giao người →')}</li>`,
    t.reports && `<li><b>${t.reports}</b> báo lead sai chờ duyệt · <a href="#/admin/reports">Xem →</a></li>`,
    t.nccWait.length && `<li><b>${t.nccWait.reduce((n, x) => n + x.n, 0)}</b> khách chờ báo giá ở NCC chưa kích hoạt: ${t.nccWait.map((x) => `<a href="#/admin/pros/${esc(x.id)}">${esc(x.name)} (${x.n})</a>`).join(', ')} · mời NCC hoặc Flexfit gọi khách</li>`,
    t.combos && `<li><b>${t.combos}</b> combo NCC gửi chờ duyệt · <a href="#/admin/combos">Duyệt →</a></li>`,
    t.partnerWait.length && `<li>Khách của đối tác chưa được liên hệ sau 24 giờ: ${t.partnerWait.map((x) => `<a href="/${esc(x.slug)}/admin" target="_blank" rel="noopener">/${esc(x.slug)} (${x.n})</a>`).join(', ')} · nhắc đối tác</li>`,
  ].filter(Boolean);
  return `<div class="card"><h3>Việc hôm nay</h3>${rows.length ? `<ul class="todo">${rows.join('')}</ul>` : '<p class="fine">Không có việc tồn.</p>'}</div>`;
}
function overview(d) {
  const k = d.kpi, rate = k.assigned_30d ? Math.round((k.on_time_30d / k.assigned_30d) * 100) : null;
  return `<div class="row between"><h1>Tổng quan</h1>${btn('Quét SLA ngay', 'adSweep', {}, 'small ghost')}</div>
  <div class="kpis"><div><small>Đang chờ phản hồi</small><b>${k.pending}</b><span>${k.pending_ops} việc Flexfit phải gọi thay</span></div>
    <div><small>Hồ sơ chờ xác minh</small><b>${k.verify_pending ?? 0}</b><span>${k.verify_pending ? `<a href="#/admin/pros" data-a="adFilter" data-args="${attr({ view: 'pros', k: 'verify', value: 'pending', go: true })}">Duyệt ngay →</a>` : 'không có'}</span></div>
    <div><small>Quá hạn 30 ngày</small><b>${k.expired_30d}</b><span>đúng hạn ${rate == null ? '—' : rate + '%'}</span></div>
    <div><small>Yêu cầu 30 ngày</small><b>${k.requests_30d}</b><span>${k.homes} hồ sơ nhà</span></div>
    <div><small>Đối tác</small><b>${k.pros_published}</b><span>${k.pros_claimed} đã nhận · ${k.pros_not_contacted} chưa liên hệ</span></div></div>
  ${todayCard(d.todo)}
  ${d.keys === null ? '' : keyHealth(d.keys)}
  ${(d.verify || []).length ? `<div class="card"><h3>Chờ xác minh <small class="fine">khách chưa thấy các hồ sơ này</small></h3><table class="tbl"><tr><th>Đối tác</th><th>Tỉnh</th><th>Tài liệu</th><th>Gửi lúc</th></tr>
    ${d.verify.map((p) => `<tr><td><a href="#/admin/pros/${esc(p.id)}">${esc(p.name)}</a></td><td>${esc(p.province || '—')}</td><td>${p.docs || '<span class="tag bad">chưa có</span>'}</td><td>${dt(p.requestedAt)}</td></tr>`).join('')}</table></div>` : ''}
  <div class="card"><h3>Sắp/đã đến hạn (4 giờ làm việc)</h3><table class="tbl"><tr><th>Yêu cầu</th><th>Đơn vị</th><th>Ai chịu SLA</th><th>Hạn</th><th>Còn</th></tr>
    ${d.due.map((x) => `<tr class="${x.hoursLeft < 0 ? 'late' : x.hoursLeft < 1 ? 'soon' : ''}"><td><a href="#/admin/requests/${x.requestId}">${esc(x.code || x.requestId.slice(0, 8))}</a> · ${KIND[x.kind]}</td><td><a href="#/admin/pros/${esc(x.proId)}">${esc(x.name)}</a></td>
      <td>${x.slaOwner === 'jega' ? '<span class="tag warn">Flexfit gọi thay</span>' : 'Đối tác'}</td><td>${dt(x.deadlineAt)}</td><td>${x.hoursLeft < 0 ? 'Quá hạn' : x.hoursLeft + ' giờ'}</td></tr>`).join('') || '<tr><td colspan="5" class="fine">Không có việc đang chờ.</td></tr>'}</table></div>`;
}

// Nút bật/tắt hiển thị ngay trên từng dòng (mọi nguồn, kể cả hồ sơ cào). Hồ sơ tự đăng ký đã bật nhưng chưa xác minh: khách vẫn chưa thấy.
function toggle(p) {
  const on = p.published, wait = on && !p.visible;
  return `<button type="button" class="tog ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-a="adProPatch" data-args="${attr({ id: p.id, published: !on })}"
    title="${on ? 'Bấm để ẩn khỏi danh bạ khách' : 'Bấm để hiện lại cho khách'}"><i></i>${on ? 'Hiện' : 'Ẩn'}</button>${wait ? ' <a class="tag warn" href="#/admin/pros/' + esc(p.id) + '">chờ xác minh</a>' : ''}${!on && p.hiddenReason && p.hiddenReason !== 'admin' ? `<small class="who">${esc(p.hiddenReason)}</small>` : ''}`;
}
// Loại trong nhóm KTS + nhà thầu, theo cách ghép lead: chỉ thiết kế (không nhận phần bóc tách / thi công) · có thi công · cả hai.
const PGROUP = [['', 'Mọi loại'], ['architect', 'Chỉ thiết kế (KTS)'], ['build', 'Có thi công / cải tạo'], ['both', 'Thiết kế + thi công'], ['none', 'Chưa rõ loại']];
const ptypeTag = (p) => {
  const arch = (p.types || []).includes('architect');
  return p.build ? (arch ? '<span class="tag ok">Thiết kế + thi công</span>' : '<span class="tag ok">Thi công</span>') : arch ? '<span class="tag">Chỉ thiết kế</span>' : '<span class="tag warn">Chưa rõ</span>';
};
const facetOpts = (xs, all) => [['', all], ...(xs || []).map(([v, n]) => [v, `${esc(v)} (${n})`])];
function pros(d) {
  const f = AD.f.pros, fc = d.facets || {};
  return `<div class="row between"><h1>KTS / Nhà thầu <small class="fine">${d.total}</small></h1><a class="small" href="#/admin/suppliers">Nhà cung cấp ở tab riêng →</a></div>
  <div class="dir-filter wide">${filterBox('pros', 'Tìm tên, mã hồ sơ, email, SĐT')}
    ${sel('pros', 'ptype', PGROUP, f.ptype, 'Loại đối tác')}
    ${sel('pros', 'field', facetOpts(fc.fields, 'Mọi ngành nghề'), f.field, 'Ngành nghề')}
    ${sel('pros', 'role', facetOpts(fc.roles, 'Mọi vai trò'), f.role, 'Vai trò')}
    ${sel('pros', 'verify', [['', 'Mọi trạng thái xác minh'], ...Object.entries(VSTAT).map(([k, [l]]) => [k, l])], f.verify, 'Xác minh')}
    ${sel('pros', 'source', [['', 'Mọi nguồn'], ['directory', 'Danh bạ (cào)'], ['pro', 'Tự đăng ký']], f.source, 'Nguồn')}
    ${sel('pros', 'contact', [['', 'Mọi trạng thái liên hệ'], ...Object.entries(CONTACT)], f.contact, 'Trạng thái liên hệ')}
    ${sel('pros', 'claimed', [['', 'Đã/chưa nhận'], ['1', 'Đã nhận hồ sơ'], ['0', 'Chưa nhận']], f.claimed, 'Nhận hồ sơ')}
    ${sel('pros', 'phone', [['', 'Có/không SĐT'], ['1', 'Có SĐT']], f.phone, 'SĐT')}
    ${sel('pros', 'visible', [['', 'Hiện/ẩn với khách'], ['1', 'Khách đang thấy'], ['0', 'Đang ẩn / chờ duyệt']], f.visible, 'Hiển thị')}
    <label>Đăng ký từ ngày <input type="date" data-a="adFilter" data-args="${attr({ view: 'pros', k: 'registeredFrom' })}" value="${esc(f.registeredFrom || '')}"></label>
    <label>Đến hết ngày <input type="date" data-a="adFilter" data-args="${attr({ view: 'pros', k: 'registeredTo' })}" value="${esc(f.registeredTo || '')}"></label></div>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Tên</th><th>Loại · ngành</th><th>Nguồn</th><th>Ngày đăng ký</th><th>Tỉnh</th><th>Xác minh</th><th>Liên hệ</th><th>Nhận hồ sơ</th><th>SLA</th><th>Khách thấy</th></tr>
  ${d.pros.map((p) => `<tr><td><a href="#/admin/pros/${esc(p.id)}">${esc(p.name)}</a><small class="who">${esc(p.id)}</small></td>
    <td>${ptypeTag(p)}<small class="who">${esc((p.fields || []).slice(0, 2).join(', ') || (p.roles || []).slice(0, 2).join(', '))}</small></td>
    <td>${p.source === 'pro' ? 'Tự đăng ký' : 'Danh bạ'}</td><td>${p.registeredDay ? esc(p.registeredDay.split('-').reverse().join('/')) : '—'}</td><td>${esc(p.province || '—')}</td>
    <td>${p.source === 'pro' || p.verifyStatus !== 'none' ? vtag(p.verifyStatus) : '—'}</td>
    <td>${CONTACT[p.contactStatus] || '—'}${p.hasPhone ? ' · ☎' : ''}${p.hasEmail ? ' · ✉' : ''}</td><td>${p.claimed ? '<span class="tag ok">Đã nhận</span>' : '—'}</td>
    <td>${p.slaMisses ? `<span class="tag bad">${p.slaMisses} trễ</span>` : ''} ${p.responses ? `${p.responses} đúng hạn` : ''}</td>
    <td>${toggle(p)}</td></tr>`).join('') || '<tr><td colspan="10" class="fine">Không có đơn vị khớp bộ lọc.</td></tr>'}</table></div>
  ${pager('pros', d.pros.length, d.total)}`;
}
// Thẻ xác minh: tài liệu (mở tab mới, có ghi nhật ký) + duyệt / yêu cầu bổ sung.
function verifyBox(d) {
  const p = d.pro, st = p.verified ? 'approved' : p.verify_status || 'none', docs = d.docs || [];
  return `<div class="card ad-verify"><h3>Xác minh ${vtag(st)}</h3>
    ${p.verify_note && st === 'rejected' ? `<p class="fine">Đã yêu cầu bổ sung: ${esc(p.verify_note)}</p>` : ''}
    ${docs.map((x) => `<div class="vrow"><a href="/api/v1/admin/docs/${esc(x.id)}" target="_blank" rel="noopener">${esc(x.name)}</a> <small>${DKIND[x.kind] || x.kind} · ${kb(x.bytes)} · ${dt(x.at)}</small> <span class="tag ${DSTAT[x.status]?.[1] || ''}">${DSTAT[x.status]?.[0] || x.status}</span></div>`).join('')
      || '<p class="fine">Đối tác chưa tải tài liệu nào.</p>'}
    ${d.private?.tax_code ? `<p class="fine">MST: <b>${esc(d.private.tax_code)}</b> · ${find(d.private.tax_code, 'tìm')}</p>` : ''}
    ${d.private?.pro_note ? `<p class="fine">Đối tác ghi cho Flexfit: ${esc(d.private.pro_note)}</p>` : ''}
    <p class="fine">Cam kết dịch vụ & SLA: ${d.private?.terms_at ? `✓ phiên bản ${esc(d.private.terms_version)} · ${dt(d.private.terms_at)}` : '<span class="tag warn">chưa cam kết</span>'}</p>
    <div class="row">${!p.verified ? btn('✓ Xác minh & hiện cho khách', 'adVerify', { id: p.id, approve: true }, 'small primary') : btn('Bỏ xác minh', 'adProPatch', { id: p.id, verified: false }, 'small ghost')}</div>
    ${!p.verified ? `<form data-form="adVerify" class="mini"><input type="hidden" name="id" value="${esc(p.id)}"><input type="hidden" name="approve" value="false">
      <textarea name="note" rows="2" required placeholder="Cần bổ sung gì? (đối tác nhận email này)" aria-label="Lý do cần bổ sung"></textarea><button class="small">Yêu cầu bổ sung</button></form>` : ''}</div>`;
}
function replaceManagerForm(kind, id, member) {
  if (!isAdm()) return '';
  return `<details class="vrow"><summary>Đổi tài khoản quản lý</summary>
    <form data-form="adReplaceManager" class="row">
      <input type="hidden" name="kind" value="${esc(kind)}"><input type="hidden" name="id" value="${esc(id)}">
      <input type="hidden" name="account" value="${esc(member.id)}"><input type="hidden" name="previous" value="${esc(member.email || member.name || member.id)}">
      <label>Email người quản lý mới <input name="email" type="email" required autocomplete="off"></label>
      <button class="small">Chuyển quyền</button>
    </form></details>`;
}
function proContactForm(p, x) {
  const c = proContactFields(x);
  return `<details class="vrow"><summary>Sửa liên hệ nội bộ</summary>
    <form data-form="adProDetailsContact" class="mini"><input type="hidden" name="id" value="${esc(p.id)}">
      <label>Số điện thoại (số chính đứng đầu)<textarea name="phones" rows="2">${esc(c.phones)}</textarea></label>
      <label>Email liên hệ (cách nhau bằng dấu phẩy)<textarea name="emails" rows="2">${esc(c.emails)}</textarea></label>
      <label>Địa chỉ <input name="address" value="${esc(c.address)}"></label>
      <label>Website <input name="website" value="${esc(c.website)}"></label>
      <label>Facebook <input name="facebook" value="${esc(c.facebook)}"></label>
      <button class="small">Lưu liên hệ</button>
    </form></details>`;
}
function proProfileForm(p) {
  return `<details class="vrow"><summary>Sửa hồ sơ hiển thị</summary>
    <form data-form="adProProfile" class="mini"><input type="hidden" name="id" value="${esc(p.id)}">
      <label>Tên đối tác <input name="name" value="${esc(p.name)}" required maxlength="160"></label>
      <label>Tỉnh/thành chính <input name="province" value="${esc(p.province || '')}"></label>
      <label>Khu vực phục vụ (cách nhau bằng dấu phẩy)<textarea name="areas" rows="2">${esc((p.areas || []).join(', '))}</textarea></label>
      <label>Giới thiệu <textarea name="bio" rows="4" maxlength="4000">${esc(p.bio || '')}</textarea></label>
      <button class="small">Lưu hồ sơ</button>
    </form></details>`;
}
function proDetail(d) {
  const p = d.pro, x = d.private || {};
  const works = p.source === 'pro' ? (p.portfolio || []) : [];
  const ncc = (p.types || []).includes('supplier') && !(p.types || []).some((t) => t === 'architect' || t === 'contractor');
  return `${ncc ? '<a class="back" href="#/admin/suppliers">← Nhà cung cấp</a>' : '<a class="back" href="#/admin/pros">← KTS / Nhà thầu</a>'}<div class="row between"><h1>${esc(p.name)}</h1><span>${p.source === 'pro' ? 'Tự đăng ký' : 'Danh bạ (cào)'} · ${esc(p.province || '')} · <small>${esc(p.id)}</small></span></div>
  <div class="grid2">${verifyBox(d)}
    <div class="card"><h3>Trạng thái</h3>
      <p>${p.published ? (p.source !== 'pro' || p.verified ? '<span class="tag ok">Khách đang thấy</span>' : '<span class="tag warn">Đã gửi — chờ xác minh</span>') : `<span class="tag">Đang ẩn · ${esc(p.hidden_reason || '')}</span>`}</p>
      <div class="row">${btn(p.published ? 'Ẩn khỏi danh bạ' : 'Hiện lại', 'adProPatch', { id: p.id, published: !p.published }, 'small ghost')}</div>
      <p class="fine">SLA: ${p.sla_misses} lần trễ · ${p.responses} lần đúng hạn · Credit: <b>${d.credits}</b></p>
      ${OPS() ? '' : `<form data-form="adCredits" class="row"><input type="hidden" name="id" value="${esc(p.id)}"><input name="amount" type="number" placeholder="+/− credit" required aria-label="Số credit"><input name="note" placeholder="Lý do" aria-label="Lý do"><button class="small">Cập nhật credit</button></form>`}
      <h4>Tài khoản quản lý</h4>${d.members.map((m) => `<div class="vrow">${m.email ? find(m.email) : esc(m.name || m.id)} <small>${esc(m.role)} · ${dt(m.created_at)}</small>${replaceManagerForm('pros', p.id, m)}</div>`).join('') || '<p class="fine">Chưa ai nhận hồ sơ.</p>'}
      ${!d.members.length && p.source === 'directory' ? `<form data-form="adInvite" class="row"><input type="hidden" name="id" value="${esc(p.id)}"><input name="email" type="email" required placeholder="Email KTS cung cấp" aria-label="Email mời nhận hồ sơ"><button class="small primary">Gửi lời mời nhận hồ sơ</button></form>
        ${(d.claimRequests || []).map((c) => `<div class="vrow"><span class="tag warn">Xin nhận</span> ${esc(c.email)}${c.phone ? ` · ☎ ${esc(c.phone)}` : ''} <small>${dt(c.at)}</small>${c.note ? `<p class="fine">${esc(c.note)}</p>` : ''}
          <div class="row">${btn('Đã gọi xác nhận — gửi lời mời', 'adInvite', { id: p.id, email: c.email }, 'small primary')}</div></div>`).join('')}
        ${d.invites.map((v) => `<div class="vrow fine">${esc(v.email)} · gửi ${dt(v.created_at)} · ${v.used_at ? 'đã dùng' : new Date(v.expires_at) < new Date() ? 'hết hạn' : 'còn hiệu lực'}</div>`).join('')}` : ''}</div></div>
  <div class="grid2"><div class="card"><h3>Liên hệ nội bộ <small class="fine">· lần xem này đã ghi nhật ký</small></h3>
      <dl class="lspec one">${[['SĐT', x.phone ? `<a href="tel:${esc(x.phone)}">${esc(x.phone)}</a>${(x.phones_all || []).length > 1 ? ` <small>(${x.phones_all.map(esc).join(', ')})</small>` : ''}` : '—'],
        ['Email', (x.emails || []).map((e) => find(e)).join(', ') || '—'], ['Website', x.website ? `<a href="${esc(x.website)}" target="_blank" rel="noopener">${esc(x.website)}</a>` : '—'],
        ['Facebook', x.facebook ? `<a href="${esc(x.facebook)}" target="_blank" rel="noopener">mở</a>` : '—'], ['Địa chỉ', esc(x.address || '—')], ['Nguồn', x.origin_url ? `<a href="${esc(x.origin_url)}" target="_blank" rel="noopener">hồ sơ gốc</a>` : '—']]
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${isAdm() ? proContactForm(p, x) : ''}
      <label>Trạng thái liên hệ <select data-a="adProContact" data-args="${attr({ id: p.id })}">${Object.entries(CONTACT).map(([k, l]) => `<option value="${k}" ${x.contact_status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="fine">Đồng ý liên hệ: ${x.consent === true ? `✓ ${dt(x.consent_at)}` : x.consent === false ? `✗ ${dt(x.consent_at)}` : 'chưa có'}</p>
      <form data-form="adProNote" class="mini"><input type="hidden" name="id" value="${esc(p.id)}"><textarea name="note" rows="3" placeholder="Ghi chú cuộc gọi…">${esc(x.note || '')}</textarea><button class="small">Lưu ghi chú</button></form></div>
    <div class="card"><h3>Hồ sơ khách sẽ thấy</h3><p class="fine">${esc([(p.types || []).map((t) => PTYPE[t] || t).join(', '), (p.areas || []).join(', ')].filter(Boolean).join(' · '))}</p>${p.bio ? `<p>${esc(p.bio)}</p>` : ''}
      ${isAdm() ? proProfileForm(p) : ''}
      ${works.map((w) => `<h4>${esc(w.title)} <small class="fine">${esc([w.homeType, w.area && w.area + ' m²', w.year].filter(Boolean).join(' · '))}</small></h4><div class="ad-pf">${(w.images?.length ? w.images : w.cover ? [w.cover] : []).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>`).join('')
        || (d.projects || []).map((w) => `<div class="vrow">${esc(w.title)}</div>`).join('') || '<p class="fine">Chưa có công trình.</p>'}</div></div>
  <div class="card"><h3>Yêu cầu gần đây</h3><table class="tbl"><tr><th>Mã</th><th>Loại</th><th>Trạng thái</th><th>Giao</th><th>Hạn</th><th>Phản hồi</th></tr>
    ${d.recent.map((r) => `<tr><td>${find(r.code)}</td><td>${KIND[r.kind]}</td><td>${RSTAT[r.status] || r.status}${r.sla_owner === 'jega' ? ' · Flexfit' : ''}</td><td>${dt(r.notified_at)}</td><td>${dt(r.deadline_at)}</td><td>${dt(r.responded_at)}</td></tr>`).join('') || '<tr><td colspan="6" class="fine">Chưa có.</td></tr>'}</table></div>`;
}

function recipChips(list) {
  return (list || []).map((x) => `<span class="rcp ${x.status}">${esc(x.name)} · ${RSTAT[x.status] || x.status}${x.status === 'pending' ? ` · hạn ${dt(x.deadlineAt)}` : ''}${x.slaOwner === 'jega' && x.status === 'pending' ? ' · Flexfit gọi' : ''}</span>`).join(' ');
}
function requests(d) {
  const f = AD.f.requests;
  return `<h1>Yêu cầu & SLA</h1><div class="dir-filter wide">${filterBox('requests', 'Tìm mã yêu cầu, khách hoặc đối tác')}
    ${sel('requests', 'state', [['', 'Tất cả'], ['pending', 'Đang chờ phản hồi'], ['expired', 'Có bên quá hạn'], ['unassigned', 'Chưa có ai nhận']], f.state, 'Trạng thái')}
    ${sel('requests', 'kind', [['', 'Mọi loại'], ['lead', 'Tìm người làm'], ['consult', 'Tư vấn'], ['quote', 'Báo giá']], f.kind, 'Loại')}${srcSel('requests')}</div>
  ${d.requests.map(requestRow).join('') || `<div class="card"><strong>${f.q || f.state || f.kind || f.src ? 'Không có yêu cầu khớp bộ lọc' : 'Chưa có yêu cầu'}</strong><p class="fine">${f.q || f.state || f.kind || f.src ? 'Thử đổi bộ lọc hoặc từ khóa tìm kiếm.' : 'Khi khách gửi yêu cầu, bạn có thể theo dõi đơn vị nhận và hạn phản hồi tại đây.'}</p></div>`}
  ${pager('requests', d.requests.length)}`;
}
function requestRow(r) {
  const recipients = r.recipients || [];
  const waiting = recipients.filter(x => x.status === 'pending').sort((a,b) => (Date.parse(a.deadlineAt) || Infinity) - (Date.parse(b.deadlineAt) || Infinity));
  const next = waiting[0];
  const minutes = Math.ceil((Date.parse(next?.deadlineAt) - Date.now()) / 60000);
  const late = minutes <= 0 || recipients.some(x => x.status === 'expired');
  const responded = recipients.some(x => x.status === 'responded');
  const status = late ? 'Có bên quá hạn' : next ? 'Chờ phản hồi' : responded ? 'Đã phản hồi' : r.status === 'sent' ? 'Cần giao đơn vị' : 'Đã kết thúc';
  const time = Number.isFinite(minutes) ? (minutes <= 0 ? 'Trễ ' : 'Còn ') + (Math.abs(minutes) < 60 ? Math.abs(minutes) + ' phút' : Math.floor(Math.abs(minutes) / 60) + ' giờ ' + Math.abs(minutes) % 60 + ' phút') : '';
  return `<article class="card"><div class="row between"><a href="#/admin/requests/${esc(r.id)}"><strong>${esc(r.code || r.id.slice(0, 8))} · ${esc(KIND[r.kind] || r.kind)}</strong></a><span class="tag ${late ? 'bad' : next || !responded ? 'warn' : 'ok'}">${status}</span></div>
    <p>${esc(r.accountName || 'Khách')}${r.email ? ' · ' + find(r.email) : ''}${r.lead?.city ? ' · ' + esc(r.lead.city) : ''}</p>
    ${next ? `<p><strong>${next.slaOwner === 'jega' ? 'Flexfit phụ trách' : esc(next.name || 'Đối tác') + ' phụ trách'}</strong>${time ? ' · ' + time + ' · hạn ' + dt(next.deadlineAt) : ''}</p>` : ''}
    <small class="fine">Tạo ${dt(r.createdAt)}${r.mode ? ' · ' + esc(MODE[r.mode] || r.mode) : ''}</small> ${srcTag(r.src)}
    ${recipients.length ? `<details><summary>Đơn vị nhận (${recipients.length})</summary><div class="recips">${recipChips(recipients)}</div></details>` : ''}</article>`;
}
function reqDetail(d) {
  const r = d.request, l = r.lead || {};
  return `<a class="back" href="#/admin/requests">← Yêu cầu</a><h1>${esc(r.code || r.id.slice(0, 8))} · ${KIND[r.kind]}${r.mode ? ' · ' + MODE[r.mode] : ''}</h1>
  <div class="grid2"><div class="card"><h3>Khách</h3><p>${r.account_id ? `<code>${find(r.account_id, r.account_id.slice(0, 8))}</code> ` : ''}${esc(r.account_name || '')} ${r.email ? find(rv('request', r.id, 'email', r.email)) : '(khách chưa đăng nhập)'} ${esc(rv('request', r.id, 'account_phone', r.account_phone) || '')}${revealBtn('request', r.id, r.email, r.account_phone, r.contact?.phone, r.contact?.email)}</p>
      <p class="fine">Liên hệ khách cho phép chia sẻ: ${r.contact ? ((c) => esc([c.name, c.phone, c.email, c.address].filter(Boolean).join(' · ')))(rv('request', r.id, 'contact', r.contact) || r.contact) : 'không — liên hệ qua Flexfit'}</p>
      <p class="fine">${[l.homeType, l.area && l.area + ' m²', l.city, l.style, Array.isArray(l.budget) && `${l.budget[0]}–${l.budget[1]} triệu`, l.timeline].filter(Boolean).map(esc).join(' · ')}</p>
      ${r.note ? `<p>Lời nhắn: ${esc(r.note)}</p>` : ''}${(r.items || []).length ? `<p class="fine">${r.items.length} hạng mục báo giá</p>` : ''}
      ${r.home_id ? `<p><a href="#/admin/homes/${esc(r.home_id)}">Xem hồ sơ nhà →</a></p>` : ''}
      <h3>Trao đổi với khách</h3><form data-form="adContactNote" class="mini"><input type="hidden" name="id" value="${esc(r.id)}">
      <label>Nội dung trao đổi nội bộ<textarea name="note" rows="3" maxlength="2000" required placeholder="Ghi kết quả liên hệ, việc tiếp theo và thời gian đã hẹn."></textarea></label><button class="small">Lưu trao đổi</button></form>
      ${(d.notes || []).map((n) => `<div class="vrow"><small>${dt(n.at)} · ${esc(n.name || 'Nhân viên')}</small><p style="white-space:pre-wrap">${esc(n.note)}</p></div>`).join('')}</div>
    <div class="card"><h3>Đơn vị nhận</h3>${d.recipients.map((x) => `<div class="vrow"><a href="#/admin/pros/${esc(x.proId)}">${esc(x.name)}</a> <span class="rcp ${x.status}">${RSTAT[x.status]}</span> <small>giao ${dt(x.notifiedAt)} · hạn ${dt(x.deadlineAt)}${x.respondedAt ? ' · phản hồi ' + dt(x.respondedAt) : ''} · ${x.slaOwner === 'jega' ? 'Flexfit chịu SLA' : 'đối tác chịu SLA'}</small>
        ${x.status === 'pending' ? `<form data-form="adRespond" class="mini"><input type="hidden" name="id" value="${esc(r.id)}"><input type="hidden" name="proId" value="${esc(x.proId)}"><input name="message" required placeholder="Đã gọi đơn vị, kết quả…" aria-label="Ghi nhận cuộc gọi"><button class="small">Ghi phản hồi thay</button></form>` : ''}</div>`).join('') || '<p class="fine">Chưa có.</p>'}
      ${r.status === 'sent' ? `<form data-form="adAssign" class="row"><input type="hidden" name="id" value="${esc(r.id)}"><input name="proId" required placeholder="Mã đối tác (vd ex-957) — tìm ở ô Tìm mọi thứ" aria-label="Mã đối tác"><button class="small">Giao thêm</button></form>` : ''}</div></div>
  <div class="grid2"><div class="card"><h3>Phản hồi</h3>${d.responses.map((x) => `<div class="reply"><b>${esc(x.name)}</b> <small>${dt(x.at)}${x.body?.byJega ? ' · Flexfit ghi thay' : ''}</small><p>${esc(x.body?.message || (x.body?.quote ? 'Báo giá' : ''))}</p></div>`).join('') || '<p class="fine">Chưa có.</p>'}</div>
    <div class="card"><h3>Dòng thời gian</h3><ul class="log">${d.events.map((e) => `<li>${dt(e.at)} · ${esc(e.kind)}${e.proId ? ' · ' + esc(e.proId) : ''}</li>`).join('')}</ul></div></div>`;
}

function homes(d) {
  return `<h1>Hồ sơ nhu cầu khách</h1><p class=fine>Mở hồ sơ nhà để xem nhu cầu và các yêu cầu liên quan.</p><div class="dir-filter wide">${filterBox('homes', 'Tìm tên nhà, email/SĐT khách, tỉnh, mã yêu cầu')}${srcSel('homes')}</div>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Nhà</th><th>Khách</th><th>Loại · khu vực</th><th>Ngân sách</th><th>Phong cách</th><th>Tìm người làm</th><th>Yêu cầu</th><th>Cập nhật</th></tr>
  ${d.homes.map((h) => `<tr><td><a href="#/admin/homes/${h.id}">${esc(h.name || 'Ngôi nhà')}</a>${srcTag(h.src)}</td><td>${esc(h.accountName || '')} ${h.email ? find(rv('home', h.id, 'email', h.email)) : 'khách'}${h.phone ? ' · ' + esc(rv('home', h.id, 'phone', h.phone)) : ''}${revealBtn('home', h.id, h.email, h.phone)}</td>
    <td>${esc([h.homeType, h.area && h.area + ' m²', h.city].filter(Boolean).join(' · ') || '—')}</td><td>${esc(h.budget || '—')}</td><td>${esc(h.style || '—')}</td>
    <td>${h.expertsConfirmed ? MODE[h.expertsMode] || h.expertsMode : '—'}</td><td>${h.requests}</td><td>${dt(h.updatedAt)}</td></tr>`).join('') || '<tr><td colspan="8" class="fine">Không có.</td></tr>'}</table></div>
  ${pager('homes', d.homes.length)}`;
}
function homeDetail(d) {
  const f = d.home.facts || {};
  return `<a class="back" href="#/admin/homes">← Hồ sơ nhu cầu khách</a><h1>${esc(d.home.name || 'Ngôi nhà')}</h1><p>${esc(d.home.account_name || '')} ${d.home.email ? find(rv('home', d.home.id, 'email', d.home.email)) : ''} ${esc(rv('home', d.home.id, 'phone', d.home.phone) || '')}${revealBtn('home', d.home.id, d.home.email, d.home.phone)}</p>
  <div class="card"><h3>Flexfit đã biết</h3><dl class="lspec">${Object.entries(f).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(Array.isArray(v?.value) ? v.value.join(', ') : typeof v?.value === 'object' ? JSON.stringify(v.value) : v?.value ?? '')}</dd></div>`).join('')}</dl></div>
  <div class="card"><h3>Yêu cầu</h3>${d.requests.map((x) => `<div class="vrow"><a href="#/admin/requests/${x.request.id}">${esc(x.request.code || x.request.id.slice(0, 8))}</a> · ${KIND[x.request.kind]} <div class="recips">${recipChips(x.recipients)}</div></div>`).join('') || '<p class="fine">Chưa có.</p>'}</div>`;
}

const accountDate = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
});
const accountTime = (v) => v && Number.isFinite(Date.parse(v)) ? accountDate.format(new Date(v)) : '—';
const accountColumns = [
  ['created', 'Ngày tạo', (a) => accountTime(a.createdAt), true],
  ['login', 'Đăng nhập', (a) => accountTime(a.lastLoginAt), true],
  ['id', 'Mã tài khoản', (a) => `<code>${find(a.id, a.id.slice(0, 8))}</code>`],
  ['source', 'Nguồn', (a) => esc(!a.src || a.src === 'jega' ? 'Flexfit' : AD.partnerNames[a.src] || a.src)],
  ['status', 'Trạng thái', (a) => a.disabledAt ? 'Đã khóa' : 'Hoạt động'],
  ['locked', 'Ngày khóa', (a) => accountTime(a.disabledAt)],
];
const columnKey = 'jega.admin.accountColumns.v1';
let visibleColumns = accountColumns.filter((c) => c[3]).map(([key]) => key);
try {
  const saved = JSON.parse(localStorage.getItem(columnKey));
  if (Array.isArray(saved)) visibleColumns = saved;
} catch { /* Dùng mặc định khi trình duyệt chặn lưu trữ. */ }

document.addEventListener('change', (event) => {
  const input = event.target;
  if (!input.matches('[data-account-toggle]')) return;
  const panel = input.closest('[data-account-panel]');
  visibleColumns = Array.from(panel.querySelectorAll('[data-account-toggle]:checked'), (el) => el.value);
  for (const cell of panel.querySelectorAll('[data-account-column]')) {
    cell.hidden = !visibleColumns.includes(cell.dataset.accountColumn);
  }
  try { localStorage.setItem(columnKey, JSON.stringify(visibleColumns)); } catch { /* Giữ lựa chọn trong phiên. */ }
});

function accounts(d) {
  const columns = (a) => accountColumns.map(([key, label, render]) => {
    const tag = a ? 'td' : 'th';
    return `<${tag} data-account-column="${key}" style="white-space:nowrap" ${visibleColumns.includes(key) ? '' : 'hidden'}>${a ? render(a) : label}</${tag}>`;
  }).join('');
  return `<h1>Tài khoản</h1>
  ${isAdm() ? `<details class="card"><summary style="cursor:pointer"><strong>+ Tạo tài khoản</strong></summary>
    <p class="fine">Dùng email người nhận có thể truy cập để lấy mã đăng nhập. Tài khoản Pro sẽ tự hoàn thiện hồ sơ sau khi đăng nhập.</p>
    <form data-form="adCreateAccount" class="row" style="flex-wrap:wrap;align-items:end">
      <label>Họ tên<input name="name" required maxlength="100" placeholder="Nguyễn Văn An"></label>
      <label>Email đăng nhập<input type="email" name="email" required placeholder="an@example.com"></label>
      <label>Vai trò<select name="role" required><option value="">Chọn vai trò</option><option value="pro">Pro</option><option value="ops">Vận hành (Operation)</option><option value="customer">Khách hàng</option></select></label>
      <button type="submit">Tạo tài khoản</button>
    </form></details>` : ''}
  <div class="dir-filter wide">${filterBox('accounts', 'Tìm email, tên, SĐT, mã tài khoản')}${srcSel('accounts')}</div>
  <div data-account-panel>
  <details style="margin:0 0 12px"><summary style="cursor:pointer">Cột hiển thị</summary>
    <div class="row" style="flex-wrap:wrap;padding:10px 0">
      ${accountColumns.map(([key, label]) => `<label class="check"><input type="checkbox" data-account-toggle value="${key}" ${visibleColumns.includes(key) ? 'checked' : ''}> ${label}</label>`).join('')}
    </div>
  </details>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Email</th><th>Tên · SĐT</th><th>Vai trò</th><th>Nhà</th><th>Yêu cầu</th>${columns()}<th>Thao tác</th></tr>
  ${d.accounts.map((a) => `<tr class="${a.disabledAt ? 'off' : ''}"><td>${find(rv('account', a.id, 'email', a.email) || rv('account', a.id, 'phone', a.phone))}${srcTag(a.src)}</td><td>${esc(a.name || '')} ${esc(rv('account', a.id, 'phone', a.phone) || '')}${revealBtn('account', a.id, a.email, a.phone)}</td><td>${a.roles.map(esc).join(', ')}${a.pros ? ` · <a href="#/admin/pros/${esc(a.pros[0])}">hồ sơ</a>` : ''}</td>
    <td>${a.homes ? `<a href="#/admin/homes" data-a="adFilter" data-args="${attr({ view: 'homes', k: 'q', value: acctKey(a), go: true })}">${a.homes}</a>` : 0}</td>
    <td>${a.requests ? `<a href="#/admin/requests" data-a="adFilter" data-args="${attr({ view: 'requests', k: 'q', value: acctKey(a), go: true })}">${a.requests}</a>` : 0}</td>${columns(a)}
    <td>${OPS() ? (a.roles.includes('admin') || a.roles.includes('ops') ? '<small class="fine">Đội Flexfit</small>' : `<form data-form="adLock" class="row"><input type="hidden" name="id" value="${a.id}"><input type="hidden" name="disabled" value="${a.disabledAt ? 'false' : 'true'}"><input name="reason" required maxlength="200" placeholder="Lý do ${a.disabledAt ? 'mở' : 'khóa'}" aria-label="Lý do"><button class="tiny ${a.disabledAt ? '' : 'ghost'}">${a.disabledAt ? 'Mở khóa' : 'Khóa'}</button></form>`) : `<form data-form="adRoles" class="row"><input type="hidden" name="id" value="${a.id}"><label class="check"><input type="checkbox" name="pro" ${a.roles.includes('pro') ? 'checked' : ''}> Pro</label><label class="check"><input type="checkbox" name="ops" ${a.roles.includes('ops') ? 'checked' : ''}> Vận hành</label><label class="check"><input type="checkbox" name="admin" ${a.roles.includes('admin') ? 'checked' : ''}> Admin</label><label class="check"><input type="checkbox" name="disabled" ${a.disabledAt ? 'checked' : ''}> Khóa</label><button class="tiny">Lưu</button></form><details><summary style="cursor:pointer;font-size:12px">Sửa tên/SĐT</summary><form data-form="adAccountInfo" class="row"><input type="hidden" name="id" value="${a.id}"><input name="name" value="${esc(a.name || '')}" maxlength="100" placeholder="Họ tên" aria-label="Họ tên"><input name="phone" value="${esc(a.phone || '')}" inputmode="tel" placeholder="SĐT (để trống = xóa)" aria-label="SĐT"><button class="tiny">Lưu</button></form></details>`}</td></tr>`).join('') || '<tr><td colspan="12" class="fine">Không có.</td></tr>'}</table></div>
  </div>${pager('accounts', d.accounts.length)}`;
}
function sla(d) {
  return `<div class="row between"><h1>Uy tín & SLA</h1>${btn('Quét SLA ngay', 'adSweep', {}, 'small ghost')}</div>
  <p class="notice">Đối tác phải phản hồi khách trong <b>${net.slaHours} giờ làm việc</b> (T2–T6 8:00–17:30, T7 8:00–12:00, nghỉ CN và ngày lễ). Quá hạn: mất slot, giảm điểm uy tín. Hồ sơ chưa có người nhận: Flexfit gọi thay, không trừ uy tín đối tác.</p>
  <p class="fine">Lần quét này: ${d.sweep.expired ?? 0} người nhận chuyển sang quá hạn.</p>
  <table class="tbl"><tr><th>Đối tác</th><th>Trễ SLA</th><th>Đúng hạn</th><th>Đang chờ</th></tr>${d.pros.map((p) => `<tr><td><a href="#/admin/pros/${esc(p.id)}">${esc(p.name)}</a></td><td>${p.slaMisses}</td><td>${p.responses}</td><td>${p.pending}</td></tr>`).join('') || '<tr><td colspan="4" class="fine">Chưa có dữ liệu.</td></tr>'}</table>`;
}
// Chi phí AI: token thật × đơn giá chính thức (server/usage.mjs). VNĐ quy đổi theo tỷ giá tạm tính.
const VND = 26300;
const ROUTE = { copilot: 'Copilot chat', space: 'Phân tích mặt bằng', boq: 'Bóc tách hồ sơ', detect: 'Nhận diện đồ trên ảnh', render: 'Tạo ảnh 3D', match: 'Ghép mẫu catalog', tryon: 'Thử nội thất (Muse)' };
const STEP = { top: 'ảnh toàn cảnh', layout: 'đọc phòng', rooms: 'ảnh 4 phòng', furniture: 'nội thất', tile: 'sàn & ốp' };
const usd = (v, n = 4) => (v == null ? '—' : '$' + Number(v).toFixed(n));
const vnd = (v) => (v == null ? '—' : Math.round(Number(v) * VND).toLocaleString('vi-VN') + 'đ');
const tok = (v) => (v == null ? '—' : Number(v).toLocaleString('vi-VN'));
// Tài khoản khớp với mã khách (cùng IP với phiên đăng nhập / lượt dùng thử).
const whoOf = (list) => (list || []).length ? list.slice(0, 3).map((a) => (a.email ? find(a.email) : `<span class="fine">khách chưa đăng nhập${a.phone ? ' · ' + esc(a.phone) : ''}</span>`)).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '') : '<span class="fine">chưa khớp tài khoản</span>';
function ai(d) {
  const t = d.total, per = t.visitors ? t.usd / t.visitors : null;
  return `<div class="row between"><h1>Chi phí AI</h1>${sel('ai', 'days', [['1', 'Hôm nay'], ['7', '7 ngày'], ['30', '30 ngày'], ['90', '90 ngày']], AD.f.ai.days, 'Khoảng thời gian')}</div>
  <div class="kpis"><div><small>Tổng chi phí AI</small><b>${vnd(t.usd)}</b><span>${usd(t.usd, 2)}</span></div>
    <div><small>Mỗi khách có dùng AI</small><b>${vnd(per)}</b><span>${usd(per)} · ${t.visitors} khách</span></div>
    <div><small>Lượt gọi AI</small><b>${tok(t.calls)}</b><span>${t.failed} lượt lỗi vẫn tính tiền</span></div>
    <div><small>Mỗi lượt gọi</small><b>${vnd(t.calls ? t.usd / t.calls : null)}</b><span>trung bình</span></div></div>
  <div class="card"><h3>Theo thao tác</h3><div style="overflow-x:auto"><table class="tbl"><tr><th>Thao tác · model</th><th>Lượt</th><th>Khách</th><th>Token vào (cache)</th><th>Token ra (suy luận)</th><th>Mỗi lượt</th><th>Tổng</th></tr>
    ${d.routes.map((r) => `<tr><td>${esc(ROUTE[r.route] || r.route)}${r.step ? ` · ${esc(STEP[r.step] || r.step)}` : ''}<br><small class="fine" style="white-space:nowrap">${esc(r.model || '—')}</small>${r.unpriced ? ' <span class="tag warn">chưa có đơn giá</span>' : ''}</td>
      <td>${tok(r.calls)}</td><td>${tok(r.visitors)}</td><td>${tok(r.avgIn)}${r.avgCached ? ` <small>(${tok(r.avgCached)})</small>` : ''}</td><td>${tok(r.avgOut)}${r.avgReasoning ? ` <small>(${tok(r.avgReasoning)})</small>` : ''}</td>
      <td>${vnd(r.avgUsd)}<br><small>${usd(r.avgUsd)}</small></td><td><b>${vnd(r.usd)}</b><br><small>${usd(r.usd, 2)}</small></td></tr>`).join('') || '<tr><td colspan="7" class="fine">Chưa có lượt gọi AI nào trong khoảng này.</td></tr>'}</table></div></div>
  <div class="card"><h3>Theo ngày</h3><table class="tbl"><tr><th>Ngày</th><th>Lượt</th><th>Khách</th><th>Chi phí</th></tr>
      ${d.daily.map((x) => `<tr><td>${esc(x.day.split('-').reverse().join('/'))}</td><td>${tok(x.calls)}</td><td>${tok(x.visitors)}</td><td>${vnd(x.usd)} <small>${usd(x.usd, 2)}</small></td></tr>`).join('') || '<tr><td colspan="4" class="fine">Chưa có.</td></tr>'}</table></div>
  <div class="card"><h3>Khách tốn nhiều nhất</h3><div style="overflow-x:auto"><table class="tbl"><tr><th>Mã khách</th><th>Tài khoản (khớp theo IP)</th><th>Lượt</th><th>Dùng</th><th>Chi phí</th><th>Lần cuối</th></tr>
      ${d.top.map((x) => `<tr><td><a href="#/admin/visitors/${esc(x.visitor)}"><code>${esc(x.visitor.slice(0, 8))}</code></a></td><td>${whoOf(x.accounts)}</td><td>${tok(x.calls)}</td><td><small>${esc(x.routes.split(', ').map((k) => ROUTE[k] || k).join(', '))}</small></td><td>${vnd(x.usd)}</td><td>${dt(x.lastAt)}</td></tr>`).join('') || '<tr><td colspan="6" class="fine">Chưa có.</td></tr>'}</table></div></div>
  <p class="fine">Số token lấy từ phản hồi thật của OpenAI/Gemini; tiền = token × đơn giá chính thức. VNĐ quy theo tỷ giá tạm 1 USD = ${VND.toLocaleString('vi-VN')}đ. Mã khách là mã băm IP (không lưu IP gốc); tài khoản được khớp khi cùng IP với phiên đăng nhập hoặc lượt dùng thử — cùng wifi/4G có thể ra nhiều người. Bấm mã khách để xem chi tiết.</p>`;
}
function visitorDetail(d) {
  return `<a class="back" href="#/admin/ai">← Chi phí AI</a><h1>Mã khách <code>${esc(d.visitors[0].slice(0, 8))}</code></h1>
  <div class="grid2"><div class="card"><h3>Tài khoản khớp theo IP</h3>${d.accounts.map((a) => `<div class="vrow">${a.email ? find(a.email) : '<span class="fine">Khách chưa đăng nhập</span>'} ${esc(a.name || '')} ${esc(a.phone || '')} <small>phiên gần nhất ${dt(a.at)}</small></div>`).join('')
      || '<p class="fine">Chưa khớp tài khoản nào — khách dùng AI mà chưa từng đăng nhập/gửi yêu cầu từ IP này.</p>'}
      ${d.requests.length ? `<h4>Yêu cầu</h4>${d.requests.map((r) => `<div class="vrow"><a href="#/admin/requests/${r.id}">${esc(r.code || r.id.slice(0, 8))}</a> · ${KIND[r.kind] || r.kind} <small>${dt(r.createdAt)} · ${esc(r.email || '')}</small></div>`).join('')}` : ''}
      ${d.homes.length ? `<h4>Hồ sơ nhà</h4>${d.homes.map((h) => `<div class="vrow"><a href="#/admin/homes/${h.id}">${esc(h.name || 'Ngôi nhà')}</a> <small>${dt(h.updatedAt)}</small></div>`).join('')}` : ''}</div>
    <div class="card"><h3>Dùng AI</h3><table class="tbl"><tr><th>Thao tác</th><th>Lượt</th><th>Chi phí</th><th>Từ – đến</th></tr>${d.summary.map((s) => `<tr><td>${esc(ROUTE[s.route] || s.route)}</td><td>${tok(s.calls)}</td><td>${vnd(s.usd)}</td><td><small>${dt(s.firstAt)} – ${dt(s.lastAt)}</small></td></tr>`).join('')}</table></div></div>
  <div class="card"><h3>50 lượt gần nhất</h3><div style="overflow-x:auto"><table class="tbl"><tr><th>Lúc</th><th>Thao tác</th><th>Model</th><th>Chi phí</th></tr>${d.recent.map((x) => `<tr><td>${dt(x.at)}</td><td>${esc(ROUTE[x.route] || x.route)}${x.step ? ' · ' + esc(STEP[x.step] || x.step) : ''}${x.ok ? '' : ' <span class="tag bad">lỗi</span>'}</td><td><small>${esc(x.model || '')}</small></td><td>${vnd(x.usd)}</td></tr>`).join('')}</table></div></div>`;
}
// ---------- Credit & nạp tiền ----------
const OST = { pending: ['Chờ thanh toán', 'warn'], paid: ['Đã cộng', 'ok'], cancelled: ['Đã hủy', ''], expired: ['Hết hạn', ''] };
const VIA = { webhook: 'PayOS báo', poll: 'Trang Pro kiểm tra', admin: 'Admin kiểm tra' };
const dong = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN') + 'đ');
function creditForm(d) {
  const t = AD.cTarget;
  if (!t) return `<div class="card"><h3>Cộng / trừ credit bằng tay</h3><p class="fine">Bấm “Cộng/trừ” ở dòng đối tác bên dưới (gõ tên vào ô lọc để tìm cả đối tác chưa có giao dịch).</p></div>`;
  const bal = d.pros.find((p) => p.id === t.id)?.balance;
  return `<form class="card" data-form="adCredits"><div class="qr-h"><h3>${esc(t.name)} <small class="fine">${esc(t.id)}${bal != null ? ` · số dư ${bal}` : ''}</small></h3>${btn('×', 'adCreditUnpick', {}, 'small ghost')}</div>
    <input type="hidden" name="id" value="${esc(t.id)}">
    <div class="row"><select name="kind" aria-label="Loại"><option value="transfer">Khách chuyển khoản (không qua QR)</option><option value="grant">Tặng / bù</option><option value="debit">Trừ credit</option></select>
      <input name="amount" type="number" min="1" max="10000" required placeholder="Số credit" aria-label="Số credit">
      <input name="vnd" type="number" min="0" step="1000" placeholder="Số tiền nhận (đ)" aria-label="Số tiền nhận">
      <input name="note" placeholder="Ghi chú / mã giao dịch ngân hàng" aria-label="Ghi chú"><button class="primary small">Lưu</button></div>
    <p class="fine">Theo gói: ${d.packs.map((p) => `${esc(p.name)} ${dong(p.price)} → ${p.credits} credit`).join(' · ')}. 1 credit = 10.000đ.</p></form>`;
}
// Báo lead sai (JL-31): đối tác báo trong 48 giờ sau khi mở; Hoàn = cộng lại đúng số credit đã trừ.
const RPT = { wrong_phone: 'Sai số / không liên lạc được', duplicate: 'Trùng khách đã có', no_need: 'Khách không có nhu cầu' };
const RPST = { pending: ['Chờ duyệt', 'warn'], refunded: ['Đã hoàn', 'ok'], rejected: ['Không hoàn', 'bad'] };
A.adReport = async ({ id, pro, approve }) => done(await api(`admin/lead-reports/${id}/${encodeURIComponent(pro)}`, { method: 'POST', body: { approve: !!approve } }), approve ? 'Đã hoàn credit.' : 'Đã từ chối.');
// Phễu khách (JL-33): số khách (ẩn danh) qua từng bước, theo công cụ; lọc theo nguồn vào.
const FSTEP = { open: 'Mở công cụ', value: 'Có kết quả', gate: 'Bị đòi đăng nhập', login: 'Đăng nhập xong', cta: 'Bấm nhờ chuyên gia', send: 'Gửi yêu cầu' };
const FFLOW = { space: 'Mặt bằng', style: 'Phong cách', render: 'Ảnh 3D', budget: 'Ước tính', experts: 'Tìm chuyên gia', consult: 'Nhận tư vấn (thẻ)', tryon: 'Thử đồ', boq: 'Bóc tách', account: 'Tài khoản' };
A.adFunnel = ({ days, srcSel, value }) => { if (srcSel) { AD.funnelSrc = value || ''; S.touch('ui'); return {}; } if (days) AD.funnelDays = Number(days); load(currentRoute(), true); return {}; };
function funnel(d) {
  const src = AD.funnelSrc || '', rows = (d.rows || []).filter((r) => !src || r.src === src);
  const srcs = [...new Set((d.rows || []).map((r) => r.src))].sort();
  const flows = [...new Set(rows.map((r) => r.flow))].sort((a, b) => (FFLOW[a] ? 0 : 1) - (FFLOW[b] ? 0 : 1) || a.localeCompare(b));
  const n = (f, s) => rows.filter((r) => r.flow === f && r.step === s).reduce((a, r) => a + r.n, 0);
  const tot = (s) => rows.filter((r) => r.step === s).reduce((a, r) => a + r.n, 0);
  return `<h1>Phễu khách</h1><p class="fine">Số khách (đếm theo máy, ẩn danh) qua từng bước trong ${d.days} ngày. Bắt đầu ghi từ 21/11/2026.</p>
  <div class="row">${[1, 7, 30].map((x) => btn(`${x} ngày`, 'adFunnel', { days: x }, d.days === x ? 'tiny primary' : 'tiny ghost')).join(' ')}
    <select data-a="adFunnel" data-args="${attr({ srcSel: true })}" aria-label="Nguồn"><option value="">Mọi nguồn</option>${srcs.map((s) => `<option ${s === src ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
  ${flows.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Công cụ</th>${d.steps.map((s) => `<th>${FSTEP[s]}</th>`).join('')}</tr>
    ${flows.map((f) => `<tr><td>${esc(FFLOW[f] || f)}</td>${d.steps.map((s) => `<td>${n(f, s) || ''}</td>`).join('')}</tr>`).join('')}
    <tr><th>Tổng</th>${d.steps.map((s) => `<th>${tot(s) || ''}</th>`).join('')}</tr></table></div>` : '<p class="fine">Chưa có số liệu.</p>'}`;
}
// Ảnh 3D đã tạo (JL-15): mặt bằng khách dùng + ảnh kết quả + phản hồi, để team soát chất lượng. Bấm ảnh để phóng to.
A.adRenders = ({ fb, page }) => { if (fb !== undefined) { AD.rfb = fb; AD.rpage = 1; } if (page) AD.rpage = page; load(currentRoute(), true); return {}; };
const FBTAG = (r) => (r.feedback > 0 ? '<span class="tag ok">👍</span>' : r.feedback < 0 ? `<span class="tag bad">👎${r.reason ? ' ' + esc(r.reason) : ''}</span>` : '<span class="tag">Chưa phản hồi</span>');
function renders(d) {
  const img = (id, i, alt) => `<figure class="zoomable"><img src="/api/v1/admin/renders/${id}/img/${i}" alt="${esc(alt)}" loading="lazy"><figcaption>${esc(alt)}</figcaption></figure>`;
  const f = AD.rfb || '', k = d.kpi || {};
  return `<h1>Ảnh AI đã tạo</h1><p class="fine">${k.n || 0} lần tạo (thử nội thất ${k.tryon || 0}) · 👍 ${k.good || 0} · 👎 ${k.bad || 0}. Bấm ảnh để phóng to.</p>
  <div class="row">${[['', 'Tất cả'], ['3d', 'Ảnh 3D'], ['tryon', 'Thử nội thất'], ['bad', '👎 Chưa ưng'], ['good', '👍 Ưng'], ['none', 'Chưa phản hồi']].map(([v, l]) => btn(l, 'adRenders', { fb: v }, f === v ? 'tiny primary' : 'tiny ghost')).join(' ')}</div>
  ${(d.renders || []).map((r) => r.input?.type === 'tryon' ? `<div class="card ad-render"><div class="row between"><b>Thử nội thất · ${esc((r.input.products || []).map((p) => p.name).join(' + ') || 'sản phẩm')}</b>${FBTAG(r)}</div>
    <small class="fine">${dt(r.at)} · ${esc(r.who)}${r.input.room ? ' · ' + esc(r.input.room) : ''}${(r.input.products || []).some((p) => p.supplierKey) ? ' · NCC ' + esc([...new Set(r.input.products.map((p) => p.supplierKey).filter(Boolean))].join(', ')) : ''}${r.input.model ? ' · ' + esc(r.input.model) : ''}</small>
    <div class="ad-render-imgs">${r.hasPlan ? img(r.id, 'plan', 'Ảnh phòng gốc') : ''}${Array.from({ length: r.n }, (_, i) => img(r.id, i, 'Kết quả thử')).join('')}</div></div>` : `<div class="card ad-render"><div class="row between"><b>${esc(r.input?.style || 'Theo mô tả')}${r.input?.planName ? ' · ' + esc(r.input.planName) : ''}</b>${FBTAG(r)}</div>
    <small class="fine">${dt(r.at)} · ${esc(r.who)}${r.input?.homeType ? ' · ' + esc(r.input.homeType) : ''}${r.input?.area ? ' · ' + esc(r.input.area) + ' m²' : ''}${r.input?.model ? ' · ' + esc(r.input.model) : ''}${r.input?.note ? ' · “' + esc(r.input.note) + '”' : ''}</small>
    <div class="ad-render-imgs">${r.hasPlan ? img(r.id, 'plan', 'Mặt bằng đầu vào') : ''}${Array.from({ length: r.n }, (_, i) => img(r.id, i, i === 0 ? 'Ảnh 3D toàn nhà' : 'Ảnh 3D 4 phòng')).join('')}</div></div>`).join('') || '<p class="fine">Chưa có ảnh nào.</p>'}
  ${d.pages > 1 ? `<div class="row">${btn('← Trước', 'adRenders', { page: Math.max(1, d.page - 1) }, 'tiny ghost')}<span class="fine">Trang ${d.page}/${d.pages}</span>${btn('Tiếp →', 'adRenders', { page: Math.min(d.pages, d.page + 1) }, 'tiny ghost')}</div>` : ''}`;
}
function reports(d) {
  const rows = d.reports || [];
  return `<h1>Báo lead sai</h1><p class="fine">Đối tác báo trong 48 giờ sau khi mở liên hệ. Hoàn = cộng lại đúng số credit đã trừ.</p>
  ${rows.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Lúc báo</th><th>Đối tác</th><th>Yêu cầu</th><th>Lý do</th><th>Credit</th><th>Trạng thái</th><th></th></tr>
  ${rows.map((r) => `<tr><td>${dt(r.reportedAt)}</td><td><a href="#/admin/pros/${esc(r.proId)}">${esc(r.proName)}</a></td><td><a href="#/admin/requests/${esc(r.requestId)}">${esc(r.requestId.slice(0, 8))}</a></td>
    <td>${esc(RPT[r.reason] || r.reason)}${r.note ? `<br><small>${esc(r.note)}</small>` : ''}</td><td>${r.cost}</td><td><span class="tag ${RPST[r.status]?.[1] || ''}">${RPST[r.status]?.[0] || ''}</span></td>
    <td>${r.status === 'pending' ? btn('Hoàn', 'adReport', { id: r.requestId, pro: r.proId, approve: true }, 'tiny primary') + ' ' + btn('Không hoàn', 'adReport', { id: r.requestId, pro: r.proId, approve: false }, 'tiny ghost') : ''}</td></tr>`).join('')}</table></div>` : '<p class="fine">Chưa có báo cáo nào.</p>'}`;
}
function credits(d) {
  const s = d.stats;
  return `<h1>Credit & nạp tiền</h1>
  ${d.payReady ? '' : '<p class="notice">Chưa cấu hình PayOS (PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY) — đối tác chưa nạp qua QR được.</p>'}
  ${d.ops ? `<div class="kpis"><div><small>Mã QR đang chờ</small><b>${s.pending}</b><span>lệnh</span></div></div>` : `<div class="kpis"><div><small>Thu qua QR 30 ngày</small><b>${dong(s.paid_30d)}</b><span>${s.paid_30d_n} lệnh</span></div>
    <div><small>Mã QR đang chờ</small><b>${s.pending}</b><span>lệnh</span></div>
    <div><small>Cộng tay 30 ngày</small><b>${s.manual_30d}</b><span>credit</span></div>
    <div><small>Credit đối tác đang giữ</small><b>${Number(s.outstanding).toLocaleString('vi-VN')}</b><span>credit</span></div></div>
  ${creditForm(d)}`}
  <div class="dir-filter wide">${filterBox('credits', 'Tìm tên / mã đối tác, mã đơn nạp')}</div>
  <h3>Số dư đối tác</h3>
  <table class="tbl"><tr><th>Đối tác</th><th>Số dư</th>${d.ops ? '' : '<th>Đã nạp QR</th>'}<th>Giao dịch gần nhất</th><th></th></tr>
    ${d.pros.map((p) => `<tr><td><a href="#/admin/pros/${esc(p.id)}">${esc(p.name)}</a>${p.claimed ? '' : ' <span class="tag">chưa nhận hồ sơ</span>'}</td><td><b>${p.balance}</b></td>${d.ops ? '' : `<td>${p.paid_vnd ? dong(p.paid_vnd) : '—'}</td>`}<td>${dt(p.last_at)}</td>
      <td>${d.ops ? '' : btn('Cộng/trừ', 'adCreditPick', { id: p.id, name: p.name }, 'small ghost')}</td></tr>`).join('') || '<tr><td colspan="5" class="fine">Không có đối tác.</td></tr>'}</table>
  ${pager('credits', d.pros.length)}
  <h3>Lệnh nạp qua QR</h3>
  <table class="tbl"><tr><th>Tạo lúc</th><th>Mã đơn</th><th>Đối tác</th><th>Gói</th><th>Số tiền</th><th>Trạng thái</th></tr>
    ${d.orders.map((o) => `<tr><td>${dt(o.createdAt)}</td><td>${esc(o.code)}</td><td><a href="#/admin/pros/${esc(o.proId)}">${esc(o.proName)}</a></td><td>${esc(o.name)} · ${o.credits}</td><td>${dong(o.paidVnd ?? o.amount)}</td>
      <td><span class="tag ${OST[o.status]?.[1] || ''}">${OST[o.status]?.[0] || esc(o.status)}</span>${o.status === 'paid' ? ` <small class="fine">${dt(o.paidAt)}${o.via ? ' · ' + esc(VIA[o.via] || o.via) : ''}</small>` : ''}
        ${o.status !== 'paid' && o.status !== 'cancelled' ? btn('Kiểm tra lại', 'adOrderCheck', { code: o.code }, 'small ghost') : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="fine">Chưa có lệnh nạp.</td></tr>'}</table>`;
}
function audit(d) {
  return `<h1>Nhật ký thao tác</h1><div class="dir-filter wide">${filterBox('audit', 'Tìm thao tác, đối tượng, email người làm')}</div>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Thời gian</th><th>Người làm</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th></tr>
  ${d.log.map((x) => `<tr><td>${dt(x.at)}</td><td>${esc(x.actor || '—')}</td><td>${esc(x.action)}</td><td>${find(x.target)}</td><td><small>${esc(JSON.stringify(x.detail))}</small></td></tr>`).join('') || '<tr><td colspan="5" class="fine">Không có.</td></tr>'}</table></div>
  ${pager('audit', d.log.length)}`;
}
// Kết quả tìm chung: mỗi nhóm một bảng nhỏ, bấm để mở chi tiết.
function search(d) {
  if (!d.q) return '<h1>Tìm kiếm</h1><p class="fine">Nhập mã tài khoản (khóa chính), email, SĐT, mã yêu cầu (RQ-…), mã khách AI (8 ký tự trong Chi phí AI), tên đối tác hoặc mã hồ sơ.</p>';
  const n = d.accounts.length + d.pros.length + d.requests.length + d.homes.length + d.visitors.length;
  const block = (title, rows) => (rows ? `<h3>${title}</h3><div class="card">${rows}</div>` : '');
  return `<h1>Kết quả cho “${esc(d.q)}” <small class="fine">${n}</small></h1><div class="ad-hits">
    ${n ? '' : '<p class="fine">Không tìm thấy. Mã khách AI cần ít nhất 6 ký tự; mã tài khoản, email/SĐT gõ một phần cũng được.</p>'}
    ${block('Yêu cầu', d.requests.map((r) => `<div class="vrow"><a href="#/admin/requests/${r.id}"><b>${esc(r.code || r.id.slice(0, 8))}</b></a> · ${KIND[r.kind] || r.kind} <small>${dt(r.createdAt)} · ${esc(r.email || 'khách')}${r.city ? ' · ' + esc(r.city) : ''}</small></div>`).join(''))}
    ${block('Mã khách AI', d.visitors.map((v) => `<div class="vrow"><a href="#/admin/visitors/${esc(v.visitor)}"><code>${esc(v.visitor.slice(0, 8))}</code></a> <small>${tok(v.calls)} lượt · ${vnd(v.usd)} · lần cuối ${dt(v.lastAt)}</small></div>`).join(''))}
    ${block('Tài khoản', d.accounts.map((a) => `<div class="vrow"><code>${find(a.id, a.id.slice(0, 8))}</code> <b>${esc(a.email || 'Khách chưa đăng nhập')}</b> ${esc(a.name || '')} ${esc(a.phone || '')} <small>${a.roles.map(esc).join(', ')} · tạo ${dt(a.createdAt)}</small>
      ${a.requests ? `<a href="#/admin/requests" data-a="adFilter" data-args="${attr({ view: 'requests', k: 'q', value: a.id, go: true })}">${a.requests} yêu cầu →</a>` : ''}
      <a href="#/admin/homes" data-a="adFilter" data-args="${attr({ view: 'homes', k: 'q', value: a.id, go: true })}">Nhà →</a></div>`).join(''))}
    ${block('Đối tác', d.pros.map((p) => `<div class="vrow"><a href="#/admin/pros/${esc(p.id)}">${esc(p.name)}</a> <small>${esc(p.id)} · ${p.source === 'pro' ? 'Tự đăng ký' : 'Danh bạ'} · ${esc(p.province || '')}</small> ${p.source === 'pro' ? vtag(p.verifyStatus) : ''}</div>`).join(''))}
    ${block('Hồ sơ nhà', d.homes.map((h) => `<div class="vrow"><a href="#/admin/homes/${h.id}">${esc(h.name || 'Ngôi nhà')}</a> <small>${esc(h.email || 'khách')} · ${dt(h.updatedAt)}</small></div>`).join(''))}</div>`;
}

// ---------- Đối tác white-label (living.jega.asia/<slug>) — public/js/partner-rules.js, server/partners.mjs ----------
// Danh sách đối tác nhớ lại để vẽ nhãn nguồn + bộ lọc nguồn ở các bảng khác.
AD.partnerNames = AD.partnerNames || {};
const loadPartnerNames = async () => { const r = await api('admin/partners'); if (r.ok) { AD.partnerNames = Object.fromEntries(r.data.partners.map((p) => [p.slug, p.name])); S.touch('ui'); } };
let namesAsked = false;
const srcTag = (s) => (s && s !== 'jega' ? `<span class="tag src-tag" title="Khách đến từ trang đối tác /${esc(s)}">${esc(AD.partnerNames[s] || s)}</span>` : '');
function srcSel(view) {
  if (!namesAsked) { namesAsked = true; loadPartnerNames(); }
  const opts = [['', 'Mọi nguồn'], ['jega', 'JEGA (bản chung)'], ...Object.entries(AD.partnerNames)];
  return opts.length > 2 ? sel(view, 'src', opts, AD.f[view].src, 'Nguồn khách') : '';
}
const readFile = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
A.adPartnerSave = async (d) => {
  let logo = d.logo || '';
  if (d.logoFile instanceof File && d.logoFile.size) {
    if (d.logoFile.size > 220_000) return { msg: 'Logo tối đa ~200 KB (PNG/JPG/WEBP/SVG). Hãy nén bớt.' };
    logo = await readFile(d.logoFile);
  }
  const body = {
    slug: d.slug, name: d.name, kind: d.kind, active: !!d.active, logo, color: d.color || '', tagline: d.tagline || '',
    exclusivePros: !!d.exclusivePros, segments: PSEGMENTS.map((s) => s.key).filter((k) => d['seg_' + k]),
    proId: d.proId || '', supplierKeys: d.supplierKeys || '', supplierNames: d.supplierNames || '',
    features: Object.fromEntries(PFEATURES.map(([k]) => [k, !!d['f_' + k]])),
    projects: d.projects || '', province: d.province || '', embed: { mode: d.embedMode === 'iframe' ? 'iframe' : 'link', domains: d.embedDomains || '' },
    plan: d.plan || '', contractEnd: d.contractEnd || '', note: d.note || '',
    ...(isAdm() ? { contact: { name: d.contactName, email: d.contactEmail, phone: d.contactPhone } } : {}),
  };
  const isNew = d.isNew === '1';
  const r = await api(isNew ? 'admin/partners' : `admin/partners/${encodeURIComponent(d.slug)}`, { method: isNew ? 'POST' : 'PUT', body });
  if (!r.ok) return { msg: msgOf(r) };
  namesAsked = false;
  if (isNew) { location.hash = '#/admin/partners/' + r.data.slug; AD.flash = `Đã tạo /${r.data.slug}.`; AD.flashRoute = 'admin/partners/' + r.data.slug; return {}; }
  return reload('Đã lưu. Trang đối tác cập nhật sau tối đa 1 phút.');
};
A.adPartnerMember = async ({ slug, email }) => done(await api(`admin/partners/${encodeURIComponent(slug)}/members`, { method: 'POST', body: { email } }), `Đã gán ${email} quản trị /${slug}.`);
A.adPartnerMemberRemove = async ({ slug, id }) => done(await api(`admin/partners/${encodeURIComponent(slug)}/members/${id}/remove`, { method: 'POST', body: {} }), 'Đã gỡ.');

// Báo cáo theo nguồn (F2): bản chung so với từng đối tác trong N ngày — server/v1/portal.mjs report().
const loadReport = async () => { const r = await api(`admin/partner-report?days=${AD.reportDays || 30}`); AD.preport = r.ok ? r.data : { err: msgOf(r) }; S.touch('ui'); };
A.adReportDays = ({ days }) => { AD.reportDays = days; AD.preport = null; AD.preportAsked = false; S.touch('ui'); return {}; };
function reportBlock() {
  if (!AD.preport) { if (!AD.preportAsked) { AD.preportAsked = true; loadReport(); } return '<p class="fine">Đang tải báo cáo…</p>'; }
  const R = AD.preport; if (R.err) return `<p class="notice">${esc(R.err)}</p>`;
  const v = (n) => (n == null ? '—' : Math.round(n).toLocaleString('vi-VN') + ' đ');
  return `<div class="row between"><h2>Báo cáo theo nguồn</h2><div class="row">${[7, 30, 90].map((n) => `<button class="tiny ${R.days === n ? 'primary' : 'ghost'}" data-a="adReportDays" data-args="${attr({ days: n })}">${n} ngày</button>`).join('')}</div></div>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Nguồn</th><th>Khách vào trang</th><th>Tài khoản mới</th><th>Để lại liên hệ</th><th>Hồ sơ nhà</th><th>Yêu cầu</th><th>Lượt AI</th>${R.ops ? '' : `<th>Chi phí AI thật</th><th>Tính cho đối tác (×${R.markup})</th>`}</tr>
  ${R.rows.map((x) => `<tr><td><b>${esc(x.name)}</b>${x.src !== 'jega' ? `<small class="who">/${esc(x.src)}</small>` : ''}</td><td>${x.visitors}</td><td>${x.accounts}</td><td>${x.contacts}</td><td>${x.homes}</td><td>${x.requests}</td><td>${x.aiCalls}</td>
    ${R.ops ? '' : `<td>${v(x.aiUsd * R.usdVnd)}</td><td>${x.aiVnd == null ? '—' : v(x.aiVnd)}</td>`}</tr>`).join('')}</table></div>
  <p class="fine">Khách vào trang = số khách mở trang (mã khách ẩn danh).${R.ops ? '' : ` Chi phí AI quy đổi ${R.usdVnd.toLocaleString('vi-VN')} đ/USD.`}</p>`;
}

function partners(d) {
  AD.partnerNames = Object.fromEntries(d.partners.map((p) => [p.slug, p.name]));
  return `<div class="row between"><h1>Đối tác white-label</h1>${OPS() ? '' : '<a class="button small primary" href="#/admin/partners/new">+ Thêm đối tác</a>'}</div>
  <p class="fine">Mỗi đối tác có trang riêng living.jega.asia/&lt;tên&gt;: logo của họ, không hiện đối thủ cùng ngành, tắt bớt tính năng. Khách dùng chung tài khoản với bản JEGA chung.</p>
  <div style="overflow-x:auto"><table class="tbl"><tr><th>Đối tác</th><th>Đường dẫn</th><th>Loại</th><th>Độc quyền</th><th>Khách</th><th>Hồ sơ nhà</th><th>Yêu cầu</th><th>Trạng thái</th></tr>
  ${d.partners.map((p) => `<tr><td><a href="#/admin/partners/${esc(p.slug)}"><b>${esc(p.name)}</b></a></td><td><a href="/${esc(p.slug)}" target="_blank" rel="noopener">/${esc(p.slug)} ↗</a><br><a class="fine" href="/${esc(p.slug)}/admin" target="_blank" rel="noopener">trang quản trị ↗</a></td>
    <td>${esc(PKINDS[p.kind] || '')}</td><td>${[p.exclusivePros ? 'KTS + nhà thầu' : '', ...(p.segments || []).map((k) => PSEGMENTS.find((s) => s.key === k)?.label || k)].filter(Boolean).map(esc).join(', ') || '—'}</td>
    <td><a href="#/admin/accounts" data-a="adFilter" data-args="${attr({ view: 'accounts', k: 'src', value: p.slug, go: true })}">${p.stats.accounts}</a></td>
    <td><a href="#/admin/homes" data-a="adFilter" data-args="${attr({ view: 'homes', k: 'src', value: p.slug, go: true })}">${p.stats.homes}</a></td>
    <td><a href="#/admin/requests" data-a="adFilter" data-args="${attr({ view: 'requests', k: 'src', value: p.slug, go: true })}">${p.stats.requests}</a></td>
    <td>${p.live ? '<span class="tag ok">Đang chạy</span>' : `<span class="tag bad">${p.active === false ? 'Đã tắt' : 'Hết hạn'}</span>`}${p.contractEnd ? `<small class="who">hạn ${esc(p.contractEnd)}</small>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="fine">Chưa có đối tác nào.</td></tr>'}</table></div>
  ${reportBlock()}`;
}
function partnerForm(d, slug) {
  const isNew = slug === 'new';
  const p = isNew ? { kind: 'build', active: true, features: {}, segments: [], embed: { mode: 'link', domains: [] }, projects: [], supplierKeys: [], supplierNames: [], members: [] } : d.partners.find((x) => x.slug === slug);
  if (!p) return `<a class="back" href="#/admin/partners">← Đối tác white-label</a><p class="notice">Không tìm thấy /${esc(slug)}.</p>`;
  const chk = (name, on, label) => `<label class="check"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
  const lines = (v) => esc((v || []).join('\n'));
  return `<a class="back" href="#/admin/partners">← Đối tác white-label</a><h1>${isNew ? 'Thêm đối tác white-label' : esc(p.name)}</h1>
  ${isNew ? '' : `<p><a class="button small ghost" href="/${esc(p.slug)}" target="_blank" rel="noopener">Xem thử living.jega.asia/${esc(p.slug)} ↗</a></p>`}
  <form data-form="adPartnerSave" class="card pt-form"><input type="hidden" name="isNew" value="${isNew ? '1' : ''}">
    <h3>Nhận diện</h3>
    <div class="grid2">
      <label>Đường dẫn (living.jega.asia/…) <input name="slug" required pattern="[a-z0-9-]{2,30}" value="${esc(p.slug || '')}" ${isNew ? '' : 'readonly'} placeholder="flexfit"></label>
      <label>Tên hiển thị <input name="name" required maxlength="60" value="${esc(p.name || '')}" placeholder="Flexfit"></label>
      <label>Loại đối tác <select name="kind">${Object.entries(PKINDS).map(([k, l]) => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Màu chủ đạo <input name="color" type="color" value="${esc(p.color || '#ce244c')}"></label>
      <label>Logo (tải lên, ≤ 200 KB) <input name="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>
      <label>hoặc link logo https://… <input name="logo" value="${esc(p.logo?.startsWith('data:') ? '' : p.logo || '')}" placeholder="https://flexfit.vn/logo.png"></label>
    </div>
    ${p.logo ? `<p class="fine">Logo hiện tại: <img src="${esc(p.logo)}" alt="" style="height:28px;vertical-align:middle"> ${p.logo.startsWith('data:') ? '<input type="hidden" name="logo" value="' + esc(p.logo) + '">' : ''}</p>` : ''}
    <label>Dòng giới thiệu (hiện khi chia sẻ link) <input name="tagline" maxlength="120" value="${esc(p.tagline || '')}" placeholder="Thiết kế nhà miễn phí cùng Flexfit"></label>
    ${OPS() ? '' : chk('active', p.active !== false, 'Đang chạy (tắt → link về bản JEGA chung)')}

    ${OPS() ? '<p class="fine">Vai trò Vận hành chỉ sửa tên, logo, màu, dòng giới thiệu. Phần dưới chỉ xem.</p>' : ''}
    <fieldset style="border:0;padding:0;margin:0;min-width:0" ${OPS() ? 'disabled' : ''}>
    <h3>Không hiện đối thủ cùng ngành</h3>
    ${chk('exclusivePros', p.exclusivePros, 'Nhóm KTS + nhà thầu: chỉ hiện đối tác này')}
    <label>Mã hồ sơ của đối tác trong danh bạ (nhận yêu cầu của khách) <input name="proId" value="${esc(p.proId || '')}" placeholder="vd ex-957 — tìm ở ô Tìm mọi thứ"></label>
    <p class="fine">Ngành hàng sản phẩm chỉ hiện hàng của đối tác:</p>
    <div class="chk-grid">${PSEGMENTS.map((s) => chk('seg_' + s.key, (p.segments || []).includes(s.key), s.label)).join('')}</div>
    <div class="grid2">
      <label>Mã hãng trong catalog (mỗi dòng 1 mã) <textarea name="supplierKeys" rows="2" placeholder="mikado">${lines(p.supplierKeys)}</textarea></label>
      <label>Tên hãng trong danh sách NCC tham khảo <textarea name="supplierNames" rows="2" placeholder="Mikado">${lines(p.supplierNames)}</textarea></label>
    </div>

    <h3>Tính năng</h3>
    <div class="chk-grid">${PFEATURES.map(([k, l]) => chk('f_' + k, p.features?.[k] !== false, l)).join('')}</div>

    <h3>Dự án điền sẵn (chủ đầu tư)</h3>
    <div class="grid2">
      <label>Tỉnh/thành mặc định <input name="province" value="${esc(p.province || '')}" placeholder="Hà Nội"></label>
      <label>Tên dự án (mỗi dòng 1 dự án) <textarea name="projects" rows="3" placeholder="Vinhomes Ocean Park&#10;Vinhomes Smart City">${lines(p.projects)}</textarea></label>
    </div>

    <h3>Cắm vào web đối tác</h3>
    <div class="grid2">
      <label>Cách cắm <select name="embedMode"><option value="link" ${p.embed?.mode !== 'iframe' ? 'selected' : ''}>Nút mở tab mới (khuyến nghị)</option><option value="iframe" ${p.embed?.mode === 'iframe' ? 'selected' : ''}>Nhúng iframe</option></select></label>
      <label>Tên miền được nhúng iframe (mỗi dòng 1, https://…) <textarea name="embedDomains" rows="2" placeholder="https://flexfit.vn">${lines(p.embed?.domains)}</textarea></label>
    </div>

    </fieldset>
    ${OPS() ? '' : `<h3>Đầu mối liên hệ nội bộ</h3>
    <div class="grid2">
      <label>Họ tên <input name="contactName" value="${esc(p.contact?.name || '')}" maxlength="120"></label>
      <label>Email liên hệ <input name="contactEmail" type="email" value="${esc(p.contact?.email || '')}"></label>
      <label>Số điện thoại <input name="contactPhone" type="tel" value="${esc(p.contact?.phone || '')}" maxlength="50"></label>
    </div>
    <h3>Hợp đồng (nội bộ)</h3>
    <div class="grid2">
      <label>Gói <input name="plan" value="${esc(p.plan || '')}" placeholder="Cơ bản / Chuyên nghiệp"></label>
      <label>Hạn hợp đồng <input name="contractEnd" type="date" value="${esc(p.contractEnd || '')}"></label>
    </div>
    <label>Ghi chú <textarea name="note" rows="2">${esc(p.note || '')}</textarea></label>`}
    <div class="row end"><button class="primary">${isNew ? 'Tạo đối tác' : 'Lưu'}</button></div>
  </form>
  ${isNew ? '' : `<div class="card"><h3>Tài khoản quản trị của ${esc(p.name)}</h3><p class="fine">Dùng cho trang quản lý khách riêng của đối tác (giai đoạn 2).</p>
    ${(p.members || []).map((m) => `<div class="vrow">${esc(m.email || m.id)} ${btn('Gỡ', 'adPartnerMemberRemove', { slug: p.slug, id: m.id }, 'tiny ghost')}${replaceManagerForm('partners', p.slug, m)}</div>`).join('') || '<p class="fine">Chưa có.</p>'}
    <p class="fine">Người được gán đăng nhập bằng email tại <a href="/${esc(p.slug)}/admin" target="_blank" rel="noopener">living.jega.asia/${esc(p.slug)}/admin</a> để xem khách, ghi giai đoạn, xuất Excel.</p>
    <form data-form="adPartnerMember" class="row"><input type="hidden" name="slug" value="${esc(p.slug)}"><input name="email" type="email" required placeholder="email@flexfit.vn" aria-label="Email quản trị đối tác"><button class="small">Gán</button></form></div>`}`;
}
