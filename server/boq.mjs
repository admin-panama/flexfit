// AI bóc tách hồ sơ thiết kế: đọc mặt bằng / phối cảnh 3D / chi tiết / bảng thống kê → danh mục hạng mục theo 4 nhóm.
// Chỉ trích xuất; xếp hạng nhà cung cấp làm ở trình duyệt bằng điểm minh bạch (engines.rankPartners) trên dữ liệu đối tác thật,
// AI chỉ góp từ khóa vật liệu/quy cách để việc ghép chính xác hơn — AI không được tự nghĩ ra tên NCC hay giá.
import { BOQ_CATS, BOQ_GROUPS } from '../public/js/data.js';
import { TYPE_IDS, ATTR_KEYS, ATTR_HINT, typesPrompt } from '../public/js/product-types.js';

export const MAX_FILES = 8;
// text/csv: báo giá Excel đã được trình duyệt chuyển thành CSV (UTF-8, base64).
const MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv'];
const CSV_MAX = 120000;

const str = { type: 'string' }, num = { type: 'number' };
// Khung chứa đồ vật trên ảnh, tọa độ 0–1 tính từ góc trên trái; null khi là PDF hoặc không khoanh được.
// Hồ sơ sản phẩm của dòng (để ghép đúng mẫu trong catalog): loại theo danh sách chung + thuộc tính chuẩn ('' = không rõ).
const ATTRS = { type: 'object', additionalProperties: false, required: ATTR_KEYS, properties: Object.fromEntries(ATTR_KEYS.map((k) => [k, str])) };
const BOX = { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, required: ['x', 'y', 'w', 'h'], properties: { x: num, y: num, w: num, h: num } }] };
export const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items', 'warnings', 'summary'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['room', 'group', 'desc', 'spec', 'qty', 'unit', 'qty_basis', 'confidence', 'keywords', 'ptype', 'attrs', 'must', 'terms', 'evidence'],
        properties: {
          room: str, group: { type: 'string', enum: BOQ_GROUPS }, desc: str, spec: str,
          qty: { type: ['number', 'null'] }, unit: str, qty_basis: str, confidence: { type: 'number' },
          keywords: { type: 'array', items: str },
          ptype: { type: 'string', enum: TYPE_IDS }, attrs: ATTRS,
          must: { type: 'array', items: { type: 'string', enum: ATTR_KEYS } }, terms: { type: 'array', items: str },
          evidence: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['file', 'note', 'box'], properties: { file: str, note: str, box: BOX } } },
        },
      },
    },
    warnings: { type: 'array', items: str },
    summary: str,
  },
};

// Phần hướng dẫn hồ sơ sản phẩm — dùng chung cho đọc hồ sơ (boq.mjs) và đọc ảnh (boq-detect.mjs).
export const PRODUCT_RULES = `- ptype: loại sản phẩm để tìm mẫu trong kho, chọn ĐÚNG MỘT id trong danh sách:
${typesPrompt()}
- attrs: thuộc tính đọc/nhìn được, chữ ngắn tiếng Việt, không rõ thì "":
${ATTR_KEYS.map((k) => `  · ${k}: ${ATTR_HINT[k]}`).join('\n')}
- must: 0–2 khóa attrs BẮT BUỘC mẫu phải khớp (vd gạch có kích thước ghi rõ → ["size"]; bồn cầu → []). Chỉ chọn khóa đã có giá trị.
- terms: 2–4 cách gọi sản phẩm này mà nhà cung cấp hay dùng (vd "gạch granite", "gạch porcelain"; "sofa băng", "sofa văng").`;

