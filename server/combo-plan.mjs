// Ốp combo nội thất lên mặt bằng 2D → (1) Ảnh 3D Top-view + danh sách phòng, (2) Ảnh 3D ngang mắt cho từng phòng riêng.
// Tách 2 bước API để không vượt giới hạn 120s của Vercel và hiển thị tiến độ trực tiếp theo từng phòng.
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as gemini from './providers/gemini.mjs';
import * as BOQ from './boq.mjs';
import { aspectOf, PLAN_READING, SCALE } from './render.mjs';
import { loadReferenceImage } from './collection.mjs';
import { configured as dbConfigured, q, one } from './db.mjs';
import { record } from './usage.mjs';
import { normalizeRoom, ROOM_LABEL } from '../public/js/combo-rules.js';

const STATIC_COLLECTIONS = (() => {
  try { return JSON.parse(fs.readFileSync(new URL('../public/collections.json', import.meta.url), 'utf8')); }
  catch { return []; }
})();

const MAX_PLAN_B64 = 8 * 1024 * 1024;
const MAX_ROOMS = 6;
const ROOM_TOKEN_TTL_MS = 15 * 60 * 1000;
const localSecret = crypto.randomBytes(32);
const TOKEN_SECRET = () => process.env.SESSION_SECRET || process.env.GEMINI_API_KEY || localSecret;

const s = (v, max = 240) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const validImg = (img, max = MAX_PLAN_B64) => !!img && typeof img === 'object'
  && /^image\/(jpeg|png|webp)$/.test(String(img.mime || ''))
  && typeof img.data === 'string' && img.data.length > 100 && img.data.length <= max
  && /^[A-Za-z0-9+/]+={0,2}$/.test(img.data);

// Token ngắn hạn cấp sau khi khách qua bước kiểm tra đăng nhập / lượt dùng thử ở bước Top-view,
// cho phép gọi tiếp bước dựng 3D từng phòng của đúng căn đó mà không bị chặn lại bởi 1 lượt trial.
export function signRoomToken(maxRooms = MAX_ROOMS) {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + ROOM_TOKEN_TTL_MS, n: Math.min(MAX_ROOMS, Math.max(1, maxRooms)) })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyRoomToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expect = crypto.createHmac('sha256', TOKEN_SECRET()).update(payload).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number(data?.exp) > Date.now();
  } catch { return false; }
}

// ---------- Nạp danh sách bộ combo (từ CSDL nếu có, dự phòng collections.json) ----------
function normalizeStaticSet(c) {
  const room = normalizeRoom(c.room, c.name);
  return {
    id: c.id,
    room,
    roomLabel: ROOM_LABEL[room] || c.room || '',
    name: c.name || '',
    brand: c.brand || '',
    image: c.image || (Array.isArray(c.images) ? c.images[0] : '') || '',
    items: Array.isArray(c.items) ? c.items : [],
    description: c.description || '',
  };
}

export async function resolveComboSets({ bundleId, setIds, addonSetId } = {}) {
  let ids = Array.isArray(setIds) ? setIds.map((x) => s(x, 120)).filter(Boolean) : [];
  if (!ids.length && bundleId && dbConfigured()) {
    try {
      const b = await one("select set_ids from combo_bundles where id = $1 and status = 'live'", [s(bundleId, 120)]);
      if (Array.isArray(b?.set_ids)) ids = b.set_ids.filter(Boolean);
    } catch { /* fallback below */ }
  }
  if (addonSetId) ids.push(s(addonSetId, 120));
  if (!ids.length) return [];

  const uniqueIds = [...new Set(ids)].slice(0, 8);
  const found = new Map();

  if (dbConfigured()) {
    try {
      const rows = await q("select id, room, name, supplier_name as brand, image, items, description from combo_sets where id = any($1::text[]) and status = 'live'", [uniqueIds]);
      for (const r of rows) {
        const room = normalizeRoom(r.room, r.name);
        found.set(r.id, {
          id: r.id,
          room,
          roomLabel: ROOM_LABEL[room] || room,
          name: r.name || '',
          brand: r.brand || '',
          image: r.image || '',
          items: Array.isArray(r.items) ? r.items : [],
          description: r.description || '',
        });
      }
    } catch { /* fallback to static */ }
  }

  for (const id of uniqueIds) {
    if (found.has(id)) continue;
    const hit = STATIC_COLLECTIONS.find((x) => x.id === id);
    if (hit) found.set(id, normalizeStaticSet(hit));
  }

  // Giữ đúng thứ tự đầu vào (vd 2 phòng ngủ dùng 2 bộ khác nhau hoặc cùng 1 bộ)
  return ids.map((id) => found.get(id)).filter(Boolean);
}

