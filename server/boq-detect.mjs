// AI nhận diện đồ vật trên MỘT ảnh phối cảnh / ảnh chụp của MỘT phòng — dùng Gemini (khoanh khung rất sát, giá rẻ / có gói miễn phí).
// Học từ module nhận diện của team (2026-11): mỗi lần gọi chỉ một ảnh để AI tập trung; khung theo chuẩn Gemini
// [ymin, xmin, ymax, xmax] thang 0–1000 (Gemini được huấn luyện riêng cho dạng này nên khung sát hơn hẳn x/y/w/h 0–1);
// bỏ mục AI không chắc (< MIN_CONFIDENCE); model quá tải/không có thì tự thử model dự phòng.
// PDF và báo giá Excel vẫn đi đường /api/boq/extract (đọc kích thước, khối lượng tốt hơn).
import { BOQ_CATS } from '../public/js/data.js';
import { TYPE_IDS, ATTR_KEYS, productProfile } from '../public/js/product-types.js';
import { PRODUCT_RULES } from './boq.mjs';

// Khóa miễn phí trước (project không bật thanh toán), hết hạn mức (429) thì dùng khóa trả phí GEMINI_API_KEY_PAID (project có thanh toán).
// Google tính miễn phí/trả phí theo project nên phải là hai khóa khác nhau.
// GEMINI_API_KEY_BACKUP: key thứ 3 (tài khoản khác) — dùng khi 2 key trên đều chết/hết hạn mức.
export const keys = () => [...new Set([process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, process.env.GEMINI_API_KEY_PAID, process.env.GEMINI_API_KEY_BACKUP].filter(Boolean))];
export const configured = () => keys().length > 0;
// Model chính + dự phòng; đổi bằng GEMINI_DETECT_MODELS="model-a,model-b".
export const MODELS = (process.env.GEMINI_DETECT_MODELS || 'gemini-3.6-flash,gemini-3.8-flash').split(',').map((s) => s.trim()).filter(Boolean);
export const MIN_CONFIDENCE = 0.55;
// Mức suy nghĩ của model khi nhận diện ảnh. Thử thật 16/11/2026 trên 6 ảnh: 'low' cho số món tương đương mặc định (48/47),
// rẻ hơn ~41 % (0,0095 so với 0,0161 USD/ảnh) và nhanh gấp đôi; 'minimal' bị lặp dòng nên không dùng. '' = để model tự quyết.
export const THINKING = process.env.GEMINI_DETECT_THINKING ?? 'low';
const TIMEOUT_MS = 45_000;
const IMG_MAX_B64 = 3 * 1024 * 1024;
const CAT_IDS = BOQ_CATS.map((c) => c.id);

const text = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// Đầu vào: { image: { mime, data }, room?: 'Bếp', rooms?: [...], cats?: ['finish', ...], region?: true }
export function validInput(b) {
  if (!b || !b.image || typeof b.image.data !== 'string' || !/^image\/(jpeg|png|webp)$/.test(b.image.mime)) return false;
  if (b.image.data.length > IMG_MAX_B64 || !/^[A-Za-z0-9+/=]+$/.test(b.image.data.slice(0, 200))) return false;
  if (b.cats != null && (!Array.isArray(b.cats) || !b.cats.every((c) => CAT_IDS.includes(c)))) return false;
  if (b.rooms != null && (!Array.isArray(b.rooms) || b.rooms.length > 20)) return false;
  return true;
}

// Nhóm con được phép theo hạng mục khách chọn (không chọn = cả 4).
export const groupsFor = (cats) => BOQ_CATS.filter((c) => !cats?.length || cats.includes(c.id)).flatMap((c) => c.groups);

