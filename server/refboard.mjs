// Bảng tham chiếu 2×2 cho ảnh 4 phòng: cắt đúng vùng từng phòng trên ẢNH TOÀN CẢNH vừa tạo, xếp cùng thứ tự với 4 ô cần vẽ,
// không vẽ chấm/mũi tên (model vẽ ảnh lật trái/phải khi dịch mũi tên nhìn-từ-trên) — chỗ đứng và hướng nhìn tả bằng lời trong prompt.
// Không gọi AI. Lỗi/thiếu dữ liệu → trả null, ảnh 4 phòng vẫn tạo như cũ (chỉ theo lời tả).
import sharp from 'sharp';

const CW = 640, CH = 480, GAP = 12, PAD = 0.08; // ô ngang 4:3 như ô ảnh kết quả; nới 8% quanh phòng để thấy tường và cửa

async function cell(src, W, H, L) {
  const b = L?.box;
  if (!b) return null;
  const px = (b.x1 - b.x0) * PAD, py = (b.y1 - b.y0) * PAD;
  const left = Math.max(0, Math.floor((b.x0 - px) * W)), top = Math.max(0, Math.floor((b.y0 - py) * H));
  const width = Math.min(W - left, Math.ceil((b.x1 - b.x0 + 2 * px) * W)), height = Math.min(H - top, Math.ceil((b.y1 - b.y0 + 2 * py) * H));
  if (width < 16 || height < 16) return null;
  const k = Math.min(CW / width, CH / height), dw = Math.round(width * k), dh = Math.round(height * k), ox = (CW - dw) / 2, oy = (CH - dh) / 2;
  const crop = await sharp(src).extract({ left, top, width, height }).resize(dw, dh).toBuffer();
  const layers = [{ input: crop, left: Math.round(ox), top: Math.round(oy) }];
  return sharp({ create: { width: CW, height: CH, channels: 3, background: '#ffffff' } }).composite(layers).png().toBuffer();
}

// top: { mime, data(base64) } ảnh toàn cảnh; layouts: mô tả phòng theo đúng thứ tự 4 ô (có box/cam/look theo tọa độ 0–1 của ảnh toàn cảnh).
export async function refBoard(top, layouts) {
  try {
    if (!top?.data || !Array.isArray(layouts)) return null;
    const src = Buffer.from(top.data, 'base64'), { width: W, height: H } = await sharp(src).metadata();
    if (!W || !H) return null;
    const cells = await Promise.all(layouts.slice(0, 4).map((L) => cell(src, W, H, L).catch(() => null)));
    if (cells.filter(Boolean).length < 2) return null; // quá ít phòng định vị được → bảng không giúp gì
    const layers = cells.map((c, i) => c && { input: c, left: GAP + (i % 2) * (CW + GAP), top: GAP + Math.floor(i / 2) * (CH + GAP) }).filter(Boolean);
    const png = await sharp({ create: { width: CW * 2 + GAP * 3, height: CH * 2 + GAP * 3, channels: 3, background: '#ffffff' } }).composite(layers).png().toBuffer();
    return { mime: 'image/png', data: png.toString('base64'), cells: cells.map(Boolean) };
  } catch (e) { console.error('render refboard', e); return null; }
}