const ROOM_EN = {
  khach: 'Living Room',
  ngu: 'Bedroom',
  an: 'Dining Area',
  tam: 'Bathroom',
};

function summarizeSet(set) {
  const items = Array.isArray(set.items) && set.items.length
    ? set.items.map((it) => `${s(it.name, 80)}${Number(it.qty) > 1 ? ` ×${it.qty}` : ''}`).join(', ')
    : s(set.description, 260);
  return `${set.name}${items ? ` (${items})` : ''}`;
}

// Gom các bộ có ảnh duy nhất để đính kèm model không bị lặp ảnh giống hệt nhau
async function loadUniqueSetRefs(sets) {
  const byId = new Map();
  const refs = [];
  for (const set of sets) {
    if (byId.has(set.id)) continue;
    const img = await loadReferenceImage(set.image);
    if (!img) continue;
    const entry = { set, img, refIndex: refs.length + 2 }; // Image 1 là mặt bằng / topview
    byId.set(set.id, entry);
    refs.push(entry);
  }
  return { refs, byId };
}

// ---------- Prompt Bước 1: Mặt bằng 2D + ảnh các bộ Combo → 3D Top-view ----------
export function buildTopComboPrompt(sets, refEntries) {
  // Đánh số nếu có nhiều bộ phòng ngủ khác nhau (vd Master vs Phòng ngủ 2)
  const bedSets = sets.filter((x) => x.room === 'ngu');
  const uniqueBedIds = [...new Set(bedSets.map((x) => x.id))];

  const refLines = refEntries.map((e) => {
    const role = ROOM_EN[e.set.room] || e.set.roomLabel || 'Room';
    let targetNote = `Apply this exact furniture set to the ${role.toLowerCase()} zone on the floor plan.`;
    if (e.set.room === 'ngu') {
      if (uniqueBedIds.length === 1) {
        targetNote = 'Apply this exact bedroom furniture set (bed frame, bedding, throw, nightstands, lamps, rug, plant) to EVERY bedroom shown on the floor plan.';
      } else {
        const idx = uniqueBedIds.indexOf(e.set.id);
        targetNote = idx === 0
          ? 'Apply this exact bedroom furniture set to the Master Bedroom (largest bedroom) on the floor plan.'
          : `Apply this exact bedroom furniture set to Bedroom ${idx + 1} on the floor plan.`;
      }
    }
    return `- Image ${e.refIndex} (${role} combo — ${summarizeSet(e.set)}): ${targetNote}`;
  }).join('\n');

  const hasBath = sets.some((x) => x.room === 'tam');

  return `Image 1 is the 2D floor plan of the home. It is the strict geometric ground truth.
The remaining images are the customer's selected furniture combo reference photos:
${refLines}

TASK: Convert the 2D floor plan (Image 1) into ONE photorealistic 3D top-down cutaway architectural floor plan visualization, furnished with the EXACT furniture sets shown in the combo reference images.

STRICT GEOMETRY FIDELITY (Image 1 wins for architecture):
- Keep the exact outer outline, wall positions, wall thickness, room shapes, relative sizes, and orientation of Image 1 (top stays top, left stays left; no rotating, mirroring, merging, or splitting rooms).
- Keep every door, door swing arc, sliding glass door, window, balcony/loggia, and kitchen counter exactly where drawn in Image 1. Never block doorways or walkways.
- Do not render any text, room labels, arrows, hatching, or dimension lines from Image 1; read them only to understand room functions and scale.
- Bathrooms / wet areas: keep toilets, washbasins, and glass shower enclosures in their exact positions from Image 1 (at most one toilet per bathroom).${hasBath ? ' Use the fixtures style from the attached bathroom combo reference.' : ' Render clean modern light-beige/neutral ceramic tiles and crisp white sanitary fixtures.'}

STRICT COMBO FURNITURE TRANSFER (Combo reference images win for furniture design):
- In each furnished room, replace the schematic 2D furniture outlines with the EXACT 3D furniture pieces from that room's assigned combo reference image — matching exact silhouettes, colors, wood tones, upholstery fabrics, legs, rugs, floor/table lamps, pillows, throws, and tabletop decor.
- Ignore studio backgrounds, backdrops, text, prices, or walls in the combo reference photos — transfer ONLY the furniture and key decor items into the real rooms of Image 1.
- Keep realistic placement, orientation, and proportions inside each room's real boundaries.
- Use warm natural light oak wood plank flooring continuously across living, dining, and bedrooms, and light neutral ceramic tile in the foyer, kitchen strip, bathrooms, and loggias. Use clean matte warm-white interior walls.

${PLAN_READING}

${SCALE}

CAMERA & PRESENTATION:
- Pure clean white background outside the apartment footprint.
- Near-orthographic top-down 3D cutaway view looking almost straight down (about 75–85°), roof and ceilings removed, walls cut evenly at ~1.2 m height so every room and every combo furniture piece is clearly visible without perspective distortion.
- Soft, realistic natural daylight coming from the real windows and loggias, gentle ambient occlusion and contact shadows.
- Single clean image only: no collage, no border, no watermark, no text, no labels.`;
}

