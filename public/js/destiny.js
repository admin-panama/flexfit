// "Bản đồ tổ ấm" theo ngày sinh gia chủ — thuần dữ liệu, không đụng DOM/store, kiểm thử được.
// Tham khảo các trang xem tuổi/tử vi/thần số học phổ biến ở VN, chỉ giữ phần dùng được cho nội thất:
//   • Âm lịch: thuật toán Hồ Ngọc Đức (múi giờ +7) → năm âm thật (sinh trước Tết tính năm trước), can chi, nạp âm.
//   • Cung phi Bát trạch (theo năm âm + giới tính) → 4 hướng tốt / 4 hướng xấu → hướng cửa, bàn làm việc, đầu giường, bàn thờ, bếp.
//   • Tuổi làm nhà năm nay / năm sau: Kim Lâu, Hoang Ốc, Tam Tai (tuổi mụ).
//   • Thần số học (Pythagoras): số chủ đạo → "tính cách tổ ấm".
// Tất cả là quan niệm dân gian, chỉ để tham khảo — giao diện nói rõ điều đó.

// ---------- Âm lịch (Hồ Ngọc Đức, https://www.informatik.uni-leipzig.de/~duc/amlich/) ----------
const INT = Math.floor, PI = Math.PI, TZ = 7;
function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12), y = yy + 4800 - a, m = mm + 12 * a - 3;
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
  if (jd < 2299161) jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  return jd;
}
function newMoon(k) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr)) - 0.0074 * Math.sin(dr * (M - Mpr));
  C1 = C1 + 0.0004 * Math.sin(dr * (2 * F + M)) - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}
const newMoonDay = (k) => INT(newMoon(k) + 0.5 + TZ / 24);
function sunLong(jdn) {
  const T = (jdn - 2451545.5 - TZ / 24) / 36525, T2 = T * T, dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr; L -= PI * 2 * INT(L / (PI * 2));
  return INT(L / PI * 6);
}
function month11(yy) {
  const off = jdFromDate(31, 12, yy) - 2415021, k = INT(off / 29.530588853);
  let nm = newMoonDay(k);
  if (sunLong(nm) >= 9) nm = newMoonDay(k - 1);
  return nm;
}
function leapOffset(a11) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last, i = 1, arc = sunLong(newMoonDay(k + i));
  do { last = arc; i++; arc = sunLong(newMoonDay(k + i)); } while (arc !== last && i < 14);
  return i - 1;
}
export function solarToLunar(dd, mm, yy) {
  const dayNumber = jdFromDate(dd, mm, yy), k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = newMoonDay(k);
  let a11 = month11(yy), b11 = a11, lunarYear;
  if (a11 >= monthStart) { lunarYear = yy; a11 = month11(yy - 1); } else { lunarYear = yy + 1; b11 = month11(yy + 1); }
  const day = dayNumber - monthStart + 1, diff = INT((monthStart - a11) / 29);
  let leap = false, month = diff + 11;
  if (b11 - a11 > 365) { const ld = leapOffset(a11); if (diff >= ld) { month = diff + 10; if (diff === ld) leap = true; } }
  if (month > 12) month -= 12;
  if (month >= 11 && diff < 4) lunarYear -= 1;
  return { day, month, year: lunarYear, leap, jd: dayNumber };
}

// ---------- Can chi, nạp âm ----------
const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
const CON = ['Chuột', 'Trâu', 'Hổ', 'Mèo', 'Rồng', 'Rắn', 'Ngựa', 'Dê', 'Khỉ', 'Gà', 'Chó', 'Lợn'];
export const canChiYear = (y) => `${CAN[(y + 6) % 10]} ${CHI[(y + 8) % 12]}`;
const chiIdx = (y) => (y + 8) % 12;
// 30 cặp nạp âm theo chu kỳ 60 năm, bắt đầu Giáp Tý (1984).
const NAP = ['Hải Trung Kim', 'Lư Trung Hỏa', 'Đại Lâm Mộc', 'Lộ Bàng Thổ', 'Kiếm Phong Kim', 'Sơn Đầu Hỏa', 'Giản Hạ Thủy', 'Thành Đầu Thổ', 'Bạch Lạp Kim', 'Dương Liễu Mộc',
  'Tuyền Trung Thủy', 'Ốc Thượng Thổ', 'Tích Lịch Hỏa', 'Tùng Bách Mộc', 'Trường Lưu Thủy', 'Sa Trung Kim', 'Sơn Hạ Hỏa', 'Bình Địa Mộc', 'Bích Thượng Thổ', 'Kim Bạch Kim',
  'Phú Đăng Hỏa', 'Thiên Hà Thủy', 'Đại Trạch Thổ', 'Thoa Xuyến Kim', 'Tang Đố Mộc', 'Đại Khê Thủy', 'Sa Trung Thổ', 'Thiên Thượng Hỏa', 'Thạch Lựu Mộc', 'Đại Hải Thủy'];
