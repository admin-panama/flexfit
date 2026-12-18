// Xử lý /api/copilot dùng chung cho máy chủ cục bộ (server.mjs) và hàm Vercel (api/*.js).
import { partnerOf } from './partners.mjs';
import { SYSTEM, validMessages } from './ai.mjs';
import { explicitTopicRefusal } from './topic-policy.mjs';
import * as openai from './providers/openai.mjs';
import * as anthropic from './providers/anthropic.mjs';
import * as gemini from './providers/gemini.mjs';
import * as BOQ from './boq.mjs';
import * as DETECT from './boq-detect.mjs';
import * as SPACE from './space.mjs';
import * as RENDER from './render.mjs';
import * as ESTIMATE3D from './estimate3d.mjs';
import { refBoard } from './refboard.mjs';
import { currentPartner, record, ensure as ensureUsage, visitorOf } from './usage.mjs';
import { one, configured as dbConfigured } from './db.mjs';

// Ghi token thật của một lần gọi (kể cả lần lỗi nếu nhà cung cấp vẫn tính tiền) rồi bỏ usage khỏi phản hồi gửi trình duyệt.
const pname = (p) => (p === openai ? 'openai' : p === anthropic ? 'anthropic' : 'gemini');
async function track(r, { route, step = null, provider, ip }) {
  const usage = r?.body?.usage || r?.usage;
  if (usage) await record({ route, step, provider, model: r.body?.model || r.model, usage, ok: r.status === 200, ip });
  if (r?.body && 'usage' in r.body) { const { usage: _u, ...rest } = r.body; r = { ...r, body: rest }; }
  return r;
}

// AI_PROVIDER=openai|anthropic|off; mặc định chọn nhà cung cấp đã có khóa (ưu tiên OpenAI).
function provider() {
  const want = process.env.AI_PROVIDER || process.env.JEGA_AI;
  if (want === 'off') return null;
  if (want === 'openai') return openai.configured() ? openai : null;
  if (want === 'anthropic') return anthropic.configured() ? anthropic : null;
  return openai.configured() ? openai : anthropic.configured() ? anthropic : null;
}
const NAMES = new Map([[openai, 'OpenAI'], [anthropic, 'Claude']]);

// Lớp dự phòng thứ 2: OpenAI hết mọi key (401/403 key chết, 429 hết hạn mức) → chuyển sang Claude nếu có ANTHROPIC_API_KEY.
// (Lớp 1 — đổi sang OPENAI_API_KEY_BACKUP — nằm trong providers/openai.mjs.) AI_PROVIDER=openai thì không chuyển.
const backupOf = (p) => (p === openai && anthropic.configured() && !['openai', 'off'].includes(process.env.AI_PROVIDER || process.env.JEGA_AI) ? anthropic : null);
async function withBackup(p, run) {
  const r = await run(p), b = backupOf(p);
  if (!b || !openai.switchable(r)) return { r, used: p };
  console.error(`[ai] ${pname(p)} lỗi ${r.status} ${r.body?.error} → chuyển sang ${pname(b)}`);
  return { r: await run(b), used: b };
}
// Hội thoại cũ với OpenAI có khối response_item (chỉ OpenAI hiểu) → bỏ khi gửi Claude; text/tool_use/tool_result giữ nguyên.
const forClaude = (messages) => messages.map((m) => (typeof m.content === 'string' ? m : { ...m, content: m.content.filter((b) => b.type !== 'response_item') }))
  .filter((m) => typeof m.content === 'string' || m.content.length);

// Giới hạn lượt gọi theo IP để người lạ không dùng hết hạn mức khóa API.
// Trên serverless đây là giới hạn theo từng instance (tốt nhất có thể); đặt thêm hạn mức chi tiêu ở trang nhà cung cấp.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS = Number(process.env.COPILOT_MAX_CALLS_PER_10MIN) || 60;
const hits = new Map();
function allow(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_CALLS) { hits.set(ip, arr); return false; }
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return true;
}