// ---------- Bước giữa: Đọc ảnh 3D Top-view + Mặt bằng 2D → tách từng phòng cần render 3D ----------
const nNum = { type: 'number' };
const sArr = { type: 'array', items: { type: 'string' } };
export const COMBO_ROOMS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rooms'],
  properties: {
    rooms: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'roomTypes', 'box', 'shape', 'door', 'windows', 'furniture', 'stand', 'ahead', 'left', 'right'],
        properties: {
          name: { type: 'string' },
          roomTypes: { type: 'array', items: { type: 'string', enum: ['khach', 'ngu', 'an', 'tam'] } },
          box: {
            type: 'object',
            additionalProperties: false,
            required: ['x0', 'y0', 'x1', 'y1'],
            properties: { x0: nNum, y0: nNum, x1: nNum, y1: nNum },
          },
          shape: { type: 'string' },
          door: { type: 'string' },
          windows: { type: 'string' },
          furniture: sArr,
          stand: { type: 'string' },
          ahead: { type: 'string' },
          left: { type: 'string' },
          right: { type: 'string' },
        },
      },
    },
  },
};

export const COMBO_LAYOUT_SYSTEM = `You analyze a 3D top-down cutaway visualization of an apartment (Image 1) together with its 2D floor plan (Image 2), and list each main livable room to be rendered as a separate eye-level 3D interior photograph.

ROOM SELECTION RULES:
- Include every main furnished space that corresponds to the customer's combo:
  - If Living and Dining share ONE open continuous space (no separating wall), combine them into ONE single room entry named "Phòng khách & Phòng ăn" with roomTypes ["khach", "an"] and a bounding box covering both living and dining areas, so one wide interior view captures both naturally (just like real interior photography).
  - If Living and Dining are separate enclosed rooms, list them separately ("Phòng khách" with ["khach"], "Phòng ăn" with ["an"]).
  - List EACH bedroom separately (e.g. "Phòng ngủ Master", "Phòng ngủ 2", "Phòng ngủ 3") with roomTypes ["ngu"].
  - Include a bathroom ("Nhà tắm") ONLY if the prompt explicitly says a bathroom combo is included.
  - Never include empty corridors, foyers, loggias, service balconies, or storage rooms as separate entries.
- Maximum 5 rooms, ordered: Living/Dining first, then Master Bedroom, then remaining bedrooms, then bathroom (if requested).

SPATIAL ACCURACY RULES:
- Name walls in the overview as "top wall", "bottom wall", "left wall", "right wall" ONLY when locating the bounding box; inside stand/ahead/left/right, describe strictly from the photographer's own body!
- box: tight normalized bounding box in Image 1 (0–1 coordinates: (0,0) = top-left, (1,1) = bottom-right).
- Pick ONE natural, physically possible eye-level camera standpoint inside each room (usually standing near the doorway or open entry end, looking across the room's longest axis toward the window/loggia and main furniture).
- Derive ahead, left, and right from that exact standpoint and facing direction. Double-check left vs right carefully!
- List only furniture actually visible in that room in Image 1 (exact count, orientation, and relative position).

Write room "name" in natural Vietnamese. Write all spatial descriptions (shape, door, windows, furniture, stand, ahead, left, right) in concise, factual English. Return strict JSON matching the schema.`;

