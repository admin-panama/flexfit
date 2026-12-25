// Một nguồn trạng thái cho chat, nút và workspace. Lưu cục bộ (localStorage) theo lược đồ trong docs/ARCHITECTURE.md;
// khi có backend, thay load/persist bằng API mà không đổi các hàm bên dưới.
import { MILESTONES } from './data.js';
import { variantStale } from './project-model.js';
import { appliedArea, hashOf } from './engines.js';
import { changes, reverseChanges } from './change-set.js';
import { normalizeVersions } from './stable-json.js';
import {ensureConversations,activeConversation,messagesFor} from './conversations.js';

const KEY = 'jega.living.v2';
export const SCHEMA = 4;
let loadError = null;
const uid = (p = 'id') => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
export { uid };

const listeners = new Set();
export const on = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = (why) => listeners.forEach((fn) => fn(why));
// Vẽ lại màn hình khi dữ liệu ngoài hồ sơ vừa về (vd mẫu gợi ý từ catalog) — không ghi hồ sơ.
export const refresh = (why = 'view') => emit(why);

function blankHome(name = 'Nhà tôi') {
  const h = {
    id: uid('home'), createdAt: Date.now(), updatedAt: Date.now(),
    facts: { name: fact(name, 'user') },
    docs: [], chat: [], changelog: [], requests: [],
    results: { needs: [], space: [], style: [], render: [], budget: [], estimate3d: [], tryon: [] },
    milestones: {}, // id -> {manual:'skipped'|'user_confirmed', note, docIds}
    flows: {
      space: { step: 'source' }, style: { step: 0, answers: {}, feedback: {}, overrides: {} },
      budget: { scopes: [], level: 'balance', contingency: 0, toggles: {}, qty: {} },
      estimate3d: { step: 'upload', level: 'balance', scopes: ['furniture', 'finishing'], docIds: [], items: [], note: '', summary: '', detectedStyle: '', estimatedArea: null, warnings: [], analyzedAt: null },
      tryon: { roomId: null, region: 'sofa', ops: [], redo: [], compare: 'slider', filter: {} },
      boq: { items: [], selected: [], deadline: '', step: 'docs', share: 'jega' },
      render: { room: 'Phòng khách', note: '' },
      experts: blankExperts(),
    },
    feedback: {}, // 'kind:ref' -> {v:1|-1, reason, label, at} — tín hiệu ghi vào hồ sơ lead
    lastFlow: null, rooms: [], references: [], variants: [], jobs: [], selectedResults: {}, workspace: { roomId: null, variantId: null, objectId: null },
  };
  ensureConversations(h);return h;
}
// Bước Tìm người làm: phương án khách chọn và trạng thái slot (xem lead-access.js). Mặc định PA2 — Đã gửi cho Flexfit.
export const blankExperts = () => ({ mode: 'jega', picked: false, confirmed: false, partnerType: 'any', chosen: [], registered: [], declined: [], at: null });
export function fact(value, source = 'user', extra = {}) {
  return { value, source, confidence: source === 'user' ? 1 : extra.confidence ?? 0.5, confirmed: source === 'user', at: Date.now(), ...extra };
}

function seed() {
  const h = blankHome();
  return {
    schema: SCHEMA, activeHomeId: h.id, homes: { [h.id]: h },
    account: { mode: 'guest', guestId: uid('guest'), name: '', phone: '', email: '', referralCode: '', marketing: false },
    pro: { profile: null, published: null, credits: 20, ledger: [], unlocked: {}, idem: {} },
    metrics: [],
  };
}

