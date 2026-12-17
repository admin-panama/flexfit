// Luồng 5 — Nhận báo giá / kết nối NCC. Ba bước:
// 1. Hồ sơ thiết kế (tải mặt bằng, 3D…)  2. Danh sách bóc tách (AI đọc, chia 4 nhóm, khách sửa) kèm ngay trên từng dòng:
//    mẫu gợi ý (NCC, mã), chọn NCC và gửi hỏi giá — mỗi NCC chỉ nhận phần của mình  3. Theo dõi & so sánh báo giá.
import * as S from '../store.js';
import { A, candidates, itemPartners, itemRecipients, setRowSuggest, planShare, regionDetect, QUOTE_CONSENT } from '../actions.js';
import { sessionLost } from '../gate.js';
import { PRODUCTS, BOQ_CATS, boqCats, BOQ_GROUPS, catOfGroup, kindOf, productsFor, pickKey, pickedProduct, pickLabel, ROOM_TYPES, roomBase } from '../data.js';
import { boqCompare, appliedArea, itemsFor, roomOptions, guessRoom, dupPairs } from '../engines.js';
import { esc, btn, attr, tag, img, fileImg, when, vnd, icon } from '../ui.js';
import { cachedUrl, getBlob, isUrl } from '../files.js';
import { nextStep } from '../cta.js';
import { stageTrack } from '../stages.js';
import { factInput, leadRequestState } from './home.js';
import { homeLead, leadPartners } from './experts.js';
import { jegaRank } from '../lead-access.js';
import { typeLabel } from '../product-types.js';
import { okPhone } from '../contact-form.js';

const STEPS = [['docs', 'Phòng & bản vẽ'], ['review', 'Danh sách bóc tách'], ['sent', 'So sánh báo giá']];
// Hộp hướng dẫn cố định ngay dưới thanh bước: một câu liền mạch giải thích cả 3 bước (khách hay chưa hiểu 3 bước là gì).
const GUIDE = `<p class="boq-guide"><span class="q" aria-hidden="true">?</span><span>Bạn tải bản vẽ, ảnh 3D đã chốt thiết kế, Hệ thống sẽ bóc tách các hạng mục và tìm nhà cung cấp phù hợp cho bạn.</span></p>`;
const LEGACY = { partners: 'review', preview: 'review', send: 'review', scope: 'docs' };
const catId = (i) => i.cat || catOfGroup(i.group);
const short = (n) => String(n).replace(/\s*\(hồ sơ mẫu\)/, '');

export function render(h) {
  const b = h.flows.boq;
  if (LEGACY[b.step]) b.step = LEGACY[b.step];
  const idx = STEPS.findIndex(([k]) => k === b.step);
  const can = { docs: true, review: b.items.length > 0, sent: h.requests.length > 0 };
  const nav = `<ol class="stepper">${STEPS.map(([k, l], i) => `<li class="${i < idx ? 'done' : i === idx ? 'on' : ''}"><button class="link" data-a="boqStep" data-args="${attr({ step: k })}" ${can[k] || i <= idx ? '' : 'disabled'}>${l}</button></li>`).join('')}</ol>`;
  return nav + (b.step === 'review' ? '' : GUIDE) + ({ docs, review, sent: () => renderRequests(h, true) }[b.step] || docs)(h);
}

// ---------- Bước 1: Phòng & bản vẽ — chọn phòng trước, tải ảnh / bản vẽ ngay trong ô của từng phòng ----------
// Học từ module nhận diện của team: bóc theo từng phòng → mỗi lần AI đọc ít đồ hơn, tập trung hơn, kết quả sát hơn.
// Tệp đã có sẵn trong hồ sơ (gửi qua chat, bước Mặt bằng…) hiện ở “Tệp khác”: gán phòng hoặc để JEGA tự nhận.
const isImgDoc = (d) => d.type?.startsWith('image');
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.xlsx,.xls,.csv';
function docs(h) {
  const b = h.flows.boq, opts = roomOptions(b.extraRooms || []), on = opts.filter((r) => (b.rooms || []).includes(r));
  const used = new Set(b.docIds || []), dr = b.docRoom || {};
  const inRoom = (r) => h.docs.filter((d) => used.has(d.id) && dr[d.id] === r);
  const loose = h.docs.filter((d) => !(used.has(d.id) && on.includes(dr[d.id])));
  const n = h.docs.filter((d) => used.has(d.id)).length;
  const cats = boqCats(b);
  const thumb = (d) => (isImgDoc(d) ? fileImg(d.id, d.name) : `<span class="pdf">${d.type === 'sheet' ? 'XLS' : 'PDF'}</span>`);
  const back = (page) => btn('← Quay lại', 'boqPage', { page }, 'ghost small');
  if (!b.inputPage || !on.length) return `<h3>Chọn một phòng để bóc tách</h3><div class="chips big boq-chips">${opts.map(name => btn(name, 'boqRoom', { name }, 'chip')).join('')}</div>${btn('Tự nhập danh sách', 'boqStep', { step: 'review' }, 'link small')}`;
  const room = on[0];
  // Chỉ hiện tệp khách tải cho phòng này — không bày lại ảnh cũ trong hồ sơ (bản vẽ 3D KTS vẽ bên ngoài, khách tải mới vào đây).
  const mine = h.docs.filter((d) => used.has(d.id) && dr[d.id] === room);
  if (b.inputPage === 'upload') return `${back('')}<h3>Tải ảnh hoặc bản vẽ cho ${esc(room)}</h3>
    <label class="rup big">${icon('camera')} Tải ảnh / bản vẽ<input type="file" hidden multiple accept="${ACCEPT}" data-a="boqUpload" data-args="${attr({room})}"></label>
    ${mine.length ? `<div class="rfiles boq-rfiles">${mine.map((d) => `<figure class="rfile">${thumb(d)}<button data-a="boqDocRemove" data-args="${attr({ id: d.id })}" aria-label="Bỏ ${esc(d.name)}">✕</button></figure>`).join('')}</div>` : ''}
    ${mine.length ? btn('Tiếp tục →', 'boqPage', { page: 'categories' }, 'primary') : '<button class="primary" disabled>Tiếp tục →</button>'}`;
  return `${back('upload')}
  <h3>Bóc hạng mục nào?</h3>
  <div class="chips big boq-chips">${BOQ_CATS.map((c) => { const sel = cats.includes(c.id); return `<button class="chip ${sel ? 'on' : ''}" data-a="boqCat" data-args="${attr({ id: c.id })}" aria-pressed="${sel}">${sel ? '✓ ' : ''}${esc(c.label)}</button>`; }).join('')}</div>
  <div class="actions-bar">${btn('Tự nhập danh sách', 'boqStep', { step: 'review' }, 'ghost')}${n ? btn(`AI bóc tách (${n} tệp) →`, 'boqGenerate', {}, 'primary') : `<button class="primary" disabled title="${on.length ? 'Tải ảnh vào phòng trước' : 'Chọn phòng trước'}">AI bóc tách →</button>`}</div>`;
}