const norm01 = (n) => (typeof n === 'number' && Number.isFinite(n) ? (n >= 0 && n <= 1 ? n : n > 1 && n <= 1000 ? n / 1000 : null) : null);
function cleanBox(b) {
  const [x0, y0, x1, y1] = [b?.x0, b?.y0, b?.x1, b?.y1].map(norm01);
  if (x0 == null || y0 == null || x1 == null || y1 == null) return null;
  if (x1 - x0 < 0.04 || y1 - y0 < 0.04) return null;
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(1, x1), y1: Math.min(1, y1) };
}

function assignSetIdsForRoom(roomTypes, sets, bedCounter) {
  const types = Array.isArray(roomTypes) && roomTypes.length ? roomTypes : ['khach'];
  const picked = [];
  for (const t of types) {
    if (t === 'ngu') {
      const beds = sets.filter((x) => x.room === 'ngu');
      if (beds.length) {
        const chosen = beds[Math.min(bedCounter.n, beds.length - 1)];
        bedCounter.n += 1;
        picked.push(chosen.id);
      }
    } else {
      const hit = sets.find((x) => x.room === t);
      if (hit) picked.push(hit.id);
    }
  }
  return [...new Set(picked)];
}

export function cleanExtractedRooms(raw, sets) {
  const arr = Array.isArray(raw?.rooms) ? raw.rooms : [];
  const bedCounter = { n: 0 };
  const out = [];
  for (let i = 0; i < arr.length && out.length < MAX_ROOMS; i++) {
    const r = arr[i];
    const name = s(r?.name, 80);
    if (!name) continue;
    const roomTypes = (Array.isArray(r?.roomTypes) ? r.roomTypes : []).filter((t) => ['khach', 'ngu', 'an', 'tam'].includes(t));
    const setIds = assignSetIdsForRoom(roomTypes, sets, bedCounter);
    out.push({
      id: `room-${out.length + 1}`,
      name,
      roomTypes: roomTypes.length ? roomTypes : ['khach'],
      box: cleanBox(r?.box),
      shape: s(r?.shape, 180),
      door: s(r?.door, 180),
      windows: s(r?.windows, 180),
      furniture: (Array.isArray(r?.furniture) ? r.furniture : []).map((x) => s(x, 160)).filter(Boolean).slice(0, 12),
      stand: s(r?.stand, 220),
      ahead: s(r?.ahead, 280),
      left: s(r?.left, 280),
      right: s(r?.right, 280),
      setIds,
    });
  }
  if (out.length) return out;

  // Dự phòng nếu bước đọc ảnh timeout/lỗi: suy danh sách phòng mặc định từ chính combo khách chọn
  const fallback = [];
  const hasKhach = sets.find((x) => x.room === 'khach');
  const hasAn = sets.find((x) => x.room === 'an');
  if (hasKhach && hasAn) {
    fallback.push({ id: 'room-1', name: 'Phòng khách & Phòng ăn', roomTypes: ['khach', 'an'], setIds: [hasKhach.id, hasAn.id], box: null });
  } else if (hasKhach) {
    fallback.push({ id: 'room-1', name: 'Phòng khách', roomTypes: ['khach'], setIds: [hasKhach.id], box: null });
  } else if (hasAn) {
    fallback.push({ id: 'room-1', name: 'Phòng ăn', roomTypes: ['an'], setIds: [hasAn.id], box: null });
  }
  const beds = sets.filter((x) => x.room === 'ngu');
  beds.forEach((b, idx) => {
    fallback.push({
      id: `room-${fallback.length + 1}`,
      name: beds.length === 1 ? 'Phòng ngủ' : idx === 0 ? 'Phòng ngủ Master' : `Phòng ngủ ${idx + 1}`,
      roomTypes: ['ngu'],
      setIds: [b.id],
      box: null,
    });
  });
  const bath = sets.find((x) => x.room === 'tam');
  if (bath) fallback.push({ id: `room-${fallback.length + 1}`, name: 'Nhà tắm', roomTypes: ['tam'], setIds: [bath.id], box: null });
  return fallback.slice(0, MAX_ROOMS);
}