// Mặt bằng còn kẹt ở “đang phân tích” mà không có tác vụ nào chạy (tải lại trang, lỗi giữa chừng) → quay về
// kết quả cũ nếu có, không thì về bước Nhu cầu. Tránh hiện vòng quay vô tận cạnh thông báo lỗi.
export function settleSpace(h) {
  const st = h.flows?.space;
  if (st?.step !== 'analyzing' || (h.jobs || []).some((j) => j.kind === 'space' && j.state === 'running')) return false;
  st.step = st.analyzedAt ? 'result' : 'needs';
  return true;
}
export function upgradeHome(h, {remote=false} = {}) {
  normalizeVersions(h);
  ensureConversations(h);
  if(!remote)for(const turn of h.turns || [])if(turn.state==='running')turn.state='interrupted';
  h.rooms ||= []; h.references ||= []; h.variants ||= []; h.jobs ||= [];
  h.selectedResults ||= {}; h.workspace ||= { roomId: null, variantId: null, objectId: null };
  h.results ||= {}; h.results.render ||= []; h.results.estimate3d ||= []; h.flows ||= {}; h.flows.render ||= { room: 'Phòng khách', note: '' };
  h.flows.estimate3d ||= { step: 'upload', level: 'balance', scopes: ['furniture', 'finishing'], docIds: [], items: [], note: '', summary: '', detectedStyle: '', estimatedArea: null, warnings: [], analyzedAt: null };
  h.flows.estimate3d.scopes ||= ['furniture', 'finishing'];
  if (h.flows.budget) h.flows.budget.contingency = 0;
  h.flows.experts = { ...blankExperts(), ...(h.flows.experts || {}) }; h.feedback ||= {};
  if (!h.flows.experts.confirmed && h.flows.experts.partnerType !== 'build') h.flows.experts.partnerType = 'any'; // KTS và nhà thầu đã gộp thành một nhóm
  for (const job of h.jobs) if (job.state === 'running' && !job.remoteId) { job.state = 'interrupted'; job.message = 'Phiên xử lý đã gián đoạn. Đầu vào vẫn được giữ.'; }
  settleSpace(h);
  return h;
}
export function migrate(data) {
  if (![3, SCHEMA].includes(data.schema) || !data.homes || !data.homes[data.activeHomeId]) throw new Error('Dữ liệu không đúng phiên bản. Hãy xuất bản sao trước khi tiếp tục.');
  Object.values(data.homes).forEach(h=>upgradeHome(h));
  data.schema = SCHEMA;
  return data;
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (d.schema !== SCHEMA && !localStorage.getItem(KEY + '.backup')) localStorage.setItem(KEY + '.backup', raw);
    return migrate(d);
  } catch (e) { loadError = e.message; return null; }
}

export let db = load() || seed();
export const ui = { saveState: loadError ? 'error' : 'saved', loadError, tasks: {}, toast: null, mobileTab: 'chat', journeyOpen: false, chatCollapsed: false, expanded: false, unseen: 0 };

let saveTimer;
export function persist(immediate = false) {
  if (loadError) { ui.saveState = 'error'; emit('save'); return; }
  clearTimeout(saveTimer);
  if (immediate) {
    try { localStorage.setItem(KEY, JSON.stringify(db)); ui.saveState = 'saved'; }
    catch { ui.saveState = 'error'; }
    emit('save');
    return;
  }
  ui.saveState = 'saving'; emit('save');
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); ui.saveState = 'saved'; }
    catch { ui.saveState = 'error'; }
    emit('save');
  }, 250);
}
export function resetAll() { db = seed(); persist(); emit('all'); }