// Lớp 2, dùng chung mọi instance serverless: đếm số lần gọi AI thật đã ghi ở ai_usage của cùng khách (mã băm IP) trong 10 phút.
// Một lượt Copilot/ảnh 3D có thể ghi vài dòng nên ngưỡng cao hơn lớp 1. CSDL lỗi → không chặn (lớp 1 vẫn còn).
const MAX_USAGE = Number(process.env.AI_MAX_USAGE_PER_10MIN) || 150;
async function allowShared(ip) {
  if (!ip || !dbConfigured() || process.env.AI_USAGE_DB === 'off') return true;
  try {
    await ensureUsage();
    const r = await one("select count(*)::int as n from ai_usage where visitor = $1 and at > now() - interval '10 minutes'", [visitorOf(ip)]);
    return (r?.n || 0) < MAX_USAGE;
  } catch (e) { console.error('[rate] ai_usage', e.message); return true; }
}
export const limited = async (ip) => !allow(ip || 'unknown') || !(await allowShared(ip));

export function status() {
  const p = provider();
  const enabled = process.env.AI_PROVIDER !== 'off';
  return { ai: !!p, provider: p ? NAMES.get(p) : null, model: p ? p.MODEL : null,
    capabilities: { space: !!p || (enabled && gemini.configured()), boq: !!p || (enabled && DETECT.configured()),
      estimate3d: !!p || (enabled && gemini.configured()),
      render: enabled && (gemini.configured() || openai.configured()),
      edit: enabled && (gemini.configured() || openai.configured()), sync: dbConfigured(), send: dbConfigured(),limits:{jobsPerHour:30,maxFileMb:15,uploadChunkKb:384},requiresAccount:['sync','boq','edit','send'] } };
}

export async function copilotSystem() {
  const partner = await partnerOf(currentPartner());
  if (!partner) return SYSTEM;
  return SYSTEM + '\nKhách đang dùng trang của ' + partner.name + '. Ưu tiên kết nối trực tiếp với ' + partner.name + '.' +
    (partner.exclusivePros ? ' Không chủ động giới thiệu đối thủ hoặc đề nghị lấy thêm báo giá nơi khác.' : '');
}

