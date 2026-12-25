// Bước 6 — Tìm sản phẩm và thử đồ (gộp hai bước cũ "Tìm sản phẩm" + "Thử đồ").
// Tab "Sản phẩm": catalog JEGA; nút "Thử vào không gian" mở NGAY công cụ thử nội thất với đúng sản phẩm đó.
// Công cụ thử nội thất: popup vẽ thẳng trên trang (public/tryon/living-space-experience.js), AI chạy ở máy chủ JEGA
// (POST /api/render?mode=tryon · server/tryon.mjs). Máy chủ chặn lượt: 1 ảnh = 1 lượt AI; khách mới dùng chung 1 lượt dùng thử,
// hết lượt thì popup mở hộp đăng nhập rồi tự tạo tiếp. Ảnh tạo xong tự lưu vào hồ sơ nhà (results.tryon + tệp ảnh).
// "Nhận báo giá" gửi yêu cầu báo giá đúng các mẫu đã thử. Trên white-label Flexfit, Flexfit là người nhận thay NCC.
import * as S from '../store.js';
import { openComposer } from './compose-room.js?v=20261218-compose1';
import { A, run } from '../actions.js';
import { needLoginWithPhone, sessionLost } from '../gate.js';
import { net, loggedIn, ensureSession } from '../api.js';
import { attr, esc } from '../ui.js';
import { renderMaterials } from './directory.js';
import { fbBar } from '../feedback.js';
import { putFile, fileUrl, cachedUrl } from '../files.js';
import { contactFields, knownPhone, saveContact, CONSENT_TEXT } from '../contact-form.js';
import * as Sync from '../sync.js';
import { off, partner } from '../partner.js';

const SCRIPT = '/tryon/living-space-experience.js?v=20261215-flexfit-tryon-dark-contrast';
const STYLE = '/tryon/space-experience.css?v=20261215-mobile-search-focus-v1';
let loading = null;
// Tải sẵn script + CSS của popup (CSS xong mới mở → không chớp trang chưa có kiểu).
const loadScript = () => (window.openLivingMaterialVisualizer && document.querySelector('link[data-space-experience]') ? Promise.resolve() : (loading ||= Promise.all([
  new Promise((ok, bad) => {
    if (window.openLivingMaterialVisualizer) return ok();
    const s = document.createElement('script'); s.src = SCRIPT; s.async = true;
    s.onload = ok; s.onerror = () => bad(new Error('Không tải được công cụ thử nội thất.'));
    document.head.append(s);
  }),
  new Promise((ok) => {
    if (document.querySelector('link[data-space-experience]')) return ok();
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = STYLE; l.dataset.spaceExperience = '';
    l.onload = ok; l.onerror = ok; document.head.append(l);
  }),
]).catch((e) => { loading = null; throw e; })));
// Vào bước Thử đồ là tải sẵn ngầm → bấm "Thử đồ lẻ" mở popup ngay, không thấy màn trung gian.
let prefetched = false;
const prefetch = () => { if (prefetched) return; prefetched = true; (window.requestIdleCallback || setTimeout)(() => loadScript().catch(() => { prefetched = false; })); };
let opening = false;
let toolEntry = null;

function leaveTool() {
  if (history.state?.tryonEntry) history.back();
  else location.replace('#/tryon');
}

// Hộp thoại chung của app (#dlg, showModal → luôn nằm trên popup thử đồ).
const dlg = (html) => { const d = document.querySelector('#dlg'); if (!d) return; d.innerHTML = `<div class="dlg-in">${html}</div>`; if (!d.open) d.showModal(); };

// Ảnh trong hồ sơ nhà dùng làm ảnh phòng: ảnh hiện trạng, ảnh 3D, ảnh đã thử (không lấy mặt bằng / bảng thống kê / chi tiết).
async function homeRooms(h) {
  const docs = (h.docs || []).filter((d) => String(d.type || '').startsWith('image/') && !['plan', 'schedule', 'detail'].includes(d.kind)).slice(-12).reverse();
  const out = [];
  for (const d of docs) { const url = await fileUrl(d.id).catch(() => null); if (url) out.push({ name: d.name, url }); }
  return out;
}

