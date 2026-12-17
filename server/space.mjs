// AI Bác sĩ không gian: đọc mặt bằng thật của khách + nhu cầu thật → điểm cần chú ý và 3 phương án bố trí riêng cho căn này.
// Tọa độ đánh dấu chuẩn hóa 0–1 theo chính ảnh gửi lên, để trình duyệt chấm số lên đúng ảnh mặt bằng khách đang xem.
const str = { type: 'string' };
const num = { type: ['number', 'null'] };
const int = { type: ['integer', 'null'] };
const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const arr = (items) => ({ type: 'array', items });

export const TOPICS = ['Luồng di chuyển', 'Lưu trữ', 'Riêng tư', 'Ánh sáng & thông gió', 'Phân khu', 'Vị trí nội thất', 'An toàn'];
const KINDS = ['bed', 'bath', 'kitchen', 'living', 'dining', 'balcony', 'work', 'storage', 'hall', 'other'];
export const FOCUS = ['open', 'storage', 'work', 'privacy', 'family', 'other'];

export const SCHEMA = obj({
  summary: str,
  plan_read: obj({
    readable: { type: 'boolean' }, total_area_m2: num, bedrooms: int, bathrooms: int,
    rooms: arr(obj({ name: str, kind: { type: 'string', enum: KINDS }, area_m2: num, x: num, y: num, furniture: arr(str) })),
    entrance: obj({ x: num, y: num }),
  }),
  issues: arr(obj({
    title: str, topic: { type: 'string', enum: TOPICS }, pri: { type: 'integer', enum: [1, 2, 3, 4] }, room: str, detail: str, evidence: str,
    confidence: { type: 'string', enum: ['Cao', 'Trung bình', 'Thấp'] }, x: num, y: num,
  })),
  options: arr(obj({
    id: { type: 'string', enum: ['A', 'B', 'C'] }, name: str, focus: { type: 'string', enum: FOCUS }, idea: str,
    changes: arr(obj({ room: str, change: str, x: num, y: num })),
    pros: arr(str), cons: arr(str), fit_reason: str, recommended: { type: 'boolean' },
  })),
  questions: arr(obj({ q: str, why: str })),
  warnings: arr(str),
});