export async function copilot(body, ip, onText) {
  if(body && validMessages(body.messages)){const refusal=explicitTopicRefusal(body.messages);if(refusal)return {status:200,body:{content:[{type:'text',text:refusal}],stop_reason:'end_turn',scopeRefusal:true}};}
  const p = provider();
  if (!p) return { status: 503, body: { error: 'config', message: 'Copilot AI chưa được cấu hình trên server.' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn gửi hơi nhiều tin trong ít phút, thử lại sau nhé.' } };
  if (!body || !validMessages(body.messages)) return { status: 400, body: { error: 'bad_messages' } };
  try {
    const system = await copilotSystem();
    return (await withBackup(p, async (x) => track(await x.step(x === anthropic ? forClaude(body.messages) : body.messages, onText, system), { route: 'copilot', provider: pname(x), ip }))).r;
  }
  catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ Copilot.' } }; }
}

// POST /api/boq/extract — AI đọc hồ sơ thiết kế, trả danh mục thô; trình duyệt chuẩn hóa và ghép NCC.
export async function boqExtract(body, ip) {
  const p = provider();
  if (!p) return { status: 503, body: { error: 'config', message: 'AI bóc tách chưa được cấu hình trên server.' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn gửi hơi nhiều yêu cầu trong ít phút, thử lại sau nhé.' } };
  if (!BOQ.validInput(body)) return { status: 400, body: { error: 'bad_files', message: `Cần 1–${BOQ.MAX_FILES} tệp ảnh, PDF hoặc Excel.` } };
  try {
    const parts = BOQ.userParts(body);
    const { r, used } = await withBackup(p, async (x) => track(await x.extract(BOQ.SYSTEM, parts, BOQ.SCHEMA), { route: 'boq', provider: pname(x), ip }));
    if (r.status !== 200) return r;
    const data = BOQ.parseJson(r.body.text);
    if (!data || !Array.isArray(data.items)) return { status: 502, body: { error: 'parse', message: 'AI trả kết quả không đúng định dạng.' } };
    return { status: 200, body: { ...data, model: r.body.model, provider: NAMES.get(used) } };
  } catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ khi bóc tách.' } }; }
}

// POST /api/boq/detect — Gemini nhận diện đồ vật trên MỘT ảnh của MỘT phòng (khung sát để cắt ảnh minh họa).
export async function boqDetect(body, ip) {
  if (!DETECT.configured() || process.env.AI_PROVIDER === 'off') return { status: 503, body: { error: 'config', message: 'AI nhận diện ảnh chưa được cấu hình trên server.' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn gửi hơi nhiều yêu cầu trong ít phút, thử lại sau nhé.' } };
  if (!DETECT.validInput(body)) return { status: 400, body: { error: 'bad_input', message: 'Cần một ảnh JPG/PNG/WEBP.' } };
  try { return await track(await DETECT.detect(body), { route: 'detect', provider: 'gemini', ip }); }
  catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ khi đọc ảnh.' } }; }
}

// POST /api/space/analyze — AI đọc mặt bằng thật + nhu cầu thật của khách → điểm cần chú ý và 3 phương án bố trí.
// So sánh 04/12/2026 trên 5 mặt bằng thật: Gemini 3.8 Flash (suy nghĩ vừa) đọc đúng 4/5, ~460đ/lượt, 40–60 giây —
// rẻ nhất; GPT-6 Sol ~940đ, 20 giây nhưng có lượt đọc sai nặng. Nên chạy Gemini trước, lỗi/hết giờ thì dự phòng sang
// provider() (OpenAI/Anthropic). Đổi được bằng SPACE_PROVIDER=openai, SPACE_MODEL, SPACE_THINKING.
const SPACE_MODEL = process.env.SPACE_MODEL || 'gemini-3.8-flash';
const SPACE_THINKING = process.env.SPACE_THINKING ?? 'medium';
const spaceOk = (data) => data && data.plan_read && Array.isArray(data.issues) && Array.isArray(data.options);
export async function spaceAnalyze(body, ip) {
  const useGemini = process.env.AI_PROVIDER !== 'off' && process.env.SPACE_PROVIDER !== 'openai' && gemini.configured();
  const fallback = provider();
  if (!useGemini && !fallback) return { status: 503, body: { error: 'config', message: 'AI phân tích mặt bằng chưa được cấu hình trên server.' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn gửi hơi nhiều yêu cầu trong ít phút, thử lại sau nhé.' } };
  if (!SPACE.validInput(body)) return { status: 400, body: { error: 'bad_input', message: 'Cần tệp mặt bằng JPG/PNG/WEBP/PDF.' } };
  try {
    const parts = SPACE.userParts(body), started = Date.now();
    let r = null, data = null, used = null;
    // Hàm Vercel tối đa 120 giây: Gemini được tối đa 80 giây, còn lại đủ cho một lượt dự phòng (~25 giây).
    if (useGemini) {
      r = await track(await gemini.extract(SPACE.SYSTEM, parts, SPACE.SCHEMA, 'space_analysis', { model: SPACE_MODEL, thinkingLevel: SPACE_THINKING, timeoutMs: 80_000 }), { route: 'space', provider: 'gemini', ip });
      data = r.status === 200 ? BOQ.parseJson(r.body.text) : null;
      if (spaceOk(data)) used = gemini;
      else console.error('space (gemini)', r.status === 200 ? 'JSON không đúng định dạng' : r.body);
    }
    if (!used && fallback && Date.now() - started < 85_000) {
      const b = await withBackup(fallback, async (x) => track(await x.extract(SPACE.SYSTEM, parts, SPACE.SCHEMA, 'space_analysis'), { route: 'space', provider: pname(x), ip }));
      r = b.r;
      data = r.status === 200 ? BOQ.parseJson(r.body.text) : null;
      if (spaceOk(data)) used = b.used;
    }
    if (!used) return r && r.status !== 200 ? r : { status: 502, body: { error: 'parse', message: 'AI trả kết quả không đúng định dạng.' } };
    return { status: 200, body: { ...SPACE.clean(data), model: r.body.model, provider: used === gemini ? 'Gemini' : NAMES.get(used) } };
  } catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ khi phân tích mặt bằng.' } }; }
}

// POST /api/estimate3d/analyze — AI đọc ảnh phối cảnh 3D / PDF thiết kế → danh mục hạng mục gắn mã đơn giá Flexfit.
const ESTIMATE3D_MODEL = process.env.ESTIMATE3D_MODEL || 'gemini-3.8-flash';
const ESTIMATE3D_THINKING = process.env.ESTIMATE3D_THINKING ?? 'low';
const estimate3dOk = (data) => data && Array.isArray(data.items);
export async function estimate3dAnalyze(body, ip) {
  const useGemini = process.env.AI_PROVIDER !== 'off' && gemini.configured();
  const fallback = provider();
  if (!useGemini && !fallback) return { status: 503, body: { error: 'config', message: 'AI tính giá từ 3D chưa được cấu hình trên server.' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn gửi hơi nhiều yêu cầu trong ít phút, thử lại sau nhé.' } };
  if (!ESTIMATE3D.validInput(body)) return { status: 400, body: { error: 'bad_files', message: `Cần 1–${ESTIMATE3D.MAX_FILES} tệp ảnh 3D (JPG/PNG/WEBP) hoặc PDF.` } };
  try {
    const parts = ESTIMATE3D.userParts(body), started = Date.now();
    let r = null, data = null, used = null;
    if (useGemini) {
      r = await track(await gemini.extract(ESTIMATE3D.SYSTEM, parts, ESTIMATE3D.SCHEMA, 'estimate3d', { model: ESTIMATE3D_MODEL, thinkingLevel: ESTIMATE3D_THINKING, timeoutMs: 75_000 }), { route: 'estimate3d', provider: 'gemini', ip });
      data = r.status === 200 ? BOQ.parseJson(r.body.text) : null;
      if (estimate3dOk(data)) used = gemini;
      else console.error('estimate3d (gemini)', r.status === 200 ? 'JSON không đúng định dạng' : r.body);
    }
    if (!used && fallback && Date.now() - started < 85_000) {
      const b = await withBackup(fallback, async (x) => track(await x.extract(ESTIMATE3D.SYSTEM, parts, ESTIMATE3D.SCHEMA, 'estimate3d'), { route: 'estimate3d', provider: pname(x), ip }));
      r = b.r;
      data = r.status === 200 ? BOQ.parseJson(r.body.text) : null;
      if (estimate3dOk(data)) used = b.used;
    }
    if (!used) return r && r.status !== 200 ? r : { status: 502, body: { error: 'parse', message: 'AI trả kết quả chưa đúng định dạng, bạn thử lại nhé.' } };
    return { status: 200, body: { ...ESTIMATE3D.clean(data, body.scopes), model: r.body.model, provider: used === gemini ? 'Gemini' : NAMES.get(used) } };
  } catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ khi phân tích bản vẽ 3D.' } }; }
}

// POST /api/render — 2 ảnh 3D minh họa từ mặt bằng + mọi thông tin khách đã kê:
// (1) toàn cảnh nhìn từ trên (bỏ mái), (2) 1 ảnh ghép 4 góc nhìn các phòng — ảnh (1) gửi kèm làm tham chiếu để 2 ảnh cùng một ngôi nhà.
// Ưu tiên Gemini (Nano Banana, nhận được ảnh mặt bằng); không có thì OpenAI (chỉ nhận chữ).
const PLAN_MAX_B64 = 6 * 1024 * 1024;
const planRef = (f) => (f && typeof f.data === 'string' && /^image\/(jpeg|png|webp)$/.test(f.mime) && f.data.length <= PLAN_MAX_B64 ? { mime: f.mime, data: f.data, w: Number(f.w) || 0, h: Number(f.h) || 0 } : null);
// Bước đọc ảnh topview: ưu tiên Gemini 3.8 Flash (khoanh phòng chuẩn, nhanh, rẻ hơn); lỗi/không có khóa thì dự phòng sang OpenAI/Anthropic.
// Đổi được bằng RENDER_LAYOUT_PROVIDER=openai|gemini, RENDER_LAYOUT_MODEL, RENDER_LAYOUT_THINKING, RENDER_LAYOUT_EFFORT.
const LAYOUT_PROVIDER = process.env.RENDER_LAYOUT_PROVIDER || '';
const LAYOUT_MODEL = process.env.RENDER_LAYOUT_MODEL || '';
const LAYOUT_THINKING = process.env.RENDER_LAYOUT_THINKING ?? 'medium';
const LAYOUT_EFFORT = process.env.RENDER_LAYOUT_EFFORT ?? '';
// Banana 3 ở HIGH suy nghĩ ~13k token, mất ~105s (vượt 55s); MEDIUM ~22–40s, ảnh vẫn tốt hơn 2.1 HIGH (đo 10/12/2026).
const TOP_THINKING = process.env.GEMINI_TOP_THINKING ?? 'MEDIUM';
const ROOMS_THINKING = process.env.GEMINI_ROOMS_THINKING ?? 'MEDIUM';
async function describeRooms(body, top, plan, ip, budgetMs = 40_000, chosen = RENDER.pickRooms(body)) {
  if (process.env.AI_PROVIDER === 'off') return [];
  const forceOpenAI = LAYOUT_PROVIDER === 'openai' || /^gpt-|^o[1-9]/i.test(LAYOUT_MODEL);
  const useGemini = !forceOpenAI && gemini.configured();
  const fallback = openai.configured() ? openai : provider();
  if (!useGemini && !fallback) return [];
  const started = Date.now(), limit = (ms) => new Promise((res) => setTimeout(() => res(null), Math.max(0, ms)));
  const parts = RENDER.layoutParts(body, top, plan, chosen);
  // Lượt quá budgetMs bị bỏ chờ nhưng vẫn ghi token khi nhà cung cấp trả về muộn (vẫn bị tính tiền).
  const call = (p, opts) => {
    const rem = budgetMs - (Date.now() - started);
    if (rem < 4_000) return Promise.resolve(null);
    const job = p.extract(RENDER.LAYOUT_SYSTEM, parts, RENDER.LAYOUT_SCHEMA, 'room_layouts', { ...opts, timeoutMs: rem }).then((r) => track(r, { route: 'render', step: 'layout', provider: pname(p), ip }));
    return Promise.race([job, limit(rem)]);
  };
  try {
    let r = null;
    if (useGemini) {
      r = await call(gemini, { ...(LAYOUT_MODEL ? { model: LAYOUT_MODEL } : {}), thinkingLevel: LAYOUT_THINKING });
      if (r?.status !== 200) console.error('render layouts (gemini)', r?.body || `timeout sau ${Math.round((Date.now() - started) / 1000)}s`);
    }
    if (r?.status !== 200 && fallback && budgetMs - (Date.now() - started) >= 8_000) {
      const opts = fallback === openai && forceOpenAI && LAYOUT_MODEL ? { model: LAYOUT_MODEL, effort: LAYOUT_EFFORT } : {};
      r = await call(fallback, opts);
      if (fallback === openai && forceOpenAI && LAYOUT_MODEL && r && r.status !== 200 && r.status !== 429 && Date.now() - started < budgetMs / 2) {
        console.error('render layouts', LAYOUT_MODEL, r.body);
        r = await call(fallback, {});
      }
    }
    if (r?.status !== 200) { console.error('render layouts', r?.body || `timeout sau ${Math.round((Date.now() - started) / 1000)}s (giới hạn ${Math.round(budgetMs / 1000)}s)`); return []; }
    return RENDER.cleanLayouts(body, BOQ.parseJson(r.body.text), chosen);
  } catch (e) { console.error('render layouts', e); return []; }
}
export async function render(body, ip) {
  const g = gemini.configured() && process.env.AI_PROVIDER !== 'off', o = !g && openai.configured() && process.env.AI_PROVIDER !== 'off';
  if (!g && !o) return { status: 503, body: { error: 'config', message: 'Tạo ảnh 3D chưa được cấu hình trên server.' } };
  // Không có ảnh mặt bằng hợp lệ (thiếu, sai loại, quá lớn) → từ chối trước khi gọi AI, không tạo ảnh bịa bố cục.
  const plan = RENDER.hasPlanImage(body) ? planRef(body.plan) : null;
  if (!plan) return { status: 400, body: { error: 'need_plan', message: 'Cần ảnh mặt bằng để dựng 3D.' } };
  if (!RENDER.validInput(body)) return { status: 400, body: { error: 'bad_input', message: 'Cần phong cách (hoặc mô tả mong muốn).' } };
  if (await limited(ip)) return { status: 429, body: { error: 'rate_limit', message: 'Bạn tạo ảnh hơi nhiều trong ít phút, thử lại sau nhé.' } };
  try {
    if (o) {
      // OpenAI: gửi kèm ảnh mặt bằng (images.edit) để giữ đúng bố cục nhà khách.
      const chosen = RENDER.pickRooms(body);
      const [top, rooms] = await Promise.all([openai.image(RENDER.topPrompt(body, { hasPlan: true }), [plan]).then((r) => track(r, { route: 'render', step: 'top', provider: 'openai-image', ip })), openai.image(RENDER.roomsPrompt(body, { hasPlan: true, chosen }), [plan]).then((r) => track(r, { route: 'render', step: 'rooms', provider: 'openai-image', ip }))]);
      if (top.status !== 200) return top;
      return { status: 200, body: { image: top.body.image, images: [{ kind: 'top', image: top.body.image }, ...(rooms.status === 200 ? [{ kind: 'rooms', image: rooms.body.image }] : [])], rooms: RENDER.roomsOf(body, chosen), model: top.body.model } };
    }
    const hasPlan = true, t0 = Date.now();
    // Ảnh toàn cảnh lấy đúng tỷ lệ khung của bản vẽ, độ phân giải 2K và mức suy nghĩ sâu để đọc đúng tường/cửa/thiết bị WC.
    const top = await track(await gemini.image(RENDER.topPrompt(body, { hasPlan }), plan ? [plan] : [], { aspectRatio: plan ? RENDER.aspectOf(plan.w, plan.h) : '4:3', imageSize: gemini.IMAGE_SIZE, thinkingLevel: TOP_THINKING }), { route: 'render', step: 'top', provider: 'gemini', ip });
    if (top.status !== 200) return top;
    // Đọc ảnh toàn cảnh → mô tả từng phòng + chỗ đứng chụp; chậm/lỗi thì bỏ qua, vẫn tạo ảnh 4 phòng như cũ.
    // Hàm Vercel tối đa 120 giây: giữ ~55 giây cho ảnh 4 phòng + 10 giây dự phòng; còn lại (tối đa 40 giây) cho bước đọc ảnh.
    const left = 110_000 - (Date.now() - t0) - 55_000;
    // Phòng do hệ thống tự chọn từ bản vẽ (khách không chọn); bản vẽ chưa được đọc thì bước đọc ảnh tự chọn 4 phòng.
    const picked = RENDER.pickRooms(body);
    const layouts = left >= 8_000 ? await describeRooms(body, top.body, plan, ip, Math.min(40_000, left), picked) : (console.error('render layouts: bỏ qua, hết thời gian'), []);
    const chosen = picked.length ? picked : layouts.map((L) => ({ name: L.room }));
    // Bảng tham chiếu: cắt từng phòng trên ảnh toàn cảnh, đúng thứ tự 4 ô (không gọi AI, không vẽ mũi tên — chỗ đứng tả bằng lời).
    const board = layouts.length ? await refBoard(top.body, RENDER.roomsOf(body, chosen).map((r) => layouts.find((L) => L.room === r) || null)) : null;
    // Chỉ một nguồn chuẩn là ảnh toàn cảnh vừa tạo: không gửi mặt bằng 2D ở bước này (tránh 2 nguồn mâu thuẫn).
    const rooms = await track(await gemini.image(RENDER.roomsPrompt(body, { hasPlan: false, hasTop: true, layouts, chosen, board: board?.cells }), [{ mime: top.body.mime, data: top.body.data }, ...(board ? [{ mime: board.mime, data: board.data }] : [])], { aspectRatio: '4:3', imageSize: gemini.IMAGE_SIZE, thinkingLevel: ROOMS_THINKING }), { route: 'render', step: 'rooms', provider: 'gemini', ip });
    if (rooms.status !== 200) console.error('render rooms', rooms.body);
    return { status: 200, body: { image: top.body.image, images: [{ kind: 'top', image: top.body.image }, ...(rooms.status === 200 ? [{ kind: 'rooms', image: rooms.body.image }] : [])], rooms: RENDER.roomsOf(body, chosen), model: top.body.model } };
  } catch (e) { console.error(e); return { status: 500, body: { error: 'server', message: 'Lỗi máy chủ khi tạo ảnh.' } }; }
}