// Hết lượt dùng thử ngay trong popup: mở hộp đăng nhập (nằm trên popup); xong → true, khách đóng hộp → false.
const loginForTryon = () => new Promise((resolve) => {
  let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
  sessionLost('tryon', () => finish(true)).then((g) => {
    if (!g) return finish(loggedIn() || !net.available);
    const d = document.querySelector('#dlg');
    const onClose = () => setTimeout(() => { if (!d.open) { d.removeEventListener('close', onClose); finish(loggedIn()); } }, 400);
    d?.addEventListener('close', onClose);
  });
});

// Lưu 1 ảnh đã thử vào hồ sơ nhà: tệp ảnh (đồng bộ lên máy chủ như ảnh 3D) + 1 phiên bản results.tryon.
async function saveResult({ blob, products = [], logId = null, room = '', sources }, h) {
  if (!blob) return;
  const id = S.uid('file'), names = products.map((p) => p.name).filter(Boolean);
  await putFile(id, blob);
  // Chỉ lưu ảnh tham khảo trên thiết bị, tách khỏi dữ liệu hồ sơ đồng bộ.
  if (sources) await putFile(id + '-compose', new Blob([JSON.stringify(sources)])).catch(() => {});
  S.mutate('Thử nội thất', { via: 'button', target: names.join(' + '), homeId: h.id }, (hh) => {
    hh.docs.push({ id, name: `Thử đồ · ${names[0] || 'sản phẩm'}.png`, type: blob.type || 'image/png', size: blob.size, kind: 'tryon', at: Date.now() });
    S.saveResult('tryon', { docId: id, ...(sources ? { kind: 'compose' } : {}), products: products.map(({ id: pid, name, supplier, supplierKey, img, url, code }) => ({ id: pid, name, supplier, supplierKey, img, url, code })), logId, room, at: Date.now() },
      `${names.join(' + ') || 'Thử nội thất'}${room ? ' · ' + room : ''}`, { home: hh });
  });
  S.track('value', 'tryon');
}

// Mở công cụ thử nội thất (kèm sản phẩm nếu có). Không chặn ở đây: máy chủ chặn khi tạo ảnh (popup tự mời đăng nhập).
async function openTool(productId, entry) {
  const h = S.home();
  opening = true; S.touch();
  try {
    // Chạy song song: tải popup, phiên khách (1 lượt AI dùng thử cho khách mới), ảnh phòng trong hồ sơ.
    const [, , rooms] = await Promise.all([
      loadScript(),
      net.available && !loggedIn() ? ensureSession().catch(() => null) : null,
      homeRooms(h).catch(() => []),
    ]);
    if (toolEntry !== entry || location.hash !== entry.hash) return;
    (h.opened ||= {}).tryon = Date.now(); S.track('start', 'tryon');
    window.openLivingMaterialVisualizer(productId || null, {
      homeId: h.id, rooms, login: loginForTryon,
      onBack: leaveTool,
      onResult: (r) => saveResult(r, h),
      onQuote: (products, extra) => quoteOpen(products, extra),
    });
  } catch (e) {
    if (toolEntry === entry) { toolEntry = null; S.ui.toast = e.message; }
  } finally {
    if (!toolEntry || toolEntry === entry) { opening = false; S.touch(); }
  }
}