export const SYSTEM = `Bạn là kỹ sư dự toán (QS) nội thất của JEGA Living. Nhiệm vụ: đọc hồ sơ thiết kế khách tải lên và lập DANH MỤC HẠNG MỤC để gửi nhà cung cấp báo giá. Không báo giá, không nêu thương hiệu nếu hồ sơ không ghi.

Khách KHÔNG phân loại tệp — bạn tự nhận biết từng tệp là gì:
- Ảnh phối cảnh 3D các góc nhìn: đếm đồ vật, nhận diện vật liệu/màu/kiểu dáng; không suy ra diện tích hay mét dài.
- PDF hồ sơ thiết kế: có thể gồm phối cảnh, mặt bằng, mặt đứng, chi tiết, bảng thống kê — đọc kích thước, ghi chú vật liệu, bảng khối lượng.
- Báo giá của đơn vị thi công (bảng tính CSV hoặc PDF): lấy tên hạng mục, quy cách/vật liệu, khối lượng và đơn vị theo bảng (confidence 0.85+). KHÔNG chép đơn giá/thành tiền vào spec. Bỏ dòng tiêu đề, cộng tổng, VAT, chi phí chung.
Hạng mục vừa có trong báo giá vừa thấy trên ảnh 3D thì gộp một dòng: số lượng theo báo giá, evidence gồm cả ảnh (có box) để làm ảnh minh họa.

Chia mỗi hạng mục vào đúng một nhóm con (group). Bốn nhóm lớn:
${BOQ_CATS.map((c, i) => `(${i + 1}) ${c.label} — ${c.hint}. Nhóm con: ${c.groups.join(', ')}`).join('\n')}
Quy ước: đồ đóng tại chỗ gắn tường/trần (tủ bếp, tủ áo, kệ TV đóng, vách ốp gỗ, giường bục) là "Đồ gỗ đóng"; đồ mua rời (sofa, bàn ghế, giường rời, tab) là "Đồ rời"; thảm, tranh, cây, đồ trang trí là "Decor"; đèn và ổ điện là "Điện chiếu sáng"; bếp từ, hút mùi, chậu rửa là "Thiết bị bếp"; phá/xây vách, chống thấm, đi lại điện nước là "Cải tạo".

Cách lập:
- Mỗi dòng = một hạng mục trong một phòng (room: "Phòng khách", "Bếp", "Phòng ngủ chính", "Phòng ngủ 2", "Vệ sinh 1", "Toàn nhà"...). Gộp vật liệu hoàn thiện dùng chung cả nhà vào "Toàn nhà" nếu không tách được theo phòng.
- desc: tên ngắn, tối đa 8 chữ, dễ hiểu (vd "Tủ bếp chữ L trên + dưới"). spec: tối đa 20 chữ — vật liệu, màu, quy cách, kích thước đọc được (vd "Thùng MDF chống ẩm, cánh acrylic trắng bóng, R3200 × C720").
- Đơn vị: sàn/ốp lát/sơn/trần = m²; tủ bếp = md (mét dài); tủ áo/vách ốp = m² mặt tủ; đồ rời, thiết bị = chiếc hoặc bộ; rèm = bộ hoặc m².
- qty chỉ điền khi đo/đếm được từ kích thước ghi trên bản vẽ, tỉ lệ có ghi, hoặc bảng thống kê. Phối cảnh 3D và ảnh chỉ dùng để ĐẾM đồ vật và nhận diện vật liệu/màu, KHÔNG suy ra diện tích hay mét dài → qty = null. Không chắc thì null, đừng đoán.
- qty_basis: ghi ngắn cách tính (vd "3,2 m + 1,8 m theo MB bếp" hoặc "đếm trên phối cảnh PK"). Không có qty thì ghi điều cần đo.
- confidence 0–1: 0.85+ khi có bảng thống kê/kích thước rõ; 0.5–0.7 khi đo từ mặt bằng; ≤0.5 khi chỉ nhìn phối cảnh.
- keywords: 2–5 từ khóa vật liệu/loại sản phẩm để tìm đúng nhà cung cấp (vd "acrylic", "tủ bếp", "sồi", "đá nung kết", "rèm 2 lớp", "downlight").
${PRODUCT_RULES}
- evidence: tên tệp CHÍNH XÁC như được cung cấp + vị trí/ghi chú ngắn nơi thấy hạng mục.
- evidence.box: với tệp ẢNH, khoanh khung chứa trọn đồ vật/khu vực đó (x, y, w, h theo tỉ lệ 0–1 của chiều rộng/cao ảnh, gốc ở góc trên trái), dùng làm ảnh minh họa cho dòng — ưu tiên khung trên phối cảnh/ảnh chụp hơn mặt bằng. Hạng mục phủ cả phòng (sàn, sơn, trần) thì khoanh một mảng đặc trưng nhìn rõ vật liệu. Với PDF hoặc không thấy rõ thì box = null.
- Cùng một hạng mục thấy ở nhiều tệp (mặt bằng + phối cảnh) thì chỉ ghi một dòng, gộp evidence.
- warnings: tệp không đọc được, bản vẽ thiếu tỉ lệ, chỗ mâu thuẫn giữa các tệp; mỗi ý 1 câu ngắn, tối đa 4 ý.
- summary: 1 câu, tối đa 25 chữ, nói đã đọc được gì (vd "Đọc 3 ảnh phối cảnh và 1 báo giá, lập 24 hạng mục cho 4 phòng.").
Người đọc là chủ nhà: câu ngắn, rõ, không rào đón.
Trả lời bằng JSON đúng schema, tiếng Việt.`;

