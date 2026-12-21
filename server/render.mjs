// Bước "Tạo ảnh 3D": gom toàn bộ dữ liệu khách đã có (mặt bằng, phương án bố trí, phong cách, màu, vật liệu, nhu cầu, lời dặn)
// thành 2 câu lệnh tạo ảnh: (1) 1 ảnh toàn cảnh 3D nhìn từ trên (bỏ mái) và (2) 1 ảnh ghép 4 góc nhìn các phòng.
// Ảnh là phối cảnh minh họa để hình dung — không suy ra kích thước, khối lượng hay giá.
const s = (v, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const list = (v, n = 6, max = 60) => (Array.isArray(v) ? v.map((x) => s(x, max)).filter(Boolean).slice(0, n) : []);

export const DEFAULT_ROOMS = ['Phòng khách', 'Bếp + phòng ăn', 'Phòng ngủ master', 'Phòng ngủ con'];
// Tên phòng tiếng Việt → tiếng Anh để model hiểu chắc; phòng lạ giữ nguyên.
const EN = { 'Phòng khách': 'living room', 'Bếp + phòng ăn': 'kitchen and dining area', 'Phòng ngủ master': 'master bedroom', 'Phòng ngủ con': "children's bedroom", 'Góc làm việc': 'home work corner', 'Phòng ngủ': 'bedroom', 'WC': 'bathroom', 'Ban công': 'balcony' };
const KIND_EN = { living: 'living room', kitchen: 'kitchen', dining: 'dining area', bed: 'bedroom', work: 'study / work room' };
const en = (r, kind) => EN[r] ? `${EN[r]} (${r})` : KIND_EN[kind] ? `${KIND_EN[kind]} (${r})` : r;

// Khách không chọn phòng nữa: tự chọn 4 phòng từ bản đồ phòng AI đã đọc trên chính bản vẽ.
// Tiêu chí (để ảnh sát nhất): phòng CÓ THẬT trên bản vẽ, đủ rộng (≥ 6 m²), có đồ vẽ rõ, nhiều đồ đặc trưng dễ nhận ra
// (sofa, bàn ăn, giường) → model ít phải đoán. Bỏ khu không có đồ hoặc khó chụp ngang mắt: WC, ban công, sảnh/hành lang,
// cầu thang, gara, kho, giặt phơi, giếng trời. Ưu tiên: phòng khách → bếp/ăn → phòng ngủ lớn nhất → phòng ngủ/làm việc kế tiếp.
const SKIP = /\b(wc|toilet)\b|vệ sinh|tắm|ban công|lô ?gia|logia|sảnh|hành lang|cầu thang|thang máy|gara|garage|để xe|kho|giặt|phơi|giếng trời|thông tầng|sân|mái|kỹ thuật|hộp gen/i;
const BASE = { living: 100, kitchen: 90, dining: 80, bed: 70, work: 55, other: 30 };
export function pickRooms(b) {
  const rooms = Array.isArray(b?.planRooms) ? b.planRooms : [];
  const c = rooms.map((r) => {
    const name = s(r?.name, 60), kind = BASE[r?.kind] ? r.kind : null;
    if (!name || !kind || SKIP.test(name)) return null;
    const area = typeof r.area_m2 === 'number' ? r.area_m2 : null;
    if (area != null && area < 6) return null;
    const furn = Array.isArray(r.furniture) ? r.furniture.length : 0;
    let score = BASE[kind] + Math.min(area ?? 10, 30) / 3 + Math.min(furn, 5) * 2;
    if (kind === 'other' && /khách|sinh hoạt/i.test(name)) score = BASE.living - 5;
    if (kind === 'other' && !furn) score -= 20;
    return { name, kind, score };
  }).filter(Boolean).sort((a, x) => x.score - a.score);
  // Đa dạng: tối đa 2 phòng ngủ khi còn loại phòng khác; bếp và phòng ăn chỉ lấy 1 trừ khi thiếu phòng.
  const out = [], n = (k) => out.filter((x) => x.kind === k).length;
  for (const x of c) if (out.length < 4 && !(x.kind === 'bed' && n('bed') >= 2) && !(['kitchen', 'dining'].includes(x.kind) && n('kitchen') + n('dining') >= 1) && !(x.kind === 'living' && n('living') >= 1)) out.push(x);
  for (const x of c) if (out.length < 4 && !out.includes(x)) out.push(x);
  return out.map(({ name, kind }) => ({ name, kind }));
}
// Tên 4 ô của ảnh ghép: phòng đã chọn (từ bước đọc ảnh hoặc pickRooms); thiếu thì bù phòng mặc định.
export function roomsOf(b, chosen = pickRooms(b)) {
  const picked = [...new Set(chosen.map((x) => x.name).filter(Boolean))];
  for (const r of DEFAULT_ROOMS) if (picked.length < 4 && !picked.includes(r)) picked.push(r);
  return picked.slice(0, 4);
}

// Bắt buộc có ẢNH mặt bằng: không có thì không gọi AI (ảnh tự bịa bố cục không liên quan nhà khách, tốn tiền).
export const hasPlanImage = (b) => !!b?.plan && typeof b.plan.data === 'string' && b.plan.data.length > 100 && /^image\/(jpeg|png|webp)$/.test(b.plan.mime);
export function validInput(b) {
  return !!b && typeof b === 'object' && (!!s(b.style) || !!s(b.note)) && hasPlanImage(b);
}

// "Project brief": mọi thông tin khách đã chia sẻ, mỗi dòng một ý, bỏ dòng trống.
// includeLayout = false khi dựng 3D bám mặt bằng giữ nguyên (tránh xung đột giữa "chỉ vẽ đồ trên bản vẽ" và "thay đổi đề xuất").
export function brief(b, { includeLayout = true } = {}) {
  const household = [
    s(b.members, 10) && `${s(b.members, 10)} people`,
    s(b.adults, 10) && `${s(b.adults, 10)} adults`,
    s(b.children ?? b.kids, 10) && `${s(b.children ?? b.kids, 10)} children`,
    s(b.elderly, 10) && `${s(b.elderly, 10)} elderly`,
    s(b.pets, 40) && `pets: ${s(b.pets, 40)}`,
  ].filter(Boolean);
  const lines = [
    `Home type: Vietnamese ${s(b.homeType, 40) || 'apartment'}${s(b.location, 60) ? ` in ${s(b.location, 60)}` : ''}.`,
    s(b.area, 20) && `Approximate floor area: ${s(b.area, 20)} m² (for scale only, do not print it).`,
    (s(b.bedrooms, 4) || s(b.bathrooms, 4)) && `Rooms: ${[s(b.bedrooms, 4) && `${s(b.bedrooms, 4)} bedrooms`, s(b.bathrooms, 4) && `${s(b.bathrooms, 4)} bathrooms`].filter(Boolean).join(', ')}.`,
    household.length && `Household: ${household.join(', ')}.`,
    s(b.orientation, 40) && `Main orientation: ${s(b.orientation, 40)} — let daylight enter accordingly.`,
    s(b.purpose, 60) && `Purpose: ${s(b.purpose, 60)}.`,
    includeLayout && s(b.layout, 400) && `Chosen layout option: ${s(b.layout, 400)}.`,
    includeLayout && list(b.layoutChanges, 6, 120).length && `Layout changes to show: ${list(b.layoutChanges, 6, 120).join('; ')}.`,
    s(b.style) && `Interior style: ${s(b.styleEn, 300) || s(b.style)}${s(b.styleEn, 300) ? ` (owner's label: ${s(b.style)})` : ''}${s(b.styleDesc, 240) ? ` — ${s(b.styleDesc, 240)}` : ''}.`,
    s(b.style) && s(b.styleDetail, 300) && `Style details (${s(b.style)}): ${s(b.styleDetail, 300)}.`,
    list(b.colors).length && `Colour palette: ${list(b.colors).join(', ')}.`,
    list(b.materials).length && `Materials: ${list(b.materials).join(', ')}.`,
    list(b.needs, 10).length && `Household needs (guide style and finishes only — never add furniture that is not on the plan): ${list(b.needs, 10).join('; ')}.`,
    s(b.budget, 60) && `Budget level: ${s(b.budget, 60)} — choose finishes and furniture that feel realistic for it.`,
    s(b.note, 300) && `Owner's wishes (colours, materials, finishes; they do not add or move furniture drawn on the plan): ${s(b.note, 300)}.`,
  ];
  return lines.filter(Boolean).join('\n');
}

const visual = (b) => s(b.style)
  ? `${(s(b.styleEn, 300) || s(b.style)).split(' — ')[0]} residential interiors as described in the project brief, with believable daylight and clear architectural presentation`
  : 'refined, warm Vietnamese contemporary residential interiors; natural wood, warm neutral finishes. Believable daylight and clear architectural presentation';

// Khung ảnh theo đúng tỷ lệ bản vẽ: ép bản vẽ gần vuông vào khung 4:3 làm model kéo giãn/vẽ lại đường bao căn nhà.
const RATIOS = ['1:1', '4:5', '5:4', '3:4', '4:3', '2:3', '3:2', '9:16', '16:9'];
export function aspectOf(w, h) {
  if (!(w > 0 && h > 0)) return '4:3';
  const r = w / h;
  return RATIOS.reduce((best, x) => { const [a, b] = x.split(':').map(Number); return Math.abs(Math.log(a / b / r)) < Math.abs(Math.log(best[1])) ? [x, a / b / r] : best; }, ['4:3', 4 / 3 / r])[0];
}

// Bản đồ phòng do AI đọc từ chính bản vẽ (bước Mặt bằng): tên, diện tích, tâm phòng theo % ảnh → model đặt phòng đúng chỗ.
export function roomMap(b) {
  const rooms = Array.isArray(b?.planRooms) ? b.planRooms.slice(0, 16) : [];
  const pct = (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? `${Math.round(v * 100)}%` : null);
  const lines = rooms.map((r) => {
    const name = s(r?.name, 60); if (!name) return '';
    const at = pct(r.x) && pct(r.y) ? ` — centre at ${pct(r.x)} from the left, ${pct(r.y)} from the top of the plan` : '';
    const furn = list(r.furniture, 10, 120);
    return `- ${name}${s(r.kind, 20) ? ` (${s(r.kind, 20)})` : ''}${typeof r.area_m2 === 'number' ? `, about ${r.area_m2} m²` : ''}${at}${Array.isArray(r.furniture) ? `\n  furniture drawn: ${furn.length ? furn.join('; ') : 'none'}` : ''}`;
  }).filter(Boolean);
  return lines.length ? lines.join('\n') : '';
}

// Mốc kích thước thật để đồ vật không bị phóng to/thu nhỏ so với phòng.
export const SCALE = `Real-world scale anchors (use them, together with any dimension figures printed on the plan in millimetres, to size every object relative to its room):
- interior doors 0.8–0.9 m wide, 2.1 m high; ceiling about 2.8 m; walls about 0.1–0.2 m thick
- double bed 1.6–1.8 m × 2.0 m; single bed 1.0–1.2 m × 2.0 m; bedside table 0.45 m
- sofa seat depth about 0.9 m; dining chair about 0.45 m wide; kitchen counter 0.6 m deep, 0.85 m high
- wardrobe 0.6 m deep; desk 0.6 m deep; toilet about 0.7 m long
- walkways stay at least 0.7–0.8 m clear. Plants and decor stay small; they never block doors or dominate a room.`;

// Cách đọc nét vẽ + chú thích của bản vẽ nội thất VN: nét đứt không phải tường, vách mỏng giữ đúng chỗ, giường bục/phản ≠ giường chiếc.
export const PLAN_READING = `How to read the drawing (Vietnamese interior plan conventions):
- WALLS are only the solid, continuous thick lines (usually double lines, filled or hatched). Draw a wall only where such a line is drawn, with the same length and thickness; a gap in it is a door or an opening.
- DASHED or DOTTED lines are NEVER walls and never full-height objects. They mean: a zone boundary between two areas of one open space (e.g. kitchen vs living), a ceiling step or beam above, wall-hung upper cabinets above a counter, a rug, or a sliding/folding element's track. Areas separated only by dashed lines stay one continuous open floor with no wall, no curved wall, no partition and no furniture along that line. Upper cabinets shown dashed are drawn as wall cabinets mounted high on the existing wall, nothing on the floor.
- Thin partitions between two rooms stay exactly as drawn: same position, same straight line, same length, ending where the drawing ends. Do not turn a partition into a corridor, a double wall or a closet, and do not place furniture inside the wall thickness. A shelf or TV unit drawn on a partition is mounted on that partition on the side where it is drawn.
- Circled numbers are keys to the legend ("GHI CHÚ"). Read each number next to the legend and build exactly that item at that spot. Vietnamese terms: tủ giày = shoe cabinet; tủ rượu = wine cabinet; tủ bếp = kitchen cabinet; bàn ăn = dining table; sofa; bàn trà = coffee table; đôn = stool / pouf; kệ tivi = TV unit; đợt tivi = wall-mounted TV shelf; giường ngủ = bed; TAB / táp = bedside table; tủ áo = wardrobe; hệ tủ kệ = cabinet and shelving system; kệ sách = bookshelf; máng cây xanh = planter box.
- giường bục / giường phản / phản / bục ngủ = a built-in low wooden PLATFORM bed: a solid raised wooden deck about 15–40 cm high, usually filling the drawn area wall to wall or into a corner, with a mattress laid on top. No legs, no separate bed frame, not a single bed. Build it as one wide platform with the footprint drawn. bàn phản = a low wooden platform / daybed bench (often by the window) used for sitting — build it as a low wooden deck with cushions, not a bed and not a desk.
- A bed drawn as one rectangle with two pillows is ONE double bed; never split it into single beds. Draw a single bed only when the drawing shows a narrow bed with one pillow.`;

// Ảnh 1 — toàn cảnh 3D nhìn từ trên (dollhouse / axonometric), bám mặt bằng 2D.
export function topPrompt(b, { hasPlan = false } = {}) {
  const map = hasPlan ? roomMap(b) : '';
  return `${hasPlan ? 'Image 1 is the 2D floor plan of the home. It is the geometric ground truth.\n\n' : ''}Create one photorealistic architectural visualization for a homeowner concept, based on the brief${hasPlan ? ' and the 2D floor plan (Image 1)' : ''}.

${hasPlan ? `Treat this as converting the 2D plan into 3D, not designing a new home. Extrude the walls exactly where they are drawn:
- Keep the exact outer outline of the home, including every angled, chamfered, notched or protruding wall, balcony and lobby. Do not square it off into a rectangle.
- Keep every room in the same position, shape and relative size as on the plan, with the same orientation: the top edge of the plan is the far side of the view, left stays left. No rotating, mirroring, merging or splitting rooms.
- Keep every door, door swing, sliding partition, window and balcony opening where it is drawn. Every doorway opening, threshold, and door-swing arc MUST stay completely clear bare floor — never place a desk, table, chair, cabinet, bed, or any object across or blocking a doorway or walkway. A quarter-circle arc at a wall gap is a door swing, never furniture.
- Bathrooms / wet areas: keep toilets, showers, and washbasins exactly where drawn. Each bathroom has AT MOST ONE toilet — never draw two toilets in the same bathroom. Distinguish floor drains, glass shower enclosures, and washbasins from toilets.
- Furniture: model ONLY the furniture drawn on the plan — the same pieces, the same count, the same position, orientation and footprint as drawn. The plan is a complete inventory: anything not drawn does not exist.
- Never add furniture or built-ins that are not drawn: no extra shoe cabinets at the entrance, no wardrobes or cabinets in lobbies, corridors or on balconies, no washing-machine cabinets, beds, desks, sofas, tables, shelves or rugs that are not on the plan. An area with no furniture drawn stays empty (bare floor); do not furnish it.
- Keep each piece's exact footprint shape: an L-shaped wardrobe, kitchen counter or sofa stays L-shaped along both walls as drawn, a U-shape stays U, a corner piece stays in its corner. Never straighten an L into a single straight run.
- Keep the stairs as stairs, a garage or parking area as a garage, voids/light wells as open voids; never turn them into rooms or furniture.
- If the drawing shows several floors side by side, model each floor separately, side by side, in the same arrangement as on the drawing.
- Do not draw the plan's text, legend, hatching or dimension lines; read them only to identify items (legend) and understand scale (dimensions).
If the drawing conflicts with the written brief, the plan wins for geometry and furniture placement; use the brief only for style, colours and materials.

${PLAN_READING}
${map ? `\nRoom map and furniture inventory read from this plan (check every room against it):\n${map}\n` : ''}` : 'No plan is provided: compose a believable, efficient layout that matches the room count, floor area and layout option in the brief.\n'}
${SCALE}

Visual direction: ${visual(b)}. Produce a single clean image, no collage, no border, no watermark, no text, no readable labels or fabricated dimensions.

This is an illustrative concept, not a construction drawing or guarantee of buildable dimensions.

Project brief:
${brief(b, { includeLayout: !hasPlan })}

View: a clean 3D cutaway of the complete home seen from high above, roof and ceilings removed, walls cut at about 1.2 m so every room and all furniture are visible. Near-top-down orthographic view tilted only slightly (about 60–70° looking down), no fisheye, no perspective distortion, so the footprint reads exactly like the plan. The whole home fits inside the frame with a small even margin; the frame has the same proportions as the plan.`;
}

// Khóa độ khớp topview → 4 view (bản tinh gọn, bỏ trùng lặp để model tập trung vào mô tả từng phòng).
const LOCK = (crop) => `CONSISTENCY LOCK (highest priority):
- Image 1 (3D overview) is the single source of truth for geometry, walls, openings, furniture inventory, placement, orientation, materials, and lighting.${crop ? ' Each filled cell in Image 2 is only a closer crop of that same room in Image 1.' : ''}
- Match each panel strictly to its assigned room. Never borrow furniture or architecture from another room, and never add, remove, duplicate, move, rotate, resize, or reshape any item (keep L-shaped pieces L-shaped; no extra cabinets, shelves, or rugs).
- Shoot from the exact photographer standpoint and direction given for each panel. Do not mirror, swap left/right, or move objects to make a more symmetrical photo; keep natural occlusion as seen from that viewpoint.
- Improve only photographic realism (lighting, shadows, material texture, sharpness); if any aesthetic impulse conflicts with Image 1, Image 1 wins.`;

// Ảnh 2 — 1 ảnh ghép 4 góc nhìn nội thất các phòng, cùng ngôi nhà với ảnh 1.
// chosen: phòng đã chọn [{ name, kind }] (bước đọc ảnh hoặc pickRooms) — khách không chọn phòng.
// board: ô nào của bảng tham chiếu có ảnh cắt phòng (mảng 4 true/false) — có bảng thì ảnh gửi theo thứ tự: toàn cảnh, bảng, mặt bằng.
export function roomsPrompt(b, { hasPlan = false, hasTop = false, layouts = [], chosen = pickRooms(b), board = null } = {}) {
  const rooms = roomsOf(b, chosen), kind = (r) => chosen.find((x) => x.name === r)?.kind, map = hasPlan && !layouts.length ? roomMap(b) : '';
  const panel = (i, pos) => { const L = layouts.find((x) => x.room === rooms[i]); return `${i + 1}. ${pos} — ${en(rooms[i], kind(rooms[i]))}${board?.[i] ? ` (see the ${pos.toLowerCase()} cell of the reference board)` : ''}${L ? `\n${layoutText(L)}` : ''}`; };
  const hasBoard = hasTop && Array.isArray(board) && board.some(Boolean);
  const imgs = [hasTop && 'the 3D overview of this exact home', hasBoard && 'a reference board cut from that overview', hasPlan && 'its 2D floor plan'].filter(Boolean);
  const head = imgs.length ? imgs.map((x, i) => `Image ${i + 1} is ${x}.`).join(' ') + '\n\n' : '';
  return `${head}Create one photorealistic interior visualization board for a homeowner concept, based on the brief${imgs.length ? ' and the attached images' : ''}.

${hasTop ? `${LOCK(hasBoard)}\n` : 'All four views must show one coherent home: same materials, colour palette, joinery details and lighting mood across every room.\n'}${hasBoard ? `Image 2 (the reference board) is a 2 × 2 grid in the same panel order: each filled cell is the top-down crop of that panel's room from Image 1. Follow the text below for camera standpoint and left/right framing, and the crop for each piece's exact look. The white gutters and top-down angle are guides only — never draw them.\n` : ''}${hasPlan ? `Check each room against the 2D plan: its real shape, its real size, where its door and window are. A small room must look small; do not widen rooms or add floor area to fit more furniture.` : 'Keep every room believable for the floor area in the brief.'}
${map ? `\nRoom map read from the plan:\n${map}\n` : ''}
The image must contain exactly four panels, no more and no fewer: a 2 × 2 grid of four equal landscape panels separated by thin, even white gutters. One room per panel, in this order:
${panel(0, 'Top-left')}
${panel(1, 'Top-right')}
${panel(2, 'Bottom-left')}
${panel(3, 'Bottom-right')}

Each panel: a realistic eye-level interior photograph taken by a person standing inside that room (camera about 1.5 m high, 24–28 mm lens, straight verticals, no wide-angle stretching)${layouts.length ? ', from the exact camera standpoint given above, preserving every listed item in its real position and orientation' : ', from the doorway or a corner, so the room\'s main furniture and its window wall are both visible'}.

${SCALE}

Visual direction: ${visual(b)}. Natural daylight through the real window positions, soft realistic shadows, lived-in but tidy, no people.

No text, no room names, no captions, no numbers, no labels, no logos, no watermark, no fabricated dimensions, no outer border.

This is an illustrative concept, not a construction drawing or guarantee of buildable dimensions.

Project brief:
${brief(b, { includeLayout: !hasTop && !hasPlan })}`;
}

// Bước giữa: AI đọc ẢNH TOÀN CẢNH vừa tạo, mô tả từng phòng (đồ gì, kê sát tường nào, song song hay đối diện, cửa/cửa sổ ở đâu)
// và chọn chỗ đứng chụp. Model vẽ ảnh 4 phòng nhận mô tả bằng chữ này → không tự bày lại phòng cho "đẹp".
const sArr = { type: 'array', items: { type: 'string' } };
const nNum = { type: 'number' };
const box = { type: 'object', additionalProperties: false, required: ['x0', 'y0', 'x1', 'y1'], properties: { x0: nNum, y0: nNum, x1: nNum, y1: nNum } };
export const LAYOUT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['rooms'],
  properties: { rooms: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['room', 'found', 'box', 'shape', 'door', 'windows', 'furniture', 'stand', 'ahead', 'left', 'right'],
    properties: { room: { type: 'string' }, found: { type: 'boolean' }, box, shape: { type: 'string' }, door: { type: 'string' }, windows: { type: 'string' }, furniture: sArr, stand: { type: 'string' }, ahead: { type: 'string' }, left: { type: 'string' }, right: { type: 'string' } } } } },
};
export const LAYOUT_SYSTEM = `You read a 3D cutaway overview image of one home (optionally with its 2D plan) and describe rooms precisely so another artist can paint eye-level photos that match the overview exactly.
Name walls by their side IN THE OVERVIEW IMAGE: "top wall", "bottom wall", "left wall", "right wall" (top = far side of the image).
If the drawing shows several floors side by side, find each room on its own floor.

TOPVIEW SPATIAL ACCURACY — use the 3D overview as the primary visual source for the actual room layout:
- Identify the exact physical room and trace its actual visible boundary. Keep the box tight around that room only; do not include a neighbouring room just because the spaces are open or connected.
- Read furniture only from the assigned room. Preserve the actual item count, footprint shape, approximate size, position, orientation and facing direction shown in the overview. Do not infer or add items from a typical room layout.
- Describe where each item is relative to the other items and fixed room features (walls, doors, windows and openings). Distinguish items inside the room from items visible through an opening in an adjacent room.
- Choose a camera standpoint that is physically possible inside the assigned room and that explains the actual arrangement shown in the overview. Do not choose a viewpoint that requires moving furniture, changing walls or looking through an impossible opening.
- When describing ahead/left/right, derive all three directions from the same stated stand position and camera direction. Check that the relationships are mutually consistent; do not mix the overview-image left/right with the photographer's left/right.
- Describe foreground, middle distance and background only when supported by the selected standpoint. Do not move or reorder objects to make them visible.
- If the overview does not provide enough evidence to identify a room, item, opening or camera direction, mark it uncertain or set found = false. Never fill gaps by inventing a layout.

If no room list is given, first choose the 4 rooms that will make the most faithful eye-level photos: rooms that clearly exist, are at least about 6 m², and contain distinctive drawn furniture (sofa, dining table, beds, desk). Prefer, in order: living room, kitchen/dining, the largest bedroom, then the next bedroom or a study. Never choose a bathroom, balcony, lobby, corridor, staircase, garage, storage, laundry or light well. Name each chosen room in Vietnamese as on the plan (add the floor, e.g. "Phòng ngủ 1 – Tầng 2").
For each requested or chosen room (match it to the room in the image that best fits its name; found = false if no such room exists):
- room: the requested room name copied exactly (or the Vietnamese name you chose).
- box: the room's bounding box in the OVERVIEW image, normalised 0–1 ((0,0) = top-left corner of the image, (1,1) = bottom-right): x0,y0 = top-left corner of the room's walls, x1,y1 = bottom-right corner. Tight around that room only.
- shape: approximate proportions, e.g. "narrow rectangle, long side top-bottom, about 2.9 × 3.2 m" (estimate from door width ≈ 0.85 m and bed sizes).
- door: which wall and where along it (e.g. "left wall, near the top corner").
- windows: which wall(s) and where; "none" if none.
- furniture: one line per piece actually visible in that room of the overview: what it is, count, size, shape and how pieces relate to each other, WITHOUT naming walls (positions go in ahead/left/right), e.g. "1 low wooden platform bed about 1.8 × 2.0 m with mattress on top", "L-shaped wardrobe, full height", "bedside table at the headboard end of the bed". Use the legend names when the plan has them (giường bục / platform bed is never a single bed). Never invent pieces that are not visible.
Then pick ONE eye-level standpoint for a person photographing that room, so the main furniture and the window are in view (usually the doorway or a corner, looking across the room's longest side). Imagine actually standing there and turning to face the chosen direction. From that point on, describe ONLY from that person's own body — "in front of you", "on your left", "on your right" — never with top/bottom/left/right of the overview image. Work out left and right carefully: when you face a wall, the wall on your left hand is the "left" one in your description, whatever side it is in the image.
- stand: where the person stands and what is behind them, in room terms, e.g. "just inside the door, back to the door, near the corner by the wardrobe".
- ahead: the wall straight in front of the person and everything against it or between the person and it, nearest first, e.g. "the window wall with a low wooden platform bed filling the width under the window; a bookshelf at its right end".
- left: the wall on the person's left hand and everything along it, from near to far, e.g. "a full-height wardrobe running the whole wall".
- right: the wall on the person's right hand and everything along it, from near to far; "bare wall" if nothing.
In ahead/left/right also name any window or door on that wall and where along it. Every piece in "furniture" must appear in exactly one of ahead/left/right (or in stand if it is behind the person and out of the photo).
Before returning JSON, cross-check that: (1) the box belongs to the named room; (2) every listed furniture item is visible in that room; (3) furniture count, footprint and orientation agree with the overview; (4) ahead/left/right all follow the same stand and camera direction; and (5) doors, windows and openings are on the correct sides. Keep the existing JSON schema and field names unchanged.
Write in English, short and factual. Answer with JSON matching the schema.`;
export function layoutParts(b, top, plan, chosen = pickRooms(b)) {
  const parts = [{ type: 'image', name: 'overview.png', mime: top.mime, data: top.data }];
  if (plan) parts.push({ type: 'image', name: 'plan.jpg', mime: plan.mime, data: plan.data });
  parts.push({ type: 'text', text: `${plan ? 'Image 1 is the 3D overview (describe from this). Image 2 is the 2D plan (use only to confirm room identity, doors and windows).' : 'The image is the 3D overview.'}\n${chosen.length ? `Describe these rooms (copy each name exactly into "room"): ${chosen.map((x) => x.name).join('; ')}.` : 'No room list is given: choose the 4 best rooms as instructed, then describe them.'}` });
  return parts;
}
const u = (n) => (typeof n === 'number' && Number.isFinite(n) ? (n >= 0 && n <= 1 ? n : n > 1 && n <= 1000 ? n / 1000 : null) : null);
const boxOf = (b) => {
  const raw = Array.isArray(b) && b.length === 4 ? [b[1], b[0], b[3], b[2]] : [b?.x0, b?.y0, b?.x1, b?.y1];
  const [x0, y0, x1, y1] = raw.map(u);
  return x0 != null && y0 != null && x1 != null && y1 != null && x1 - x0 > 0.02 && y1 - y0 > 0.02 ? { x0, y0, x1, y1 } : null;
};
// Ghép mô tả của AI về đúng tên phòng khách đã chọn.
export function cleanLayouts(b, data, chosen = pickRooms(b)) {
  const list = Array.isArray(data?.rooms) ? data.rooms : [];
  // Không có danh sách phòng (bản vẽ chưa được đọc) → nhận đúng 4 phòng AI tự chọn trên ảnh.
  const rooms = chosen.length ? chosen.map((x) => x.name) : list.filter((x) => x?.found !== false).map((x) => s(x?.room, 60)).filter(Boolean).slice(0, 4);
  return rooms.map((r, i) => {
    // Ghép theo tên; chỉ ghép theo thứ tự khi AI trả đủ đúng số phòng.
    const L = list.find((x) => typeof x?.room === 'string' && x.room.includes(r)) || (list.length === rooms.length ? list[i] : null);
    if (!L || L.found === false) return null;
    return { room: r, box: boxOf(L.box), shape: s(L.shape, 160), door: s(L.door, 120), windows: s(L.windows, 120), furniture: (Array.isArray(L.furniture) ? L.furniture : []).map((x) => s(x, 160)).filter(Boolean).slice(0, 10), stand: s(L.stand, 200), ahead: s(L.ahead, 300), left: s(L.left, 300), right: s(L.right, 300) };
  }).filter(Boolean);
}
// Vị trí đồ chỉ tả theo góc người đứng chụp (trước mặt / trái / phải); tên tường theo ảnh toàn cảnh chỉ dùng khi thiếu phần đó.
export function layoutText(L) {
  const person = !!(L.ahead || L.left || L.right);
  return [
    L.shape && `   Room size: ${L.shape.replace(/,?\s*long side[^,]*/i, '')}.`,
    !person && L.door && `   Door: ${L.door}.`,
    !person && L.windows && `   Windows: ${L.windows}.`,
    L.furniture.length && `   Items in this room — exactly these, same count and size${person ? '; where each one stands is given by the lines below' : ''}:\n${L.furniture.map((f) => `   - ${f}`).join('\n')}`,
    L.stand && `   The photographer stands: ${L.stand}.`,
    L.ahead && `   Straight ahead (centre of the photo): ${L.ahead}.`,
    L.left && `   On the photographer's left (left side of the photo): ${L.left}.`,
    L.right && `   On the photographer's right (right side of the photo): ${L.right}.`,
  ].filter(Boolean).join('\n');
}

// Giữ tên cũ cho chỗ gọi cũ (OpenAI chỉ nhận chữ): 1 câu lệnh toàn cảnh.
export const prompt = (b) => topPrompt(b);