// ---------- Bước 1 API: generateTop ----------
export async function generateTop(body = {}, { ip = null } = {}) {
  if (!gemini.configured() || process.env.AI_PROVIDER === 'off') {
    return { status: 503, body: { error: 'config', message: 'Chưa cấu hình dịch vụ tạo ảnh AI trên máy chủ.' } };
  }
  const plan = body?.plan;
  if (!validImg(plan)) {
    return { status: 400, body: { error: 'bad_plan', message: 'Hãy tải ảnh mặt bằng 2D hợp lệ (JPG, PNG hoặc WebP).' } };
  }
  const sets = await resolveComboSets({ bundleId: body?.bundleId, setIds: body?.setIds, addonSetId: body?.addonSetId });
  if (!sets.length) {
    return { status: 400, body: { error: 'bad_combo', message: 'Hãy chọn ít nhất 1 bộ combo nội thất để ốp lên mặt bằng.' } };
  }

  const { refs } = await loadUniqueSetRefs(sets);
  if (!refs.length) {
    return { status: 422, body: { error: 'no_refs', message: 'Không đọc được ảnh mẫu của combo này.' } };
  }

  const prompt = buildTopComboPrompt(sets, refs);
  const imgRefs = [{ mime: plan.mime, data: plan.data }, ...refs.map((r) => r.img)];
  const aspectRatio = aspectOf(Number(plan.w) || 0, Number(plan.h) || 0);

  const t0 = Date.now();
  const topRes = await gemini.image(prompt, imgRefs, {
    aspectRatio,
    imageSize: gemini.IMAGE_SIZE,
    thinkingLevel: process.env.GEMINI_TOP_THINKING ?? 'MEDIUM',
    timeoutMs: 80_000,
  });
  if (topRes?.body?.usage) {
    await record({ route: 'combo-plan', step: 'top', provider: 'gemini', model: topRes.body.model || gemini.IMAGE_MODEL, usage: topRes.body.usage, ok: topRes.status === 200, ip });
  }
  if (topRes.status !== 200) {
    return { status: topRes.status, body: { error: topRes.body?.error || 'top_failed', message: topRes.body?.message || 'Chưa dựng được ảnh 3D tổng thể từ mặt bằng.' } };
  }

  // Phân tích ảnh 3D Top-view vừa tạo để xác định các phòng + tọa độ cắt + hướng chụp cho bước 2
  const hasBath = sets.some((x) => x.room === 'tam');
  const remMs = Math.max(12_000, 112_000 - (Date.now() - t0));
  let extracted = null;
  try {
    const layoutRes = await gemini.extract(
      COMBO_LAYOUT_SYSTEM,
      [
        { type: 'image', mime: topRes.body.mime, data: topRes.body.data },
        { type: 'image', mime: plan.mime, data: plan.data },
        { type: 'text', text: `Image 1 is the furnished 3D top-down overview. Image 2 is the 2D floor plan.\nCustomer combo includes room types: ${[...new Set(sets.map((x) => x.room))].join(', ')}.${hasBath ? ' Include the main bathroom as one room.' : ' Do NOT include bathrooms.'}\nList each main room to render as a separate eye-level 3D interior photograph.` },
      ],
      COMBO_ROOMS_SCHEMA,
      'combo_plan_rooms',
      { thinkingLevel: 'medium', timeoutMs: Math.min(32_000, remMs) },
    );
    if (layoutRes?.body?.usage) {
      await record({ route: 'combo-plan', step: 'layout', provider: 'gemini', model: layoutRes.body.model || gemini.LAYOUT_MODEL, usage: layoutRes.body.usage, ok: layoutRes.status === 200, ip });
    }
    if (layoutRes.status === 200) extracted = BOQ.parseJson(layoutRes.body.text);
  } catch (e) {
    console.error('[combo-plan] layout extract error:', e.message);
  }

  const rooms = cleanExtractedRooms(extracted, sets);
  return {
    status: 200,
    body: {
      top: { image: topRes.body.image, mime: topRes.body.mime },
      rooms,
      roomToken: signRoomToken(rooms.length),
      model: topRes.body.model,
    },
  };
}

