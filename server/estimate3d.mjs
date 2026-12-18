// AI bóc tách hạng mục từ ảnh phối cảnh 3D hoặc PDF thiết kế để tính giá sơ bộ theo bảng đơn giá Flexfit.
import { ESTIMATE3D_CATALOG, ESTIMATE3D_KEYS, catalogByKey } from '../public/js/estimate3d-rates.js';

export const MAX_FILES = 8;
const MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_ITEM_B64 = 5 * 1024 * 1024;

const str = { type: 'string' };
const num = { type: 'number' };

export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'detectedStyle', 'estimatedArea', 'warnings', 'items'],
  properties: {
    summary: str,
    detectedStyle: str,
    estimatedArea: { type: ['number', 'null'] },
    warnings: { type: 'array', items: str },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['room', 'rateKey', 'name', 'spec', 'qty', 'qtyBasis', 'confidence'],
        properties: {
          room: str,
          rateKey: { type: 'string', enum: ESTIMATE3D_KEYS },
          name: str,
          spec: str,
          qty: num,
          qtyBasis: str,
          confidence: num,
        },
      },
    },
  },
};

const CATALOG_PROMPT = ESTIMATE3D_CATALOG.map(
  (c) => `- ${c.key}: ${c.label} (${c.group}) | đơn vị: ${c.unit} | mẫu tham khảo: ${c.defaultQty} ${c.unit}`
).join('\n');

export const SYSTEM = `Bạn là kỹ sư dự toán (QS) nội thất của Flexfit. Nhiệm vụ: đọc ảnh phối cảnh 3D hoặc PDF bản vẽ thiết kế khách tải lên, nhận diện các hạng mục nội thất và hoàn thiện NHÌN THẤY RÕ, ước lượng khối lượng sơ bộ theo đúng đơn vị chuẩn của danh mục bên dưới để hệ thống tính giá sơ bộ.

Danh mục mã hạng mục chuẩn (rateKey — CHỈ chọn trong danh sách này):
${CATALOG_PROMPT}

Quy tắc quan trọng:
1. Chỉ ghi các hạng mục NHÌN THẤY RÕ trong ảnh 3D / PDF. Không bịa thêm phòng hay đồ vật không xuất hiện.
2. Gộp trùng góc chụp: nếu nhiều ảnh chụp CÙNG một phòng từ các góc khác nhau (vd 2 góc phòng khách), chỉ ghi MỘT dòng cho mỗi món đồ/mảng tường đó — KHÔNG đếm trùng.
3. Chọn đúng rateKey phù hợp nhất:
   - Tủ bếp trên + dưới: dùng f-kitchen (đơn vị: mét dài md, vd bếp chữ I ~2,8–3,5 md, chữ L ~4–5,5 md). Nếu có thêm tủ kịch trần trên cùng thì tách riêng f-kitchen-top; có bàn đảo/quầy bar thì thêm f-kitchen-island; có hệ tủ lạnh/tủ kho kịch trần thì thêm f-fridge; nếu thấy rõ bếp đầy đủ nên gợi ý 1 bộ f-kitchen-acc.
   - Tủ quần áo: dùng f-wardrobe, đơn vị là m² mặt tủ (chiều rộng × chiều cao, vd tủ rộng 2m × cao 2,6m ≈ 5,2 m²).
   - Vách ốp sau TV, vách đầu giường, lam gỗ trang trí: dùng f-wallpanel, đơn vị m² (vd vách TV ~5–8 m², đầu giường ~3–5 m²).
   - Kệ TV tách riêng dùng f-tv-console (bộ), tủ giày tách riêng dùng f-shoe (bộ); chỉ dùng f-entry nếu gộp chung.
   - Sàn gỗ (n-floor), sơn tường (n-paint), trần thạch cao (n-ceiling), chiếu sáng (n-light): chỉ thêm nếu thấy rõ trong phối cảnh cần thi công, ước lượng m² hợp lý cho phòng nhìn thấy.
   - Bỏ qua thiết bị điện tử/gia dụng (TV, bếp từ, tủ lạnh, máy giặt), đồ decor nhỏ (tranh, cây, gối, lọ hoa) vì không nằm trong đơn giá nội thất.
4. qty: LUÔN trả số dương hợp lý (> 0) đúng theo đơn vị của rateKey. Nếu PDF có ghi kích thước thì tính theo kích thước đó; nếu chỉ là ảnh phối cảnh 3D thì ước lượng theo tỉ lệ thực tế (làm tròn 1 chữ số thập phân, vd 3.5, 4.8, 1).
5. qtyBasis: giải thích rất ngắn cách ước lượng (vd "Ước lượng tủ chữ L ~4,2 md theo phối cảnh" hoặc "Đếm 1 bộ trên ảnh 3D").
6. room: tên phòng ngắn gọn tiếng Việt (vd "Phòng khách", "Bếp & ăn", "Phòng ngủ chính", "Phòng ngủ 2", "Phòng tắm", "Sảnh vào", "Toàn nhà").
7. name: tên ngắn dễ hiểu ≤ 8 chữ (vd "Tủ bếp chữ L trên + dưới"). spec: ≤ 18 chữ về màu sắc/vật liệu/kiểu dáng nhìn thấy.
8. detectedStyle: phong cách nội thất chính nhận diện được (vd "Hiện đại", "Japandi", "Tối giản", "Tân cổ điển hiện đại"...).
9. estimatedArea: ước lượng tổng diện tích các không gian thấy trong ảnh (m²), hoặc null nếu không ước được.
10. summary: 1–2 câu ngắn (≤ 30 chữ) tóm tắt đã đọc được bao nhiêu ảnh/phòng và hạng mục chính.
11. warnings: 0–3 lưu ý ngắn cho chủ nhà (vd "Kích thước tủ bếp và vách ốp đang ước lượng theo phối cảnh 3D, cần đo thực tế để chốt báo giá.").

Trả lời bằng JSON đúng schema, tiếng Việt.`;