export const home = () => db.homes[db.activeHomeId];
export const conversation = (h=home()) => activeConversation(h);
export const chat = (h=home(),id=conversation(h).id) => messagesFor(h,id);
export function newConversation(h=home()) {
  const previousIds=new Set(Object.keys(h.conversations || {}));
  ensureConversations(h);
  const empty=Object.values(h.conversations).find(c=>!c.archived && !chat(h,c.id).length && !(h.queuedChat || []).some(q=>q.conversationId===c.id) && !h.jobs.some(j=>j.state==='running' && j.application?.conversationId===c.id) && !h.conversationDrafts?.[c.id]);
  const c=empty || {id:uid('conversation'),title:null,createdAt:Date.now(),archived:false,goal:null};
  if(!previousIds.has(c.id))c.createdAt=Date.now();
  h.conversations[c.id]=c;h.activeConversationId=c.id;touch('conversation',h);return c;
}
export function switchConversation(id,h=home()) {ensureConversations(h);if(!h.conversations[id] || h.conversations[id].archived)return false;h.activeConversationId=id;persist();refresh('conversation-selection');return true;}
export function renameConversation(id,title,h=home()) {const c=h.conversations?.[id],text=String(title || '').trim();if(!c || !text || text.length>120)return false;c.title=text;touch('conversation',h);return true;}
export function archiveConversation(id,archived=true,h=home()) {const c=h.conversations?.[id];if(!c)return false;c.archived=archived;if(archived && h.activeConversationId===id)newConversation(h);touch('conversation',h);return true;}
export const homes = () => Object.values(db.homes).sort((a, b) => b.updatedAt - a.updatedAt);
export function newHome(name) { const h = blankHome(name); db.homes[h.id] = h; db.activeHomeId = h.id; touch(); return h; }
export function switchHome(id) { if (db.homes[id]) { db.activeHomeId = id; touch(); } }
export function touch(why = 'state', h = home()) { if (h) h.updatedAt = Date.now(); persist(); emit(why); }

// ---------- Sự kiện thay đổi có hoàn tác ----------
// Ảnh chụp không gồm chat, tài liệu và yêu cầu đã gửi: hoàn tác không được xóa lịch sử hay rút yêu cầu đã gửi.
const KEEP = ['chat', 'docs', 'requests', 'changelog', 'jobs', 'turns', 'cloud','queuedChat','conversations','activeConversationId','conversationDrafts'];
const snapshot = (h) => JSON.stringify(Object.fromEntries(Object.entries(h).filter(([k]) => !KEEP.includes(k))));
const undoStack = {}; // homeId -> [{logId, snap}]
let actionTurn = null;
export function inTurn(turn, fn) {
  const previous = actionTurn;
  actionTurn = turn;
  try { return fn(); } finally { actionTurn = previous; }
}
export function beginTurn(h = home()) {
  const turn = { id: uid('turn'), homeId: h.id, conversationId:conversation(h).id, at: Date.now(), state: 'running', steps: [], patches: [] };
  (h.turns ||= []).push(turn);
  return turn;
}
export function undoTurn(id, h = home()) {
  const turn = h.turns?.find(t => t.id === id);
  if (!turn || turn.undone) return { applied: 0, skipped: 0 };
  const out = reverseChanges(h, turn.patches);
  turn.undone = true;
  h.changelog.push({ id: uid('chg'), at: Date.now(), label: 'Hoàn tác thao tác của trợ lý', via: 'button', undoable: false });
  touch('state', h);
  return out;
}

export function mutate(label, meta, fn) {
  const h = db.homes[meta.homeId] || home();
  const snap = meta.undoable === false ? null : snapshot(h);
  const out = fn(h);
  const grouped = actionTurn?.homeId === h.id ? actionTurn : meta.via === 'chat' ? h.turns?.findLast(t => t.state === 'running') : null;
  if (grouped && snap) grouped.patches.push(...changes(JSON.parse(snap), JSON.parse(snapshot(h))));
  const entry = { id: uid('chg'), at: Date.now(), label, target: meta.target || null, via: meta.via || 'button', undoable: !!snap };
  h.changelog.push(entry);
  if (h.changelog.length > 200) h.changelog.shift();
  if (snap && !grouped) { (undoStack[h.id] ||= []).push({ logId: entry.id, snap, route: typeof location !== 'undefined' ? location.hash : null }); if (undoStack[h.id].length > 40) undoStack[h.id].shift(); }
  touch('state', h);
  return out;
}
export function canUndo() { return (undoStack[home().id] || []).length > 0 || !!home().turns?.some(t=>t.state!=='running' && !t.undone && t.patches.length); }
export function undo(via = 'button') {
  const h = home(); const st = undoStack[h.id] || [];
  if(via==='chat'){const turn=h.turns?.findLast(t=>t.conversationId===conversation(h).id && t.state!=='running' && !t.undone && t.patches.length);return turn?{label:'Lượt Flexfit',...undoTurn(turn.id,h)}:null;}
  const turn=h.turns?.findLast(t=>t.state!=='running' && !t.undone && t.patches.length);
  const previous=h.changelog.find(c=>c.id===st.at(-1)?.logId);
  if(turn && (!previous || turn.at>=previous.at))return {label:'Lượt Flexfit',...undoTurn(turn.id,h)};
  const last = st.pop(); if (!last) return null;
  const restored = JSON.parse(last.snap);
  // Khóa thêm sau ảnh chụp (vd. opened, agent, intakeIds) cũng phải gỡ, không thì hoàn tác chỉ được một nửa.
  for (const k of Object.keys(h)) if (!KEEP.includes(k) && !(k in restored)) delete h[k];
  Object.assign(h, restored);
  // Quay về đúng màn nơi thay đổi đó được làm, để khách thấy ngay cái vừa được hoàn tác.
  if (last.route != null && typeof location !== 'undefined' && location.hash !== last.route) location.hash = last.route;
  const undone = h.changelog.find((c) => c.id === last.logId);
  h.changelog.push({ id: uid('chg'), at: Date.now(), label: `Hoàn tác: ${undone?.label || 'thay đổi trước'}`, target: undone?.target, via, undoable: false });
  touch();
  return undone;
}