// ---------- Khoanh thêm mục: khách kéo khung quanh món AI bỏ sót → AI nhận diện vùng đó → khách bấm Thêm ----------
const REG = { docId: null, box: null, busy: false, err: '' };
const pct = (v) => (v * 100).toFixed(2) + '%';
const boxCss = (b) => `left:${pct(b.x)};top:${pct(b.y)};width:${pct(b.w)};height:${pct(b.h)}`;
export function regionDialog(docId) {
  const h = S.home(), b = h.flows.boq;
  const imgs = h.docs.filter((d) => isImgDoc(d) && (b.docIds || []).includes(d.id));
  if (!imgs.length) return '<h2>Khoanh thêm mục</h2><p>Chưa có ảnh phối cảnh nào.</p><div class="row end"><button class="primary" data-ui="close">Đóng</button></div>';
  if (docId && docId !== REG.docId) { REG.docId = docId; REG.box = null; REG.err = ''; S.ui.boqRegion = null; }
  if (!imgs.some((d) => d.id === REG.docId)) { REG.docId = imgs[0].id; REG.box = null; S.ui.boqRegion = null; }
  const res = S.ui.boqRegion;
  return `<h2>Khoanh thêm mục</h2>
    ${imgs.length > 1 ? `<div class="rgn-pick">${imgs.map((d) => `<button class="${d.id === REG.docId ? 'on' : ''}" data-ui="boqRegion" data-doc="${esc(d.id)}" aria-label="Ảnh ${esc(d.name)}">${fileImg(d.id, d.name)}</button>`).join('')}</div>` : ''}
    <div class="rgn-wrap"><div class="rgn-stage" data-rgn>${fileImg(REG.docId, 'Ảnh để khoanh')}<i class="rgn-box" ${REG.box ? `style="${boxCss(REG.box)}"` : 'hidden'}></i></div></div>
    <p class="fine">Kéo quanh món đồ.</p>
    ${REG.err ? `<p class="warnline">${esc(REG.err)}</p>` : ''}
    ${res?.items?.length ? `<div class="rgn-res">${res.items.map((r, k) => `<div class="rgn-row"><div><b>${esc(r.desc)}</b><small>${esc(r.room)} · ${esc(r.group)}</small></div><button class="primary small" data-a="boqRegionAdd" data-args="${attr({ k })}">+ Thêm</button></div>`).join('')}</div>` : res ? '<p class="fine">Chưa nhận ra món nào — khoanh rộng hơn.</p>' : ''}
    <div class="row end"><button class="ghost" data-ui="close">Đóng</button><button class="primary" id="rgn-go" data-ui="boqRegionGo" ${REG.box && !REG.busy ? '' : 'disabled'}>${REG.busy ? 'Đang nhận diện…' : 'Nhận diện vùng này'}</button></div>`;
}
export async function regionGo() {
  if (!REG.box || REG.busy) return;
  REG.busy = true; REG.err = '';
  try { S.ui.boqRegion = { items: await regionDetect(REG.docId, REG.box) }; }
  catch (e) { S.ui.boqRegion = null; if (e.code === 'login') { REG.login = true; sessionLost('boq'); } else REG.err = e.message; }
  finally { REG.busy = false; }
}
// Kéo khung (chuột hoặc cảm ứng); tọa độ 0–1 theo ảnh đang hiện.
let drag = null;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
document.addEventListener('pointerdown', (e) => {
  const st = e.target.closest?.('[data-rgn]'); if (!st || REG.busy) return;
  const im = st.querySelector('img'); if (!im) return;
  e.preventDefault();
  const r = im.getBoundingClientRect();
  drag = { st, r, x0: clamp01((e.clientX - r.left) / r.width), y0: clamp01((e.clientY - r.top) / r.height), box: null };
  st.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const { r, x0, y0, st } = drag, x1 = clamp01((e.clientX - r.left) / r.width), y1 = clamp01((e.clientY - r.top) / r.height);
  drag.box = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  const el = st.querySelector('.rgn-box'); el.hidden = false; el.style.cssText = boxCss(drag.box);
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const b = drag.box; drag = null;
  if (b && b.w > 0.02 && b.h > 0.02) { REG.box = b; S.ui.boqRegion = null; const go = document.getElementById('rgn-go'); if (go) go.disabled = false; }
});