const NAP_MEAN = { 'Hải Trung Kim': 'vàng trong biển', 'Lư Trung Hỏa': 'lửa trong lò', 'Đại Lâm Mộc': 'gỗ rừng lớn', 'Lộ Bàng Thổ': 'đất ven đường', 'Kiếm Phong Kim': 'vàng mũi kiếm', 'Sơn Đầu Hỏa': 'lửa đỉnh núi',
  'Giản Hạ Thủy': 'nước khe suối', 'Thành Đầu Thổ': 'đất tường thành', 'Bạch Lạp Kim': 'vàng chân đèn', 'Dương Liễu Mộc': 'gỗ cây dương liễu', 'Tuyền Trung Thủy': 'nước giữa dòng suối', 'Ốc Thượng Thổ': 'đất mái nhà',
  'Tích Lịch Hỏa': 'lửa sấm sét', 'Tùng Bách Mộc': 'gỗ tùng bách', 'Trường Lưu Thủy': 'dòng nước dài', 'Sa Trung Kim': 'vàng trong cát', 'Sơn Hạ Hỏa': 'lửa chân núi', 'Bình Địa Mộc': 'cây đồng bằng',
  'Bích Thượng Thổ': 'đất trên vách', 'Kim Bạch Kim': 'vàng pha bạch kim', 'Phú Đăng Hỏa': 'lửa ngọn đèn', 'Thiên Hà Thủy': 'nước trên trời', 'Đại Trạch Thổ': 'đất đầm lớn', 'Thoa Xuyến Kim': 'vàng trang sức',
  'Tang Đố Mộc': 'gỗ cây dâu', 'Đại Khê Thủy': 'nước khe lớn', 'Sa Trung Thổ': 'đất pha cát', 'Thiên Thượng Hỏa': 'lửa trên trời', 'Thạch Lựu Mộc': 'gỗ cây lựu', 'Đại Hải Thủy': 'nước biển lớn' };
export function napAm(y) {
  const name = NAP[INT((((y - 1984) % 60) + 60) % 60 / 2)];
  return { name, mean: NAP_MEAN[name], element: name.split(' ').at(-1) };
}

// ---------- Ngũ hành → vật liệu, hình khối, con số (Hà Đồ) ----------
export const ELEMENT_HOME = {
  Kim: { materials: ['Kim loại mờ', 'Đá trắng', 'Gốm men trắng'], shape: 'Tròn, vòm', numbers: [4, 9], decor: 'Đèn thả kim loại, gương tròn' },
  Mộc: { materials: ['Gỗ tự nhiên', 'Mây tre', 'Vải lanh'], shape: 'Chữ nhật đứng', numbers: [3, 8], decor: 'Cây xanh lá lớn, kệ gỗ cao' },
  Thủy: { materials: ['Kính', 'Gương', 'Gốm men lam'], shape: 'Uốn lượn', numbers: [1, 6], decor: 'Tranh biển, bể cá nhỏ' },
  Hỏa: { materials: ['Da', 'Len dệt', 'Gạch nung'], shape: 'Tam giác, nhọn', numbers: [2, 7], decor: 'Đèn ánh vàng, nến thơm' },
  Thổ: { materials: ['Gốm đất', 'Đá tự nhiên', 'Gạch đất nung'], shape: 'Vuông, thấp', numbers: [5, 0], decor: 'Bình gốm, thảm tông đất' },
};

