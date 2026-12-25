// Bộ hành động nghiệp vụ dùng chung: nút bấm, biểu mẫu và Copilot đều gọi run(name, args, via).
// Mỗi hành động trả về { msg, target } để Copilot nói rõ đã đổi gì, áp dụng cho phòng/phương án nào.
import * as S from './store.js';
import * as Mod from './partner.js';
import {planningNote} from './project-context.js';
import { pickedProduct, pickLabel, CATALOG, PRODUCTS, CAT_LABEL, SAMPLE_ROOMS, SCOPES, LEVELS, FLOWS, MILESTONES, BOQ_CATS, boqCats, catOfGroup, STYLE_STEPS, STYLE_QUESTIONS, palettesFor, isTiered, HANDOVER_TO_TIERED, HANDOVER_TO_FLAT } from './data.js';
const UNLOCK = ['feeling', 'photos', 'palette'];
import { PLANS } from './plans-index.js';
import { planArea, planLabel, regionOf } from './plan-lib.js';
import { pdfToImage } from './pdf-image.js';
import { appliedArea, budgetCompute, spaceAnalysis, spaceOptions, readPlanName, stylePortrait, proposeBoq, normalizeAiItems, normalizeDetect, roomOptions, guessRoom, nextRoomName, AI_ITEM_CAP, rankPartners, touchedRow, dropDupOfKept, routeItems, hashOf, round, guessBedrooms, menhOf } from './engines.js';
import { destiny } from './destiny.js';
import { putFile, validate, getBlob, isSheet, toDataUrl, isUrl } from './files.js';
import { money, range, approx, csv, download } from './ui.js';
import * as Sync from './sync.js';
import * as API from './api.js';
import { needLogin, sessionLost, trialOk, useTrial } from './gate.js';
import { okPhone } from './contact-form.js';

const H = () => S.home();
// Luồng Phong cách đăng ký hàm điền sẵn màn “Nhà bạn” (tránh import vòng flows/style.js ↔ actions.js).
const fl = (k) => H().flows[k];
export const go = (route) => { if (location.hash !== '#/' + route) location.hash = '/' + route; };
const flowName = (id) => FLOWS.find((f) => f.id === id)?.name || id;

export function allPartners() {
  const pub = S.db.pro.published ? [{ ...S.db.pro.published, id: 'pro-me', demo: false, self: true }] : [];
  return pub;   // đối tác thật đến từ danh bạ/server
}
// Chỉ đối tác thật (đã có hồ sơ trên JEGA) mới nhận yêu cầu của khách. Hồ sơ mẫu không bao giờ được gửi.
export const realPartners = () => allPartners().filter((p) => !p.demo);
export const product = (sku) => CATALOG.find((p) => p.sku === sku);
export const tryRoom = (h = H()) => {
  const t = h.flows.tryon;
  if (t.custom) return { id: 'custom', name: t.custom.name, docId: t.custom.docId, regions: t.custom.regions || {}, ratio: t.custom.ratio || 4 / 3 };
  const r = SAMPLE_ROOMS.find((x) => x.id === t.roomId);
  return r ? { ...r, regions: { ...r.regions, ...(t.manualRegions || {}) } } : null;
};

// ---------- Tự lưu kết quả ----------
// Kết quả mỗi luồng được lưu ngay sau từng thao tác của khách, không chờ bấm "Lưu".
// Mỗi mục trả về null khi luồng chưa có kết quả, hoặc { data, label, apply? }; apply chạy ngay trước khi ghi phiên bản.
// Thứ tự quan trọng: style ghi nhu cầu ưu tiên vào hồ sơ trước "needs".
export const AUTO = {
  needs: (h) => (h.facts.needs?.value?.length || h.facts.members ? { data: S.depsFor('needs', h), label: 'Hồ sơ nhu cầu' } : null),
  space: (h) => {
    if (h.flows.space.step !== 'result') return null;
    const r = spaceResult(h), o = r.options.find((x) => x.id === h.flows.space.option) || r.options[0];
    if (!o) return null;
    const mode = h.flows.space.mode || null;
    return { data: { option: o.id, optionName: o.name, option_detail: o, issues: r.issues, summary: r.summary, read: r.read, ai: r.ai, source: h.flows.space.source, mode }, label: `Phương án ${o.id} · ${o.name}${mode === 'renovate' ? ' · muốn cải tạo' : ''}` };
  },
  budget: (h) => {
    const b = h.flows.budget, r = budgetCompute(h.facts, b);
    if (!r.ready) return null;
    return { data: { state: structuredClone(b), total: r.totals.total, level: b.level }, label: `${LEVELS[b.level].label} · ${approx(r.totals.total.mid)}` };
  },
  tryon: (h) => {
    const t = h.flows.tryon, room = tryRoom(h);
    if (!t.ops.length || !room) return null;
    return { data: { roomId: t.roomId, custom: t.custom, roomName: room.name, ops: structuredClone(t.ops) }, label: `${room.name} · ${t.ops.map((o) => product(o.sku).name).join(' + ')}` };
  },
};
const AUTO_ORDER = ['style', 'needs', 'space', 'budget', 'tryon'];
export function autoSave(h = H()) {
  for (const kind of AUTO_ORDER) {
    const s = AUTO[kind]?.(h);
    if (!s) continue;
    const last = S.latest(kind, h);
    if (last && hashOf(last.data) === hashOf(s.data)) {
      // Kết quả tính lại từ đầu vào mới vẫn y hệt → kết quả vẫn đúng, chỉ cập nhật mốc đầu vào để không báo "Cần cập nhật" oan.
      // Riêng phân tích AI mặt bằng đã cũ thì giữ nguyên để khách biết cần phân tích lại.
      if (!(kind === 'space' && spaceResult(h).stale)) last.basis = hashOf(S.depsFor(kind, h));
      continue;
    }
    s.apply?.(h);
    const v = S.saveResult(kind, s.data, s.label, { auto: true, home: h });
    if (v !== last) S.track('save', kind, { auto: true, home: h.id });
  }
}
// Lưu chủ động (Copilot "lưu giúp"): ghi ngay và chốt phiên bản.
function saveNow(kind, title, via, manual = true) {
  const s = AUTO[kind](H(), { manual });
  if (!s) return null;
  const v = S.mutate(title, { via, target: flowName(kind) }, (h) => { s.apply?.(h); return S.saveResult(kind, s.data, s.label); });
  S.track('save', kind);
  return v;
}

// ---------- Tác vụ bất đồng bộ (AI): có trạng thái, cho làm việc khác, báo lỗi và thử lại không mất đầu vào ----------
const depsForJob=(h,key)=>({facts:h.facts,flow:h.flows[key],docIds:h.docs.map(d=>d.id)});
function taskAsync(key, label, fn, h = H()) {
  if (h.jobs.some(j => j.kind === key && j.state === 'running')) return;
    const job = { id: S.uid('job'), homeId: h.id, application:{conversationId:S.conversation(h).id},kind: key, roomId:h.workspace.roomId, variantId:h.workspace.variantId, inputVersion:hashOf(depsForJob(h,key)), input:structuredClone(depsForJob(h,key)), state: 'running', label, at: Date.now() };
  h.jobs.push(job); S.touch('task', h);
  fn().then((r) => {
    job.state = r?.stale ? 'stale' : 'done'; job.message = r?.msg; job.finishedAt = Date.now();
    autoSave(h);
      if (r?.msg) S.pushChat({ role: 'ai',conversationId:job.application.conversationId, text: r.msg, done: true, resultRoute: key }, h);
    S.touch('task', h);
  }).catch((e) => { job.state = 'error'; job.message = e.message || 'Có lỗi, hãy thử lại.'; S.touch('task', h); });
}

