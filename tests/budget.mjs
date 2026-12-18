import assert from 'node:assert/strict';
import { budgetCompute } from '../public/js/engines.js';
import { LEVELS } from '../public/js/data.js';

const F = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v, source: 'user', confirmed: true }]));
let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log(`PASS ${name}`);
}

test('Ngân sách căn hộ: 3 dòng Lite/Standard/Premium, không cộng dự phòng, giảm 20% đơn giá, không nhắc VAT', () => {
  assert.deepEqual([LEVELS.save.label, LEVELS.balance.label, LEVELS.premium.label], ['Lite', 'Standard', 'Premium']);
  const b = { scopes: ['furniture', 'finishing'], level: 'balance', contingency: 10 };
  const r = budgetCompute(F({ homeType: 'Căn hộ', areaApartment: 75, bedrooms: 2, handover: 'Hoàn thiện cơ bản' }), b);
  assert.ok(r.levels.save.mid < r.levels.balance.mid && r.levels.balance.mid < r.levels.premium.mid);
  assert.equal(r.totals.cont.mid, 0, 'bỏ dự phòng 10%');
  assert.equal(r.totals.total.mid, r.totals.sub.mid, 'tổng bằng tổng thành phần (không cộng dự phòng)');
  const ac = r.items.find((i) => i.id === 'n-ac');
  assert.ok(!ac.nodata && ac.qty === 3 && /Giả định 3 máy/.test(ac.assume), 'chưa nhập số máy thì giả định mỗi phòng ngủ + phòng khách');
  const k = r.items.find((i) => i.id === 'f-kitchen');
  const kt = r.items.find((i) => i.id === 'f-kitchen-top');
  assert.equal(k.rateK, 11.6, 'tủ bếp Standard giảm 20%: 14,5 × 0,8 = 11,6 tr/md');
  assert.equal(kt.on, false, 'tủ bếp trên sát trần tách riêng và mặc định tắt');
  assert.equal(kt.rateK, 2.88, 'tủ bếp trên sát trần Standard giảm 20%: 3,6 × 0,8 = 2,88 tr/md');
  const w = r.items.find((i) => i.id === 'f-wardrobe');
  assert.equal(w.qty, 9.4, 'tủ áo 5,8 + 3,6 m²');
  assert.equal(w.rateK, 3.76, 'đơn giá tủ áo Standard giảm 20%: 4,7 × 0,8 = 3,76 tr/m²');
  assert.equal(r.items.find((i) => i.id === 'f-entry').rateK, 19.36);
  assert.equal(r.items.find((i) => i.id === 'f-beds').rateK, 8.72);
  assert.equal(r.items.find((i) => i.id === 'f-fridge').rateK, 4.64);
  assert.equal(r.items.find((i) => i.id === 'f-laundry').rateK, 6.72);
  assert.equal(r.items.find((i) => i.id === 'f-vanity').rateK, 5.28);
  // Kiểm tra dòng Lite & Premium (giảm 20%)
  const rLite = budgetCompute(F({ homeType: 'Căn hộ', areaApartment: 75, bedrooms: 2, handover: 'Hoàn thiện cơ bản' }), { scopes: ['furniture'], level: 'save' });
  const rPrem = budgetCompute(F({ homeType: 'Căn hộ', areaApartment: 75, bedrooms: 2, handover: 'Hoàn thiện cơ bản' }), { scopes: ['furniture'], level: 'premium' });
  assert.equal(rLite.items.find((i) => i.id === 'f-kitchen').rateK, 8);
  assert.equal(rPrem.items.find((i) => i.id === 'f-kitchen').rateK, 16.16);
  assert.equal(rPrem.items.find((i) => i.id === 'f-kitchen-top').rateK, 3.76);
  assert.equal(rPrem.items.find((i) => i.id === 'f-wardrobe').rateK, 5.36);
  assert.equal(rPrem.items.find((i) => i.id === 'f-entry').rateK, 27.28);
  assert.equal(rPrem.items.find((i) => i.id === 'f-beds').rateK, 11.44);
  assert.equal(rPrem.items.find((i) => i.id === 'f-sofa').rateK, 16.896, 'đồ rời ngoài PDF dùng hệ số Premium gốc 1,6× rồi giảm 20%');
  assert.ok(!r.items.some((i) => /\bvat\b/i.test(i.assume || '')), 'không hiển thị VAT trong giả định hạng mục');
  assert.ok(!/\bvat\b/i.test(r.source.note || ''), 'không hiển thị VAT trong ghi chú nguồn giá');
  assert.ok(r.excluded.some((x) => /ngoại tỉnh/.test(x)), 'chưa gồm vận chuyển, lắp đặt ngoại tỉnh');
});