// ---------- Nhận báo giá đúng mẫu ----------
let Q = null; // { products, logId, onRemove }
const short = (s, n = 60) => (String(s || '').length > n ? String(s).slice(0, n - 1) + '…' : String(s || ''));
export function quoteDialog() {
  const ps = Q?.products || [];
  const flexfit = partner?.slug === 'flexfit';
  const suppliers = [...new Set(ps.map((p) => p.supplier).filter(Boolean))].join(', ') || 'nhà cung cấp';
  return `<h2>Nhận báo giá ${ps.length > 1 ? ps.length + ' mẫu' : 'mẫu này'}</h2>
  <div class="tq-list">${ps.map((p) => `<div class="tq-item">${p.img ? `<img src="${esc(p.img)}" alt="" referrerpolicy="no-referrer">` : ''}<div><b>${esc(short(p.name))}</b><small>${flexfit ? 'Flexfit tiếp nhận' : esc(p.supplier || '')}${p.code ? ' · ' + esc(p.code) : ''}</small></div><button type="button" class="tq-remove" data-a="tryQuoteRemove" data-keep="1" data-args="${attr({ id: p.id })}" aria-label="Bỏ ${esc(p.name)}" title="Bỏ mẫu này">×</button></div>`).join('')}</div>
  <p class="fine">${flexfit ? 'Yêu cầu và thông tin liên hệ sẽ được gửi tới Flexfit để tư vấn và báo giá cho bạn.' : `Gửi tới ${esc(suppliers)}. Flexfit theo dõi để bạn nhận báo giá trong 4 giờ làm việc.`}</p>
  <form data-form="tryQuoteSend">${contactFields()}
    <label>Ghi chú <input name="note" maxlength="300" placeholder="Số lượng, kích thước, màu… (không bắt buộc)"></label>
    <div class="row"><button class="primary big">Gửi yêu cầu báo giá</button><button type="button" class="ghost" data-ui="close">Đóng</button></div></form>`;
}
function quoteOpen(products, { logId = null, onRemove = null } = {}) {
  Q = { products: (products || []).filter((p) => p?.id).slice(0, 20), logId, onRemove };
  if (!Q.products.length) return;
  const phone = knownPhone();
  if (phone && Q.products.length === 1) return run('tryQuoteSend', { phone });
  dlg(quoteDialog());
}
A.tryQuote = ({ products, logId } = {}) => { quoteOpen(products, { logId }); return {}; };
A.tryQuoteRemove = ({ id } = {}) => {
  if (!Q) return {};
  const form = document.querySelector('#dlg form[data-form="tryQuoteSend"]');
  const draft = form ? {
    note: form.elements.note?.value ?? '',
    phone: form.elements.phone?.value ?? '',
    name: form.elements.name?.value ?? '',
    email: form.elements.email?.value ?? '',
    referralCode: form.elements.referralCode?.value ?? '',
    consent: form.elements.consent?.type === 'checkbox' ? form.elements.consent.checked : null,
  } : null;
  Q.products = Q.products.filter((p) => String(p.id) !== String(id));
  Q.onRemove?.(id);
  if (!Q.products.length) {
    Q = null;
    document.querySelector('#dlg')?.close();
    return { msg: 'Đã bỏ tất cả mẫu khỏi danh sách báo giá.' };
  }
  dlg(quoteDialog());
  const next = document.querySelector('#dlg form[data-form="tryQuoteSend"]');
  if (draft && next) {
    if (next.elements.note) next.elements.note.value = draft.note;
    if (next.elements.phone) next.elements.phone.value = draft.phone;
    if (next.elements.name) next.elements.name.value = draft.name;
    if (next.elements.email) next.elements.email.value = draft.email;
    if (next.elements.referralCode) next.elements.referralCode.value = draft.referralCode;
    if (draft.consent != null && next.elements.consent?.type === 'checkbox') next.elements.consent.checked = draft.consent;
  }
  return {};
};
A.tryQuoteSend = async ({ name, email, phone, referralCode, note } = {}, via) => {
  const selection = Q;
  const replay = () => selection === Q && run('tryQuoteSend', { name, email, phone, referralCode, note }, via);
  const gate = await needLoginWithPhone('quote', replay, phone || knownPhone());
  if (gate) return gate;
  if (selection !== Q) return {};
  const ps = Q?.products || []; if (!ps.length) return { msg: 'Chưa có mẫu nào để báo giá.' };
  const contact = saveContact({ name, email, phone, referralCode });
  if (!contact) { dlg(quoteDialog()); return { msg: `Bạn nhập số điện thoại để ${partner?.slug === 'flexfit' ? 'Flexfit' : 'nhà cung cấp'} gọi lại nhé.` }; }
  const h = S.home();
  const items = ps.map((p) => ({ id: 'tp-' + p.id, desc: p.name, sku: p.code || '', brand: p.brand || '', supplier: p.supplier || '', supplierKey: p.supplierKey || '',
    img: p.img || '', url: p.url || '', productId: p.id, qty: null, unit: '', source: 'Thử nội thất', real: true, db: true, group: 'Nội thất' }));
  const req = {
    id: 'RQ-' + Date.now().toString(36).toUpperCase(), at: Date.now(), status: 'local', homeName: S.F('name'), via: 'tryon',
    itemIds: items.map((i) => i.id), items, itemsHash: items.map((i) => i.id).join(','),
    recipients: [], jegaItemIds: items.map((i) => i.id), // máy chủ gán người nhận theo kênh Flexfit hoặc NCC
    scope: { source: 'tryon', tryonLogId: Q.logId || null, address: contact.address || null }, contact, note: String(note || '').trim().slice(0, 300) || null,
    deadline: null, consentAt: Date.now(), consentText: CONSENT_TEXT, responses: [],
  };
  S.mutate('Gửi yêu cầu báo giá', { via, target: req.id, undoable: false }, (hh) => { hh.requests.push(req); });
  S.track('send', 'tryon', { n: items.length });
  Q = null;
  if (Sync.canSend()) await Sync.flush(h, { quiet: true });
  const title = req.serverId ? 'Đã gửi yêu cầu báo giá' : req.pushError ? 'Chưa gửi được yêu cầu' : 'Đã lưu yêu cầu · chờ gửi';
  const recipients = req.recipients.map((p) => p.name).filter(Boolean).join(', ') || (partner?.name || 'Flexfit');
  const detail = req.serverId ? `${recipients} đã nhận yêu cầu. Bạn sẽ được liên hệ trong 4 giờ làm việc.`
    : req.pushError || 'Yêu cầu đang chờ đồng bộ với Flexfit. Bạn không cần bấm nhận báo giá lần nữa.';
  dlg(`<h2>${title}</h2><div class="sent-box"><b>${esc(ps.map((p) => p.name).join(', '))}</b><p>${esc(detail)}</p></div><div class="row end"><button class="primary" data-ui="close">Đóng</button></div>`);
  return {};
};
// Nút "Nhận báo giá" ở thẻ / chi tiết sản phẩm catalog: cùng luồng, 1 mẫu.
export const quoteProduct = (p) => quoteOpen([{ id: p.id, name: p.name, supplier: p.supplier, supplierKey: p.supplierKey, img: p.img, url: p.url, code: p.code, brand: p.brand }]);