// ---------- Hồ sơ "JEGA đã biết" ----------
export function setFact(key, value, source = 'user', extra = {}, h = home()) {
  if (value === '' || value == null) { delete h.facts[key]; return; }
  h.facts[key] = fact(value, source, extra);
}
export const F = (key) => home().facts[key]?.value;

// ---------- Phiên bản kết quả ----------
export function depsFor(kind, h = home()) {
  const f = (k) => h.facts[k]?.value ?? null;
  const area = appliedArea(h.facts).value;
  switch (kind) {
    case 'needs': return { purpose: f('purpose'), rentType: f('rentType'), members: f('members'), needs: f('needs'), kids: f('kids'), elderly: f('elderly'), pets: f('pets') };
    case 'space': return { purpose: f('purpose'), rentType: f('rentType'), area, bedrooms: f('bedrooms'), members: f('members'), needs: f('needs'), orientation: f('orientation'), plan: f('planRef'), note: h.flows.space.note, kids: f('kids'), elderly: f('elderly'), pets: f('pets') };
    case 'style': return { members: f('members'), answers: h.flows.style.answers, overrides: h.flows.style.overrides };
    case 'render': return { style: chosen('style', h)?.data?.portrait?.primary ?? f('stylePrimary'), space: chosen('space', h)?.data?.optionName ?? null, source:h.flows.space?.source, facts:h.facts, room: h.flows.render?.room, rooms: h.flows.render?.rooms ?? null, note: h.flows.render?.note };
    case 'budget': return { area, homeType: f('homeType'), handover: f('handover'), bedrooms: f('bedrooms'), bathrooms: f('bathrooms'), needs: f('needs') };
    default: return {};
  }
}
// Tự lưu (auto) gộp các thay đổi liên tiếp vào cùng một phiên bản trong 30 phút để lịch sử không thành hàng chục bản;
// lưu chủ động hoặc "Quay về" chốt phiên bản hiện tại, thay đổi sau đó sang phiên bản mới. Kết quả không đổi thì không tạo bản mới.
const AUTO_MERGE_MS = 30 * 60 * 1000;
export function saveResult(kind, data, label, { auto = false, home: h = home() } = {}) {
  const list = h.results[kind], last = list.at(-1);
  const basis = hashOf(depsFor(kind, h));
  if (last && hashOf(last.data) === hashOf(data)) { if (!auto) last.auto = false; return last; }
  if (auto && last?.auto && h.selectedResults?.[kind] !== last.id && Date.now() - (last.startedAt || last.at) < AUTO_MERGE_MS) {
    Object.assign(last, { at: Date.now(), label, data: structuredClone(data), basis });
    return last;
  }
  const v = { id: uid('v'), at: Date.now(), startedAt: Date.now(), label, data: structuredClone(data), basis, n: list.length + 1, auto };
  list.push(v);
  return v;
}
export function sealResult(kind, h = home()) { const v = latest(kind, h); if (v) v.auto = false; }
export const latest = (kind, h = home()) => h.results[kind]?.at(-1) || null;
export const isStale = (kind, h = home()) => { const v = latest(kind, h); return !!v && v.basis !== hashOf(depsFor(kind, h)); };