// ---------- Cung phi Bát trạch ----------
const DIRS = { N: 'Bắc', NE: 'Đông Bắc', E: 'Đông', SE: 'Đông Nam', S: 'Nam', SW: 'Tây Nam', W: 'Tây', NW: 'Tây Bắc' };
export const DIR_ORDER = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const GOOD = ['Sinh Khí', 'Thiên Y', 'Diên Niên', 'Phục Vị'], BAD = ['Họa Hại', 'Ngũ Quỷ', 'Lục Sát', 'Tuyệt Mệnh'];
// Thứ tự: Sinh Khí, Thiên Y, Diên Niên, Phục Vị | Họa Hại, Ngũ Quỷ, Lục Sát, Tuyệt Mệnh.
const KUA = {
  1: ['Khảm', 'Thủy', ['SE', 'E', 'S', 'N', 'W', 'NE', 'NW', 'SW']],
  2: ['Khôn', 'Thổ', ['NE', 'W', 'NW', 'SW', 'E', 'SE', 'S', 'N']],
  3: ['Chấn', 'Mộc', ['S', 'N', 'SE', 'E', 'SW', 'NW', 'NE', 'W']],
  4: ['Tốn', 'Mộc', ['N', 'S', 'E', 'SE', 'NW', 'SW', 'W', 'NE']],
  6: ['Càn', 'Kim', ['W', 'NE', 'SW', 'NW', 'SE', 'E', 'N', 'S']],
  7: ['Đoài', 'Kim', ['NW', 'SW', 'NE', 'W', 'N', 'S', 'SE', 'E']],
  8: ['Cấn', 'Thổ', ['SW', 'NW', 'W', 'NE', 'S', 'N', 'E', 'SE']],
  9: ['Ly', 'Hỏa', ['E', 'SE', 'N', 'S', 'NE', 'W', 'SW', 'NW']],
};
const digitSum = (n) => { while (n > 9) n = String(n).split('').reduce((s, d) => s + Number(d), 0); return n; };
export function kuaOf(lunarYear, gender) {
  const r = digitSum(lunarYear % 100);
  let k;
  if (gender === 'female') k = digitSum(lunarYear < 2000 ? 5 + r : 6 + r);
  else { k = (lunarYear < 2000 ? 10 : 9) - r; if (k <= 0) k += 9; }
  if (k === 5) k = gender === 'female' ? 8 : 2;
  const [cung, el, d] = KUA[k];
  const dirs = Object.fromEntries(d.map((x, i) => [x, { star: i < 4 ? GOOD[i] : BAD[i - 4], good: i < 4 }]));
  const at = (i) => DIRS[d[i]];
  return {
    kua: k, cung, element: el, group: [1, 3, 4, 9].includes(k) ? 'Đông tứ mệnh' : 'Tây tứ mệnh', dirs, label: DIRS,
    good: d.slice(0, 4).map((x) => DIRS[x]), bad: d.slice(4).map((x) => DIRS[x]),
    // Gợi ý đặt đồ theo hướng (hướng = hướng nhìn ra / hướng đầu tựa).
    place: [
      { what: 'Cửa chính', dir: at(0), why: 'Sinh Khí' },
      { what: 'Bàn làm việc', dir: at(0), why: 'Sinh Khí' },
      { what: 'Đầu giường', dir: at(1), why: 'Thiên Y' },
      { what: 'Bàn thờ', dir: at(2), why: 'Diên Niên' },
      { what: 'Bếp nhìn về', dir: at(1), why: 'Thiên Y' },
      { what: 'Đặt WC, kho', dir: at(7), why: 'Tuyệt Mệnh' },
    ],
  };
}

// ---------- Tuổi làm nhà / sửa nhà ----------
const HOANG = ['Nhất Cát', 'Nhì Nghi', 'Tam Địa Sát', 'Tứ Tấn Tài', 'Ngũ Thọ Tử', 'Lục Hoang Ốc'];
const TAM_TAI = [[[8, 0, 4], [2, 3, 4]], [[2, 6, 10], [8, 9, 10]], [[11, 3, 7], [5, 6, 7]], [[5, 9, 1], [11, 0, 1]]];
export function buildYear(birthLunarYear, year) {
  const age = year - birthLunarYear + 1; // tuổi mụ
  const kl = age % 9, kimLau = [1, 3, 6, 8].includes(kl) ? { 1: 'Kim Lâu Thân', 3: 'Kim Lâu Thê', 6: 'Kim Lâu Tử', 8: 'Kim Lâu Súc' }[kl] : null;
  const hi = (INT(age / 10) - 1 + (age % 10)) % 6, hoang = HOANG[(hi + 6) % 6], hoangBad = [2, 4, 5].includes((hi + 6) % 6);
  const g = TAM_TAI.find(([born]) => born.includes(chiIdx(birthLunarYear)));
  const tamTai = g[1].includes(chiIdx(year));
  const bad = [kimLau, hoangBad ? hoang : null, tamTai ? 'Tam Tai' : null].filter(Boolean);
  return { year, canChi: canChiYear(year), age, kimLau, hoang, hoangBad, tamTai, bad, ok: !bad.length };
}