export const SYSTEM = `Bạn là chuyên gia bố trí công năng nội thất ("Bác sĩ không gian") của JEGA Living. Khách gửi MẶT BẰNG THẬT của căn nhà và NHU CẦU THẬT của gia đình. Nhiệm vụ: đọc kỹ bản vẽ, đối chiếu với nhu cầu, chỉ ra vấn đề cụ thể của chính căn này và đề xuất 3 phương án bố trí khác nhau. Không trả lời chung chung kiểu sách giáo khoa.

Đọc mặt bằng (plan_read):
- Đọc bản vẽ ĐỘC LẬP trước, KHÔNG lấy số phòng/WC khách khai làm đúng: đếm giường, cửa phòng có vách bao quanh, bồn cầu trên bản vẽ. bedrooms, bathrooms, rooms phải theo đúng bản vẽ, kể cả khi khác thông tin khách khai. Giường đặt trong khu mở chung (studio) không tính là phòng ngủ riêng.
- Liệt kê từng phòng/khu thấy trên bản vẽ: tên như ghi trên bản vẽ (dịch sang tiếng Việt nếu là tiếng Anh, vd BEDROOM → Phòng ngủ), loại, diện tích nếu bản vẽ ghi (không ghi thì null), và tâm phòng (x, y).
- Bản vẽ có nhiều tầng (vd tầng 1 và tầng 2 đặt cạnh nhau): ghi tầng vào tên phòng (vd "Phòng ngủ 1 – Tầng 2"). Cầu thang, gara, sảnh, giếng trời cũng liệt kê là một khu.
- furniture: liệt kê đồ nội thất VẼ TRÊN BẢN VẼ trong phòng đó, mỗi món một dòng ngắn, ghi đúng hình dáng và chỗ đặt (vd "tủ áo chữ L ở góc trên-trái", "giường đôi, đầu giường sát tường phải", "bàn ăn 4 ghế giữa phòng", "tủ thấp cạnh bàn ăn"). Hình dáng chữ L/U phải ghi rõ. Không vẽ đồ thì để mảng rỗng; không thêm món không có trên bản vẽ.
  · Bản vẽ có số trong vòng tròn + bảng GHI CHÚ: tra từng số và dùng ĐÚNG tên trong ghi chú (vd "giường bục", "bàn phản", "đợt tivi", "đôn"), không đổi thành tên khác. Giường bục / giường phản / phản = bục gỗ thấp liền khối đặt nệm lên, ghi rõ "giường bục (bục gỗ thấp, không phải giường chiếc)" kèm chỗ đặt. Giường vẽ 1 hình chữ nhật có 2 gối là 1 giường đôi.
  · Nét đứt KHÔNG phải tường: là ranh giới khu trong cùng một không gian mở, tủ bếp trên treo tường, trần/dầm, thảm. Hai khu chỉ ngăn bằng nét đứt là cùng một phòng mở. Tường chỉ là nét liền đậm (nét đôi tô đặc/gạch chéo).
- Tọa độ x, y chuẩn hóa 0–1 theo ẢNH được gửi: (0,0) góc trên trái, (1,1) góc dưới phải. Nếu tệp là PDF hoặc không xác định được vị trí thì để null.
- entrance: vị trí cửa chính căn hộ (null nếu không thấy).
- readable = false nếu ảnh không phải mặt bằng hoặc quá mờ; khi đó vẫn tư vấn dựa trên thông tin khách khai.
- Nếu số phòng ngủ/WC/diện tích đọc được khác thông tin khách khai, issues và phương án phải dựa trên bản vẽ, không dựa trên số khách khai sai.

Điểm cần chú ý (issues), 3–5 điểm, xếp theo mức ưu tiên (pri 1 = quan trọng nhất):
- title: tối đa 8 chữ. detail: 1 câu, tối đa 25 chữ, nói vấn đề và cách khắc phục.
- Mỗi điểm phải gắn với một vị trí CỤ THỂ trên bản vẽ (room = tên phòng như trong plan_read) và với nhu cầu của khách khi có liên quan (vd có trẻ nhỏ, người lớn tuổi, làm việc tại nhà, thiếu lưu trữ).
- evidence: tối đa 12 chữ, điều thấy trên bản vẽ (vd "cửa chính mở thẳng vào phòng khách").
- x, y: vị trí chấm điểm trên ảnh, đặt ngay chỗ vấn đề (không phải góc ảnh).
- confidence: "Cao" khi thấy rõ trên bản vẽ, "Thấp" khi phải giả định.

Phương án (options) đúng 3 phương án A, B, C, mỗi phương án là một chiến lược khác nhau phù hợp với căn này (vd ưu tiên sinh hoạt chung, ưu tiên lưu trữ, có góc làm việc, ưu tiên riêng tư, thân thiện trẻ nhỏ/người già). Chọn 3 chiến lược sát nhu cầu khách nhất.
- name: 2–5 chữ. idea: 1 câu, tối đa 20 chữ.
- changes: 3–4 thay đổi cụ thể theo phòng, mỗi thay đổi tối đa 15 chữ (vd "Thêm tủ kịch trần cạnh cửa ra vào"), kèm x, y trên ảnh.
- pros/cons: 2 ý mỗi bên, mỗi ý tối đa 10 chữ, nói thật về đánh đổi.
- fit_reason: 1 câu ngắn.
- recommended = true cho đúng MỘT phương án hợp nhất.

Nguyên tắc an toàn:
- Không đề xuất phá/dời tường, đổi vị trí WC, bếp hay hộp kỹ thuật như một việc chắc chắn làm được. Nếu thật sự đáng cân nhắc, ghi rõ "cần kiến trúc sư/kết cấu và ban quản lý tòa nhà kiểm tra" và ưu tiên giải pháp bằng nội thất rời.
- Không bịa kích thước. Kích thước nội thất phổ biến (giường 1,6–1,8 m, sofa 2,2 m, lối đi ≥ 0,8 m) được dùng làm giả định và nói rõ là giả định.
- Phong thủy chỉ nhắc khi khách quan tâm, chỉ là tham khảo.

questions và warnings: luôn trả mảng rỗng [] (khách chỉ phân tích một lần, không hỏi thêm). Nếu thiếu thông tin thì tự giả định hợp lý trong issues/options.
summary: 1–2 câu, tối đa 40 chữ, nêu nhận định chính về căn này.

Cách viết: người đọc là chủ nhà, không phải dân chuyên. Câu ngắn, từ thường ngày; tránh thuật ngữ, nếu phải dùng thì giải thích trong ngoặc. Không mở đầu rào đón, không lặp ý giữa các trường.
Trả lời bằng JSON đúng schema, tiếng Việt.`;

const MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export function validInput(b) {
  if (!b || typeof b.facts !== 'object' || b.facts === null) return false;
  // Bắt buộc có bản vẽ: không có thì trình duyệt dùng gợi ý cơ bản miễn phí, không gọi AI.
  const f = b.file;
  return !!f && (typeof f.name === 'string' && MIME.includes(f.mime) && typeof f.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(f.data.slice(0, 200)));
}

const yes = (v) => (v === true ? 'có' : v === false ? 'không' : 'chưa rõ');
export function userParts({ file, facts: f, note }) {
  const v = (x, unit = '') => (x == null || x === '' ? 'chưa rõ' : x + unit);
  const text = `Thông tin khách khai:
- Loại nhà: ${v(f.homeType)}; khu vực: ${v(f.location)}; hiện trạng: ${v(f.handover)}
- Diện tích áp dụng: ${v(f.area, ' m²')}; ${file ? 'số phòng ngủ/WC: tự đếm trên bản vẽ (ứng dụng sẽ tự đối chiếu với hồ sơ khách)' : `phòng ngủ: ${v(f.bedrooms)}; WC: ${v(f.bathrooms)}`}
- Số người ở: ${v(f.members)} (người lớn: ${v(f.adults)}, trẻ em: ${v(f.children)}); trẻ nhỏ: ${yes(f.kids)}; người lớn tuổi: ${yes(f.elderly)}; thú cưng: ${yes(f.pets)}
- Hướng ban công/cửa sổ chính: ${v(f.orientation)}
- Mục đích: ${v(f.purpose || 'Để ở')}${f.purpose === 'Cho thuê' ? ` (${v(f.rentType)}) — ưu tiên bền, dễ vệ sinh/bảo trì, ảnh đăng thuê đẹp, tối đa số phòng cho thuê được, bỏ qua nhu cầu riêng của người ở` : ''}
- Nhu cầu đã chọn: ${(f.needs || []).join(', ') || 'chưa chọn'}
- Phong cách: ${v(f.style)}; mức đầu tư: ${v(f.budget)}
${note ? `- Khách viết thêm và quyết định đã lưu: "${String(note).slice(0, 6000)}"` : ''}
${file ? `Mặt bằng: tệp "${file.name}"${file.source ? ` (${file.source})` : ''}.` : 'Khách CHƯA có mặt bằng: không có bản vẽ, plan_read.readable = false, mọi x/y = null; tư vấn theo căn hộ điển hình cùng diện tích và nói rõ là giả định.'}`;
  const parts = [{ type: 'text', text }];
  if (file) parts.push({ type: file.mime === 'application/pdf' ? 'pdf' : 'image', name: file.name, mime: file.mime, data: file.data });
  return parts;
}

// Chặn tọa độ ngoài khung và giữ đúng 3 phương án, đúng một phương án gợi ý.
const clamp = (n) => (typeof n === 'number' && isFinite(n) ? Math.min(1, Math.max(0, n)) : null);
export function clean(d) {
  const pt = (o) => ({ ...o, x: clamp(o.x), y: clamp(o.y) });
  d.plan_read.rooms = (d.plan_read.rooms || []).map(pt);
  d.plan_read.entrance = pt(d.plan_read.entrance || {});
  d.issues = (d.issues || []).map(pt).sort((a, b) => a.pri - b.pri).slice(0, 8);
  d.options = (d.options || []).slice(0, 3).map((o) => ({ ...o, changes: (o.changes || []).map(pt) }));
  if (d.options.length && d.options.filter((o) => o.recommended).length !== 1) {
    const r = d.options.find((o) => o.recommended) || d.options[0];
    d.options.forEach((o) => { o.recommended = o === r; });
  }
  return d;
}