// ---------- Bản đồ hành trình ----------
// Tick xanh chỉ khi có kết quả đã lưu; "Khách xác nhận đã có" và "Bỏ qua" là trạng thái riêng, không tính là kết quả AI.
export function journey(h = home()) {
  return MILESTONES.map((m) => {
    const manual = h.milestones[m.id]?.manual;
    let status = 'todo', detail = '';
    if (m.id === 'experts') {
      const e = h.flows.experts || {};
      if (e.confirmed) { status = 'done'; detail = { self: 'Tôi tự chọn', jega: 'Đã gửi cho Flexfit', open: 'Để đơn vị tự đăng ký' }[e.mode] || ''; }
      else if (h.opened?.experts) { status = 'doing'; detail = 'Chưa gửi nhu cầu cho Flexfit'; }
    } else if (m.id === 'tryon' && !latest('tryon', h)) {
      if (h.opened?.tryon || h.opened?.materials || h.flows.tryon.roomId) { status = 'doing'; detail = 'Đang xem sản phẩm'; }
    } else if (m.id === 'render' && latest('render', h) && !latest('render', h).data?.ai) {
      status = 'doing'; detail = 'Đang xem ảnh tham khảo — chưa có ảnh 3D của nhà bạn';
    } else if (m.id === 'rooms') {
      const selected = h.rooms.map(r=>h.variants.find(v=>v.id===r.selectedVariantId)).filter(Boolean);
      status = selected.length ? (selected.some(v=>variantStale(h,v))?'stale':'done') : h.variants.length?'doing':'todo';
      detail = selected.length ? `${selected.length}/${h.rooms.length} phòng đã chọn phương án` : h.variants.length?'Đã tạo bản nháp, chưa chọn':'Chưa tạo phương án';
    } else if (m.id === 'quote') {
      const sent = h.requests.filter((r) => r.status !== 'cancelled' && r.status !== 'local');
      if (sent.length) {
        const last = sent.at(-1);
        status = hashOf(h.flows.boq.items.filter((i) => last.itemIds.includes(i.id))) !== last.itemsHash ? 'stale' : 'done';
        detail = status === 'stale' ? 'Danh mục đã đổi sau khi gửi yêu cầu' : `${sent.length} yêu cầu · ${sent.reduce((s, r) => s + r.responses.length, 0)} phản hồi`;
      } else if (h.requests.some(r => r.status === 'local')) { status = 'doing'; detail = 'Yêu cầu lưu trên máy, chưa chuyển đối tác'; } else if (h.flows.boq.items.length) { status = 'doing'; detail = `${h.flows.boq.items.length} dòng bóc tách, chưa gửi`; }
    } else {
      // Mốc 'needs' giữ id cũ nhưng là bước Phong cách: chỉ xong khi có kết quả phong cách, không phải khi khách chọn nhu cầu ở bước Mặt bằng.
      const kind = m.id === 'needs' ? 'style' : m.id;
      const v = latest(kind, h);
      if (v) { status = isStale(kind, h) ? 'stale' : 'done'; detail = status === 'stale' ? 'Đầu vào đã thay đổi' : `${h.selectedResults?.[kind] ? 'Đã chọn · ' : 'Đã có kết quả · '}Đã lưu ${new Date(v.at).toLocaleDateString('vi-VN')}`; }
      else if (startedFlow(kind, h)) { status = 'doing'; detail = 'Đang làm dở'; }
    }
    if (status !== 'done' && status !== 'stale' && manual) { status = manual === 'skipped' ? 'skipped' : 'confirmed'; detail = manual === 'skipped' ? 'Đã bỏ qua' : 'Khách xác nhận đã có — chưa được kiểm tra'; }
    return { ...m, status, detail };
  });
}
function startedFlow(id, h) {
  const fl = h.flows;
  if (id === 'needs') return !!h.facts.needs || !!h.facts.members;
  if (id === 'space') return fl.space.step !== 'source';
  if (id === 'style') return Object.keys(fl.style.answers).length > 0;
  if (id === 'budget') return fl.budget.scopes.length > 0;
  if (id === 'estimate3d') return (fl.estimate3d?.docIds?.length || 0) > 0 || (fl.estimate3d?.items?.length || 0) > 0;
  if (id === 'tryon') return !!fl.tryon.roomId || !!h.opened?.tryon || !!h.opened?.materials;
  if (id === 'render') return !!fl.render?.started;
  if (MILESTONES.find((m) => m.id === id)?.directory) return !!h.opened?.[id];
  return false;
}