// Kiểm tra đầu vào từ trình duyệt: số tệp, loại tệp, base64.
export function validInput(b) {
  if (!b || !Array.isArray(b.files) || !b.files.length || b.files.length > MAX_FILES) return false;
  return b.files.every((f) => f && typeof f.name === 'string' && MIME.includes(f.mime) && typeof f.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(f.data.slice(0, 200)));
}

// Nội dung lượt người dùng ở dạng trung tính; mỗi nhà cung cấp tự chuyển sang khối ảnh/tài liệu của mình.
export function userParts({ files, facts = {} }) {
  const f = (k) => (facts[k] == null || facts[k] === '' ? 'chưa rõ' : facts[k]);
  const intro = `Thông tin nhà (khách khai): loại ${f('homeType')}, diện tích ${f('area')} m², ${f('bedrooms')} phòng ngủ, ${f('bathrooms')} WC, khu vực ${f('location')}, phong cách ${f('style')}.
Có ${files.length} tệp. Đọc tất cả rồi lập danh mục.`
    + (Array.isArray(facts.rooms) && facts.rooms.length ? `\nKhách chỉ cần bóc tách các phòng: ${facts.rooms.map(String).slice(0, 20).join(', ')} (và "Toàn nhà" cho vật liệu dùng chung). Bỏ qua phòng khác.` : '')
    + (Array.isArray(facts.cats) && facts.cats.length ? `\nKhách chỉ cần các nhóm: ${BOQ_CATS.filter((c) => facts.cats.includes(c.id)).map((c) => c.label).join(', ')}. Bỏ qua nhóm khác.` : '');
  const parts = [{ type: 'text', text: intro }];
  for (const x of files) {
    if (x.mime === 'text/csv') {
      const csv = Buffer.from(x.data, 'base64').toString('utf8').slice(0, CSV_MAX);
      parts.push({ type: 'text', text: `Tệp "${x.name}" — bảng tính (chuyển sang CSV):\n${csv}` });
      continue;
    }
    parts.push({ type: 'text', text: `Tệp "${x.name}" (${x.mime === 'application/pdf' ? 'PDF' : 'ảnh'}).` });
    parts.push({ type: x.mime === 'application/pdf' ? 'pdf' : 'image', name: x.name, mime: x.mime, data: x.data });
  }
  return parts;
}

// Lấy JSON từ câu trả lời (phòng khi nhà cung cấp trả kèm chữ ngoài JSON).
export function parseJson(text) {
  try { return JSON.parse(text); } catch {}
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (m) try { return JSON.parse(m[0]); } catch {}
  return null;
}