test('Ngân sách nhà tầng: tính theo diện tích cần làm, cầu thang tách ốp bậc + lan can, toàn bộ đơn giá giảm 20%', () => {
  const b = { scopes: ['furniture', 'finishing', 'renovation'], level: 'balance' };
  const r = budgetCompute(F({ homeType: 'Nhà tầng', floors: 4, areaApartment: 240, areaWork: 180, bedrooms: 4, handover: 'Mới xây xong phần thô' }), b);
  const it = (id) => r.items.find((i) => i.id === id);
  assert.equal(r.area.value, 180, 'diện tích tính giá = diện tích cần làm');
  assert.equal(it('n-floor').qty, 108, 'lát sàn 60%');
  assert.equal(it('n-paint').qty, 522, 'tường 2,9 × sàn');
  assert.equal(it('n-wc').qty, 4, 'mỗi tầng một WC');
  assert.equal(it('n-curtain').qty, 8, 'rèm = phòng ngủ + số tầng');
  assert.ok(it('n-stairs').on && it('n-stairs').qty === 27 && it('n-stairs').rateK === 1.76, 'ốp bậc 3 vế × 9 m²');
  assert.ok(it('n-railing').on && it('n-railing').qty === 19.5 && it('n-railing').rateK === 1.2, 'lan can 3 vế × 6,5 m');
  assert.ok(it('n-plumbing').on && it('n-plumbing').qty === 180 && it('n-plumbing').rateK === 0.6912, 'nhà thô đi lại điện nước (giảm 20%)');
  const cp = it('n-ceiling-paint');
  assert.ok(cp.on && cp.qty === it('n-ceiling').qty && cp.rateK === 0.1015, 'sơn bả trần theo dòng trần (giảm 20%)');
  assert.ok(r.excluded.some((x) => /Giàn giáo/.test(x)));
  assert.ok(it('n-exterior').on && it('n-exterior').qty === 140 && it('n-exterior').rateK === 0.1469);
  assert.equal(it('n-floor').on, true, 'phần thô thì tính sàn');
  assert.ok(!it('r-roof').on && it('r-roof').qty === 60, 'sân thượng = một sàn, nhà mới thì tắt');
  assert.ok(r.excluded.some((x) => /Sân vườn/.test(x)));
  // Nhà phố cũ: vẫn đi nhánh nhà tầng, tự tính chống thấm dù chưa chọn Cải tạo
  const o = budgetCompute(F({ homeType: 'Nhà phố', floors: 3, areaApartment: 150, handover: 'Nhà cũ, cần sửa nhiều' }), { scopes: ['finishing'], level: 'balance' });
  const roof = o.items.find((i) => i.id === 'r-roof');
  assert.ok(roof.inScope && roof.on && roof.rateK === 0.32 && o.items.find((i) => i.id === 'r-waterproof').inScope);
  assert.equal(o.items.find((i) => i.id === 'n-exterior').rateK, 0.0907, 'nhà cũ chỉ sơn lại (giảm 20%)');
  assert.ok(o.items.find((i) => i.id === 'n-plumbing').on, 'nhà cũ đi lại điện nước');
  assert.equal(o.items.find((i) => i.id === 'n-floor').on, false, 'nhà cũ không mặc định thay sàn');
  // Căn hộ không có hạng mục nhà tầng
  const c = budgetCompute(F({ homeType: 'Căn hộ', areaApartment: 70 }), b);
  assert.ok(!c.items.some((i) => ['n-stairs', 'n-railing', 'n-exterior', 'r-roof'].includes(i.id)));
  assert.ok(!c.items.find((i) => i.id === 'n-plumbing').on, 'căn hộ mặc định không đi lại điện nước');
  assert.ok(!c.items.find((i) => i.id === 'n-ceiling-paint').on, 'chưa làm trần thì không sơn trần');
  assert.ok(['f-kitchen-top', 'f-laundry', 'f-bookshelf', 'f-display', 'f-altar'].every((id) => c.items.find((i) => i.id === id).on === false), '5 mục nội thất tùy chọn mặc định tắt');
  assert.ok(['f-wallpanel', 'f-vanity', 'f-kitchen-acc', 'f-builtin-desk'].every((id) => c.items.find((i) => i.id === id).on === true), 'các mục nội thất còn lại mặc định bật');
  // Chưa nhập gì: nhà tầng giả định 4 tầng × 60 m²
  const e = budgetCompute(F({ homeType: 'Nhà tầng' }), b);
  assert.ok(e.area.assumed && e.area.value === 240 && e.assumptions.some((a) => /4 tầng/.test(a)));
});

test('Ngân sách: tắt hạng mục làm giảm tổng; bật tủ bếp trên sát trần hoặc tăng điều hòa làm tăng tổng', () => {
  const facts = F({ areaApartment: 80, handover: 'Bàn giao thô' });
  const a = budgetCompute(facts, { scopes: ['furniture', 'finishing'] }).totals.total.mid;
  const b = budgetCompute(facts, { scopes: ['furniture', 'finishing'], toggles: { 'n-curtain': false } }).totals.total.mid;
  const c = budgetCompute(facts, { scopes: ['furniture', 'finishing'], acCount: 5 }).totals.total.mid;
  const d = budgetCompute(facts, { scopes: ['furniture', 'finishing'], toggles: { 'f-kitchen-top': true } }).totals.total.mid;
  assert.ok(b < a && c > a && d > a);
});

console.log(`Budget tests: ${pass} passed.`);
