// Kiểm tra tính năng Ốp combo lên mặt bằng 2D → 3D Top-view + 3D từng phòng (không gọi AI thật).
import assert from 'node:assert/strict';
import {
  resolveComboSets,
  buildTopComboPrompt,
  buildRoomComboPrompt,
  cleanExtractedRooms,
  signRoomToken,
  verifyRoomToken,
  generateTop,
  generateRoom,
} from '../server/combo-plan.mjs';

// 1. Token ký/xác thực cho bước 2
const tok = signRoomToken(4);
assert.equal(verifyRoomToken(tok), true, 'token hợp lệ phải qua verify');
assert.equal(verifyRoomToken(tok + 'x'), false, 'token bị sửa phải bị từ chối');
assert.equal(verifyRoomToken(''), false, 'token rỗng phải bị từ chối');

// 2. Nạp bộ combo từ collections.json (không cần DB)
const sets = await resolveComboSets({
  setIds: ['moho-1052215375', 'moho-1075272195', 'moho-1075272058', 'moho-1076941323'],
});
assert.equal(sets.length, 4, 'phải nạp đủ 4 bộ combo (Khách + 2 Ngủ + Ăn)');
assert.deepEqual(sets.map((x) => x.room), ['khach', 'ngu', 'ngu', 'an']);

// 3. Prompt bước 1 (Top-view) phải gắn đúng các ảnh tham chiếu và giữ nguyên mặt bằng
const fakeRefs = sets.map((set, i) => ({ set, img: { mime: 'image/jpeg', data: 'AA==' }, refIndex: i + 2 }));
const topPrompt = buildTopComboPrompt(sets, fakeRefs);
assert.match(topPrompt, /Image 1 is the 2D floor plan/);
assert.match(topPrompt, /Image 2 \(Living Room combo/);
assert.match(topPrompt, /Master Bedroom/);
assert.match(topPrompt, /Bedroom 2/);
assert.match(topPrompt, /Dining Area combo/);

// 4. Chuẩn hóa danh sách phòng AI đọc từ Top-view + ánh xạ setIds từng phòng
const extracted = cleanExtractedRooms({
  rooms: [
    {
      name: 'Phòng khách & Phòng ăn',
      roomTypes: ['khach', 'an'],
      box: { x0: 0.1, y0: 0.2, x1: 0.48, y1: 0.72 },
      shape: 'open rectangular living-dining',
      door: 'bottom left',
      windows: 'top loggia sliding glass door',
      furniture: ['grey 3-seat sofa', 'walnut dining table with 4 chairs'],
      stand: 'near foyer looking toward loggia',
      ahead: 'loggia sliding glass door',
      left: 'grey sofa and floor lamp',
      right: 'walnut dining set and TV unit',
    },
    {
      name: 'Phòng ngủ Master',
      roomTypes: ['ngu'],
      box: { x0: 0.5, y0: 0.15, x1: 0.85, y1: 0.45 },
      shape: 'medium bedroom',
      door: 'bottom wall',
      windows: 'top wall wide window',
      furniture: ['walnut double bed', 'nightstands'],
      stand: 'at doorway looking toward window',
      ahead: 'wide window with sheer curtains',
      left: 'wardrobe',
      right: 'walnut bed',
    },
    {
      name: 'Phòng ngủ 2',
      roomTypes: ['ngu'],
      box: { x0: 0.52, y0: 0.62, x1: 0.85, y1: 0.9 },
      shape: 'compact bedroom',
      door: 'left wall',
      windows: 'right wall window',
      furniture: ['walnut double bed'],
      stand: 'near doorway',
      ahead: 'walnut bed against bottom wall',
      left: 'wardrobe',
      right: 'window',
    },
  ],
}, sets);
assert.equal(extracted.length, 3);
assert.deepEqual(extracted[0].setIds, ['moho-1052215375', 'moho-1076941323'], 'Khách + Ăn ghép cả 2 bộ');
assert.deepEqual(extracted[1].setIds, ['moho-1075272195'], 'Phòng ngủ Master lấy bộ ngủ 1');
assert.deepEqual(extracted[2].setIds, ['moho-1075272058'], 'Phòng ngủ 2 lấy bộ ngủ 2');

// 5. Fallback khi AI extract không trả về phòng
const fallbackRooms = cleanExtractedRooms(null, sets);
assert.equal(fallbackRooms.length, 3, 'fallback phải suy ra 3 phòng (Khách+Ăn, Ngủ Master, Ngủ 2)');
assert.equal(fallbackRooms[0].name, 'Phòng khách & Phòng ăn');

// 6. Prompt bước 2 (từng phòng riêng)
const roomPrompt = buildRoomComboPrompt(extracted[0], [fakeRefs[0], fakeRefs[3]], { hasCrop: true });
assert.match(roomPrompt, /Image 1 is the complete 3D top-down overview/);
assert.match(roomPrompt, /Image 2 is a closer top-down crop/);
assert.match(roomPrompt, /Image 3 \(Living Room combo/);
assert.match(roomPrompt, /Image 4 \(Dining Area combo/);
assert.match(roomPrompt, /Single full-frame photograph ONLY/);

// 7. Validation khi AI_PROVIDER=off (hoặc thiếu input)
const prevOff = process.env.AI_PROVIDER;
process.env.AI_PROVIDER = 'off';
const r1 = await generateTop({});
assert.equal(r1.status, 503);
const r2 = await generateRoom({});
assert.equal(r2.status, 503);
if (prevOff === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = prevOff;

console.log('combo-plan.mjs: ALL TESTS PASSED');