// ---------- Tab trong bước ----------
const TOOL_HASH = '#/tryon?';
function syncToolRoute() {
  const hash = location.hash;
  const params = new URLSearchParams(hash.startsWith(TOOL_HASH) ? hash.slice(TOOL_HASH.length) : '');
  const inTool = params.has('tool') && !off('tryon');
  if (toolEntry && (!inTool || toolEntry.hash !== hash)) {
    toolEntry = null;
    opening = false;
    window.closeLivingMaterialVisualizer?.();
  }
  if (inTool && !toolEntry) {
    S.ui.tryTab = 'try';
    toolEntry = { hash };
    void openTool(params.get('product'), toolEntry);
  }
}
A.tryTab = ({ tab, id } = {}) => {
  if (tab === 'collection') {
    // Dẫn sang nhánh Combo trọn gói (#/combo) để dùng một nguồn dữ liệu duy nhất, không còn hai luồng song song.
    location.hash = '/combo';
    return {};
  }
  if (tab !== 'products') {
    const params = new URLSearchParams({ tool: '1' });
    if (id) params.set('product', id);
    const next = TOOL_HASH + params;
    if (location.hash !== next) {
      const previous = location.href;
      if (toolEntry && history.state?.tryonEntry) history.replaceState({ tryonEntry: true }, '', next);
      else history.pushState({ tryonEntry: true }, '', next);
      window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: previous, newURL: location.href }));
    } else syncToolRoute();
  } else S.ui.tryTab = 'products';
  const h = S.home(); (h.opened ||= {})[S.ui.tryTab === 'products' ? 'materials' : 'tryon'] = Date.now(); S.touch();
  return {};
};
export const openTryon = (id) => A.tryTab({ tab: 'try', id });
// Quay lại từ tab Thử đồ lẻ vẫn thấy ảnh đã thử. Vào bằng liên kết chung thì hiện danh sách sản phẩm.
window.addEventListener('hashchange', (e) => {
  const from = (e.oldURL || '').split('#')[1] || '';
  if (location.hash === '#/tryon') {
    const oldTool = from.startsWith('/tryon?') ? new URLSearchParams(from.slice('/tryon?'.length)) : null;
    S.ui.tryTab = oldTool?.has('tool') && !oldTool.has('product') ? 'try' : 'products';
  }
  syncToolRoute();
});
export const restoreToolRoute = syncToolRoute;