export function schema(groups) {
  return {
    type: 'OBJECT', required: ['room', 'items'],
    properties: {
      room: { type: 'STRING' },
      items: { type: 'ARRAY', items: { type: 'OBJECT', required: ['group', 'desc', 'spec', 'qty', 'unit', 'confidence', 'keywords', 'ptype', 'attrs', 'must', 'terms', 'box'], properties: {
        group: { type: 'STRING', enum: groups }, desc: { type: 'STRING' }, spec: { type: 'STRING' },
        qty: { type: 'INTEGER', nullable: true }, unit: { type: 'STRING' }, confidence: { type: 'NUMBER' },
        keywords: { type: 'ARRAY', items: { type: 'STRING' } },
        ptype: { type: 'STRING', enum: TYPE_IDS },
        attrs: { type: 'OBJECT', required: ATTR_KEYS, properties: Object.fromEntries(ATTR_KEYS.map((k) => [k, { type: 'STRING' }])) },
        must: { type: 'ARRAY', items: { type: 'STRING', enum: ATTR_KEYS } }, terms: { type: 'ARRAY', items: { type: 'STRING' } },
        box: { type: 'ARRAY', items: { type: 'NUMBER' } },
      } } },
    },
  };
}

// Phần cố định đứng đầu (quy ước, quy tắc, danh sách loại sản phẩm), phần thay đổi theo ảnh (phòng, nhóm) đứng cuối:
// Gemini tự cache tiền tố giống nhau giữa các ảnh → đỡ token vào khi đọc nhiều ảnh liên tiếp.
const DETECT_RULES = `Bạn là kỹ sư dự toán nội thất.
Quy ước: đồ đóng tại chỗ gắn tường/trần (tủ bếp, tủ áo, kệ TV đóng, vách ốp gỗ, giường bục) là "Đồ gỗ đóng"; đồ mua rời là "Đồ rời"; thảm, tranh, cây là "Decor"; đèn là "Điện chiếu sáng".
Quy tắc:
- Chỉ ghi thứ NHÌN THẤY RÕ. Không bịa, không suy đoán thứ bị che. Mỗi món một dòng; cùng loại giống hệt nhau thì gộp và đếm qty.
- desc: tên ngắn ≤ 8 chữ tiếng Việt (vd "Sofa văng 3 chỗ"). spec: ≤ 20 chữ — vật liệu, màu, kiểu dáng nhìn thấy.
- qty: chỉ ĐẾM đồ vật (chiếc/bộ). Sàn, tường, trần, sơn, rèm theo m² → qty = null (ảnh không đo được diện tích).
- unit: chiếc / bộ / m² / md.
- confidence 0–1: mức chắc chắn đây đúng là món đó.
- keywords: 2–4 từ khóa vật liệu/loại để tìm nhà cung cấp.
${PRODUCT_RULES}
- box: [ymin, xmin, ymax, xmax] chuẩn hóa 0–1000 theo ảnh này, ôm SÁT trọn món đồ. Sàn/tường/trần thì khoanh một mảng đặc trưng nhìn rõ vật liệu.
  · Sàn: khoanh một mảng sàn SẠCH, không lẫn thảm, sofa, bàn ghế. Không có mảng sạch thì bỏ box (box = []).
  · Rèm: khoanh sát phần vải rèm, không lẫn kính, cửa, tường, sofa. Không thấy rõ mép vải thì bỏ box. Không gọi kính/cửa sổ là rèm.
Cách soát (để không sót món):
- Nhìn từ sàn lên trần: sàn, tường, vách ốp, trần, đèn (âm trần, thả, tường); cửa đi, cửa sổ, điều hòa; rồi đến đồ đạc. Bỏ qua chi tiết nhỏ lắt nhắt (công tắc, ổ cắm, phào chỉ, LED hắt, thoát sàn).
- Bếp: tách từng phần nhìn thấy — tủ trên, tủ dưới, tủ kho/kịch trần, mặt đá, kính/gạch ốp bếp, bếp nấu, hút mùi, lò, máy rửa bát, tủ lạnh, chậu, vòi, tay nắm, phụ kiện tủ. Không gộp cả bếp thành một dòng.
- Phòng ăn: bàn ăn, ghế ăn/ghế bar, đèn thả, tủ rượu/tủ trang trí.
- Phòng ngủ: giường, nệm, tab đầu giường, tủ áo, bàn trang điểm, gương, bàn làm việc, ghế, kệ TV, vách đầu giường, rèm, thảm, sàn, đèn.
- Vệ sinh: tủ lavabo, tủ gương/gương, lavabo, vòi, bồn cầu, bồn tắm, sen tắm/sen cây, vách kính, bình nóng lạnh, phụ kiện (giá treo), gạch/đá tường và sàn, đèn. Soát cả các góc và mép ảnh.
- Phòng khách: sofa, armchair/đôn, bàn trà, bàn góc/console, kệ TV, vách ốp sau TV, gương/tranh, rèm, thảm, cây, sàn, trần trang trí, đèn.
- Phòng khách bếp (khách + bếp + ăn liền một không gian): soát đủ cả ba khu như từng mục Phòng khách, Bếp, Phòng ăn ở trên; sàn/trần/tường liền thì chỉ ghi một dòng.
- Phòng làm việc: bàn, ghế, kệ/tủ sách, đèn bàn.
- Sảnh/hành lang: tủ giày, cửa, gương.
- Trước khi trả kết quả, soát lại lần cuối và thêm mọi món nhìn thấy rõ còn thiếu. Món chỉ "thường có" mà không thấy thì KHÔNG thêm.
- Một vật thể hoặc một mảng hoàn thiện liền chỉ ghi một dòng.
Trả JSON đúng schema.`;

