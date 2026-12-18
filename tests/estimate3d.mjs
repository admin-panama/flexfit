import assert from 'node:assert/strict';
import { RATE_REF, RATE_MARKET, LEVELS, FLOWS } from '../public/js/data.js';
import { RATE_FACTOR, round } from '../public/js/engines.js';
import { ESTIMATE3D_CATALOG, catalogByKey, computeEstimate3D } from '../public/js/estimate3d-rates.js';
import { validInput, clean, MAX_FILES } from '../server/estimate3d.mjs';

// 1. Module placement in FLOWS (group: 'post' — Đã có thiết kế)
const flow = FLOWS.find((f) => f.id === 'estimate3d');
assert.ok(flow, 'estimate3d flow must be registered in FLOWS');
assert.equal(flow.group, 'post', 'estimate3d must be in group "post" (Đã có thiết kế)');

// 2. Unit rates stay synchronized with budget RATE_REF / RATE_MARKET * RATE_FACTOR
for (const key of ['f-kitchen', 'f-wardrobe', 'f-entry', 'f-wallpanel', 'f-beds', 'f-vanity']) {
  const cat = catalogByKey(key);
  assert.ok(cat, `Missing catalog entry for ${key}`);
  for (const lv of Object.keys(LEVELS)) {
    assert.equal(cat.rates[lv], round(RATE_REF[key][lv] * RATE_FACTOR, 4), `${key} ${lv} rate must match budget`);
  }
}
const sofa = catalogByKey('f-sofa');
assert.equal(sofa.rates.save, round(RATE_MARKET['f-sofa'].p25 * RATE_FACTOR, 4));
assert.equal(sofa.rates.balance, round(RATE_MARKET['f-sofa'].median * RATE_FACTOR, 4));
assert.equal(sofa.rates.premium, round(round(RATE_MARKET['f-sofa'].median * LEVELS.premium.k, 2) * RATE_FACTOR, 4));

// 3. computeEstimate3D totals, tier ordering, toggling, qty
const sample = [
  { id: '1', room: 'Bếp & ăn', rateKey: 'f-kitchen', name: 'Tủ bếp chữ L', qty: 4, on: true },
  { id: '2', room: 'Phòng khách', rateKey: 'f-sofa', name: 'Sofa góc + bàn trà', qty: 1, on: true },
  { id: '3', room: 'Phòng ngủ chính', rateKey: 'f-wardrobe', name: 'Tủ áo kịch trần', qty: 5.5, on: false },
];
const res = computeEstimate3D(sample, 'balance');
assert.equal(res.activeCount, 2);
assert.equal(res.rooms.length, 3);
assert.ok(res.levels.save.mid < res.levels.balance.mid, 'Lite total should be less than Standard');
assert.ok(res.levels.balance.mid < res.levels.premium.mid, 'Standard total should be less than Premium');
const expectedStd = round(round(4 * catalogByKey('f-kitchen').rates.balance, 1) + round(1 * sofa.rates.balance, 1), 1);
assert.equal(res.total, expectedStd);

// 4. Server input validation & output cleaning
assert.equal(validInput({ files: [] }), false);
assert.equal(validInput({ files: [{ name: 'a.jpg', mime: 'image/jpeg', data: 'AAAA' }] }), true);
assert.equal(validInput({ files: [{ name: 'b.pdf', mime: 'application/pdf', data: 'JVBERi0x' }] }), true);
assert.equal(validInput({ files: [{ name: 'c.txt', mime: 'text/plain', data: 'AAAA' }] }), false);
assert.equal(validInput({ files: Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ name: `${i}.jpg`, mime: 'image/jpeg', data: 'AAAA' })) }), false);

const cleaned = clean({
  summary: 'Đọc 2 ảnh 3D phòng khách và bếp.',
  detectedStyle: 'Hiện đại',
  estimatedArea: 72,
  warnings: ['Kích thước ước lượng từ ảnh 3D.'],
  items: [
    { room: 'Bếp', rateKey: 'f-kitchen', name: 'Tủ bếp chữ I', spec: 'MDF vân gỗ', qty: 3.5, qtyBasis: 'Ước lượng', confidence: 0.85 },
    { room: 'Bếp', rateKey: 'invalid-key', name: 'Bỏ qua', spec: '', qty: 1, qtyBasis: '', confidence: 0.9 },
    { room: 'Phòng khách', rateKey: 'f-sofa', name: 'Sofa văng', spec: 'Vải nỉ xám', qty: -2, qtyBasis: 'Đếm', confidence: 1.5 },
  ],
});
assert.equal(cleaned.items.length, 2, 'Invalid rateKey should be filtered out');
assert.equal(cleaned.items[0].qty, 3.5);
assert.equal(cleaned.items[1].qty, sofa.defaultQty, 'Negative qty should fall back to catalog defaultQty');
assert.equal(cleaned.items[1].confidence, 1);

console.log(`Estimate3D tests passed (${ESTIMATE3D_CATALOG.length} catalog rate keys verified).`);