// ---------- Chat ----------
export function pushChat(msg, h = home()) {const conversationId=msg.conversationId || h.turns?.find(t=>t.id===msg.turnId)?.conversationId || conversation(h).id;h.chat.push({ id: uid('m'), at: Date.now(), ...msg,conversationId }); touch('chat', h); }

// ---------- Đo lường ----------
// Ghi sự kiện tối thiểu để đo thời gian đến giá trị đầu tiên, tỷ lệ lưu và điểm bỏ cuộc theo luồng.
export function track(ev, flow, extra = {}) {
  db.metrics.push({ t: Date.now(), ev, flow, home: db.activeHomeId, ...extra });
  if (db.metrics.length > 1000) db.metrics.splice(0, db.metrics.length - 1000);
  if (FUNNEL.includes(ev) && flow) funnelPush(ev, String(flow));
}
// Đo phễu (JL-33): mở công cụ → có kết quả → bị đòi đăng nhập → đăng nhập xong → bấm nút nhờ chuyên gia → gửi yêu cầu.
// Gửi gộp lên máy chủ (POST /api/v1/events) kèm mã khách ẩn danh + nguồn lần vào đầu (utm_source / ref, giữ 30 ngày).
const FUNNEL = ['open', 'value', 'gate', 'login', 'cta', 'send'];
const SRC_KEY = 'jega-src';
const firstSource = () => {
  try {
    const u = new URLSearchParams(location.search), now = Date.now();
    const cur = JSON.parse(localStorage.getItem(SRC_KEY) || 'null');
    if (cur && now - cur.at < 30 * 864e5) return cur.src;
    const src = (u.get('ref') || u.get('utm_source') || (document.referrer && !document.referrer.includes(location.host) ? new URL(document.referrer).hostname : '') || 'direct').slice(0, 40);
    localStorage.setItem(SRC_KEY, JSON.stringify({ src, at: now }));
    return src;
  } catch { return 'direct'; }
};
let fq = [], ftimer = null, fsrc = null;
function funnelPush(ev, flow) {
  if (typeof fetch === 'undefined' || typeof location === 'undefined') return;   // chạy kiểm thử trên Node
  fq.push({ ev, flow: flow.slice(0, 31) });
  clearTimeout(ftimer); ftimer = setTimeout(funnelFlush, 2000);
}
function funnelFlush() {
  if (!fq.length) return;
  const events = fq.splice(0, 20);
  fsrc ||= firstSource();
  fetch('/api/v1/events', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events, v: db.account?.guestId || '', src: fsrc }) }).catch(() => {});
  if (fq.length) ftimer = setTimeout(funnelFlush, 500);
}
if (typeof addEventListener === 'function') addEventListener('pagehide', funnelFlush);

export const chosen = (kind, h = home()) => h.results[kind]?.find(v => v.id === h.selectedResults?.[kind]) || latest(kind, h);
export function chooseResult(kind, id, h = home()) {
  const v = h.results[kind]?.find(x => x.id === id); if (!v) throw new Error('Không tìm thấy phiên bản');
  v.auto = false; h.selectedResults[kind] = id; touch('state', h);
}
export function addImportedHome(h) { upgradeHome(h); db.homes[h.id] = h; db.activeHomeId = h.id; touch(); }
