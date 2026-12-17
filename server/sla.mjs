// SLA phản hồi khách: đối tác phải phản hồi trong 4 GIỜ LÀM VIỆC kể từ lúc được giao yêu cầu.
// Giờ làm việc (giờ Việt Nam, UTC+7, không đổi giờ theo mùa):
//   Thứ 2 – Thứ 6: 08:00–17:30 · Thứ 7: 08:00–12:00 · Chủ nhật và ngày lễ: nghỉ.
// Ngày lễ khai báo qua biến môi trường SLA_HOLIDAYS="2027-01-01,2027-02-16,…" (YYYY-MM-DD, giờ Việt Nam).
// Trễ hạn → mất slot (người nhận chuyển 'expired', slot mở lại cho bên khác) và giảm điểm uy tín (pros.sla_misses + 1).

export const SLA_HOURS = 4;
const TZ = 7 * 3600e3;                                  // Việt Nam UTC+7
const DAYS = { 1: [8, 17.5], 2: [8, 17.5], 3: [8, 17.5], 4: [8, 17.5], 5: [8, 17.5], 6: [8, 12] }; // 0 = Chủ nhật: nghỉ

// Ngày nghỉ lễ đã công bố (giờ VN). Tết Đinh Mùi 2027: Thông báo 11483/TB-BNV của Bộ Nội vụ — nghỉ 4/2 → 10/2/2027;
// Quốc khánh 2027: 2/9 và 3/9. 30/4 (thứ Sáu) + 1/5 (thứ Bảy) → nghỉ bù thứ Hai 3/5. Giỗ Tổ 10/3 âm lịch = thứ Sáu 16/4/2027.
// Cập nhật mỗi năm khi có lịch chính thức; ngày phát sinh (nghỉ bù, lễ mới) thêm qua SLA_HOLIDAYS.
export const VN_HOLIDAYS = [
  '2027-01-01',
  '2027-02-04', '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10',
  '2027-04-16', '2027-04-30', '2027-05-01', '2027-05-03',
  '2027-09-02', '2027-09-03',
];
const holidays = () => new Set([...VN_HOLIDAYS, ...String(process.env.SLA_HOLIDAYS || '').split(',').map((s) => s.trim()).filter(Boolean)]);

// Khung làm việc [bắt đầu, kết thúc] (mốc UTC) của ngày địa phương chứa thời điểm t; null nếu ngày nghỉ.
function windowOf(localDayStart, hol) {
  const d = new Date(localDayStart);
  const ymd = d.toISOString().slice(0, 10), wd = d.getUTCDay();
  if (!DAYS[wd] || hol.has(ymd)) return null;
  const [a, b] = DAYS[wd];
  return [localDayStart + a * 3600e3 - TZ, localDayStart + b * 3600e3 - TZ];
}

// Cộng `hours` giờ làm việc vào thời điểm `from` (Date|number) → Date hạn chót.
export function addBusinessHours(from, hours = SLA_HOURS) {
  const hol = holidays();
  let t = +new Date(from), left = hours * 3600e3;
  let day = Math.floor((t + TZ) / 864e5) * 864e5;      // 00:00 giờ địa phương (biểu diễn như UTC)
  for (let guard = 0; guard < 400; guard++, day += 864e5) {
    const w = windowOf(day, hol);
    if (!w) continue;
    const start = Math.max(t, w[0]);
    if (start >= w[1]) continue;
    if (start + left <= w[1]) return new Date(start + left);
    left -= w[1] - start;
  }
  throw new Error('SLA: không tìm được giờ làm việc trong 400 ngày tới');
}

// Số giờ làm việc giữa hai mốc (để báo "còn bao lâu" / "trễ bao lâu").
export function businessHoursBetween(a, b) {
  const hol = holidays();
  let s = +new Date(a), e = +new Date(b), sign = 1;
  if (e < s) { [s, e] = [e, s]; sign = -1; }
  let ms = 0;
  for (let day = Math.floor((s + TZ) / 864e5) * 864e5; day - TZ < e; day += 864e5) {
    const w = windowOf(day, hol);
    if (w) ms += Math.max(0, Math.min(e, w[1]) - Math.max(s, w[0]));
  }
  return sign * ms / 3600e3;
}
