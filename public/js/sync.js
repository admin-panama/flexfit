// Đồng bộ phía khách: hồ sơ nhà + yêu cầu lên server, kéo trạng thái người nhận và phản hồi về hồ sơ trên máy.
// Server lỗi/chưa cấu hình → giữ nguyên bản trên máy (trạng thái 'local'), không mất dữ liệu.
import { CONSENT_TEXT } from './contact-form.js';
import * as S from './store.js';
import { api, ensureSession, net } from './api.js';
// Hồ sơ đầy đủ (tóm tắt + ảnh) cho đối tác; lỗi nén ảnh không chặn việc gửi.
const withProfile = async (h) => { try { const { leadProfile } = await import('./lead-profile.js'); return { ...homeSnapshot(h), profile: await leadProfile(h) }; } catch (e) { console.warn('lead profile', e); return homeSnapshot(h); } };

// Phần hồ sơ nhà gửi lên: đủ để ghép đối tác và để JEGA hiểu nhu cầu; không gửi ảnh, tệp, chat.
export function homeSnapshot(h) {
  const f = h.flows || {};
  return {
    key: h.id, name: h.facts?.name?.value || null, facts: h.facts, milestones: h.milestones,
    flows: { experts: f.experts, budget: f.budget && { scopes: f.budget.scopes, level: f.budget.level }, space: f.space && { step: f.space.step }, style: f.style && { answers: f.style.answers } },
    selectedResults: h.selectedResults,
  };
}

const STATUS = { pending: 'waiting', responded: 'responded', expired: 'expired', declined: 'declined', withdrawn: 'declined' };
const localId = (id) => (id === S.db.pro.remote?.id ? 'pro-me' : id);
const serverId = (id) => (id === 'pro-me' ? S.db.pro.remote?.id || id : id);

function toLocalResponse(x) {
  const b = x.body || {}, qt = b.quote || {};
  return { id: x.id, at: Date.parse(x.at), partnerId: localId(x.proId), partnerName: x.name, message: b.message || '', byJega: !!b.byJega,
    lines: qt.lines, notes: qt.notes, vat: qt.vat, shipping: qt.shipping, install: qt.install, leadTime: qt.leadTime, warranty: qt.warranty, remote: true };
}

// Ghép kết quả server vào yêu cầu trên máy (người nhận, hạn SLA, phản hồi).
export function mergeRequest(req, view) {
  req.serverId = view.request.id;
  req.status = view.request.status === 'cancelled' ? 'cancelled' : 'sent';
  const byId = new Map((req.recipients || []).map((p) => [p.id, p]));
  req.recipients = view.recipients.map((x) => ({ ...(byId.get(localId(x.proId)) || {}), id: localId(x.proId), name: x.name,
    status: STATUS[x.status] || 'waiting', deadlineAt: x.deadlineAt, respondedAt: x.respondedAt, slaOwner: x.slaOwner, source: x.source,
    stage: x.stage || 'sent', stageLog: x.stageLog || {}, rawStatus: x.status }));
  const keep = (req.responses || []).filter((r) => !r.remote);
  req.responses = [...keep, ...view.responses.map(toLocalResponse)];
  return req;
}

// Gửi một yêu cầu đã lưu trên máy. Trả { ok, msg }.
export async function pushRequest(req, h = S.home(), extra = {}) {
  const me = await ensureSession();
  if (!me) return { ok: false };
  const body = {
    kind: req.kind === 'consult' ? 'consult' : 'quote', code: req.id, home: await withProfile(h),
    // NCC theo mẫu (key) không gửi tên người nhận: mã NCC đi kèm từng dòng (items[].supplierKeys), server tự tìm hồ sơ NCC.
    recipients: (req.recipients || []).filter((p) => !p.key).map((p) => ({ proId: serverId(p.id), itemIds: p.itemIds || [] })),
    items: req.items || [], itemsHash: req.itemsHash, scope: { ...(req.scope || {}), jegaItemIds: req.jegaItemIds || [] }, contact: req.contact || (req.jegaItemIds?.length ? { name: S.db.account.name || null, phone: S.db.account.phone || null, email: S.db.account.email || null, referralCode: S.db.account.referralCode || null } : null), note: req.note || null,
    deadline: req.deadline && /^\d{4}-\d{2}-\d{2}/.test(req.deadline) ? req.deadline : null,
    consent: true, consentText: req.consentText || 'Tôi đồng ý gửi thông tin trên.', ...extra,
  };
  const r = await api('requests', { method: 'POST', body });
  if (!r.ok) return { ok: false, status: r.status, msg: r.data?.message };
  mergeRequest(req, r.data);
  S.persist();
  return { ok: true };
}