// ---------- Gửi hồ sơ cho AI đọc ----------
// Ảnh thu về cạnh dài ≤ 2000px (JPEG) để vừa giới hạn thân yêu cầu; PDF gửi nguyên nếu ≤ 3 MB.
const AI_MAX_FILES = 8, PDF_MAX = 3 * 1024 * 1024, BODY_MAX = 4.2 * 1024 * 1024;
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
// min > 0: phóng ảnh quá nhỏ (mặt bằng tải từ web) để AI đọc rõ chữ và ký hiệu.
async function shrink(blob, max = 2000, min = 0) {
  const bmp = await createImageBitmap(blob);
  const long = Math.max(bmp.width, bmp.height);
  const k = long < min ? min / long : Math.min(1, max / long);
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}
// Báo giá Excel → CSV từng sheet (AI đọc được chữ; không gửi tệp nhị phân). SheetJS chỉ tải khi cần.
const SHEET_MAX = 120000;
async function sheetCsv(blob) {
  const X = await import('../vendor/xlsx-0.20.3/xlsx.mjs'); // bản chép từ cdn.sheetjs.com, xem public/vendor/README.md
  const wb = X.read(await blob.arrayBuffer());
  let text = wb.SheetNames.map((n) => `## Sheet: ${n}\n${X.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })}`).join('\n\n');
  if (text.length > SHEET_MAX) text = text.slice(0, SHEET_MAX) + '\n…(cắt bớt)';
  return new Blob([text], { type: 'text/csv' });
}
export async function aiExtract(docs, h = H(), scope = {}, prepareOnly = false) {
  const files = [], skipped = []; let total = 0;
  // Ưu tiên tệp có độ tin cậy cao: báo giá/bảng thống kê > chi tiết > mặt bằng > phối cảnh > ảnh (loại đoán theo tên, AI tự xác định lại).
  const order = ['schedule', 'detail', 'plan', 'perspective', 'photo'];
  // Tệp cũ có thể mất loại (lỗi chọn loại trước đây) → đoán lại theo tên.
  docs = docs.map((d) => ({ ...d, kind: docKindOf(d) }));
  for (const d of docs.slice().sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    if (files.length >= AI_MAX_FILES) { skipped.push(`${d.name} (quá ${AI_MAX_FILES} tệp)`); continue; }
    const blob = await getBlob(d.id); if (!blob) { skipped.push(`${d.name} (không tìm thấy tệp)`); continue; }
    let out = blob, mime = d.type;
    if (mime === 'sheet') { out = await sheetCsv(blob); mime = 'text/csv'; }
    else if (mime.startsWith('image/')) { out = await shrink(blob); mime = 'image/jpeg'; }
    else if (blob.size > PDF_MAX) { skipped.push(`${d.name} (PDF > 3 MB — hãy tách trang hoặc xuất ảnh)`); continue; }
    const data = b64(await out.arrayBuffer());
    if (total + data.length > BODY_MAX) { skipped.push(`${d.name} (vượt dung lượng một lần đọc)`); continue; }
    total += data.length; files.push({ id:d.id, name: d.name, kind: d.kind, mime, data });
  }
  if (!files.length) throw new Error(skipped.length ? `Không gửi được tệp nào cho AI: ${skipped.join('; ')}` : 'Không có tệp để đọc');
  const f = h.facts, portrait = S.chosen('style', h)?.data?.portrait;
  const facts = { homeType: f.homeType?.value, area: appliedArea(f).value, bedrooms: f.bedrooms?.value, bathrooms: f.bathrooms?.value, location: f.location?.value, style: portrait?.primary || f.stylePrimary?.value, rooms: scope.rooms || [], cats: scope.cats || [] };
  if(prepareOnly)return {files,facts};
  let r;
  try { r = await fetch('api/boq/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files, facts }) }); }
  catch { throw new Error('Không kết nối được máy chủ AI'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { const e = new Error(j.message || 'Bạn đăng nhập email để dùng tính năng này nhé.'); e.code = 'login'; throw e; }
  if (!r.ok) throw new Error(j.message || `AI lỗi (${r.status})`);
  return { ...j, skipped };
}

// ---------- Bóc tách từng ảnh bằng Gemini (học từ module nhận diện của team) ----------
// Mỗi ảnh phối cảnh = 1 lần gọi, chỉ hỏi đúng phòng + hạng mục khách chọn → AI tập trung, khung khoanh sát.
const DETECT_EDGE = 1600, DETECT_PARALLEL = 3;
async function detectOne(blob, { room = '', rooms = [], cats = [], region = false } = {}) {
  const out = await shrink(blob, DETECT_EDGE);
  let r;
  try { r = await fetch('api/boq/detect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: { mime: 'image/jpeg', data: b64(await out.arrayBuffer()) }, room, rooms, cats, region }) }); }
  catch { const e = new Error('Không kết nối được máy chủ AI'); e.status = 0; throw e; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || `AI lỗi (${r.status})`); e.status = r.status; e.code = r.status === 401 ? 'login' : j.error; throw e; }
  return j;
}
// Chạy song song có giới hạn; trả { rows, failed:[{doc, err}], config:false nếu server chưa có khóa Gemini }.
async function detectImages(docs, { docRoom = {}, rooms = [], cats = [] }) {
  const rows = [], failed = []; let config = true, model = '', login = false;
  const queue = docs.slice();
  const worker = async () => {
    for (let d; (d = queue.shift());) {
      if (!config || login) { failed.push({ doc: d, err: login ? 'login' : 'config' }); continue; }
      try {
        const blob = await getBlob(d.id); if (!blob) { failed.push({ doc: d, err: 'không tìm thấy tệp' }); continue; }
        const j = await detectOne(blob, { room: docRoom[d.id] || '', rooms, cats });
        model = j.model || model;
        rows.push(...normalizeDetect(j.items, d, S.uid));
      } catch (e) {
        if (e.code === 'config') config = false;
        if (e.code === 'login') login = true;
        failed.push({ doc: d, err: e.code === 'config' ? 'config' : e.message });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(DETECT_PARALLEL, docs.length) }, worker));
  // Giữ thứ tự theo ảnh khách tải để danh sách không xáo trộn mỗi lần chạy.
  const order = docs.map((d) => d.id); rows.sort((a, b) => order.indexOf(a.docId) - order.indexOf(b.docId));
  return { rows, failed, config, model, login };
}
// Cắt ảnh THẬT từ ảnh gốc (đủ độ phân giải, lề 6%) → lưu IndexedDB; dùng làm ảnh dòng, nét hơn và dùng lại được (gửi NCC, tìm mẫu).
export async function cropToFile(docId, box, pad = 0.06) {
  try {
    const blob = await getBlob(docId); if (!blob || !box) return null;
    const bmp = await createImageBitmap(blob), W = bmp.width, H0 = bmp.height;
    const px = box.w * W * pad, py = box.h * H0 * pad;
    const L = Math.max(0, Math.floor(box.x * W - px)), T = Math.max(0, Math.floor(box.y * H0 - py));
    const R = Math.min(W, Math.ceil((box.x + box.w) * W + px)), B = Math.min(H0, Math.ceil((box.y + box.h) * H0 + py));
    if (R - L < 4 || B - T < 4) return null;
    const k = Math.min(1, 900 / Math.max(R - L, B - T)); // ảnh dòng không cần quá 900px
    const c = document.createElement('canvas'); c.width = Math.round((R - L) * k); c.height = Math.round((B - T) * k);
    c.getContext('2d').drawImage(bmp, L, T, R - L, B - T, 0, 0, c.width, c.height); bmp.close?.();
    const out = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9)); if (!out) return null;
    const id = S.uid('crop'); await putFile(id, out); return id;
  } catch { return null; }
}
async function addCrops(rows) { for (const r of rows) if (r.crop && !r.cropFile) r.cropFile = await cropToFile(r.crop.docId, r.crop.box); return rows; }
const isImg = (d) => d.type?.startsWith('image/');
const scopeOf = (b) => ({ rooms: b.rooms || [], cats: boqCats(b), docRoom: b.docRoom || {} });
const inScope = (sc) => (i) => sc.cats.includes(i.cat || catOfGroup(i.group));

// Khoanh vùng thêm mục: cắt vùng khách kéo → Gemini nhận diện → đổi khung về tọa độ ảnh gốc.
export async function regionDetect(docId, box) {
  const h = H(), b = h.flows.boq, sc = scopeOf(b), doc = h.docs.find((d) => d.id === docId);
  const blob = await getBlob(docId); if (!blob || !doc) throw new Error('Không tìm thấy ảnh');
  const bmp = await createImageBitmap(blob), W = bmp.width, H0 = bmp.height;
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(box.w * W)); c.height = Math.max(1, Math.round(box.h * H0));
  c.getContext('2d').drawImage(bmp, box.x * W, box.y * H0, box.w * W, box.h * H0, 0, 0, c.width, c.height); bmp.close?.();
  const part = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  const j = await detectOne(part, { room: sc.docRoom[docId] || '', rooms: sc.rooms, cats: [], region: true });
  return normalizeDetect(j.items, doc, S.uid).map((r) => ({ ...r, source: 'Khách khoanh · ' + doc.name,
    crop: { docId, box: r.crop ? { x: box.x + r.crop.box.x * box.w, y: box.y + r.crop.box.y * box.h, w: r.crop.box.w * box.w, h: r.crop.box.h * box.h } : box } }));
}

// ---------- Bác sĩ không gian: AI đọc mặt bằng thật ----------
// Ảnh gửi đi chính là ảnh khách đang xem (chỉ thu nhỏ, giữ tỉ lệ) nên tọa độ AI trả về chấm đúng chỗ trên mặt bằng.
export const spaceFacts = (h = H()) => {
  const f = h.facts, v = (k) => f[k]?.value ?? null;
  return { homeType: v('homeType'), location: v('location'), handover: v('handover'), area: appliedArea(f).value, bedrooms: v('bedrooms'), bathrooms: v('bathrooms'),
    confirmed: !!f.bedrooms?.confirmed, members: v('members'), adults: v('adults'), children: v('children'), kids: v('kids'), elderly: v('elderly'), pets: v('pets'), orientation: v('orientation'),
    purpose: v('purpose'), rentType: v('rentType'), needs: v('needs') || [], style: S.latest('style', h)?.data?.portrait?.primary || v('stylePrimary'), budget: v('budgetHint') };
};
// Có bản vẽ thì AI tự đếm phòng (không nhận số khách khai) → số phòng/WC không làm kết quả "cũ".
const hasPlanFile = (src) => !!src && src.type !== 'manual';
export const spaceBasis = (h = H()) => {
  const facts = spaceFacts(h), src = h.flows.space.source || null;
  if (hasPlanFile(src)) { delete facts.bedrooms; delete facts.bathrooms; delete facts.confirmed; }
  return hashOf({ facts, note: planningNote(h), src });
};
// Số AI đọc từ bản vẽ → ghi vào hồ sơ để Khái toán, sơ đồ dùng lại. Không ghi đè số khách tự nhập/đã xác nhận.
export function applyRead(h, rd) {
  if (!rd?.readable) return;
  const keep = (k) => h.facts[k] && (h.facts[k].source === 'user' || h.facts[k].confirmed);
  const note = 'AI đọc từ bản vẽ';
  if (rd.bedrooms != null && !keep('bedrooms')) S.setFact('bedrooms', rd.bedrooms, 'doc', { confidence: 0.8, note }, h);
  if (rd.bathrooms != null && !keep('bathrooms')) S.setFact('bathrooms', rd.bathrooms, 'doc', { confidence: 0.8, note }, h);
  if (rd.total_area_m2 && !h.facts.areaFromPlan?.confirmed) S.setFact('areaFromPlan', rd.total_area_m2, 'doc', { confidence: 0.8, note }, h);
}
// image: true → luôn trả ảnh (PDF đổi trang 1 thành ảnh) — dùng cho ảnh 3D, vì model tạo ảnh chỉ nhận ảnh.
export const hasPlan = (h = H()) => hasPlanFile(h.flows.space?.source);
export async function spaceFile(src, { image = false } = {}) {
  if (!src || src.type === 'manual') return null;
  let blob, mime;
  if (src.type === 'library') { const r = await fetch(src.file); if (!r.ok) throw new Error('Không tải được mặt bằng thư viện'); blob = await r.blob(); }
  else { blob = await getBlob(src.docId); if (!blob) throw new Error('Không tìm thấy tệp mặt bằng đã tải'); }
  mime = blob.type || (src.isPdf ? 'application/pdf' : 'image/jpeg');
  if (image && mime === 'application/pdf') {
    try { blob = (await pdfToImage(new File([blob], src.name || 'mat-bang.pdf', { type: 'application/pdf' }))).file; mime = 'image/png'; }
    catch { throw new Error('Chưa đọc được PDF mặt bằng. Bạn chụp ảnh mặt bằng rồi tải lên giúp mình nhé.'); }
  }
  if (mime === 'application/pdf' && blob.size > PDF_MAX) throw new Error('PDF mặt bằng > 3 MB — hãy xuất trang mặt bằng thành ảnh');
  let w = 0, hh = 0;
  if (mime !== 'application/pdf') { blob = await shrink(blob, 1800, 1400); mime = 'image/jpeg'; try { const bmp = await createImageBitmap(blob); w = bmp.width; hh = bmp.height; bmp.close?.(); } catch {} }
  return { name: src.name, mime, w, h: hh, source: src.type === 'library' ? 'mặt bằng chính thức của chủ đầu tư' : 'khách tải lên', data: b64(await blob.arrayBuffer()) };
}
async function aiSpace(h = H()) {
  const st = h.flows.space, basis = spaceBasis(h);
  const file = await spaceFile(st.source);
  let r;
  const trial = st.trial; delete st.trial;
  if (trial) await API.ensureSession(); // lượt dùng thử gắn với phiên khách
  try { r = await fetch('api/space/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file, facts: spaceFacts(h), note: planningNote(h) }) }); }
  catch { throw Object.assign(new Error('không kết nối được máy chủ AI'), { noAi: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { sessionLost('space'); throw new Error(j.message || 'Bạn đăng nhập email để dùng tính năng này nhé.'); }
  if (r.status === 503 || r.status === 404) throw Object.assign(new Error(j.message || 'máy chủ chưa cấu hình AI'), { noAi: true });
  if (!r.ok) throw new Error(j.message || `AI lỗi (${r.status})`);
  if (trial && !API.loggedIn()) useTrial('space');
  return { ...j, at: Date.now(), basis, hasImage: !!file && file.mime !== 'application/pdf' };
}
// Kết quả hiển thị: ưu tiên phân tích AI; chưa có AI thì dùng luật cơ bản (có nhãn rõ), cùng một dạng dữ liệu.
export function spaceResult(h = H()) {
  const ai = h.flows.space.ai;
  if (ai && !ai.offline && Array.isArray(ai.options) && ai.options.length) {
    // AI tự đếm phòng trên bản vẽ (không được biết số khách khai) → ở đây đối chiếu để khách thấy chỗ lệch.
    const rd = ai.plan_read || {}, f = h.facts, diff = [];
    if (rd.readable && rd.bedrooms != null && f.bedrooms?.value != null && rd.bedrooms !== f.bedrooms.value) diff.push(`Bản vẽ có ${rd.bedrooms} phòng ngủ, hồ sơ ghi ${f.bedrooms.value} — kiểm tra lại giúp mình.`);
    if (rd.readable && rd.bathrooms != null && f.bathrooms?.value != null && rd.bathrooms !== f.bathrooms.value) diff.push(`Bản vẽ có ${rd.bathrooms} WC, hồ sơ ghi ${f.bathrooms.value} — kiểm tra lại giúp mình.`);
    return { ai: { provider: ai.provider, model: ai.model, at: ai.at }, stale: ai.basis !== spaceBasis(h), hasImage: ai.hasImage, summary: ai.summary, read: ai.plan_read, warnings: [...diff, ...(ai.warnings || [])],
      issues: ai.issues.map((i, n) => ({ ...i, id: 'ai' + n })), options: ai.options, questions: ai.questions.map((q) => ({ ...q, key: null })) };
  }
  const a = spaceAnalysis(h.facts), opts = spaceOptions(h.facts);
  return { ai: null, offline: ai?.offline || null, stale: false, hasImage: false, summary: '', read: null, warnings: [], issues: a.issues, questions: a.questions, beds: a.beds,
    options: opts.map((o) => ({ ...o, idea: '', changes: [], fit_reason: '' })) };
}

// ---------- NCC cho từng hạng mục ----------
// Đồ bán sẵn: nơi báo giá = chính NCC của mẫu (khách đã chọn mẫu → NCC của mẫu đó; chưa chọn → NCC của các mẫu đang gợi ý).
// Không còn xếp hạng theo hồ sơ Pro đang đăng nhập (trước đây hồ sơ của chính mình, vd. Flexfit, bị tick cho mọi dòng dù không bán mẫu đó).
// id 'ncc:<mã nguồn>' chỉ dùng trên máy; khi gửi, mã nguồn đi kèm dòng (supplierKeys) và server tự tìm hồ sơ NCC / đối tác white-label.
// Không có mẫu thật nào → để JEGA nhận. Đồ gỗ đóng: nhà thầu (proCards), không qua đây.
let rowSuggest = () => [];
export const setRowSuggest = (fn) => { rowSuggest = fn; };
export const NCC_PREFIX = 'ncc:';
export function candidates(item, h = H(), n = 3) {
  if (item.group === 'Đồ gỗ đóng') return [];
  const picked = (item.picks || []).map((k) => pickedProduct(item, k)).filter((p) => p?.supplierKey);
  const pool = picked.length ? picked : (rowSuggest(item) || []).filter((p) => p.db && p.supplierKey);
  const out = new Map();
  for (const p of pool) {
    const k = String(p.supplierKey).toLowerCase(); if (out.has(k)) continue;
    out.set(k, { id: NCC_PREFIX + k, key: k, name: p.supplier || p.brand || k, reasons: [`${picked.length ? 'Bán mẫu bạn chọn' : 'Bán mẫu gợi ý'}: ${p.name}`], outOfArea: false });
  }
  return [...out.values()].slice(0, n);
}
// Mặc định tick mọi NCC của mẫu; khách đã chỉnh thì giữ lựa chọn của khách (chỉ những NCC còn trong danh sách).
export const itemPartners = (item, h = H()) => {
  const ids = candidates(item, h, 10).map((p) => p.id);
  return item.partnersSet ? (item.partners || []).filter((id) => ids.includes(id)) : ids.slice(0, 3);
};
// Người nhận (tên) của một nhóm dòng: [{ id, name, key, items: [...] }].
export function itemRecipients(items, h = H()) {
  const by = new Map();
  for (const i of items) {
    const c = new Map(candidates(i, h, 10).map((p) => [p.id, p]));
    for (const id of itemPartners(i, h)) { const p = c.get(id); if (!p) continue; const r = by.get(id) || { id, name: p.name, key: p.key, items: [] }; r.items.push(i); by.set(id, r); }
  }
  return [...by.values()];
}

export async function addFiles(files, kindGuess, opts, h = H()) {
  const ok = [], errs = [];
  for (const f of files) {
    const err = validate(f, opts);
    if (err) { errs.push(err); continue; }
    const id = S.uid('file');
    await putFile(id, f);
    const kind = kindGuess || guessKind(f);
    h.docs.push({ id, name: f.name, type: isSheet(f) && !f.type.startsWith('image') ? 'sheet' : f.type, size: f.size, kind, at: Date.now() });
    ok.push(h.docs.at(-1));
  }
  S.touch('state', h);
  return { ok, errs };
}
// Đoán theo tên tệp: bỏ dấu (“Mặt bằng” → “mat bang”), mã viết tắt (mb, kt, pc, 3d) phải đứng riêng
// để “..._n.jpg” hay số ngẫu nhiên không bị nhận nhầm; “mặt bằng” xét trước “bảng thống kê”.
function guessKind(f) {
  const n = ' ' + f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  if (f.type === 'sheet' || / bao ?gia | quotation /.test(n)) return 'schedule';
  if (/ mat ?bang | layout | (floor ?)?plan | mb /.test(n)) return 'plan';
  if (/ (bang )?thong ?ke | boq | schedule | khoi ?luong /.test(n)) return 'schedule';
  if (/ chi ?tiet | detail | kt | shop ?drawing /.test(n)) return 'detail';
  if (/ phoi ?canh | render | 3d | pc /.test(n)) return 'perspective';
  return f.type === 'application/pdf' ? 'plan' : 'photo';
}
export const DOC_KINDS = { plan: 'Mặt bằng', perspective: 'Phối cảnh', detail: 'Chi tiết kỹ thuật', schedule: 'Bảng thống kê', photo: 'Ảnh hiện trạng' };
export const docKindOf = (d) => (DOC_KINDS[d.kind] ? d.kind : guessKind(d));

// Khách mở thư viện mặt bằng từ bước Ảnh 3D → chọn/tải xong thì đưa về lại Ảnh 3D.
function backToRender() {
  if (typeof location !== 'undefined' && location.hash === '#/render') { S.ui.renderLib = false; return true; } // chọn ngay trong bước Ảnh 3D
  if (S.ui.planFor !== 'render') return false;
  S.ui.planFor = null; H().lastFlow = 'render'; go('render'); S.touch();
  return true;
}

// ---------- Định nghĩa hành động ----------
export const A = {
  // Điều hướng & hồ sơ
  go({ route }) { go(route); return {}; },
  // Chat/trợ lý xin đăng nhập trước một việc cần liên hệ (vd. gửi báo giá); đã đăng nhập thì không làm gì.
  requireLogin({ kind }) { return needLogin(kind) || {}; },
  openFlow({ flow }) {
    const h = H();
    // Module đang tắt (trang chính hoặc đối tác) — link cũ, trợ lý, nút cũ → mở module thay thế hợp lý (ưu tiên bước ra lead), hết thì về trang chủ.
    if (Mod.off(flow)) {
      const alt = Mod.next(flow);
      S.track('module_off', flow, { to: alt || 'entry' });
      if (!alt) { go(''); S.touch(); return {}; }
      flow = alt;
    }
    // Nhánh Combo trọn gói: cổng vào 1 ô mở thẳng #/combo (vẫn giữ tương thích nếu có mã cũ combo-rent/combo-room/combo-try).
    if (flow === 'combo' || flow.startsWith('combo-')) {
      if (flow === 'combo-rent' && A.comboMode) A.comboMode({ mode: 'rent' });
      if (flow === 'combo-room' && A.comboView) A.comboView({ view: 'rooms' });
      else if (flow === 'combo' && A.comboView) A.comboView({ view: 'unit' });
      if (A.comboTryIntent) A.comboTryIntent({ on: flow === 'combo-try' });
      S.track('open', 'combo'); go('combo'); S.touch();
      return { msg: 'Đã mở nhánh Trọn gói, dọn vào ngay.' };
    }
    // "Tìm sản phẩm" đã gộp vào "Tìm sản phẩm và thử đồ": link cũ mở đúng tab sản phẩm.
    if (flow === 'materials') flow = 'tryon';
    if (flow === 'tryon') { S.ui.tryTab = 'products'; S.ui.tryFull = false; } // vào bước này luôn thấy Sản phẩm trước
    if (MILESTONES.some((m) => m.directory && m.flow === flow) || flow === 'tryon') (h.opened ||= {})[flow] = Date.now();
    if (flow !== 'space') S.ui.planFor = null; // rời bước mặt bằng thì không tự quay về Ảnh 3D nữa
    // Đã có bóc tách (đã qua giai đoạn thiết kế) → mở Tìm người làm với đơn vị có thi công; khách bỏ lọc được bằng chip “Có thi công ✕”.
    if (flow === 'experts' && h.flows.boq?.items?.length && !h.flows.experts.confirmed && h.flows.experts.partnerType === 'any') h.flows.experts.partnerType = 'build';
    h.lastFlow = flow; S.track('open', flow); go(flow); S.touch();
    return { msg: `Đã mở “${flowName(flow)}”.` };
  },
  setFact({ key, value, label }, via) {
    const prev = S.F(key);
    if (hashOf(prev) === hashOf(value)) return {};
    S.mutate(`Cập nhật ${label || key}`, { via, target: 'Hồ sơ nhà' }, () => {
      S.setFact(key, value);
      // Người lớn + trẻ em → tự suy ra tổng số người ở và cờ có trẻ nhỏ, khách không phải khai lại.
      if (key === 'adults' || key === 'children') {
        const a = Number(S.F('adults')) || 0, c = Number(S.F('children')) || 0;
        S.setFact('members', a + c || null);
        S.setFact('kids', c > 0);
      }
      // Đổi Căn hộ ↔ Nhà tầng: hiện trạng đã khai đổi sang chữ tương đương của nhánh mới, khách không phải chọn lại.
      if (key === 'homeType') {
        const hv = S.F('handover'), map = isTiered(value) ? HANDOVER_TO_TIERED : HANDOVER_TO_FLAT;
        if (hv && map[hv]) S.setFact('handover', map[hv]);
      }
    });
    if (key === 'name') return {};
    const stale = S.journey().filter((m) => m.status === 'stale').map((m) => m.label);
    return { msg: `Đã cập nhật ${label || key}: ${Array.isArray(value) ? value.join(', ') : value}.${stale.length ? ` Kết quả cần cập nhật: ${stale.join(', ')}.` : ''}`, target: 'Hồ sơ nhà' };
  },
  confirmFact({ key }) { const f = H().facts[key]; if (f) S.mutate('Xác nhận thông tin', { target: 'Hồ sơ nhà' }, () => { f.confirmed = true; f.confidence = 1; }); return {}; },
  chooseArea({ which }, via) {
    S.mutate('Chọn diện tích áp dụng', { via, target: 'Hồ sơ nhà' }, () => S.setFact('areaChoice', which));
    return { msg: `Sẽ áp dụng ${which === 'doc' ? 'diện tích đọc từ mặt bằng' : 'diện tích bạn nhập'} cho các phép tính.` };
  },
  toggleNeed({ tag }, via) {
    const cur = new Set(S.F('needs') || []);
    cur.has(tag) ? cur.delete(tag) : cur.add(tag);
    return A.setFact({ key: 'needs', value: [...cur], label: 'nhu cầu' }, via);
  },
  // Cất gì nhiều — hỏi kèm “Muốn thêm lưu trữ” ở Tư vấn mặt bằng.
  toggleStorage({ v }, via) {
    const cur = new Set(S.F('storageItems') || []);
    cur.has(v) ? cur.delete(v) : cur.add(v);
    return A.setFact({ key: 'storageItems', value: cur.size ? [...cur] : null, label: 'đồ cần cất' }, via);
  },
  // Chọn 1 trong vài đáp án (mục đích ở/cho thuê, hình thức cho thuê); bấm lại đáp án đang chọn thì bỏ chọn.
  setChoice({ key, value }, via) {
    if (!['purpose', 'rentType'].includes(key)) return {};
    const next = S.F(key) === value ? null : value;
    const r = A.setFact({ key, value: next, label: key === 'purpose' ? 'mục đích' : 'hình thức cho thuê' }, via);
    if (key === 'purpose' && next !== 'Cho thuê' && S.F('rentType')) A.setFact({ key: 'rentType', value: null, label: 'hình thức cho thuê' }, via);
    return r;
  },
  saveNeeds(_, via) {
    const v = saveNow('needs', 'Lưu hồ sơ nhu cầu', via);
    if (!v) return { msg: 'Chưa có thông tin gia đình hay nhu cầu để lưu.' };
    return { msg: `Đã lưu hồ sơ nhu cầu (phiên bản ${v.n}).` };
  },
  undo(_, via) {
    const u = S.undo(via);
    return { msg: u ? `Đã hoàn tác: ${u.label}${u.target ? ` (${u.target})` : ''}.` : 'Không còn thay đổi nào để hoàn tác.' };
  },
  milestone({ id, manual }, via) {
    S.mutate(manual ? (manual === 'skipped' ? 'Bỏ qua mốc' : 'Khách xác nhận đã có') : 'Bỏ đánh dấu mốc', { via, target: MILESTONES.find((m) => m.id === id)?.label }, (h) => {
      if (manual) h.milestones[id] = { manual, at: Date.now() }; else delete h.milestones[id];
    });
    return {};
  },
  newHome({ name }) { S.newHome(name || 'Ngôi nhà mới'); go(''); return { msg: 'Đã tạo hồ sơ ngôi nhà mới. Dữ liệu các nhà không bị trộn lẫn.' }; },
  switchHome({ id }) { S.switchHome(id); go(''); return {}; },
  revert({ kind, id }, via) {
    const v = H().results[kind].find((x) => x.id === id);
    if (!v) return {};
    S.mutate(`Quay về phiên bản ${v.n}`, { via, target: flowName(kind) }, () => {
      S.sealResult(kind); // giữ nguyên bản mới nhất; trạng thái sau khi quay về được tự lưu thành bản mới ở thao tác kế tiếp
      if (kind === 'budget') Object.assign(fl('budget'), structuredClone(v.data.state));
      if (kind === 'tryon' && v.data.ops) Object.assign(fl('tryon'), { roomId: v.data.roomId, custom: v.data.custom || null, ops: structuredClone(v.data.ops), redo: [] });
      if (kind === 'space') Object.assign(fl('space'), { option: v.data.option });
      if (kind === 'style') Object.assign(fl('style'), { answers: structuredClone(v.data.answers), overrides: structuredClone(v.data.overrides || {}) });
    });
    return { msg: `Đã dùng lại bản ${v.n} của ${flowName(kind)}.` };
  },

  // ---------- Luồng 1: Bác sĩ không gian ----------
  spaceLibrary({ id }, via) {
    const p = PLANS.find((x) => x.id === id); if (!p) return {};
    const r = readPlanName(p.name);
    const beds = p.bedrooms ?? r.bedrooms;
    S.mutate('Chọn mặt bằng thư viện', { via, target: p.name }, (h) => {
      Object.assign(h.flows.space, { step: 'needs', ai: null, mode: null, source: { type: 'library', planId: id, name: `${p.project} · ${planLabel(p)}`, file: p.file, city: p.city }, recog: r });
      S.setFact('planRef', 'lib:' + id, 'doc');
      // Số liệu của chủ đầu tư: dùng luôn, khách không phải kê khai; số khách tự nhập vẫn được giữ.
      const official = { confidence: p.bedrooms != null ? 0.95 : r.confidence, note: p.bedrooms != null ? `Theo chủ đầu tư (${p.developer})` : `Đọc từ tên mặt bằng “${p.name}”` };
      if (beds != null && h.facts.bedrooms?.source !== 'user') S.setFact('bedrooms', beds, 'doc', official);
      if (p.bathrooms != null && h.facts.bathrooms?.source !== 'user') S.setFact('bathrooms', p.bathrooms, 'doc', official);
      if (p.area) S.setFact('areaFromPlan', p.area, 'doc', { ...official, confirmed: true });
      else {
        // Chưa có số chủ đầu tư → ước tính (có nhãn), để khách không bị chặn ở bước gợi ý; AI đọc lại khi có.
        const est = planArea(p);
        if (est) S.setFact('areaFromPlan', est.value, 'doc', { confidence: 0.4, note: est.how });
        else if (h.facts.areaFromPlan?.source === 'doc' && !h.facts.areaFromPlan.confirmed) delete h.facts.areaFromPlan;
      }
      // Khu vực theo dự án: dùng cho khái toán, ghép đối tác, báo giá — khách không phải chọn lại.
      if (regionOf(p.city) && h.facts.location?.source !== 'user') S.setFact('location', regionOf(p.city), 'doc', { confidence: 0.95, note: `Theo dự án ${p.project} (${p.city})` });
      // Loại nhà theo mặt bằng thư viện (căn hộ / nhà phố / biệt thự / shophouse); không đè loại nhà khách tự chọn.
      if (h.facts.homeType?.source !== 'user') S.setFact('homeType', p.homeType || 'Căn hộ', 'doc', { confidence: 0.9 });
    });
    const a = planArea(p), bits = [beds != null && `${beds} phòng ngủ`, a && `${a.est ? '~' : ''}${a.value} m²`].filter(Boolean).join(' · ');
    if (backToRender()) return { msg: `Đã chọn ${p.project} · ${planLabel(p)}. Giờ bấm “Tạo ảnh 3D” nhé.`, target: p.name };
    return { msg: `Đã chọn ${p.project} · ${planLabel(p)}${bits ? ` (${bits})` : ''}. Giờ chọn nhu cầu của nhà bạn.`, target: p.name };
  },
  async spaceUpload({ files }, via) {
    const target = H();
    // PDF → ảnh trang 1 ngay trên trình duyệt, để AI chấm được vị trí lên đúng bản vẽ khách đang xem.
    let pdfNote = '';
    files = await Promise.all([...(files || [])].map(async (f) => {
      if (f.type !== 'application/pdf') return f;
      try { const r = await pdfToImage(f); if (r.pages > 1) pdfNote = ' Mình lấy trang 1 của PDF — nếu mặt bằng ở trang khác, chụp màn hình trang đó tải lên nhé.'; return r.file; }
      catch { return f; }
    }));
    const { ok, errs } = await addFiles(files, 'plan', undefined, target);
    if (!ok.length) return { msg: errs.join(' ') || 'Chưa có tệp hợp lệ.' };
    const d = ok[0];
    S.mutate('Tải mặt bằng', { via, target: d.name, homeId: target.id }, (h) => {
      Object.assign(h.flows.space, { step: 'needs', ai: null, mode: null, source: { type: 'upload', docId: d.id, name: d.name, isPdf: d.type === 'application/pdf' }, recog: { bedrooms: null, confidence: 0.2 } });
      S.setFact('planRef', 'doc:' + d.id, 'doc', {}, h);
    });
    if (backToRender()) return { msg: `Đã nhận “${d.name}”. Giờ bấm “Tạo ảnh 3D” nhé.${pdfNote}` };
    const atExperts = location.hash === '#/experts';
    return { msg: `Đã nhận “${d.name}”${errs.length ? ` (bỏ qua: ${errs.join(' ')})` : ''}. ${atExperts ? 'Mặt bằng sẽ được gửi kèm yêu cầu cho Flexfit.' : 'Giờ chọn nhu cầu của nhà bạn.'}${pdfNote}` };
  },
  spaceConfirm({ area, beds, baths }, via) {
    S.mutate('Xác nhận thông tin mặt bằng', { via, target: fl('space').source?.name }, (h) => {
      if (area) S.setFact('areaFromPlan', Number(area), 'doc', { confirmed: true, confidence: 1, note: 'Khách đọc từ mặt bằng' });
      if (beds) S.setFact('bedrooms', Number(beds)); if (baths) S.setFact('bathrooms', Number(baths));
      if (area && !h.facts.areaApartment) S.setFact('areaApartment', Number(area));
      h.flows.space.step = 'needs';
    });
    const c = appliedArea(H().facts).conflict;
    return { msg: c ? `Mặt bằng ghi ${c.fromDoc} m², bạn nhập ${c.user} m². Bạn chọn số đúng ở bước sau nhé.` : 'Đã xác nhận. Giờ chọn những vấn đề bạn quan tâm.' };
  },
  spaceStep({ step }) { fl('space').step = step; S.touch(); return {}; },
  // Chọn nhanh khoảng diện tích bằng nút; đang ở bước gợi ý thì cho kết quả ngay.
  spaceAreaPick({ value }, via) {
    const v = Number(value); if (!(v > 0)) return {};
    A.setFact({ key: 'areaApartment', value: v, label: 'diện tích' }, via);
    if (fl('space').step === 'result') return A.spaceAnalyze({}, via);
    return {};
  },
  spaceAnalyze(_, via) {
    const trial = trialOk('space');
    if (!trial) { const g = needLogin('space', () => run('spaceAnalyze', {}, via)); if (g) return g; }
    const h = H();
    if (trial) h.flows.space.trial = true;
    // Có bản vẽ thì AI tự đọc diện tích; chỉ khi không có bản vẽ mới bắt nhập.
    if (!appliedArea(h.facts).value && !hasPlanFile(h.flows.space.source)) return { msg: 'Bạn nhập diện tích trước nhé.' };
    if (appliedArea(h.facts).conflict) return { msg: 'Chọn diện tích đúng trước khi phân tích nhé.' };
    const input = structuredClone(h), basis = spaceBasis(input);
    delete h.flows.space.trial;
    h.flows.space.step = 'analyzing';
    taskAsync('space', 'Đang phân tích mặt bằng…', async () => {
      let ai;
      // Chưa có bản vẽ → không gọi AI (AI đoán căn điển hình vừa tốn vừa không đúng nhà khách); dùng gợi ý cơ bản miễn phí.
      if (!hasPlanFile(input.flows.space.source)) ai = { offline: 'noplan' };
      else try { ai = await aiSpace(input); }
      catch (e) { if (!e.noAi) { h.flows.space.step = 'needs'; throw e; } ai = { offline: e.message }; }
      if (spaceBasis(h) !== basis) { h.flows.space.step = 'needs'; return { stale: true, msg: 'Nhu cầu đã thay đổi trong lúc phân tích. Hãy phân tích lại; phương án cũ vẫn được giữ.' }; }
      const st = h.flows.space;
      st.ai = ai.offline ? { offline: ai.offline, at: Date.now(), basis } : ai;
      if (!ai.offline) { applyRead(h, ai.plan_read); st.ai.basis = spaceBasis(h); }
      const r = spaceResult(h);
      Object.assign(st, { step: 'result', option: (r.options.find(o => o.recommended) || r.options[0]).id, analyzedAt: Date.now() });
      S.track('value', 'space', { home: h.id });
      return { msg: r.ai ? `Đã phân tích: ${r.summary || ''} Xem các phương án trong công cụ bố trí.` : 'Đã có gợi ý cơ bản theo nhu cầu, chưa phải phân tích AI. Bạn có thể xem và chọn phương án.' };
    }, h);
    return { msg: 'Đang xem mặt bằng, xong mình báo.' };
  },
  // Khách xác nhận số AI đọc từ bản vẽ là đúng.
  spaceReadOk(_, via) {
    S.mutate('Xác nhận số đọc từ bản vẽ', { via, target: 'Mặt bằng' }, (h) => {
      for (const k of ['bedrooms', 'bathrooms', 'areaFromPlan']) if (h.facts[k]) Object.assign(h.facts[k], { confirmed: true, confidence: 1 });
    });
    return { msg: 'Đã lưu vào hồ sơ nhà.' };
  },
  // Trả lời câu hỏi thêm của AI ngay tại chỗ → ghi vào lời kể rồi phân tích lại.
  spaceAnswers(data = {}, via) {
    const qs = spaceResult().questions;
    const lines = qs.map((q, i) => (data['a' + i] ? `${q.q} → ${String(data['a' + i]).slice(0, 200)}` : null)).filter(Boolean);
    if (lines.length) S.mutate('Trả lời câu hỏi về mặt bằng', { via, target: 'Bác sĩ không gian' }, (h) => {
      h.flows.space.note = [h.flows.space.note, ...lines].filter(Boolean).join('\n').slice(0, 1500);
    });
    return A.spaceAnalyze({}, via);
  },
  // Giữ nguyên mặt bằng → được sang ảnh 3D; cải tạo → nhánh KTS/nhà thầu (không để AI vẽ mặt bằng cải tạo).
  spaceMode({ mode }, via) {
    if (!['keep', 'renovate'].includes(mode)) return {};
    S.mutate(mode === 'keep' ? 'Giữ nguyên mặt bằng' : 'Muốn cải tạo mặt bằng', { via, target: 'Mặt bằng' }, (h) => { h.flows.space.mode = mode; });
    S.track('space_mode', mode);
    return { msg: mode === 'keep' ? 'Giữ nguyên mặt bằng — bạn có thể xem ảnh 3D theo phương án này.' : 'Cải tạo cần khảo sát và vẽ lại mặt bằng. Bạn muốn Flexfit tư vấn thêm không?' };
  },
  // Bộ lọc thư viện mặt bằng (trạng thái giao diện, không lưu vào hồ sơ).
  planFilter({ k, value }) {
    const f = (S.ui.plib ||= {});
    if (k === 'reset') S.ui.plib = {};
    else { f[k] = value === f[k] && k !== 'q' ? '' : value; if (['dev', 'type', 'city'].includes(k)) f.project = ''; if (k === 'dev' || k === 'type') f.city = ''; }
    S.ui.plibLimit = 12;
    S.touch('ui');
    return {};
  },
  planShowMore() { S.ui.plibLimit = (S.ui.plibLimit || 12) + 12; S.touch('ui'); return {}; },
  spaceNote({ value, note = value }, via) {
    S.mutate('Mô tả thêm nhu cầu', { via, target: 'Bác sĩ không gian' }, () => { fl('space').note = String(note || '').slice(0, 1500); });
    return {};
  },
  spaceOption({ id }, via) {
    S.mutate(`Chọn phương án ${id}`, { via, target: `Phương án ${id}` }, () => { fl('space').option = id; });
    const o = spaceResult().options.find((x) => x.id === id);
    return { msg: `Đang xem phương án ${id} — ${o?.name}.`, target: `Phương án ${id}` };
  },
  spaceSave(_, via) {
    const v = saveNow('space', 'Lưu tư vấn mặt bằng', via);
    if (!v) return { msg: 'Chưa có gì để lưu.' };
    return { msg: `Đã lưu phương án ${v.data.option}.` };
  },

  // ---------- Luồng 2: Chân dung không gian ----------
  styleAnswer({ q, v, multi }, via) {
    const st = fl('style');
    if (q === 'palette' && !palettesFor(st.answers.photos).some(p => p.v === v)) return { msg: 'Bạn chọn bảng màu theo công trình nhé.' };
    if (multi && q === 'photos' && !(st.answers[q] || []).includes(v) && (st.answers[q] || []).length >= 3) return { msg: 'Bạn chọn tối đa 3 công trình nhé.' };
    S.mutate('Trả lời câu hỏi phong cách', { via, target: 'Chân dung không gian' }, () => {
      if (multi) { const s = new Set(st.answers[q] || []); s.has(v) ? s.delete(v) : s.add(v); st.answers[q] = [...s]; }
      else st.answers[q] = v;
      if (q === 'photos' && !palettesFor(st.answers.photos).some(p => p.v === st.answers.palette)) delete st.answers.palette;
      // Trả lời lại phần quyết định gu thì bỏ phong cách đã chốt để kết quả tính lại theo câu trả lời mới.
      if (UNLOCK.includes(q)) { delete st.overrides.primary; delete st.overrides.secondary; }
    });
    S.track('answer', 'style', { q });
    return {};
  },
  styleNav({ dir }) {
    const st = fl('style');
    if (dir > 0) {
      const step = STYLE_STEPS[st.step];
      if (step === 'feeling' && !STYLE_QUESTIONS[0].options.some(o => o.v === st.answers.feeling)) return { msg: 'Bạn chọn cảm giác mong muốn trước nhé.' };
      if (step === 'photos' && !(st.answers.photos || []).length) return { msg: 'Bạn chọn 1–3 công trình Flexfit nhé.' };
      if (step === 'photos' && (st.answers.photos || []).length > 3) return { msg: 'Bỏ bớt ảnh, chỉ giữ tối đa 3 công trình nhé.' };
      if (step === 'palette' && !palettesFor(st.answers.photos).some(p => p.v === st.answers.palette)) return { msg: 'Bạn chọn một bảng màu trước nhé.' };
    }
    st.step = Math.max(0, st.step + dir);
    S.touch();
    if (st.step === STYLE_STEPS.length - 1) S.track('value', 'style');
    return {};
  },
  // “Đúng gu rồi”: chốt phong cách khách vừa thấy để màn kết quả hiện đúng như vậy.
  styleConfirm(_, via) {
    const st = fl('style'), p = stylePortrait(st.answers, H().facts, st.overrides);
    if (p) S.mutate('Chốt phong cách', { via, target: p.primary }, () => { st.overrides.primary = p.primary; st.overrides.secondary = p.secondary; });
    st.step = STYLE_STEPS.length - 1;
    S.touch();
    return {};
  },
  // Bấm ô mệnh khi chưa có ngày sinh → đưa con trỏ vào ô nhập ngày sinh (không im lặng).
  styleSkip({ q }) { const st = fl('style'); st.answers[q] = st.answers[q] ?? 'skip'; st.step += 1; S.touch(); S.track('skip', 'style', { q }); return {}; },
  styleFeedback({ id, ok }, via) {
    const st = fl('style');
    S.mutate(ok ? 'Đánh dấu ảnh hợp' : 'Đánh dấu ảnh chưa đúng', { via, target: 'Ảnh tham khảo' }, () => {
      st.feedback[id] = ok;
      const photos = new Set(st.answers.photos || []), rej = new Set(st.answers.rejected || []);
      if (ok) { photos.add(id); rej.delete(id); } else { rej.add(id); photos.delete(id); }
      st.answers.photos = [...photos]; st.answers.rejected = [...rej];
      delete st.overrides.primary; delete st.overrides.secondary;
    });
    return {};
  },
  styleOverride({ field, value }, via) {
    S.mutate('Sửa nhận định phong cách', { via, target: 'Chân dung không gian' }, () => { const o = fl('style').overrides; o[field] = value || null; if (field === 'primary' && o.secondary === value) o.secondary = null; });
    return { msg: `Đã đổi ${field === 'primary' ? 'phong cách chính' : 'phong cách phụ'} thành ${value || 'không có'}.` };
  },
  styleSave(_, via) {
    if (!stylePortrait(fl('style').answers, H().facts, fl('style').overrides)) return { msg: 'Bạn chọn vài ảnh yêu thích trước nhé.' };
    const v = saveNow('style', 'Lưu chân dung không gian', via, true);
    S.mutate('Lưu hồ sơ nhu cầu', { via, target: 'Hiểu nhu cầu' }, () => S.saveResult('needs', S.depsFor('needs'), 'Từ chân dung không gian'));
    const p = v.data.portrait;
    return { msg: `Đã lưu phong cách: ${p.primary}${p.secondary ? ' + ' + p.secondary : ''}.` };
  },
  // Trạm phong thủy: khách nhập năm sinh gia chủ, JEGA tự ra mệnh.
  styleFengYear({ value }, via) {
    const m = menhOf(value);
    if (!m) return { msg: 'Năm sinh chưa đúng (VD: 1985).' };
    S.mutate('Xem mệnh theo năm sinh', { via, target: `Mệnh ${m.element}` }, () => { fl('style').answers.fengshui = { on: true, element: m.element, year: m.year }; });
    return { msg: `${m.canChi} · mệnh ${m.element}.` };
  },
  // Ngày tháng năm sinh (dương lịch) + giới tính gia chủ → năm âm thật, mệnh nạp âm, cung phi (Bản đồ tổ ấm).
  // k: 'd' | 'm' | 'y' | 'g'. Đủ ngày hợp lệ thì tự ra mệnh; thiếu thì chỉ ghi lại phần đã nhập.
  styleDob({ k, value, d, m, y, g }, via) {
    const st = fl('style'), cur = st.answers.fengshui || {};
    const dob = { ...(cur.dob || {}) };
    let gender = cur.gender || null;
    if (k === 'g') gender = value === 'female' ? 'female' : 'male';
    else if (k) dob[k] = value === '' || value == null ? undefined : Number(value);
    if (d) Object.assign(dob, { d: Number(d), m: Number(m), y: Number(y) });
    if (g) gender = g === 'female' ? 'female' : 'male';
    const x = destiny(dob, gender);
    S.mutate('Nhập ngày sinh gia chủ', { via, target: x ? `Mệnh ${x.nap.name}` : 'Ngày sinh' }, () => {
      st.answers.fengshui = x ? { on: true, element: x.element, year: x.lunar.year, dob: x.dob, gender } : { ...cur, dob, gender };
    });
    if (!x) return (dob.d && dob.m && dob.y) ? { msg: 'Ngày sinh chưa đúng, bạn kiểm tra lại nhé.' } : {};
    return { msg: `${x.canChi} · ${x.nap.name}.` };
  },
  styleRestart() { Object.assign(fl('style'), { step: 0, overrides: {} }); S.touch(); return {}; },
  // Hạng mục đóng tại chỗ (tủ bếp, tủ áo…): không ghép mẫu catalog, mở “Tìm người làm” chỉ với đơn vị có thi công / cải tạo.
  boqBuild() {
    const e = fl('experts'), pros = fl('boq').pros || [];
    if (!e.confirmed) {
      e.partnerType = 'build';
      // Khách đã tick nhà thầu trên dòng → chọn sẵn các đơn vị đó (phương án Tự chọn), khách chỉ cần gửi.
      if (pros.length) { e.mode = 'self'; e.picked = true; e.chosen = [...new Set([...(e.chosen || []), ...pros])]; e.declined = (e.declined || []).filter((x) => !pros.includes(x)); }
    }
    S.track('cta', 'boq-builtin', { type: 'build' });
    H().lastFlow = 'experts'; go('experts'); S.touch();
    return {};
  },
  // CTA cuối mỗi bước: mở “Tìm người làm” đúng loại đơn vị và ghi lại bước khách bấm từ đâu.
  // Giai đoạn thiết kế (KTS) → nhóm chung KTS + nhà thầu ('any'). Giai đoạn đã có bản vẽ / bóc tách / báo giá (nhà thầu)
  // → chỉ đơn vị CÓ thi công ('build'): đơn vị chỉ thiết kế không được ghép nữa; nhà thầu thiết kế-thi công vẫn được.
  ctaPro({ type, from }) {
    if (Mod.off('experts')) return A.openFlow({ flow: 'experts' });   // tắt Tìm KTS → openFlow tự chuyển sang module thay thế
    const e = fl('experts');
    if (!e.confirmed) {
      if (type === 'contractor') e.partnerType = 'build';
      else if (type === 'architect') e.partnerType = 'any';
    }
    S.track('cta', from || 'unknown', { type });
    H().lastFlow = 'experts'; go('experts'); S.touch();
    return {};
  },

  // ---------- Luồng 3: Dự trù ngân sách ----------
  budgetScope({ scope }, via) {
    if (!SCOPES[scope].supported) return { msg: 'Chưa hỗ trợ tính phần xây dựng.' };
    const b = fl('budget');
    S.mutate(`${b.scopes.includes(scope) ? 'Bỏ' : 'Thêm'} phạm vi ${SCOPES[scope].label}`, { via, target: 'Bảng ngân sách' }, () => {
      b.scopes = b.scopes.includes(scope) ? b.scopes.filter((s) => s !== scope) : [...b.scopes, scope];
    });
    if (b.scopes.length) S.ui.scrollTo = '#budget-result';
    return budgetMsg(`Phạm vi: ${b.scopes.map((s) => SCOPES[s].label).join(', ') || 'chưa chọn'}.`);
  },
  budgetLevel({ level }, via) {
    const before = budgetCompute(H().facts, fl('budget')).totals.total;
    S.mutate(`Đổi mức hoàn thiện: ${LEVELS[level].label}`, { via, target: 'Bảng ngân sách' }, () => { fl('budget').level = level; });
    const after = budgetCompute(H().facts, fl('budget')).totals.total;
    return budgetMsg(`Đã đổi sang mức ${LEVELS[level].label}: chênh ${signed(after.mid - before.mid)} so với trước.`);
  },
  budgetToggle({ id, on, value }, via) {
    const b = fl('budget');
    const it = budgetCompute(H().facts, b).items.find((i) => i.id === id); if (!it) return {};
    const val = on ?? value ?? !it.on;
    const before = budgetCompute(H().facts, b).totals.total;
    S.mutate(`${val ? 'Bật' : 'Tắt'} ${it.name}`, { via, target: `${it.room} · ${it.name}` }, () => { b.toggles[id] = val; });
    const after = budgetCompute(H().facts, b).totals.total;
    return budgetMsg(`${val ? 'Bật' : 'Tắt'} “${it.name}” (${it.room}): ${signed(after.mid - before.mid)}.`, `${it.room} · ${it.name}`);
  },
  budgetQty({ id, value }, via) {
    const b = fl('budget');
    const n = value === '' ? null : Number(value);
    if (id === 'n-ac') S.mutate('Nhập số điều hòa', { via, target: 'Điều hòa' }, () => { b.acCount = n; });
    else S.mutate('Sửa khối lượng', { via, target: id }, () => { b.qty[id] = n; });
    return budgetMsg('Đã cập nhật khối lượng.');
  },
  budgetContingency({ pct, value }, via) { const n = Number(pct ?? value); S.mutate('Đổi dự phòng', { via, target: 'Dự phòng' }, () => { fl('budget').contingency = n; }); return budgetMsg(`Dự phòng ${n}%.`); },
  budgetSave(_, via) {
    const v = saveNow('budget', 'Lưu ngân sách', via);
    if (!v) return { msg: 'Bạn nhập diện tích và chọn ít nhất một phần nhé.' };
    return { msg: `Đã lưu: ${approx(v.data.total.mid)} (ước tính tham khảo).` };
  },
  budgetExport() {
    const r = budgetCompute(H().facts, fl('budget'));
    const rows = [['Phạm vi', 'Phòng', 'Hạng mục', 'Khối lượng', 'Đơn vị', 'Đơn giá tham chiếu (tr)', 'Thành tiền (tr)', 'Trạng thái', 'Giả định']];
    r.items.filter((i) => i.inScope).forEach((i) => rows.push([SCOPES[i.scope].label, i.room, i.name, i.qty ?? '', i.unit, i.rateK, i.mid ?? '', !i.on ? 'Không tính' : i.nodata ? 'Chưa đủ dữ liệu' : 'Đã tính', i.assume || '']));
    rows.push([], ['TỔNG ƯỚC TÍNH', '', '', '', '', '', r.totals.total.mid]);
    rows.push([], ['Ghi chú', `${r.source.note} Cập nhật ${r.source.asOf}.`], ['Chưa bao gồm', r.excluded.join('; ')], ...r.assumptions.map((a) => ['Giả định', a]));
    download(`du-toan-so-bo-${Date.now()}.csv`, csv(rows));
    return { msg: 'Đã tải bảng chi phí.' };
  },

  // ---------- Luồng 4: Thử trước khi mua ----------
  tryRoom({ id }, via) {
    S.mutate('Chọn phòng mẫu', { via, target: SAMPLE_ROOMS.find((r) => r.id === id)?.name }, () => Object.assign(fl('tryon'), { roomId: id, custom: null, manualRegions: {}, ops: [], redo: [], region: 'sofa' }));
    S.track('start', 'tryon');
    return { msg: `Đã mở phòng mẫu “${SAMPLE_ROOMS.find((r) => r.id === id)?.name}”. Chọn vùng (sofa, sàn, tường) rồi chọn sản phẩm.` };
  },
  async tryUpload({ files }, via) {
    const target = H();
    const { ok, errs } = await addFiles(files, 'photo', undefined, target);
    if (!ok.length) return { msg: errs.join(' ') || 'Chưa có ảnh hợp lệ.' };
    const d = ok[0];
    if (d.type === 'application/pdf') return { msg: 'Thử sản phẩm cần ảnh (JPG/PNG/WEBP). Tệp PDF đã được lưu vào hồ sơ để dùng cho bóc tách.' };
    S.mutate('Tải ảnh phòng', { via, target: d.name, homeId: target.id }, (h) => Object.assign(h.flows.tryon, { roomId: null, custom: { docId: d.id, name: d.name, regions: {} }, ops: [], redo: [], region: 'custom' }));
    return { msg: 'Đã tải ảnh. Ảnh của bạn chưa có vùng nhận diện sẵn — kéo chuột trên ảnh để khoanh vùng cần thay.' };
  },
  tryUseDoc({ id }, via) {
    const d = H().docs.find((x) => x.id === id); if (!d) return {};
    S.mutate('Dùng ảnh đã lưu', { via, target: d.name }, () => Object.assign(fl('tryon'), { roomId: null, custom: { docId: d.id, name: d.name, regions: {} }, ops: [], redo: [], region: 'custom' }));
    return {};
  },
  tryRegion({ region }) { fl('tryon').region = region; S.touch(); return {}; },
  tryDrawRegion({ rect }, via) {
    const t = fl('tryon'); const room = tryRoom(); if (!room) return {};
    S.mutate('Khoanh vùng thủ công', { via, target: room.name }, () => {
      const bag = t.custom ? t.custom.regions : (t.manualRegions ||= {});
      const [x, y, w, h] = rect; const n = Object.keys(bag).length + 1;
      bag['m' + n] = { label: `Vùng ${n}`, polys: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], manual: true };
      t.region = 'm' + n;
    });
    return { msg: 'Đã tạo vùng thủ công. Chọn sản phẩm hoặc màu để thử trên vùng này.' };
  },
  tryApply({ sku, variant, region }, via) {
    const t = fl('tryon'), room = tryRoom(); const p = product(sku);
    if (!room || !p) return { msg: 'Chọn phòng và sản phẩm trước nhé.' };
    const reg = region || t.region;
    if (!room.regions[reg]) return { msg: `Ảnh này chưa có vùng “${CAT_LABEL[reg] || reg}”. Hãy khoanh vùng thủ công.` };
    const v = p.variants.find((x) => x.id === variant) || p.variants[0];
    const label = room.regions[reg].label;
    S.mutate(`Thay ${label} → ${p.name}`, { via, target: `${room.name} · ${label}` }, () => {
      t.redo = [];
      t.ops = t.ops.filter((o) => o.region !== reg).concat({ id: S.uid('op'), region: reg, sku, variant: v.id, color: v.color, at: Date.now() });
      t.region = reg;
    });
    S.track('value', 'tryon');
    const kept = Object.entries(room.regions).filter(([k]) => k !== reg).map(([, r]) => r.label);
    return { msg: `Đã thay ${label} bằng ${p.name} (${v.label}) trên ảnh “${room.name}”. Giữ nguyên: ${kept.join(', ') || 'phần còn lại'}.${p.real ? '' : ' Lưu ý: đây là mẫu minh họa, không phải hàng đang bán.'}`, target: `${room.name} · ${label}` };
  },
  tryStepBack(_, via) {
    const t = fl('tryon'); const last = t.ops.at(-1); if (!last) return { msg: 'Ảnh đang ở trạng thái gốc.' };
    S.mutate('Hoàn tác thay thử', { via, target: tryRoom()?.name }, () => { t.redo.push(t.ops.pop()); });
    return { msg: `Đã hoàn tác thay đổi ở vùng ${tryRoom()?.regions[last.region]?.label || last.region}.` };
  },
  tryReset(_, via) { S.mutate('Về ảnh gốc', { via, target: tryRoom()?.name }, () => { const t = fl('tryon'); t.redo = [...t.ops].reverse(); t.ops = []; }); return {}; },
  tryCompare({ mode }) { fl('tryon').compare = mode; S.touch(); return {}; },
  trySave(_, via) {
    const v = saveNow('tryon', 'Lưu phương án thử', via);
    if (!v) return { msg: 'Chưa có thay đổi nào để lưu.' };
    return { msg: `Đã lưu phương án ${v.n} cho “${v.data.roomName}” kèm ${v.data.ops.length} sản phẩm.` };
  },
  tryToQuote({ vid }, via) {
    const src = vid ? H().results.tryon.find((x) => x.id === vid)?.data.ops : fl('tryon').ops;
    if (!src?.length) return { msg: 'Chưa có sản phẩm nào đã thử.' };
    const b = fl('boq');
    let added = 0;
    S.mutate('Chuyển sản phẩm đã thử sang báo giá', { via, target: 'Danh mục báo giá' }, () => {
      for (const o of src) {
        const p = product(o.sku), v = p.variants.find((x) => x.id === o.variant);
        if (b.items.some((i) => i.sku === p.sku && i.variant === v.id)) continue;
        { const g = p.cat === 'sofa' ? 'Đồ rời' : p.cat === 'floor' ? 'Sàn' : 'Sơn'; b.items.push({ id: S.uid('L'), room: tryRoom()?.name || 'Phòng đã thử', group: g, cat: catOfGroup(g), brand: p.brand, desc: p.name, spec: `${p.brand} · ${v.label}`, qty: p.cat === 'sofa' ? 1 : null, unit: p.unit, source: 'Từ phương án thử sản phẩm', confidence: 1, verify: p.cat === 'sofa' ? 'confirmed' : 'needs', unitPrice: p.price, sku: p.sku, variant: v.id, variantLabel: v.label, real: p.real, partners: [] }); b.selected.push(b.items.at(-1).id); }
        added++;
      }
      if (b.step === 'docs') b.step = 'review';
    });
    go('boq');
    return { msg: added ? `Đã thêm ${added} sản phẩm (đúng mã/biến thể) vào danh mục báo giá.${src.some((o) => !product(o.sku).real) ? ' Dòng mẫu minh họa cần chọn SKU thật trước khi gửi.' : ''}` : 'Các sản phẩm này đã có trong danh mục.' };
  },

  // ---------- Luồng 5: Bóc tách & báo giá — 4 bước: Hồ sơ → Bóc tách → Chọn NCC & gửi → Theo dõi & so sánh ----------
  async boqUpload({ files, room }, via) {
    const target = H();
    const { ok, errs } = await addFiles(files, null, { sheets: true }, target);
    S.mutate('Tải hồ sơ', { via, target: room || 'Hồ sơ dự án', homeId: target.id, undoable: false }, (h) => {
      const b = h.flows.boq; b.docIds = [...new Set([...(b.docIds || []), ...ok.map((d) => d.id)])];
      if (room) { b.docRoom ||= {}; for (const d of ok) b.docRoom[d.id] = room; b.rooms = [...new Set([...(b.rooms || []), room])]; }
    });
    if (room) return { msg: errs.join(' ') };
    return { msg: `${ok.length ? `Đã nhận ${ok.length} tệp — chọn phòng cho tệp ở mục “Tệp khác”.` : ''}${errs.length ? ' ' + errs.join(' ') : ''}` };
  },
  // “Thay ảnh” của một dòng: ảnh khách chọn thay cho khung cắt từ bản vẽ.
  async boqItemPhoto({ id, files }, via) {
    const target = H();
    const it = target.flows.boq.items.find((i) => i.id === id), f = files?.[0]; if (!it || !f) return {};
    if (!f.type.startsWith('image/')) return { msg: `“${f.name}” không phải ảnh JPG, PNG hoặc WEBP.` };
    const err = validate(f); if (err) return { msg: err };
    const fid = S.uid('file'); await putFile(fid, f);
    S.mutate(`Đổi ảnh ${it.desc}`, { via, target: `${it.room} · ${it.desc}`, homeId: target.id }, (h) => { const current = h.flows.boq.items.find(i => i.id === id); if (current) current.photo = fid; });
    return {};
  },
  boqUseDoc({ id }) { const b = fl('boq'); const s = new Set(b.docIds || []); s.has(id) ? s.delete(id) : s.add(id); b.docIds = [...s]; b.docPicked = true; S.touch(); return {}; },
  // <select> gửi lựa chọn qua `value`; Copilot gửi qua `kind`.
  docKind({ id, kind, value }, via) {
    const k = kind ?? value; if (!DOC_KINDS[k]) return {};
    S.mutate('Đổi loại tài liệu', { via, target: 'Hồ sơ' }, (h) => { const d = h.docs.find((x) => x.id === id); if (d) d.kind = k; });
    return {};
  },
  // ---------- Bước “Phòng & bản vẽ”: khách chọn phòng, tải ảnh vào từng phòng, chọn nhóm hạng mục cần bóc ----------
  // Bỏ chọn phòng: tệp của phòng đó không đọc nữa (vẫn còn trong hồ sơ, hiện ở “Tệp khác”).
  boqRoom({ name }) {
    const b = fl('boq');
    b.rooms = [name]; b.docPicked = true;
    b.docIds = S.home().docs.filter(d => b.docRoom?.[d.id] === name).map(d => d.id);
    b.inputPage = 'upload'; S.touch(); return {};
  },
  boqPage({page}) { fl('boq').inputPage = page; S.touch(); return {}; },
  boqPickFile({id}) {
    const b = fl('boq'), ids = new Set(b.docIds);
    if (ids.has(id)) ids.delete(id);
    else { ids.add(id); (b.docRoom ||= {})[id] = b.rooms[0]; }
    b.docIds = [...ids]; S.touch(); return {};
  },
  // Thêm phòng cùng loại: Phòng ngủ → Phòng ngủ 2…
  boqRoomAdd({ base }) {
    const b = fl('boq'), n = nextRoomName(base, roomOptions(b.extraRooms || []));
    b.extraRooms = [...new Set([...(b.extraRooms || []), n])]; b.rooms = [...new Set([...(b.rooms || []), n])]; S.touch(); return {};
  },
  boqDocRemove({ id }) { const b = fl('boq'); b.docIds = (b.docIds || []).filter((x) => x !== id); b.docPicked = true; S.touch(); return {}; },
  boqCat({ id }) { const b = fl('boq'); const s = new Set(boqCats(b)); s.has(id) ? s.delete(id) : s.add(id); b.cats = s.size ? [...s] : [id]; S.touch(); return {}; },
  boqDocRoom({ id, value }) { const b = fl('boq'); (b.docRoom ||= {})[id] = value || ''; if (value) { b.rooms = [...new Set([...(b.rooms || []), value])]; b.docIds = [...new Set([...(b.docIds || []), id])]; } S.touch(); return {}; },
  boqRoomView({ room }) { fl('boq').roomView = room || ''; S.touch(); return {}; },
  // AI bóc tách: ảnh phối cảnh → Gemini từng ảnh (song song); PDF/Excel → đường đọc hồ sơ cũ.
  // Server chưa có khóa Gemini → ảnh đi chung đường cũ. Không có AI hoặc AI lỗi hết → danh mục theo mẫu và nói rõ.
  async boqGenerate(_, via) {
    // Chưa hỏi máy chủ tài khoản xong (mới mở trang) → hỏi trước, để không chạy AI rồi mới bị chặn giữa chừng.
    if (!API.net.checked) await API.refreshMe();
    { const g = needLogin('boq', () => run('boqGenerate', {}, via)); if (g) return g; }
    const h = H(), input = structuredClone(h), b = h.flows.boq, originalItems = hashOf(b.items), inputBasis = hashOf({facts:h.facts,docIds:b.docIds}); const docs = h.docs.filter((d) => (b.docIds || []).includes(d.id));
    const opts = roomOptions(b.extraRooms || []);
    // Ảnh chưa gán phòng: đoán theo tên tệp (chỉ điền chỗ trống, không đè lựa chọn của khách).
    for (const d of docs.filter(isImg)) if (!(b.docRoom ||= {})[d.id]) { const g = guessRoom(d.name, opts); if (g) b.docRoom[d.id] = g; }
    const sc = scopeOf(b);
    S.mutate('Bắt đầu bóc tách', { via, target: 'Danh mục', undoable: false }, () => {});
    taskAsync('boq', docs.length ? `AI đang đọc ${docs.length} tệp hồ sơ…` : 'Đang lập danh mục…', async () => {
      let rows = [], ai = null, note = '', imgs = docs.filter(isImg), others = docs.filter((d) => !isImg(d)), det = null;
      const warnings = [], skipped = [];
      let login = false;
      if (imgs.length) {
        det = await detectImages(imgs, sc); login = det.login;
        if (!det.config) { others = [...others, ...imgs]; det = null; }
        else { rows.push(...det.rows); for (const f of det.failed) skipped.push(`${f.doc.name} (${f.err})`); }
      }
      if (others.length) {
        if (!login) try { ai = await aiExtract(others, input, sc); } catch (e) { note = e.message; if (e.code === 'login') login = true; }
        if (ai?.items?.length) { rows.push(...normalizeAiItems(ai.items, others).map((r) => ({ ...r, id: S.uid('A') }))); if (ai.items.length > AI_ITEM_CAP) warnings.push(`AI đọc được ${ai.items.length} mục, chỉ hiển thị ${AI_ITEM_CAP} mục đầu — tách hồ sơ thành nhiều lần để xem hết.`); }
        if (ai) { warnings.push(...(ai.warnings || [])); skipped.push(...(ai.skipped || [])); }
      }
      // Máy chủ báo hết phiên đăng nhập → dừng hẳn (tắt màn chờ), mời đăng nhập; xong tự đọc lại.
      if (login) { setTimeout(() => sessionLost('boq', () => run('boqGenerate', {}, via)), 0); return { msg: 'Bạn đăng nhập lại để Flexfit đọc bản vẽ nhé.' }; }
      rows = rows.filter(inScope(sc));
      if (sc.rooms.length) rows = rows.filter((r) => sc.rooms.includes(r.room) || r.room === 'Toàn nhà' || r.via !== 'detect');
      const byAi = rows.length > 0;
      if (!byAi) rows = proposeBoq(input.facts, docs).filter(inScope(sc));
      await addCrops(rows);
      if (hashOf(h.flows.boq.items) !== originalItems || hashOf({facts:h.facts,docIds:h.flows.boq.docIds}) !== inputBasis || h.flows.boq !== b) return { stale: true, msg: 'Danh mục đã được chỉnh trong lúc đọc tệp. Giữ thay đổi của bạn; hãy đọc lại khi sẵn sàng.' };
      // Giữ dòng khách tự thêm, dòng khoanh vùng và dòng từ “thử sản phẩm”; chỉ thay phần máy lập.
      // Dòng khách đã sửa/thay ảnh/chọn mẫu cũng giữ; dòng AI mới trùng tên gốc với dòng đó thì bỏ.
      const keep = b.items.filter((i) => i.sku || i.source === 'Khách thêm' || i.via === 'region' || touchedRow(i));
      rows = dropDupOfKept(rows, keep);
      const nImg = det ? imgs.length - det.failed.length : 0;
      const summary = [nImg ? `Đọc ${nImg} ảnh` : '', ai?.summary || ''].filter(Boolean).join(' · ');
      S.mutate('Bóc tách danh mục', { via, target: 'Danh mục', homeId: h.id }, () => {
        b.items = [...rows, ...keep]; b.step = 'review'; b.selected = b.items.map((i) => i.id); b.roomView = ''; b.dupOk = [];
        b.extract = byAi ? { by: 'ai', model: [det?.model, ai?.model].filter(Boolean).join(' + '), provider: [det ? 'Gemini' : '', ai?.provider || ''].filter(Boolean).join(' + '), at: Date.now(), summary: summary || `Lập ${rows.length} hạng mục.`, warnings: warnings.slice(0, 8), skipped }
          : { by: 'template', at: Date.now(), reason: note || skipped.join('; ') || (docs.length ? '' : 'Chưa có tệp hồ sơ') };
      });
      S.track('value', 'boq', {home:h.id});
      const need = b.items.filter((i) => i.verify === 'needs').length;
      return { msg: byAi ? `Đã đọc ${docs.length} tệp, liệt kê được ${rows.length} mục.${need ? ` ${need} mục chưa có số lượng.` : ''}`
        : `Đã tạo danh sách mẫu ${rows.length} mục. Bạn sửa lại cho khớp nhà mình nhé.` };
    }, h);
    return {};
  },
  // Bóc lại MỘT phòng: chỉ đọc lại ảnh của phòng đó, thay các dòng AI-ảnh của phòng; giữ dòng khách thêm/sửa ở phòng khác.
  boqRerunRoom({ room }, via) {
    { const g = needLogin('boq', () => run('boqRerunRoom', { room }, via)); if (g) return g; }
    const h = H(), b = h.flows.boq, sc = scopeOf(b);
    const imgs = h.docs.filter((d) => isImg(d) && (b.docIds || []).includes(d.id) && (sc.docRoom[d.id] === room || b.items.some((i) => i.docId === d.id && i.room === room)));
    if (!imgs.length) return { msg: `Chưa có ảnh nào của ${room}. Tải ảnh vào phòng ở bước “Phòng & bản vẽ”.` };
    taskAsync('boq', `AI đang đọc lại ${room}…`, async () => {
      const det = await detectImages(imgs, { ...sc, docRoom: Object.fromEntries(imgs.map((d) => [d.id, room])) });
      if (det.login) { setTimeout(() => sessionLost('boq', () => run('boqRerunRoom', { room }, via)), 0); return { msg: 'Bạn đăng nhập lại để Flexfit đọc tiếp nhé.' }; }
      if (!det.config) return { msg: 'AI đọc ảnh chưa được cấu hình trên máy chủ.' };
      const kept = b.items.filter((i) => i.room === room && touchedRow(i));
      const rows = await addCrops(dropDupOfKept(det.rows.filter(inScope(sc)), kept));
      if (!rows.length && det.failed.length) return { msg: `Chưa đọc lại được: ${det.failed.map((f) => f.err).join('; ')}` };
      S.mutate(`Bóc lại ${room}`, { via, target: room, homeId: h.id }, () => {
        const old = new Set(b.items.filter((i) => i.via === 'detect' && i.room === room && !touchedRow(i)).map((i) => i.id));
        b.items = [...b.items.filter((i) => !old.has(i.id)), ...rows];
        b.selected = [...b.selected.filter((x) => !old.has(x)), ...rows.map((r) => r.id)];
      });
      return { msg: `Đã đọc lại ${room}: ${rows.length} mục.` };
    }, h);
    return {};
  },
  // Nghi trùng (cùng món thấy ở hai ảnh): gộp về một dòng hoặc đánh dấu khác nhau.
  boqDupSame({ a, b: bId }, via) {
    const b = fl('boq'), x = b.items.find((i) => i.id === a), y = b.items.find((i) => i.id === bId); if (!x || !y) return {};
    S.mutate(`Gộp ${x.desc}`, { via, target: x.room }, () => {
      if (y.qty != null && (x.qty == null || y.qty > x.qty)) x.qty = y.qty;
      x.evidence = [...new Set([...(x.evidence || []), ...(y.evidence || [])])];
      b.items = b.items.filter((i) => i.id !== bId); b.selected = b.selected.filter((s) => s !== bId);
    });
    return { msg: `Đã gộp thành một dòng “${x.desc}”.` };
  },
  boqDupDiff({ a, b: bId }) { const b = fl('boq'); b.dupOk = [...new Set([...(b.dupOk || []), `${a}|${bId}`])]; S.touch(); return {}; },
  // Thêm mục từ vùng khách khoanh (kết quả AI khách đã xem trong hộp thoại).
  async boqRegionAdd({ k }, via) {
    const h = H(), b = h.flows.boq, r = S.ui.boqRegion?.items?.[k]; if (!r) return {};
    const row = { ...r, id: S.uid('R'), via: 'region' }; row.cropFile = await cropToFile(row.crop.docId, row.crop.box);
    S.mutate(`Thêm ${row.desc}`, { via, target: row.room, homeId: h.id }, () => { b.items.push(row); b.selected.push(row.id); if (b.step !== 'review') b.step = 'review'; });
    S.ui.boqRegion = null;
    return { msg: `Đã thêm “${row.desc}” vào ${row.room}.` };
  },
  boqEdit({ id, field, value }, via) {
    const it = fl('boq').items.find((i) => i.id === id); if (!it) return {};
    S.mutate(`Sửa ${field} dòng ${it.desc}`, { via, target: `${it.room} · ${it.desc}` }, () => {
      if (field === 'desc') it.origDesc ||= it.desc;
      it.edited = true;
      it[field] = ['qty', 'unitPrice'].includes(field) ? toQty(value) : value;
      if (field === 'qty') it.verify = it.qty == null ? 'needs' : 'confirmed';
      if (field === 'group') { it.cat = catOfGroup(value); it.partnersSet = false; }
    });
    return {};
  },
  boqVerify({ id }, via) { const it = fl('boq').items.find((i) => i.id === id); if (it && it.qty != null) S.mutate('Xác nhận dòng', { via, target: it.desc }, () => { it.verify = 'confirmed'; }); return {}; },
  boqAdd({ desc, room, qty, unit, group }, via) {
    const b = fl('boq'), g = group || 'Đồ rời'; qty = toQty(qty); // biểu mẫu gửi chuỗi
    // Không ghi phòng → lấy phòng đang lọc, rồi phòng khách đã chọn ở bước 1 (trước đây mặc định “Phòng khách” nên “Tủ bếp” bị xếp nhầm phòng).
    room = String(room || '').trim() || b.roomView || (b.rooms || [])[0] || 'Toàn nhà';
    const it = { id: S.uid('L'), room, group: g, cat: catOfGroup(g), desc: desc || 'Hạng mục mới', spec: '', qty: qty ?? null, unit: unit || 'bộ', source: 'Khách thêm', confidence: 1, verify: qty != null ? 'confirmed' : 'needs', unitPrice: null, sku: null, partners: [] };
    S.mutate(`Thêm dòng ${it.desc}`, { via, target: it.room }, () => { b.items.push(it); b.selected.push(it.id); if (b.step === 'docs') b.step = 'review'; });
    return { msg: `Đã thêm dòng “${it.desc}” vào ${it.room}.`, target: it.room };
  },
  boqRemove({ id }, via) { const b = fl('boq'); const it = b.items.find((i) => i.id === id); S.mutate(`Bỏ dòng ${it?.desc}`, { via, target: it?.room }, () => { b.items = b.items.filter((i) => i.id !== id); b.selected = b.selected.filter((x) => x !== id); }); return { msg: `Đã bỏ “${it?.desc}”.` }; },
  boqSelect({ id, all, cat }) {
    const b = fl('boq');
    const pool = cat ? b.items.filter((i) => (i.cat || catOfGroup(i.group)) === cat).map((i) => i.id) : b.items.map((i) => i.id);
    if (all != null) b.selected = all ? [...new Set([...b.selected, ...pool])] : b.selected.filter((x) => !pool.includes(x));
    else b.selected = b.selected.includes(id) ? b.selected.filter((x) => x !== id) : [...b.selected, id];
    S.touch(); return {};
  },
  // Bật/tắt một NCC cho một hạng mục; bỏ id thì áp cho mọi hạng mục đang chọn trong cùng nhóm lớn mà NCC đó cung cấp.
  boqItemPartner({ id, pid, cat, on, value }) {
    const h = H(), b = h.flows.boq;
    const rows = id ? b.items.filter((i) => i.id === id) : b.items.filter((i) => b.selected.includes(i.id) && (i.cat || catOfGroup(i.group)) === cat && candidates(i, h, 10).some((p) => p.id === pid));
    for (const it of rows) {
      const s = new Set(itemPartners(it, h));
      const want = on ?? value ?? !s.has(pid);
      want ? s.add(pid) : s.delete(pid);
      it.partners = [...s]; it.partnersSet = true;
    }
    S.touch(); return {};
  },
  boqField({ field, value }) { fl('boq')[field] = value; S.touch(); return {}; },
  boqStep({ step }) {
    const b = fl('boq');
    step = { partners: 'review', preview: 'review', send: 'review' }[step] || step; // bước Gửi đã gộp vào Danh sách bóc tách
    b.step = step; S.touch(); return {};
  },
  // ids: các dòng gửi trong lần này (nút trên từng dòng hoặc thanh “đã chọn”); bỏ trống = mọi dòng đang chọn.
  boqSend({ consent, marketing, ids, phone, deadline }, via) {
    { const g = needLogin('quote', () => run('boqSend', { consent, marketing, ids, phone, deadline }, via)); if (g) return g; }
    const h = H(), b = h.flows.boq;
    if (!consent) return { msg: 'Bạn tick đồng ý trước khi gửi nhé.' };
    if (phone && !okPhone(phone)) return { msg: 'Số điện thoại chưa đúng, bạn kiểm tra lại nhé (VD: 0912 345 678).' };
    const usePhone = phone ? String(phone).trim() : '';
    if (usePhone && !(API.loggedIn() && API.net.me?.phoneVerified)) S.db.account.phone = usePhone;
    if (deadline) b.deadline = deadline;
    const only = ids ? String(ids).split(',') : null;
    const items = b.items.filter((i) => (only ? only.includes(i.id) : b.selected.includes(i.id)));
    if (!items.length) return { msg: 'Bạn chọn ít nhất một mục nhé.' };
    if (items.some((i) => i.sku && !i.real)) return { msg: 'Còn mục dùng mẫu minh họa — đổi mẫu thật hoặc bỏ chọn trước khi gửi.' };
    const route = routeItems(items, (i) => itemPartners(i, h));
    const partners = itemRecipients(items, h);
    const acc = S.db.account, contactPhone = usePhone || acc.phone;
    // Chưa có đối tác thật nhận các mục này → JEGA nhận yêu cầu, tìm nơi báo giá và gọi lại cho khách. Cần SĐT để gọi.
    const jega = items.filter((i) => !Object.values(route).some((ids) => ids.includes(i.id)));
    if (jega.length && !contactPhone) return { msg: 'Bạn nhập số điện thoại để Flexfit gọi lại báo giá nhé.' };
    const contact = b.share === 'contact' ? { name: acc.name, phone: contactPhone, email: acc.email } : null;
    if (b.share === 'contact' && !contactPhone && !acc.email) return { msg: 'Bạn chưa nhập số điện thoại — nhập ở Tài khoản (góc phải trên).' };
    const req = {
      id: 'RQ-' + Date.now().toString(36).toUpperCase(), at: Date.now(), status: 'local', homeName: S.F('name'),
      itemIds: items.map((i) => i.id), items: items.map((i) => ({ ...structuredClone(i), supplierKeys: itemPartners(i, h).filter((id) => id.startsWith(NCC_PREFIX)).map((id) => id.slice(NCC_PREFIX.length)) })), itemsHash: hashOf(items),
      recipients: partners.map((p) => ({ id: p.id, name: p.name, key: p.key, status: 'local', itemIds: route[p.id] })),
      jegaItemIds: jega.map((i) => i.id),
      scope: { facts: shareFacts(), plan: planShare(h), docs: h.docs.filter((d) => (b.docIds || []).includes(d.id)).map((d) => d.name), contact: contact ? 'Tên, SĐT, email' : 'Không — liên hệ qua bộ phận tư vấn' },
      contact, deadline: b.deadline || null, consentAt: Date.now(), consentText: CONSENT_TEXT, responses: [],
    };
    // Gửi lẻ từng dòng thì ở lại danh sách để gửi tiếp; gửi cả danh sách thì sang so sánh.
    const rest = b.items.some((i) => b.selected.includes(i.id) && !items.includes(i));
    S.mutate('Gửi yêu cầu báo giá', { via, target: req.id, undoable: false }, (hh) => { hh.requests.push(req); if (!rest) b.step = 'sent'; });
    acc.marketing = !!marketing; S.persist();
    S.track('send', 'boq', { n: partners.length, jega: jega.length });
    if (!Sync.canSend()) return { msg: `Đã lưu yêu cầu ${items.length} mục trên máy. Có mạng là gửi ngay.` };
    Sync.flush(h);
    return { msg: partners.length ? `Đã gửi ${items.length} mục.` : 'Đã gửi yêu cầu. Bộ phận tư vấn sẽ gọi lại cho bạn trong 4 giờ làm việc.' };
  },
  boqCancel({ id }, via) {
    const r = H().requests.find((x) => x.id === id); if (!r) return {};
    S.mutate('Hủy yêu cầu', { via, target: id, undoable: false }, () => { r.status = 'cancelled'; r.cancelledAt = Date.now(); });
    return { msg: 'Đã hủy yêu cầu.' };
  },
  // Excel dạng báo giá có ảnh khoanh + ảnh mẫu (public/js/boq-xlsx.js); lỗi thư viện/mạng → tải CSV như cũ.
  async boqExport() {
    try { return await (await import('./boq-xlsx.js')).exportBoqXlsx(); }
    catch (e) { console.error('[boq-xlsx]', e); }
    const b = fl('boq');
    const rows = [['Nhóm lớn', 'Phòng', 'Nhóm', 'Hạng mục', 'Vật liệu/Thông số', 'Mã SKU', 'Biến thể', 'Số lượng', 'Đơn vị', 'Cách tính', 'Nguồn', 'Xác minh', 'Đơn giá (đ)', 'Mẫu quan tâm']];
    b.items.forEach((i) => rows.push([BOQ_CATS.find((c) => c.id === (i.cat || catOfGroup(i.group)))?.label, i.room, i.group, i.desc, i.spec, i.sku || '', i.variantLabel || '', i.qty ?? 'Cần xác nhận', i.unit, i.qtyBasis || '', i.source, VERIFY[i.verify], i.unitPrice ?? 'Chưa có giá', (i.picks || []).map((k) => { const p = pickedProduct(i, k); return p ? pickLabel(p) : k; }).join('; ')]));
    download(`boc-tach-${Date.now()}.csv`, csv(rows));
    return { msg: 'Đã tải danh sách (CSV).' };
  },

  // ---------- Tài khoản ----------
  async account({ field, value }) {
    const prev = S.db.account[field];
    S.db.account[field] = value; S.persist(); S.touch();
    if (['name', 'phone', 'email', 'referralCode'].includes(field) && API.loggedIn()) {
      if (field === 'email' && API.net.me?.email) {
        S.db.account.email = API.net.me.email; S.persist(); S.touch();
        return {};
      }
      const patch = field === 'email' ? { contactEmail: value } : { [field]: value };
      const r = await API.updateMe(patch);
      if (r && !r.ok) {
        S.db.account[field] = prev; S.persist(); S.touch();
        const input = field === 'phone' ? document.querySelector('#acc-phone') : field === 'email' ? document.querySelector('#acc-email') : field === 'referralCode' ? document.querySelector('#acc-ref') : null;
        if (input) input.value = prev || '';
        return { msg: API.msgOf(r) };
      }
    }
    return {};
  },
  exportHome() { download(`jega-${(S.F('name') || 'nha').replace(/\s+/g, '-')}.json`, JSON.stringify(H(), null, 2), 'application/json'); return { msg: 'Đã tải bản sao hồ sơ nhà.' }; },
  resetAll() { S.resetAll(); go(''); return {}; },

  // ---------- JEGA Pro ----------
  proSave({ profile }, via) { S.db.pro.profile = { ...(S.db.pro.profile || {}), ...profile, updatedAt: Date.now() }; S.persist(); S.touch(); return { msg: 'Đã lưu nháp hồ sơ.' }; },
  // Hồ sơ gắn với tài khoản email (đăng nhập mới xuất bản được).
  async proPublish() {
    const p = S.db.pro.profile;
    if (!p?.name || !p?.type || !(p.areas || []).length) return { msg: 'Cần tên, loại đối tác và khu vực phục vụ trước khi công bố.' };
    if (['architect', 'contractor'].includes(p.type) && (!(p.styles || []).length || !(Number(p.budgetMin) || Number(p.budgetMax)))) { location.hash = '#/pro/profile'; S.ui.scrollTo = '#pf-match'; S.ui.scrollAny = true; return { msg: 'Tick ít nhất 1 phong cách thế mạnh và điền tầm ngân sách nhận làm để Flexfit gửi đúng khách.' }; }
    if (API.net.available) {
      if (!API.net.me?.email) { S.ui.reopen = 'account'; return { msg: 'Đăng nhập email để xuất bản hồ sơ.' }; }
      const r = await API.api('pro/profile', { method: 'PUT', body: { profile: await withPhotos(p), publish: true, terms: p.termsAccepted || null } });
      const jump = { docs_required: '#pf-verify', terms_required: '#pf-terms', match_required: '#pf-match' }[r.data?.error];
      if (!r.ok) { if (jump) { location.hash = '#/pro/profile'; S.ui.scrollTo = jump; S.ui.scrollAny = true; } return { msg: API.msgOf(r) }; }
      S.db.pro.remote = { id: r.data.pro.id }; S.ui.proReload = true;
      await API.refreshMe();
      if (r.data?.reverify) { S.db.pro.published = publicView(p); S.db.pro.publishedAt = Date.now(); S.persist(); S.touch();
        return { msg: 'Đã lưu thay đổi loại đối tác và gửi Flexfit xác minh lại. Hồ sơ tạm ẩn khỏi danh bạ cho tới khi được duyệt lại.' }; }
      if (!r.data.pro.visible) { S.db.pro.published = publicView(p); S.db.pro.publishedAt = Date.now(); S.persist(); S.touch();
        return { msg: 'Đã gửi Flexfit xác minh. Khách thấy hồ sơ ngay khi Flexfit xác minh xong.' }; }
    }
    S.db.pro.published = publicView(p); S.db.pro.publishedAt = Date.now(); S.persist(); S.touch();
    return { msg: 'Đã cập nhật. Khách thấy hồ sơ này trong danh bạ và gợi ý đối tác phù hợp.' };
  },
  async proUnpublish() {
    if (API.net.me?.email && S.db.pro.remote?.id) {
      const r = await API.api('pro/unpublish', { method: 'POST', body: {} });
      if (!r.ok) return { msg: API.msgOf(r) };
      S.ui.proReload = true;
    }
    S.db.pro.published = null; S.persist(); S.touch(); return { msg: 'Đã gỡ hồ sơ khỏi trang công khai.' };
  },
};

// Số lượng: rỗng/không hợp lệ/âm → null (“chưa rõ”).
const toQty = (v) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
// Phải trùng NGUYÊN VĂN câu khách tick ở hộp báo giá (flows/boq.js) — bản ghi đồng ý là bằng chứng khách đã thấy gì.
// Danh sách những gì được gửi (hạng mục, thông tin nhà, tài liệu) lưu kèm ở req.scope.
export const QUOTE_CONSENT = 'Tôi đồng ý gửi thông tin trên.';
const CONSENT_TEXT = QUOTE_CONSENT;
export const VERIFY = { ai: 'AI dự đoán', needs: 'Chưa có số lượng', confirmed: '✓ Đã kiểm tra', measured: '✓ Đo thực tế' };

function shareFacts() {
  const h = H(), f = h.facts; const a = appliedArea(f), src = h.flows.space.source;
  return { 'Loại nhà': f.homeType?.value, 'Dự án': src?.type === 'library' ? src.name : null, 'Khu vực': f.location?.value, 'Diện tích áp dụng': a.value ? `${a.value} m²${f.areaFromPlan && !f.areaFromPlan.confirmed && a.value === f.areaFromPlan.value ? ' (ước tính)' : ''}` : null,
    'Số phòng ngủ': f.bedrooms?.value ?? null, 'Hiện trạng': f.handover?.value, 'Phong cách': f.stylePrimary?.value };
}
// Mặt bằng khách đã chọn/tải ở bước Mặt bằng: tự kèm theo mọi yêu cầu (thư viện → đường dẫn ảnh; tệp tải lên → tên tệp).
export function planShare(h = H()) {
  const src = h.flows.space.source;
  if (!src || src.type === 'manual') return null;
  if (src.type === 'library') { let url = src.file; try { url = new URL(src.file, location.href).href; } catch {} return { name: src.name, url, city: src.city || null }; }
  return { name: src.name, docId: src.docId };
}
// Ảnh hồ sơ bản cũ còn nằm trong IndexedDB (mã tệp) → nén thành data URL để lên server cùng hồ sơ.
async function withPhotos(p) {
  const conv = async (v, max, lim) => { if (!v || isUrl(v)) return v || null; const b = await getBlob(v).catch(() => null); return b ? toDataUrl(b, max, lim).catch(() => null) : null; };
  return { ...p, logo: await conv(p.logo, 320, 60_000), cover: await conv(p.cover, 1400, 280_000),
    portfolio: await Promise.all((p.portfolio || []).map(async (x) => ({ ...x, img: await conv(x.img, 1000, 200_000) }))) };
}
function publicView(p) {
  // Chỉ trường công khai được đưa ra trang khách xem.
  const { internalNote, taxCode, verifyDocs, serverId, termsAccepted, ...pub } = p;
  return { ...pub, cats: p.cats || [], styles: p.styles || [], homeTypes: p.homeTypes || [], budget: [Number(p.budgetMin) || 0, Number(p.budgetMax) || 99999] };
}
function signed(d) { return (d >= 0 ? '+' : '−') + money(Math.abs(d)); }
function budgetMsg(head, target) {
  const r = budgetCompute(H().facts, fl('budget'));
  if (!r.ready) return { msg: `${head} Chọn ít nhất một phần để tính.`, target: target || 'Bảng ngân sách' };
  return { msg: `${head} Tổng hiện tại: ${approx(r.totals.total.mid)}${r.totals.nodata.length ? ` (chưa tính ${r.totals.nodata.length} mục thiếu số đo)` : ''}.`, target: target || 'Bảng ngân sách' };
}

// ---------- Bộ chạy chung ----------
// Thông báo cho Copilot khi khách thao tác trực tiếp trên workspace để chat luôn biết bối cảnh.
const NOTE_ON_BUTTON = new Set(['budgetLevel', 'budgetToggle', 'budgetScope', 'budgetContingency', 'tryApply', 'spaceOption', 'styleOverride', 'boqRemove', 'chooseArea', 'revert']);
// Thao tác mà kết quả đã hiện ngay trên màn hình: không bật thông báo nổi (dễ che nội dung trên điện thoại).
const QUIET = new Set(['openFlow', 'pickPath', 'spaceLibrary', 'spaceAnalyze', 'spaceAreaPick', 'setFact', 'toggleNeed', 'setChoice', 'planFilter', 'planShowMore', 'expertsMode']);
export async function run(name, args = {}, via = 'button') {
  const targetHome = H();
  const conversationId=S.conversation(targetHome).id;
  if (name === 'tryApply') return {msg:'Fursys chưa có cầu nối tự động. Hãy thay sản phẩm trong công cụ ngoài rồi nhập ảnh kết quả vào phương án phòng.'};
  const fn = A[name];
  if (!fn) return null;
  let r;
  try { r = (await fn(args, via)) || {}; }
  catch (e) { console.error(e); r = { ok:false, msg: 'Có lỗi, bạn thử lại nhé. Dữ liệu vẫn được giữ.' }; }
  if (name !== 'revert') { try { autoSave(targetHome); } catch (e) { console.error(e); } }
  if (via === 'button' && r.msg && NOTE_ON_BUTTON.has(name)) S.pushChat({ role: 'note',conversationId, text: r.msg }, targetHome);
  if (via === 'button' && r.msg && !r.gated && !NOTE_ON_BUTTON.has(name) && !QUIET.has(name)) S.ui.toast = r.msg;
  S.touch('state', targetHome);
  return r;
}
export { guessBedrooms, round };