// ---------- Cắt cận cảnh 1 phòng từ ảnh 3D Top-view ----------
async function cropRoomFromTop(top, box) {
  if (!top?.data || !box) return null;
  try {
    const { default: sharp } = await import('sharp');
    const src = Buffer.from(top.data, 'base64');
    const { width: W, height: H } = await sharp(src).metadata();
    if (!W || !H) return null;
    const pad = 0.1;
    const px = (box.x1 - box.x0) * pad, py = (box.y1 - box.y0) * pad;
    const left = Math.max(0, Math.floor((box.x0 - px) * W));
    const topY = Math.max(0, Math.floor((box.y0 - py) * H));
    const width = Math.min(W - left, Math.ceil((box.x1 - box.x0 + 2 * px) * W));
    const height = Math.min(H - topY, Math.ceil((box.y1 - box.y0 + 2 * py) * H));
    if (width < 24 || height < 24) return null;
    const buf = await sharp(src).extract({ left, top: topY, width, height }).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    return { mime: 'image/jpeg', data: buf.toString('base64') };
  } catch { return null; }
}

// ---------- Prompt Bước 2: 3D Top-view + Crop phòng + Ảnh bộ Combo → 1 ảnh 3D ngang mắt ----------
export function buildRoomComboPrompt(room, refEntries, { hasCrop = false } = {}) {
  const startIdx = hasCrop ? 3 : 2;
  const comboLines = refEntries.map((e, i) => `- Image ${startIdx + i} (${ROOM_EN[e.set.room] || e.set.roomLabel} combo — ${summarizeSet(e.set)})`).join('\n');

  const layoutLines = [
    room.shape && `- Room proportions: ${room.shape}`,
    room.door && `- Doorway: ${room.door}`,
    room.windows && `- Windows / balcony: ${room.windows}`,
    room.furniture?.length && `- Visible furniture in this room: ${room.furniture.join('; ')}`,
    room.stand && `- Camera standpoint: ${room.stand}`,
    room.ahead && `- Straight ahead of camera: ${room.ahead}`,
    room.left && `- To the camera's left: ${room.left}`,
    room.right && `- To the camera's right: ${room.right}`,
  ].filter(Boolean).join('\n');

  return `Image 1 is the complete 3D top-down overview of this apartment.
${hasCrop ? 'Image 2 is a closer top-down crop of ONLY the target room from Image 1.\n' : ''}${comboLines ? `The following images are the exact furniture combo product references for this room:\n${comboLines}\n` : ''}
TASK: Create ONE single photorealistic eye-level 3D interior photograph of "${room.name}" inside this exact apartment.

ARCHITECTURE & LAYOUT CONSISTENCY (Image 1${hasCrop ? ' & Image 2' : ''} = ground truth):
- Reproduce the exact room geometry, ceiling height (~2.8 m), wall layout, doorway/corridor openings, built-in wardrobe, and window/balcony positions shown for "${room.name}" in Image 1${hasCrop ? ' and Image 2' : ''}.
- Keep the exact same warm light oak wood plank flooring, matte warm-white painted walls, recessed ceiling downlights, and natural daylight direction as Image 1 so all room renders belong to one coherent home.
- Do not borrow furniture from other rooms, do not mirror left/right, and do not invent extra walls or extra large furniture pieces.
${layoutLines ? `\nCAMERA & SPATIAL COMPOSITION (follow strictly):\n${layoutLines}\n` : ''}
FURNITURE PRODUCT FIDELITY (Combo reference images = product identity):
- Render every furniture piece in this room using the EXACT design, silhouette, wood finish, upholstery fabric, colors, legs, rugs, floor/bedside lamps, bedding, cushions, and decor shown in the attached combo reference photo(s).
- Place each product in the exact position and orientation shown in Image 1${hasCrop ? ' & Image 2' : ''}, projected naturally into the eye-level room perspective.
- Ignore the blank studio walls, backdrops, or lighting setups of the combo product photos — integrate the furniture seamlessly into the real room architecture of Image 1.

${SCALE}

PHOTOGRAPHY & OUTPUT:
- Natural eye-level architectural interior photograph (camera ~1.5 m high, 24–28 mm lens, crisp straight vertical lines, no fisheye distortion, soft natural daylight through sheer white curtains / sliding glass balcony door, realistic contact shadows).
- Single full-frame photograph ONLY: no collage, no split panels, no borders, no text, no labels, no logos, no watermark.`;
}