export function prompt({ room, rooms = [], cats = [], region = false }) {
  const chosen = BOQ_CATS.filter((c) => !cats.length || cats.includes(c.id));
  const roomLine = room ? `Ảnh này là "${room}". Ghi room = "${room}".`
    : rooms.length ? `Ảnh thuộc một trong các phòng: ${rooms.join(', ')}. Nhìn ảnh rồi chọn đúng tên phòng đó cho room.` : 'Tự đặt tên phòng ngắn gọn cho room (vd "Phòng khách", "Bếp").';
  return `${DETECT_RULES}

Việc lần này: ${region ? 'đây là MỘT VÙNG khách khoanh trên ảnh phối cảnh: nhận diện đồ vật chính trong vùng (thường chỉ 1 món).' : 'đọc ảnh phối cảnh / ảnh chụp nội thất này và liệt kê hạng mục để gửi nhà cung cấp báo giá.'}
${roomLine}
Chỉ liệt kê các hạng mục thuộc:
${chosen.map((c) => `- ${c.label} (${c.hint}) → group là một trong: ${c.groups.join(', ')}`).join('\n')}`;
}

// [ymin,xmin,ymax,xmax] 0–1000 → {x,y,w,h} 0–1 (định dạng khung dùng trong app). Khung lỗi/quá nhỏ → null.
export function toBox(v) {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map(Number); if (n.some((x) => !Number.isFinite(x))) return null;
  const [y0, x0, y1, x1] = n.map((x) => Math.min(1000, Math.max(0, x)) / 1000);
  if (y1 - y0 < 0.02 || x1 - x0 < 0.02) return null;
  const r = (x) => Math.round(x * 10000) / 10000;
  return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) };
}

// Độ chồng hai khung {x,y,w,h} (giao / hợp).
export function iou(a, b) {
  if (!a || !b) return 0;
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = w * h; return i / Math.max(1e-9, a.w * a.h + b.w * b.h - i);
}
const label = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// AI đôi khi ghi một món hai lần trên CÙNG ảnh: cùng tên + khung chồng ≥ 60 % → giữ dòng chắc hơn (học từ module V2).
export function dedupeSameImage(items) {
  const out = [];
  for (const it of items) {
    const k = out.findIndex((o) => label(o.desc) === label(it.desc) && iou(o.box, it.box) >= 0.6);
    if (k < 0) out.push(it); else if (it.confidence > out[k].confidence) out[k] = it;
  }
  return out;
}