// Ảnh đã thử (mới nhất trước) — xem lại, báo giá lại.
function triedGrid(h) {
  const list = (h.results.tryon || []).filter((v) => v.data?.docId).slice(-12).reverse();
  if (!list.length) return '';
  for (const v of list) if (!cachedUrl(v.data.docId)) fileUrl(v.data.docId).then((u) => { if (u) S.touch(); }).catch(() => {});
  return `<h3 class="tq-h">Ảnh bạn đã thử</h3><div class="tq-grid">${list.map((v) => {
    const u = cachedUrl(v.data.docId), ps = v.data.products || [];
    return `<figure class="tq-card">${u ? `<button class="tq-img zoomable" data-ui="zoom" aria-label="Phóng to"><img src="${esc(u)}" alt="${esc(v.label)}"></button>` : '<div class="tq-img"></div>'}
      <figcaption><b>${esc(short(ps.map((p) => p.name).join(' + '), 70))}</b><small>${esc(ps.map((p) => p.supplier).filter(Boolean).join(', '))}</small>
      ${ps.length ? `<button class="small primary" data-a="tryQuote" data-args="${attr({ products: ps, logId: v.data.logId || null })}">Nhận báo giá</button>` : ''}</figcaption></figure>`;
  }).join('')}</div>`;
}

export function mountComposer(ws) {
  const h = S.home();
  const host = ws.querySelector('.jc-host');
  if (!host || host.firstElementChild?.dataset.home === String(h.id)) return;
  if (net.available && !loggedIn()) ensureSession().catch(() => null);
  const saved = (h.results.tryon || []).map((v) => v.data).filter((v) => v?.kind === 'compose' && v.docId);
  openComposer(host, h.id, loginForTryon, (result) => saveResult(result, h), saved);
}

export function render(h = S.home()) {
  prefetch();
  const tab = S.ui.tryTab === 'try' ? 'try' : 'products';
  const t = (k, l) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-a="tryTab" data-args="${attr({ tab: k })}">${l}</button>`;
  return `<div class="jc-nav-wrap"><nav class="seg tabs jc-nav" aria-label="Tìm và thử nội thất">
    ${t('products', 'Sản phẩm')}${t('try', 'Thử đồ lẻ')}
    <a href="#/tryon/compose" title="Ghép nhiều sản phẩm vào ảnh phòng">Phối nhiều món</a>
    ${t('collection', 'Bộ sưu tập')}
  </nav></div>
  ${tab === 'try' ? `<div class="tryon-embed">
    ${opening ? '<div class="tryon-launch" aria-busy="true"><span>Đang mở công cụ thử đồ…</span></div>' : `<button class="tryon-launch" data-a="tryTab" data-args="${attr({ tab: 'try' })}"><span>Thử nội thất vào ảnh phòng bạn</span><b class="button primary big">Mở công cụ →</b></button>`}
    ${triedGrid(h)}
    <div class="tryon-cta"><div>${fbBar('products', 'tryon', { q: 'Hữu ích?', label: 'Thử đồ' })}</div></div>
  </div>` : `${renderMaterials()}<div class="row">${fbBar('products', 'catalog', { q: 'Tìm được chưa?', label: 'Catalog sản phẩm' })}</div>`}`;
}
// Giữ cho app.js (trước đây giữ iframe khi vẽ lại); nay không còn iframe công cụ → luôn vẽ lại bình thường.
export const keepFrame = () => false;

// Mở thử đồ từ chat/trợ lý: có tên sản phẩm → tìm trong catalog JEGA, mở popup đúng mẫu đầu tiên.
A.tryOpenTool = async ({ id, query } = {}, via) => {
  let pid = id || null, name = '';
  if (!pid && query) {
    const r = await fetch('/api/catalog?tryon=1&q=' + encodeURIComponent(String(query).slice(0, 80))).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const it = r?.items?.find((x) => x.img); if (it) { pid = it.id; name = it.name; }
  }
  A.tryTab({ tab: 'try', id: pid }, via);
  return { msg: name ? `Đã mở thử đồ với ${name} — bạn chọn ảnh phòng rồi khoanh vùng nhé.` : 'Đã mở thử đồ — bạn chọn ảnh phòng rồi chọn sản phẩm nhé.' };
};