// ---------- Bước 2 API: generateRoom ----------
export async function generateRoom(body = {}, { ip = null } = {}) {
  if (!gemini.configured() || process.env.AI_PROVIDER === 'off') {
    return { status: 503, body: { error: 'config', message: 'Chưa cấu hình dịch vụ tạo ảnh AI trên máy chủ.' } };
  }
  const top = body?.top;
  const room = body?.room;
  if (!validImg(top, 12 * 1024 * 1024) || !room || !s(room.name, 80)) {
    return { status: 400, body: { error: 'bad_input', message: 'Thiếu ảnh 3D tổng thể hoặc thông tin phòng.' } };
  }

  const setIds = Array.isArray(room.setIds) && room.setIds.length ? room.setIds : (Array.isArray(body?.setIds) ? body.setIds : []);
  const sets = setIds.length ? await resolveComboSets({ setIds }) : [];
  const { refs } = sets.length ? await loadUniqueSetRefs(sets) : { refs: [] };
  const crop = await cropRoomFromTop(top, cleanBox(room.box));

  const prompt = buildRoomComboPrompt(room, refs, { hasCrop: !!crop });
  const imgRefs = [
    { mime: top.mime, data: top.data },
    ...(crop ? [crop] : []),
    ...refs.map((r) => r.img),
  ];

  const res = await gemini.image(prompt, imgRefs, {
    aspectRatio: '4:3',
    imageSize: gemini.IMAGE_SIZE,
    thinkingLevel: process.env.GEMINI_ROOMS_THINKING ?? 'MEDIUM',
    timeoutMs: 85_000,
  });
  if (res?.body?.usage) {
    await record({ route: 'combo-plan', step: 'room', provider: 'gemini', model: res.body.model || gemini.IMAGE_MODEL, usage: res.body.usage, ok: res.status === 200, ip });
  }
  if (res.status !== 200) {
    return { status: res.status, body: { error: res.body?.error || 'room_failed', message: res.body?.message || `Chưa tạo được ảnh 3D cho ${room.name}.` } };
  }
  return {
    status: 200,
    body: {
      roomId: s(room.id, 40) || null,
      roomName: s(room.name, 80),
      image: res.body.image,
      model: res.body.model,
    },
  };
}