export function validInput(b) {
  if (!b || !Array.isArray(b.files) || !b.files.length || b.files.length > MAX_FILES) return false;
  return b.files.every(
    (f) =>
      f &&
      typeof f.name === 'string' &&
      MIME.includes(f.mime) &&
      typeof f.data === 'string' &&
      f.data.length > 0 &&
      f.data.length <= MAX_ITEM_B64 &&
      /^[A-Za-z0-9+/=]+$/.test(f.data.slice(0, 200))
  );
}

const SCOPE_LABELS = { furniture: 'Nội thất (đồ gỗ đóng, đồ rời)', finishing: 'Hoàn thiện (sàn, sơn, trần, chiếu sáng, rèm, điều hòa, TBVS)', renovation: 'Cải tạo nhẹ (phá dỡ gạch/tường, dựng vách, chống thấm, bổ sung điện)' };
const VALID_SCOPES = Object.keys(SCOPE_LABELS);

export function userParts({ files, scopes = null, note = '', area = null, homeType = '' }) {
  const pickedScopes = Array.isArray(scopes) ? scopes.filter((s) => VALID_SCOPES.includes(s)) : [];
  const ctx = [
    homeType ? `Loại nhà: ${String(homeType).slice(0, 40)}` : null,
    area ? `Diện tích khách khai: ${Number(area)} m²` : null,
    pickedScopes.length ? `CHỈ bóc tách các nhóm hạng mục khách chọn: ${pickedScopes.map((s) => SCOPE_LABELS[s]).join('; ')}. Bỏ qua các nhóm không chọn.` : null,
    note ? `Ghi chú của khách: ${String(note).trim().slice(0, 400)}` : null,
  ].filter(Boolean);
  const intro = `Có ${files.length} tệp thiết kế 3D. Hãy đọc kỹ tất cả và bóc tách các hạng mục để tính giá sơ bộ.${ctx.length ? '\n' + ctx.join('\n') : ''}`;
  const parts = [{ type: 'text', text: intro }];
  for (const f of files) {
    parts.push({ type: 'text', text: `Tệp "${String(f.name).slice(0, 120)}" (${f.mime === 'application/pdf' ? 'PDF' : 'ảnh 3D'}).` });
    parts.push({ type: f.mime === 'application/pdf' ? 'pdf' : 'image', name: f.name, mime: f.mime, data: f.data });
  }
  return parts;
}

const cleanText = (v, max = 120) => String(v || '').trim().slice(0, max);

export function clean(data, scopes = null) {
  const allowedScopes = Array.isArray(scopes) && scopes.length ? scopes.filter((s) => VALID_SCOPES.includes(s)) : null;
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  const items = rawItems
    .filter((i) => {
      if (!i || !ESTIMATE3D_KEYS.includes(i.rateKey)) return false;
      if (allowedScopes?.length) {
        const cat = catalogByKey(i.rateKey);
        if (!cat || !allowedScopes.includes(cat.scope)) return false;
      }
      return true;
    })
    .slice(0, 50)
    .map((i, idx) => {
      const cat = catalogByKey(i.rateKey);
      const q = Number(i.qty);
      const qty = Number.isFinite(q) && q > 0 ? Math.min(500, Math.round(q * 10) / 10) : cat.defaultQty;
      const conf = Number(i.confidence);
      return {
        id: `e3d-${idx + 1}`,
        room: cleanText(i.room, 40) || 'Toàn nhà',
        rateKey: cat.key,
        name: cleanText(i.name, 80) || cat.label,
        spec: cleanText(i.spec, 160),
        unit: cat.unit,
        qty,
        qtyBasis: cleanText(i.qtyBasis, 120) || 'Ước lượng theo phối cảnh 3D',
        confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, Math.round(conf * 100) / 100)) : 0.7,
        on: true,
      };
    });
  const area = Number(data?.estimatedArea);
  return {
    summary: cleanText(data?.summary, 240) || `Đã nhận diện ${items.length} hạng mục từ bản vẽ 3D.`,
    detectedStyle: cleanText(data?.detectedStyle, 60),
    estimatedArea: Number.isFinite(area) && area > 0 && area < 5000 ? Math.round(area) : null,
    warnings: (Array.isArray(data?.warnings) ? data.warnings : []).map((w) => cleanText(w, 200)).filter(Boolean).slice(0, 4),
    items,
  };
}