// ---------- Thần số học ----------
const LIFE = {
  1: ['Người dẫn dắt', 'Một món đồ “tuyên ngôn” làm tâm điểm phòng khách.'],
  2: ['Người kết nối', 'Ghế đôi, bàn ăn tròn — không gian cho hai người.'],
  3: ['Người sáng tạo', 'Một bức tường màu hoặc tranh lớn để thể hiện cá tính.'],
  4: ['Người ngăn nắp', 'Tủ kịch trần, mọi thứ có chỗ cất riêng.'],
  5: ['Người tự do', 'Đồ rời, dễ xoay đổi bố cục theo mùa.'],
  6: ['Người chăm lo gia đình', 'Bếp mở, bàn ăn rộng — trái tim ngôi nhà.'],
  7: ['Người chiêm nghiệm', 'Một góc đọc yên tĩnh, ánh sáng dịu.'],
  8: ['Người thành đạt', 'Vật liệu bền, cao cấp — đầu tư một lần.'],
  9: ['Người bao dung', 'Phòng khách mở, đón bạn bè và người thân.'],
  11: ['Người truyền cảm hứng', 'Nhiều ánh sáng tự nhiên, rèm mỏng.'],
  22: ['Người kiến tạo', 'Bố cục rõ ràng, nội thất làm riêng theo ý.'],
  33: ['Người chữa lành', 'Cây xanh, chất liệu tự nhiên, màu dịu.'],
};
export function lifePath(d, m, y) {
  let n = String(d) + String(m) + String(y);
  n = n.split('').reduce((s, x) => s + Number(x), 0);
  while (n > 9 && ![11, 22, 33].includes(n)) n = String(n).split('').reduce((s, x) => s + Number(x), 0);
  const [title, tip] = LIFE[n] || LIFE[digitSum(n)];
  return { n, title, tip };
}

// ---------- Tổng hợp ----------
export function parseDob(v) {
  if (!v) return null;
  const [d, m, y] = [v.d, v.m, v.y].map(Number);
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1920 && y <= 2015)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCDate() !== d) return null;
  return { d, m, y };
}
// now: ngày tham chiếu để tính "năm nay" theo âm lịch.
export function destiny(dob, gender, now = new Date()) {
  const b = parseDob(dob);
  if (!b) return null;
  const lunar = solarToLunar(b.d, b.m, b.y);
  const ly = lunar.year, nap = napAm(ly), ci = chiIdx(ly);
  const thisYear = solarToLunar(now.getDate(), now.getMonth() + 1, now.getFullYear()).year;
  return {
    dob: b, gender: gender === 'female' ? 'female' : gender === 'male' ? 'male' : null,
    lunar, canChi: canChiYear(ly), animal: CON[ci], chi: CHI[ci], nap, element: nap.element, home: ELEMENT_HOME[nap.element],
    beforeTet: ly !== b.y,
    kua: gender === 'male' || gender === 'female' ? kuaOf(ly, gender) : null,
    years: [buildYear(ly, thisYear), buildYear(ly, thisYear + 1)],
    life: lifePath(b.d, b.m, b.y),
  };
}
export const dobText = (b) => `${String(b.d).padStart(2, '0')}/${String(b.m).padStart(2, '0')}/${b.y}`;
// Một dòng cho brief gửi KTS.
export function destinyNote(x) {
  if (!x) return '';
  const k = x.kua ? ` · cung ${x.kua.cung} (${x.kua.group}), hướng tốt: ${x.kua.good.join(', ')}` : '';
  const y = x.years[0];
  return `Gia chủ sinh ${dobText(x.dob)} (âm ${x.lunar.day}/${x.lunar.month} ${x.canChi}) · mệnh ${x.nap.name}${k} · năm ${y.year}: ${y.ok ? 'tuổi đẹp làm nhà' : 'phạm ' + y.bad.join(', ')}.`;
}