// ---------- Bước 2: Danh sách bóc tách — mỗi dòng: ảnh hạng mục · số lượng · mẫu gợi ý (NCC, mã) · gửi hỏi giá ----------
// 3 mẫu thật cho mỗi dòng, ghép ở server (server/catalog-match.mjs, POST /api/catalog/match): theo loại sản phẩm + thuộc tính
// AI bóc ra (ptype, attrs, must, terms), độ giống nghĩa và độ giống ẢNH (ảnh khoanh trên phối cảnh ↔ ảnh sản phẩm).
// Mọi dòng đang hiện gom thành MỘT yêu cầu. CSDL không có / API lỗi → mẫu viết sẵn (productsFor) nếu loại đó có.
const SUG = new Map(); // chữ ký dòng → { st: 'loading' | 'ok' | 'err', items }
// Mức ngân sách khách đã chọn ở bước Ngân sách (chưa làm bước đó → null). Chỉ để server ưu tiên mẫu đúng tầm giá, không hiện ra.
const budgetLevel = () => { try { return S.latest('budget', S.home())?.data?.state?.level || null; } catch { return null; } };
const sigOf = (i) => JSON.stringify([budgetLevel(), i.group, i.desc, i.spec === '—' ? '' : i.spec, i.ptype || '', i.attrs || {}, i.must || [], i.terms || [], i.photo || i.cropFile || (i.crop ? [i.crop.docId, i.crop.box] : '')]);
let redrawT = 0;
// Nhiều dòng về gần nhau → vẽ lại một lần; khách đang gõ trong ô thì đợi rời ô rồi mới vẽ (không mất chữ đang gõ).
function redrawSoon() {
  clearTimeout(redrawT);
  redrawT = setTimeout(() => {
    const a = document.activeElement;
    if (a?.matches?.('#ws input, #ws textarea, #ws select')) { a.addEventListener('blur', redrawSoon, { once: true }); return; }
    S.refresh('boq-suggest');
  }, 60);
}
// Ảnh của dòng để tìm mẫu giống hình: ảnh khách thay > ảnh cắt sẵn > khung AI khoanh trên ảnh tải lên → JPEG nhỏ (≤ 384 px).
// max: cạnh dài tối đa (px). Dùng cả khi xuất Excel có ảnh (public/js/boq-xlsx.js).
export async function itemImage(i, max = 384) {
  try {
    const id = i.photo && !isUrl(i.photo) ? i.photo : i.cropFile && !isUrl(i.cropFile) ? i.cropFile : null;
    const blob = await getBlob(id || i.crop?.docId); if (!blob || !blob.type?.startsWith('image')) return null;
    const bmp = await createImageBitmap(blob);
    const b = !id && i.crop?.box ? i.crop.box : { x: 0, y: 0, w: 1, h: 1 };
    const sx = b.x * bmp.width, sy = b.y * bmp.height, sw = b.w * bmp.width, sh = b.h * bmp.height;
    const k = Math.min(1, max / Math.max(sw, sh)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.8);
    return { mime: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) };
  } catch { return null; }
}
let queue = new Map(), flushT = 0;
function enqueue(sig, i) { queue.set(sig, i); clearTimeout(flushT); flushT = setTimeout(flush, 40); }
async function flush() {
  const batch = [...queue.entries()].slice(0, 60); for (const [k] of batch) queue.delete(k);
  if (queue.size) flushT = setTimeout(flush, 40);
  const items = await Promise.all(batch.map(async ([, i], k) => ({ id: 'q' + k, group: i.group, desc: i.desc, spec: i.spec === '—' ? '' : i.spec,
    ptype: i.ptype, attrs: i.attrs, must: i.must, terms: i.terms, keywords: i.keywords, img: (i.photo || i.cropFile || i.crop) ? await itemImage(i) : null })));
  const r = await fetch('/api/catalog/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, level: budgetLevel() }), signal: AbortSignal.timeout(30000) })
    .then((x) => (x.ok ? x.json() : null)).catch(() => null);
  const got = new Map((r?.items || []).map((x) => [x.id, x.items || []]));
  batch.forEach(([sig], k) => SUG.set(sig, r ? { st: 'ok', items: got.get('q' + k) || [] } : { st: 'err', items: [] }));
  redrawSoon();
}
export function suggest(i) {
  const sig = sigOf(i);
  let s = SUG.get(sig);
  if (!s) { s = { st: 'loading', items: [] }; SUG.set(sig, s); enqueue(sig, i); }
  if (s.st === 'loading') return { loading: true, items: [] };
  return { items: [...s.items.filter((p) => !BROKEN.has(p.key)), ...productsFor(kindOf(i))].slice(0, 3) };
}
setRowSuggest((i) => suggest(i).items); // NCC báo giá của dòng = NCC của các mẫu này (actions.js candidates)
// Ảnh mẫu CSDL không tải được (trang nguồn chặn/xóa ảnh) → bỏ mẫu đó, mẫu dự phòng thế chỗ: không để ô vỡ ảnh.
const BROKEN = new Set();
document.addEventListener('error', (e) => {
  const k = e.target.closest?.('.pcard[data-db]')?.dataset.db; if (!k || BROKEN.has(k)) return;
  BROKEN.add(k); redrawSoon();
}, true);

A.boqPick = ({ id, sku }, via) => {
  const it = S.home().flows.boq.items.find((i) => i.id === id); if (!it) return {};
  const p = suggest(it).items.find((x) => pickKey(x) === sku);
  S.mutate(`Chọn mẫu cho ${it.desc}`, { via, target: `${it.room} · ${it.desc}` }, () => {
    const s = new Set(it.picks || []);
    if (s.has(sku)) { s.delete(sku); if (it.pickInfo) delete it.pickInfo[sku]; }
    else { s.add(sku); if (p?.db) (it.pickInfo ||= {})[sku] = { key: p.key, sku: p.sku, name: p.name, brand: p.brand, supplier: p.supplier, supplierKey: p.supplierKey, img: p.img, url: p.url, real: true }; }
    it.picks = [...s];
  });
  return {};
};

function extractBanner(b) {
  const x = b.extract;
  if (!x) return '';
  if (x.by === 'ai') return (x.skipped || []).length ? `<p class="fine warnline">Chưa đọc được: ${esc(x.skipped.join('; '))}</p>` : '';
  return `<p class="notice compact">Danh sách mẫu — sửa cho khớp nhà bạn.</p>`;
}

function review(h) {
  const b = h.flows.boq, items = b.items;
  const rooms = [...new Set(items.map((i) => i.room))];
  const sel = items.filter((i) => b.selected.includes(i.id));
  const view = rooms.includes(b.roomView) ? b.roomView : '', shown = view ? items.filter((i) => i.room === view) : items;
  const dups = dupPairs(items, b.dupOk || []);
  // Đầu danh sách gọn cho chủ nhà: một hàng = lọc phòng + nút Excel (02/12: bỏ tiêu đề lặp, Khoanh thêm, Đúng chưa?).
  const chips = rooms.length > 1 ? `<div class="room-chips" role="group" aria-label="Lọc theo phòng"><button class="chip ${view ? '' : 'on'}" data-a="boqRoomView" data-args="${attr({ room: '' })}">Tất cả <small>${items.length}</small></button>${rooms.map((r) => `<button class="chip ${r === view ? 'on' : ''}" data-a="boqRoomView" data-args="${attr({ room: r })}">${esc(r)} <small>${items.filter((i) => i.room === r).length}</small></button>`).join('')}</div>` : '<span></span>';
  return `<div class="boq-tools">${chips}${btn('↓ Excel', 'boqExport', {}, 'ghost small')}</div>
  ${extractBanner(b)}
  ${dups.length ? `<div class="dups">${dups.map(([x, y]) => `<div class="dup"><span class="dup-pics">${itemThumb(x, [])}${itemThumb(y, [])}</span><div><b>Cùng một ${esc(x.desc.toLowerCase())}?</b><small>${esc(x.room)}</small></div>
    <div class="row">${btn('Cùng 1 cái', 'boqDupSame', { a: x.id, b: y.id }, 'primary small')}${btn('Khác nhau', 'boqDupDiff', { a: x.id, b: y.id }, 'ghost small')}</div></div>`).join('')}</div>` : ''}
  ${BOQ_CATS.map((c, k) => [c, k, shown.filter((i) => catId(i) === c.id)]).filter(([c, , rows]) => rows.length || boqCats(b).includes(c.id)).map(([c, k, rows]) => catSection(c, k, rows, b, h)).join('')}
  <form data-form="boqAdd" class="addrow"><input name="desc" placeholder="Thêm mục" aria-label="Tên mục, ví dụ đèn ngủ" required>
    <input name="room" placeholder="Phòng" list="rooms-dl" value="${esc(view || ((b.rooms || []).length === 1 ? b.rooms[0] : ''))}"><datalist id="rooms-dl">${[...new Set([...rooms, ...(b.rooms || [])])].map((r) => `<option>${esc(r)}</option>`).join('')}</datalist>
    <select name="group" aria-label="Nhóm">${BOQ_CATS.map((c) => `<optgroup label="${esc(c.label)}">${c.groups.map((g) => `<option>${g}</option>`).join('')}</optgroup>`).join('')}</select><input name="qty" type="number" step="any" min="0" placeholder="SL"><input name="unit" placeholder="Đơn vị" value="bộ"><button>+ Thêm</button></form>
  <div class="quote-dock"><div><b>Đã chọn ${sel.length}/${items.length} mục</b><small>${BOQ_CATS.map((c) => `${c.label}: ${sel.filter((i) => catId(i) === c.id).length}`).join(' · ')}</small></div>
    <button class="primary big" data-ui="boqQuote" data-ids="${esc(sel.map((i) => i.id).join(','))}" ${sel.length ? '' : 'disabled'}>Yêu cầu báo giá ${sel.length} mục →</button></div>`;
}

function catSection(c, k, rows, b, h) {
  const on = rows.filter((i) => b.selected.includes(i.id)).length;
  return `<section class="bcat${rows.length ? '' : ' empty'}"><header><label class="check"><input type="checkbox" data-a="boqSelect" data-args="${attr({ cat: c.id, all: on < rows.length })}" ${rows.length && on === rows.length ? 'checked' : ''} ${rows.length ? '' : 'disabled'} aria-label="Chọn cả nhóm ${esc(c.label)}">
      <span class="cnum">${k + 1}</span><b>${esc(c.label)}</b></label><small>${esc(c.hint)}</small><span class="tag">${on}/${rows.length}</span></header>
    ${rows.length ? `<div class="qtable"><div class="qhead" aria-hidden="true"><span>Hạng mục</span><span>Số lượng</span><span>Mẫu gợi ý</span><span>NCC báo giá</span></div>${rows.map((i) => itemRow(i, b, h)).join('')}</div>` : ''}</section>`;
}

// Ảnh của dòng: ảnh khách thay > khung AI khoanh trên ảnh khách tải > ảnh mẫu đã chọn/gợi ý > ô chữ.
function itemThumb(i, sug) {
  if (i.photo) return `<span class="qthumb">${fileImg(i.photo, i.desc)}</span>`;
  if (i.cropFile) return `<span class="qthumb" title="Cắt từ tệp bạn tải lên">${fileImg(i.cropFile, i.desc)}</span>`;
  if (i.crop) {
    const { x, y, w, h } = i.crop.box, u = cachedUrl(i.crop.docId);
    const style = `width:${(100 / w).toFixed(2)}%;height:${(100 / h).toFixed(2)}%;left:${(-x / w * 100).toFixed(2)}%;top:${(-y / h * 100).toFixed(2)}%`;
    return `<span class="qthumb" title="Cắt từ tệp bạn tải lên"><span class="cropv" data-box="${w},${h}"><img ${u ? `src="${esc(u)}"` : `data-file="${esc(i.crop.docId)}"`} alt="${esc(i.desc)}" style="${style}"></span></span>`;
  }
  const p = pickedProduct(i, (i.picks || [])[0]) || PRODUCTS.find((x) => x.sku === i.sku) || sug[0];
  if (p?.img) return `<span class="qthumb">${img(p.img, p.name)}<small class="qth-tag">Ảnh mẫu</small></span>`;
  return `<span class="qthumb empty"><b>${esc(i.group)}</b></span>`;
}
// Khung cắt: đặt tỉ lệ khung theo tỉ lệ thật của vùng cắt để ảnh không bị méo.
document.addEventListener('load', (e) => {
  const im = e.target; if (!im.matches?.('.cropv > img')) return;
  const v = im.parentElement, o = v.parentElement, [w, h] = v.dataset.box.split(',').map(Number);
  const ar = (w * im.naturalWidth) / (h * im.naturalHeight), oa = o.clientWidth / (o.clientHeight || 1);
  if (ar > oa) { v.style.width = '100%'; v.style.height = (oa / ar) * 100 + '%'; } else { v.style.height = '100%'; v.style.width = (ar / oa) * 100 + '%'; }
}, true);

// Đồ gỗ đóng: 3 nhà thầu CÓ thi công / cải tạo hợp với nhà khách (cùng luật ghép như bước Tìm người làm: khu vực → phân khúc → phong cách, rồi uy tín).
// Khách tick đơn vị muốn nhận → bấm “Báo giá thi công” thì các đơn vị đó được chọn sẵn ở bước Tìm người làm.
function topBuilders(h) { try { return jegaRank({ ...homeLead(h), partnerType: 'build' }, leadPartners().filter((p) => !p.self), { n: 3 }); } catch { return []; } }
function proCards(h, b) {
  const list = topBuilders(h), on = new Set(b.pros || []);
  if (!list.length) return '<span class="qnone">Đang tìm đơn vị thi công phù hợp</span>';
  return `<div class="pcards">${list.map((p) => `<label class="pcard pro ${on.has(p.id) ? 'on' : ''}" title="${esc([p.name, ...(p.reasons || [])].join(' · '))}"><input type="checkbox" data-a="boqPro" data-args="${attr({ id: p.id })}" ${on.has(p.id) ? 'checked' : ''} aria-label="Chọn ${esc(p.name)}">
    <span class="pimg">${p.avatar ? img(p.avatar, p.name) : ''}</span><span class="pinfo"><b>${esc(p.name)}</b><span>${esc((p.areas || [])[0] || '')}</span><small>${p.projectsDone ? `${p.projectsDone} công trình` : ''}</small></span></label>`).join('')}</div>`;
}
// Điện thoại: dòng hạng mục chỉ hiện ảnh + tên; bấm “Xem thêm” mới ra phòng, số lượng, chi tiết.
A.boqToggle = ({ id }) => { const s = (S.ui.boqOpen ||= new Set()); s.has(id) ? s.delete(id) : s.add(id); S.touch(); return {}; };
A.boqPro = ({ id }) => { const b = S.home().flows.boq, s = new Set(b.pros || []); s.has(id) ? s.delete(id) : s.add(id); b.pros = [...s]; S.touch(); return {}; };

function itemRow(i, b, h) {
  // Đồ gỗ đóng làm theo kích thước nhà → không có mẫu bán sẵn; nhà thầu (có thi công) báo giá.
  const built = i.group === 'Đồ gỗ đóng';
  const sg = built ? { items: [] } : suggest(i), sug = sg.items, picks = i.picks || [], on = b.selected.includes(i.id);
  const spec = i.spec === '—' ? '' : i.spec || '';
  const tops = candidates(i, h), chosen = itemPartners(i, h);
  const sent = h.requests.filter((r) => r.status !== 'cancelled' && r.kind !== 'consult' && r.itemIds?.includes(i.id)).at(-1);
  const guess = i.verify === 'ai', open = S.ui.boqOpen?.has(i.id);
  return `<div class="qrow ${on ? '' : 'off'} ${open ? 'open' : ''}">
    <div class="qitem">
      <div class="qpic"><label>${itemThumb(i, sug)}<input type="checkbox" data-a="boqSelect" data-args="${attr({ id: i.id })}" ${on ? 'checked' : ''} aria-label="Chọn ${esc(i.desc)}"></label>
        <span class="qtools"><label title="Thay ảnh" aria-label="Thay ảnh">${icon('camera')}<input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="boqItemPhoto" data-args="${attr({ id: i.id })}"></label><button data-a="boqRemove" data-args="${attr({ id: i.id })}" title="Xóa" aria-label="Xóa ${esc(i.desc)}">✕</button></span></div>
      <input class="it-name" aria-label="Tên hạng mục" value="${esc(i.desc)}" data-a="boqEdit" data-args="${attr({ id: i.id, field: 'desc' })}">
      <input class="it-room" aria-label="Phòng" value="${esc(i.room)}" data-a="boqEdit" data-args="${attr({ id: i.id, field: 'room' })}">
      <button type="button" class="qmore-btn qdet" data-ui="boqInfo" data-id="${esc(i.id)}">▸ Chi tiết</button>
      <button type="button" class="qmore-btn qtoggle" data-a="boqToggle" data-args="${attr({ id: i.id })}" aria-expanded="${!!open}">${open ? 'Thu gọn ▴' : 'Xem thêm ▾'}</button>
    </div>
    <div class="qqty">
      <input type="number" min="0" step="any" class="${guess ? 'guess' : ''}" ${guess ? 'title="AI ước lượng — sửa nếu chưa đúng"' : ''} value="${i.qty ?? ''}" placeholder="?" aria-label="Số lượng ${esc(i.desc)}" data-a="boqEdit" data-args="${attr({ id: i.id, field: 'qty' })}">
      <input value="${esc(i.unit)}" aria-label="Đơn vị" data-a="boqEdit" data-args="${attr({ id: i.id, field: 'unit' })}">
    </div>
    <div class="qsug">
      ${built ? proCards(h, b) : sg.loading ? `<div class="pcards loading" aria-busy="true" aria-label="Đang tìm mẫu">${'<span class="pcard ghost"><span class="pimg"></span><span class="pinfo"><b></b><span></span></span></span>'.repeat(3)}</div>`
        : sug.length ? `<div class="pcards">${sug.map((p) => { const k = pickKey(p), on = picks.includes(k); return `<label class="pcard ${on ? 'on' : ''}" ${p.db ? `data-db="${esc(k)}"` : ''} title="${esc(`${p.name} · NCC: ${p.supplier}`)}"><input type="checkbox" data-a="boqPick" data-args="${attr({ id: i.id, sku: k })}" ${on ? 'checked' : ''} aria-label="Chọn mẫu ${esc(p.name)}">
          <span class="pimg">${p.img ? img(p.img, p.name) : ''}</span><span class="pinfo"><b>${esc(p.brand)}</b><span>${esc(p.name)}</span><small>${esc(p.sku || p.supplier)}</small></span></label>`; }).join('')}</div>`
        : '<span class="qnone">NCC sẽ đề xuất mẫu</span>'}
      ${i.sku && !i.real ? '<small class="warnline">Mẫu minh họa — đổi mẫu thật trước khi gửi</small>' : ''}
    </div>
    <div class="qreq">
      ${built ? '' : tops.length ? `<div class="qps">${tops.map((p) => `<label class="qp ${chosen.includes(p.id) ? 'on' : ''} ${p.outOfArea ? 'far' : ''}" title="${esc(p.reasons.join(' · ') + (p.outOfArea ? ' · Ngoài khu vực' : ''))}"><input type="checkbox" data-a="boqItemPartner" data-args="${attr({ id: i.id, pid: p.id })}" ${chosen.includes(p.id) ? 'checked' : ''}><span>${esc(short(p.name))}</span></label>`).join('')}</div>` : '<span class="qnone">Bộ phận tư vấn tìm nơi báo giá giúp bạn</span>'}
      ${built ? `<button class="primary" data-a="boqBuild">Báo giá thi công</button>` : `<button class="primary" data-ui="boqQuote" data-ids="${esc(i.id)}">${sent ? 'Hỏi giá lại' : 'Yêu cầu báo giá'}</button>`}
      ${sent ? `<button class="link qsent" data-a="boqStep" data-args="${attr({ step: 'sent' })}">${sent.status==='local'?'Đã lưu trên máy · chưa gửi':'Đã gửi · xem báo giá'}</button>` : ''}
    </div>
  </div>`;
}

// Hộp “Chi tiết sản phẩm”: mọi thông tin AI đã bóc cho dòng này (loại, phòng, vật liệu, màu, kiểu dáng…) — chỉ hiện ô có dữ liệu.
// Dòng cũ còn loại 'aircon' gộp quạt → tên dòng có “quạt” thì gọi là quạt (khớp server/catalog-match.mjs fixType).
export const ATTR_LABEL = { size: 'Kích thước', material: 'Vật liệu', material2: 'Vật liệu phụ', color: 'Màu sắc', surface: 'Bề mặt / hoàn thiện', pattern: 'Vân / họa tiết', shape: 'Hình dáng / cấu hình', style: 'Phong cách thiết kế', feature: 'Công năng' };
const shownType = (i) => (/quạt/i.test(i.desc || '') && !/điều hòa/i.test(i.desc || '') && (!i.ptype || ['aircon', 'other'].includes(i.ptype)) ? 'fan' : i.ptype);
export function infoDialog(id) {
  const i = S.home().flows.boq.items.find((x) => x.id === id);
  if (!i) return '<p>Không tìm thấy hạng mục.</p>';
  const t = shownType(i), spec = i.spec === '—' ? '' : i.spec || '';
  const rows = [
    ['Loại sản phẩm', t && t !== 'other' ? typeLabel(t).split(' (')[0] : ''],
    ['Không gian', i.room], ['Nhóm', i.group],
    ['Số lượng', i.qty != null && i.qty !== '' ? `${i.qty} ${i.unit || ''}`.trim() : ''],
    ...Object.entries(ATTR_LABEL).map(([k, l]) => [l, i.attrs?.[k] || '']),
    ['Cách gọi khác', (i.terms || []).join(', ')],
    ['Cách tính', i.qtyBasis || ''],
  ].filter(([, v]) => v);
  return `<div class="pinfo-dlg"><p class="eyebrow">Chi tiết sản phẩm</p><h2>${esc(i.desc)}</h2>
    <div class="pinfo-grid">${rows.map(([l, v]) => `<div><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join('')}</div>
    <label class="pinfo-edit"><small>Mô tả / thông số</small><input placeholder="Vật liệu, kích thước" value="${esc(spec)}" data-a="boqEdit" data-args="${attr({ id: i.id, field: 'spec' })}"></label>
    <label class="pinfo-edit"><small>Nhóm</small><select data-a="boqEdit" data-args="${attr({ id: i.id, field: 'group' })}">${BOQ_GROUPS.map((g) => `<option ${g === i.group ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <div class="row end"><button type="button" class="primary" data-ui="close">Đóng</button></div></div>`;
}

// Hộp xác nhận gửi (mở từ nút trên từng dòng hoặc thanh “đã chọn”): ai nhận gì, họ thấy gì, đồng ý chia sẻ.
export function quoteDialog(ids) {
  const h = S.home(), b = h.flows.boq, acc = S.db.account;
  const sel = b.items.filter((i) => ids.includes(i.id));
  if (!sel.length) return '<p>Chưa chọn hạng mục nào.</p>';
  const ps = itemRecipients(sel, h), byPartner = Object.fromEntries(ps.map((p) => [p.id, p.items]));
  const orphan = sel.filter((i) => !itemPartners(i, h).length);
  const plan = planShare(h);
  const docsUsed = h.docs.filter((d) => (b.docIds || []).includes(d.id));
  const a = appliedArea(h.facts);
  const blocked = sel.filter((i) => i.sku && !i.real);
  const picks = sel.flatMap((i) => (i.picks || []).map((k) => pickedProduct(i, k)).filter(Boolean));
  return `<h2>Yêu cầu báo giá ${sel.length === 1 ? `“${esc(sel[0].desc)}”` : `${sel.length} mục`}</h2>
    ${ps.length ? `<ul class="plist-sum">${ps.map((p) => `<li><b>${esc(short(p.name))}</b><small>${byPartner[p.id].length} mục: ${esc(byPartner[p.id].slice(0, 3).map((i) => i.desc).join(', '))}${byPartner[p.id].length > 3 ? '…' : ''}</small></li>`).join('')}</ul>` : ''}
    ${orphan.length ? `<p class="jega-take"><b>Bộ phận tư vấn nhận ${orphan.length === sel.length ? 'yêu cầu này' : `${orphan.length} mục còn lại`}</b>Bộ phận tư vấn tìm nơi báo giá phù hợp và gọi lại cho bạn trong 4 giờ làm việc.</p>` : ''}
    <h4>Gửi kèm</h4><ul class="fine"><li class="send-facts">${h.facts.homeType?.value ? esc(h.facts.homeType.value) : factInput('homeType', { unknown: 'Loại nhà' })} · ${a.value ? a.value + ' m²' : `<label>${factInput('areaApartment', { ph: 'diện tích' })} m²</label>`} · ${h.facts.location?.value ? esc(h.facts.location.value) : factInput('location', { unknown: 'Khu vực' })}</li>
      ${plan ? `<li>Mặt bằng: ${esc(plan.name)}</li>` : ''}
      ${picks.length ? `<li>Mẫu bạn quan tâm: ${esc(picks.map(pickLabel).join(', '))}</li>` : ''}
      ${docsUsed.length ? `<li>Tài liệu: ${docsUsed.map((d) => esc(d.name)).join(', ')}</li>` : ''}</ul>
    ${blocked.length ? `<p class="notice compact">${blocked.length} mục đang dùng mẫu minh họa — đổi mẫu thật trước khi gửi.</p>` : ''}
    <form data-form="boqSend" class="consent"><input type="hidden" name="ids" value="${esc(sel.map((i) => i.id).join(','))}">
      <fieldset class="pick-row"><legend>Cần báo giá trong</legend>${DEADLINES.map(([d, l], k) => `<label class="pill-radio"><input type="radio" name="deadline" value="${dateIn(d)}" ${(b.deadline ? b.deadline === dateIn(d) : k === 1) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
      ${orphan.length || b.share === 'contact' ? okPhone(acc.phone) ? `<input type="hidden" name="phone" value="${esc(acc.phone)}">` : `<label>Số điện thoại để gọi lại <input name="phone" type="tel" inputmode="tel" required pattern="[+]?[0-9 .]{9,16}" value="${esc(acc.phone || '')}" placeholder="VD: 0912 345 678" data-msg="Bạn nhập số điện thoại để bộ phận tư vấn gọi lại nhé."></label>` : ''}
      ${ps.length ? `<div class="radio">${[['jega', 'Đối tác liên hệ tôi qua bộ phận tư vấn'], ['contact', 'Cho đối tác gọi trực tiếp']].map(([v, l]) => `<label class="check"><input type="radio" name="share" data-a="boqField" data-args="${attr({ field: 'share' })}" value="${v}" ${b.share === v ? 'checked' : ''}> ${l}</label>`).join('')}</div>` : ''}
      <label class="check"><input type="checkbox" name="consent" required data-msg="Bạn tick ô đồng ý để gửi nhé."> ${QUOTE_CONSENT}</label>
      <label class="check"><input type="checkbox" name="marketing"> Nhận tin ưu đãi (không bắt buộc)</label>
      <div class="row end"><button type="button" class="ghost" data-ui="close">Hủy</button><button class="primary">${ps.length ? 'Gửi yêu cầu' : 'Gửi bộ phận tư vấn'}</button></div></form>`;
}

// Hạn báo giá bằng nút chọn (không dùng ô lịch kiểu mm/dd/yyyy).
export const quoteDeadline = () => S.home().flows.boq.deadline || dateIn(7);
const DEADLINES = [[3, '3 ngày'], [7, '1 tuần'], [14, '2 tuần']];
const dateIn = (days) => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- Bước 3: Theo dõi & so sánh — chỉ hiện báo giá thật từ NCC; chưa có thì “Đang chờ” ----------
export function renderRequests(h, inFlow) {
  const reqs = h.requests.slice().reverse();
  const lead = h.flows.experts;
  const showLead = !inFlow && lead.confirmed;
  const head = inFlow ? '' : '<div class="page"><a class="back" href="#/">← Trang chính</a><h1>Yêu cầu của tôi</h1>';
  return `${head}${showLead ? leadRequestCard(lead) : ''}${reqs.map(reqCard).join('')}${!showLead && !reqs.length ? '<p class="fine">Bạn chưa gửi yêu cầu nào.</p>' : ''}
    ${inFlow ? `<div class="actions-bar">${btn('Hỏi giá thêm', 'boqStep', { step: 'review' })}</div>${reqs.length ? nextStep('boq', h) : ''}` : '</div>'}`;
}

function leadRequestCard(lead) {
  const [tone, status] = leadRequestState(lead);
  return `<div class="card req"><div class="row between">
    <div><b>Tìm người làm</b>${lead.serverId && lead.code ? ` <small>· Mã yêu cầu ${esc(lead.code)}</small>` : ''}${lead.at ? ` <small>· ${esc(when(lead.at))}</small>` : ''}</div>
    <span class="tag ${tone}">${esc(status)}</span></div>
    <a class="button tiny ghost" href="#/experts">Xem chi tiết</a></div>`;
}

const STATUS = { local: 'Lưu trên máy, chưa gửi', waiting: 'Đang chờ', responded: 'Đã báo giá', declined: 'Từ chối' };
function reqCard(r) {
  const cmp = boqCompare(r.items, r.responses, r.recipients);
  const stale = r.kind !== 'consult' && S.journey().find((m) => m.id === 'quote')?.status === 'stale' && r === S.home().requests.filter((x) => x.status !== 'cancelled').at(-1);
  const got = r.recipients.filter((p) => p.status === 'responded').length;
  const sentTo = (p, i) => !p.itemIds || p.itemIds.includes(i.id);
  const priceOf = (p, i) => r.responses.find((x) => x.partnerId === p.id)?.lines?.[i.id];
  // Giá thấp nhất của từng dòng trong số NCC đã báo; tổng “ghép rẻ nhất” chỉ tính dòng đã có giá.
  const priced = Object.fromEntries(r.items.map((i) => [i.id, r.recipients.map((p) => priceOf(p, i)).filter((x) => x != null)]));
  const best = Object.fromEntries(r.items.map((i) => [i.id, priced[i.id].length ? Math.min(...priced[i.id]) : null]));
  const bestSum = r.items.reduce((s, i) => s + (best[i.id] != null && i.qty != null ? best[i.id] * i.qty : 0), 0);
  const bestN = r.items.filter((i) => best[i.id] != null && i.qty != null).length;
  const noQty = r.items.filter((i) => best[i.id] != null && i.qty == null).length;
  const cats = BOQ_CATS.map((c) => [c, r.items.filter((i) => catId(i) === c.id)]).filter(([, rows]) => rows.length);
  return `<div class="card req ${r.status}"><div class="row between"><div><b>${esc(r.id)}</b> · ${r.kind === 'consult' ? 'Yêu cầu tư vấn' : `${r.items.length} mục · ${r.recipients.length ? `${r.recipients.length} nơi` : 'Đang xử lý'}`} <small>· gửi ${when(r.at)}${r.deadline ? ` · cần trước ${esc(r.deadline.split('-').reverse().join('/'))}` : ''}</small></div>
    ${r.status === 'cancelled' ? '<span class="tag">Đã hủy</span>' : btn('Hủy yêu cầu', 'boqCancel', { id: r.id }, 'tiny ghost')}</div>
    ${r.status==='local'?'<p class="notice">Chưa gửi đi — có mạng là gửi ngay.</p>':''}
    ${r.status !== 'local' && r.status !== 'cancelled' && r.kind !== 'consult' && (r.jegaItemIds || []).length ? `<p class="jega-take"><b>Bộ phận tư vấn đã nhận ${r.recipients.length ? `${r.jegaItemIds.length} mục` : 'yêu cầu'}</b>Bộ phận tư vấn gọi lại số ${esc(S.db.account.phone || 'của bạn')} trong 4 giờ làm việc (T2–T6 8:00–17:30, T7 sáng).</p>` : ''}
    ${stale ? '<p class="notice">Bạn đã sửa danh sách sau khi gửi. Gửi lại nếu cần.</p>' : ''}
    ${r.kind !== 'consult' && r.recipients.length ? `<div class="progress"><i style="width:${Math.round((got / Math.max(1, r.recipients.length)) * 100)}%"></i></div><small class="fine">${got}/${r.recipients.length} nơi đã báo giá</small>` : ''}
    ${r.status === 'local' || r.status === 'cancelled' || !r.serverId
      ? `<div class="recips">${r.recipients.map((p) => `<span class="rcp ${p.status}">${esc(short(p.name))} · ${r.status === 'cancelled' ? 'đã hủy' : STATUS[p.status] || 'Đang chờ'}${p.itemIds ? ` · ${p.itemIds.length} mục` : ''}</span>`).join('')}</div>`
      : `<div class="rtracks">${r.recipients.map((p) => `<div class="rtrack"><b>${esc(short(p.name))}</b>${p.itemIds ? `<small> · ${p.itemIds.length} mục</small>` : ''}${stageTrack({ ...p, status: p.rawStatus }, r.kind === 'consult' ? 'consult' : 'quote', 'customer')}</div>`).join('')}</div>`}
    ${r.kind !== 'consult' && r.items.length && r.recipients.length ? `<details ${r.responses.length ? 'open' : ''}><summary>So sánh giá</summary><div class="tblwrap"><table class="tbl cmp"><tr><th>Hạng mục</th><th>SL</th>${r.recipients.map((p) => `<th>${esc(short(p.name))}</th>`).join('')}</tr>
      ${cats.map(([c, rows]) => `<tr class="catrow"><td colspan="${2 + r.recipients.length}">${esc(c.label)}</td></tr>${rows.map((i) => `<tr><td>${esc(i.desc)} <small>${esc(i.room)}</small></td><td>${i.qty ?? '?'} ${esc(i.unit)}</td>${r.recipients.map((p) => {
        if (!sentTo(p, i)) return '<td class="na">—</td>';
        const resp = r.responses.find((x) => x.partnerId === p.id), v = resp?.lines?.[i.id];
        return `<td class="${v != null && v === best[i.id] && priced[i.id].length > 1 ? 'best' : ''}">${!resp ? '<span class="wait">Đang chờ</span>' : v != null ? vnd(v) + `<small>${i.qty != null ? '= ' + vnd(v * i.qty) : ''}${resp.notes?.[i.id] ? ' · ' + esc(resp.notes[i.id]) : ''}</small>` : '<span class="fine">Không báo giá</span>'}</td>`;
      }).join('')}</tr>`).join('')}`).join('')}
      ${['VAT', 'Vận chuyển', 'Lắp đặt'].map((l, k) => `<tr class="extra"><td>${l}</td><td></td>${r.recipients.map((p) => { const resp = r.responses.find((x) => x.partnerId === p.id); const v = resp?.[['vat', 'shipping', 'install'][k]]; return `<td>${!resp ? '—' : v ? vnd(v) : 'Đã gồm/không có'}</td>`; }).join('')}</tr>`).join('')}
      <tr class="extra"><td>Thời gian · Bảo hành</td><td></td>${r.recipients.map((p) => { const resp = r.responses.find((x) => x.partnerId === p.id); return `<td>${resp ? `${esc(resp.leadTime || '—')} · ${esc(resp.warranty || '—')}` : '—'}</td>`; }).join('')}</tr>
      <tr class="tot"><td>Tổng</td><td></td>${r.recipients.map((p) => { const c = cmp.find((x) => x.partnerId === p.id); return `<td>${c ? `<b>${vnd(c.total)}</b>${c.missing ? `<small>${c.missing} dòng chưa có giá</small>` : ''} ${tag('quote')}` : '<span class="wait">Đang chờ</span>'}</td>`; }).join('')}</tr></table></div>
      ${bestN || noQty ? `<p class="best-sum">${bestN ? `Chọn giá rẻ nhất từng mục: <b>${vnd(bestSum)}</b> (${bestN}/${r.items.length} mục, chưa gồm VAT, vận chuyển, lắp đặt).` : ''}${noQty ? ` ${noQty} mục chưa có số lượng nên chưa cộng vào tổng.` : ''}</p>` : ''}
      <p class="fine">Giá do từng bên tự báo.</p></details>` : r.note ? `<p class="fine">Lời nhắn: ${esc(r.note)}</p>` : ''}
  </div>`;
}

export { itemsFor };