// Đăng nhu cầu tìm người làm (3 phương án). Lưu mã server vào flows.experts.
export async function pushLead(h, lead, contact) {
  const me = await ensureSession();
  if (!me) return { ok: false };
  const e = h.flows.experts;
  if (!e.code) {
    e.code = 'LD-' + crypto.randomUUID().slice(0, 18).toUpperCase();
    S.persist();
  }
  const r = await api('requests', { method: 'POST', body: {
    kind: 'lead', code: e.code, home: await withProfile(h), contact,
    note: lead.note || null,
    lead: { ...lead, mode: e.mode, partnerType: e.partnerType, chosen: (e.chosen || []).map(serverId) },
    consent: true, consentText: CONSENT_TEXT,
  } });
  if (!r.ok) return { ok: false, status: r.status, msg: r.data?.message };
  applyLead(e, r.data);
  S.persist();
  return { ok: true };
}
// Trạng thái slot trên máy lấy theo server: đang nhận = registered, từ chối/quá hạn = declined.
export function applyLead(e, view) {
  e.serverId = view.request.id;
  if (view.request.code) e.code = view.request.code;
  e.registered = view.recipients.filter((x) => ['pending', 'responded'].includes(x.status)).map((x) => localId(x.proId));
  e.declined = view.recipients.filter((x) => ['declined', 'expired'].includes(x.status)).map((x) => localId(x.proId));
  e.remote = { recipients: view.recipients, responses: view.responses, at: Date.now() };
}

export async function declineLead(h, proId) {
  const e = h.flows.experts;
  if (!e.serverId || !net.me) return false;
  const r = await api(`requests/${e.serverId}/decline`, { method: 'POST', body: { proId: serverId(proId) } });
  if (r.ok && e.confirmed && e.serverId === r.data.request.id) { applyLead(e, r.data); S.persist(); }
  return r.ok;
}

// Kéo trạng thái mới nhất (gọi khi mở màn Tìm người làm / Báo giá, và định kỳ khi đang xem).
export async function pull(h = S.home()) {
  if (!net.me) return false;
  const r = await api('requests?home=' + encodeURIComponent(h.id));
  if (!r.ok) return false;
  let changed = false;
  for (const v of r.data.requests) {
    const code = v.request.code;
    const local = h.requests.find((x) => x.serverId === v.request.id || x.id === code);
    if (local) { mergeRequest(local, v); changed = true; }
    else if (v.request.kind === 'lead' && h.flows.experts.confirmed && (h.flows.experts.serverId === v.request.id || h.flows.experts.code === code)) { applyLead(h.flows.experts, v); changed = true; }
  }
  if (changed) S.touch('state', h);
  return changed;
}

// "Hộp thư đi": gửi mọi yêu cầu còn nằm trên máy (status 'local') và nhu cầu tìm người làm đã chốt nhưng chưa lên server.
// Lỗi mạng/máy chủ → giữ lại, thử lại lần sau. Lỗi dữ liệu (4xx) → ghi pushError, không thử lại vô hạn.
const flushing = new Map();
// Mã lỗi kỹ thuật (vd invalid_lead) không hiện cho khách; câu tiếng Việt từ server thì giữ nguyên.
const friendly = (m) => (!m || /^[a-z_]+$/.test(m) ? 'Chưa gửi được. Bạn bấm “Gửi lại”, hoặc hệ thống sẽ thử lại sau.' : m);
const permanent = (out) => out.status >= 400 && out.status < 500 && ![401, 408, 429].includes(out.status);
export function flush(h = S.home(), { quiet = false } = {}) {
  if (flushing.has(h.id)) return flushing.get(h.id);
  const pending = (async () => {
    let sent = 0, failed = 0, last = null;
    for (const r of h.requests.filter((x) => x.status === 'local' && !x.serverId && !x.pushError)) {
      const out = await pushRequest(r, h);
      if (out.ok) sent++; else { failed++; last = out.msg; if (permanent(out)) r.pushError = friendly(out.msg); if (!out.status) break; }
    }
    const e = h.flows.experts;
    if (e?.confirmed && !e.serverId && !e.pushError && e.payload) {
      const out = await pushLead(h, e.payload, e.contact || null);
      if (out.ok) sent++; else { failed++; last = out.msg; if (permanent(out) || out.status === 429) e.pushError = friendly(out.msg); }
    }
    if (!quiet && (sent || failed)) S.ui.toast = failed ? (last && !/^[a-z_]+$/.test(last) ? last : 'Chưa gửi được — hệ thống sẽ thử lại khi có mạng.') : 'Đã gửi.';
    if (sent || failed) S.touch('state', h);
    return { sent, failed };
  })().finally(() => { flushing.delete(h.id); });
  flushing.set(h.id, pending);
  return pending;
}
export const canSend = () => net.available;