// Làm sạch kết quả: bỏ nhóm ngoài phạm vi, mục không chắc; tên phòng ép về phòng khách chọn nếu có.
export function clean(data, { room, rooms = [], cats = [] } = {}) {
  const groups = groupsFor(cats);
  const r0 = text(data?.room, 40);
  const roomName = room || (rooms.includes(r0) ? r0 : rooms.find((x) => r0 && x.toLowerCase().includes(r0.toLowerCase())) || r0 || rooms[0] || 'Toàn nhà');
  const items = (Array.isArray(data?.items) ? data.items : []).filter((i) => i && text(i.desc) && groups.includes(i.group) && Number(i.confidence) >= MIN_CONFIDENCE)
    .slice(0, 60).map((i) => ({
      room: roomName, group: i.group, desc: text(i.desc, 80), spec: text(i.spec, 160),
      qty: Number.isInteger(i.qty) && i.qty > 0 ? i.qty : null, unit: text(i.unit, 16) || 'chiếc',
      confidence: Math.min(1, Math.max(0, Number(i.confidence))), keywords: (Array.isArray(i.keywords) ? i.keywords : []).slice(0, 5).map((k) => text(k, 30)).filter(Boolean),
      ...productProfile(i), box: toBox(i.box),
    }));
  return { room: roomName, items: dedupeSameImage(items) };
}

const parse = (s) => { try { return JSON.parse(String(s).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')); } catch { return null; } };

async function call(model, body, key) {
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) { return { retry: true, status: 504, body: { error: e?.name === 'TimeoutError' ? 'timeout' : 'network', message: e?.name === 'TimeoutError' ? 'AI đọc ảnh lâu quá, thử lại nhé.' : 'Không kết nối được dịch vụ AI.' } }; }
  const j = await res.json().catch(() => ({}));
  if (res.ok) return { status: 200, text: (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''), usage: j.usageMetadata };
  console.error('[boq-detect]', model, res.status, String(j?.error?.message || '').slice(0, 300));
  if (res.status === 401 || res.status === 403) return { status: 503, body: { error: 'auth', message: 'Khóa dịch vụ AI không hợp lệ.' } };
  // Quá tải / hết hạn mức / model không có → thử model dự phòng.
  if ([404, 429, 500, 503].includes(res.status)) return { retry: true, status: res.status === 429 ? 429 : 503, body: { error: res.status === 429 ? 'rate_limit' : 'busy', message: res.status === 429 ? 'AI đang quá tải, thử lại sau ít phút nhé.' : 'AI tạm bận, thử lại sau ít phút nhé.' } };
  return { status: 502, thinkingRejected: res.status === 400 && /thinking/i.test(String(j?.error?.message || '')), body: { error: 'api', message: `AI đọc ảnh lỗi (${res.status}).` } };
}

export async function detect(input) {
  if (!configured()) return { status: 503, body: { error: 'config', message: 'AI nhận diện ảnh chưa được cấu hình.' } };
  const cats = input.cats || [], rooms = (input.rooms || []).map((r) => text(r, 40)).filter(Boolean), room = text(input.room, 40);
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt({ room, rooms, cats, region: !!input.region }) }, { inline_data: { mime_type: input.image.mime, data: input.image.data } }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema(groupsFor(cats)), temperature: 0.2, ...(THINKING ? { thinkingConfig: { thinkingLevel: THINKING } } : {}) },
  };
  let last;
  const ks = keys();
  for (const [ki, key] of ks.entries()) {
    let quota = false, auth = false;
    for (const model of MODELS) {
      last = await call(model, body, key);
      // Model dự phòng không nhận thinkingLevel → gọi lại không kèm cấu hình suy nghĩ.
      if (last.thinkingRejected) last = await call(model, { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: undefined } }, key);
      if (last.status === 429) quota = true;
      if (last.body?.error === 'auth') { auth = true; break; }
      if (last.status === 200) {
        const data = parse(last.text);
        if (!data) return { status: 502, body: { error: 'parse', message: 'AI trả kết quả không đúng định dạng.' }, usage: last.usage, model };
        return { status: 200, body: { ...clean(data, { room, rooms, cats }), model, provider: 'Gemini', paid: ks.length > 1 && ki > 0, usage: last.usage } };
      }
      if (!last.retry) break;
    }
    // Chỉ chuyển sang khóa trả phí khi khóa miễn phí hết hạn mức; lỗi khác (khóa sai, ảnh lỗi…) thì dừng.
    // Key chết (401/403) cũng chuyển sang key sau.
    if (!quota && !auth) break;
    if (ki < ks.length - 1) console.error(`[boq-detect] key ${ki + 1} ${auth ? 'bị từ chối' : 'hết hạn mức'} → dùng key tiếp theo`);
  }
  return { status: last.status, body: last.body };
}
