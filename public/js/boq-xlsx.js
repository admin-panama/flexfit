// Xuất Danh sách bóc tách ra Excel dạng BÁO GIÁ: mỗi dòng có ảnh khoanh của hạng mục + ảnh mẫu tham khảo, chia theo 4 nhóm lớn,
// cột Đơn giá để NCC điền, Thành tiền tự tính. Sheet 2 “Dữ liệu” giữ bảng thô (đủ thuộc tính AI bóc) cho ai cần lọc/nhập máy.
// Chạy hoàn toàn trên trình duyệt: ảnh khoanh cắt từ ảnh khách đã tải lên; ảnh mẫu catalog lấy qua /api/img?id= (server tải hộ).
// Không gọi AI → không tốn phí AI. Thư viện ExcelJS (~0,9 MB) chỉ tải khi khách bấm xuất (public/vendor/README.md).
import * as S from './store.js';
import { BOQ_CATS, catOfGroup, pickedProduct } from './data.js';
import { typeLabel } from './product-types.js';
import { itemImage, suggest, ATTR_LABEL } from './flows/boq.js';
import { VERIFY } from './actions.js';

const BRAND = 'FFCE244C', SOFT = 'FFFFF0F4', LINE = 'FFE5E1DA', MUTED = 'FF6B6B6B';
const IMG_PX = 96, ROW_PT = 78; // ảnh tối đa 96 px trong ô cao 78 pt (≈ 104 px)

let lib = null;
function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return (lib ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'vendor/exceljs-4.4.0/exceljs.min.js';
    s.onload = () => res(window.ExcelJS); s.onerror = () => { lib = null; rej(new Error('Không tải được thư viện Excel')); };
    document.head.appendChild(s);
  }));
}

// Ảnh bất kỳ (blob) → JPEG nền trắng, cạnh dài ≤ max px. Excel chỉ nhận JPEG/PNG (ảnh hãng hay là WebP).
async function toJpeg(blob, max = 240) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.82);
  return { base64: url.slice(url.indexOf(',') + 1), w: c.width, h: c.height };
}
async function crop(i) {
  try {
    const r = await itemImage(i, 240); if (!r) return null;
    const bmp = await createImageBitmap(await (await fetch(`data:${r.mime};base64,${r.data}`)).blob());
    return { base64: r.data, w: bmp.width, h: bmp.height };
  } catch { return null; }
}
// Ảnh mẫu: mẫu catalog (key “db:<id>”) qua server; mẫu viết sẵn là ảnh nội bộ cùng tên miền.
async function productPic(p) {
  try {
    const src = p.key?.startsWith('db:') ? `/api/img?id=${encodeURIComponent(p.key.slice(3))}` : p.img && !/^https?:/.test(p.img) ? p.img : null;
    if (!src) return null;
    const r = await fetch(src, { signal: AbortSignal.timeout(15000) }); if (!r.ok) return null;
    return await toJpeg(await r.blob());
  } catch { return null; }
}
// Chạy song song có giới hạn (không dội server khi danh sách dài).
async function pool(list, n, fn) {
  const out = new Array(list.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (k < list.length) { const j = k++; out[j] = await fn(list[j], j); } }));
  return out;
}

// Mẫu đưa vào báo giá: mẫu khách đã tick (“Mẫu quan tâm”) > mẫu gợi ý đầu tiên (“Gợi ý”). Đồ gỗ đóng làm theo kích thước → không có mẫu.
function refProduct(i) {
  const picked = (i.picks || []).map((k) => pickedProduct(i, k)).filter(Boolean);
  if (picked.length) return { p: picked[0], more: picked.length - 1, tag: 'Mẫu quan tâm' };
  if (i.group === 'Đồ gỗ đóng') return null;
  try { const s = suggest(i).items?.[0]; return s ? { p: s, more: 0, tag: 'Gợi ý' } : null; } catch { return null; }
}
const specText = (i) => {
  const lines = [];
  const t = i.ptype && i.ptype !== 'other' ? typeLabel(i.ptype).split(' (')[0] : '';
  if (t) lines.push(t);
  if (i.spec && i.spec !== '—') lines.push(i.spec);
  for (const [k, l] of Object.entries(ATTR_LABEL)) if (i.attrs?.[k] && !(i.spec || '').includes(i.attrs[k])) lines.push(`${l}: ${i.attrs[k]}`);
  return lines.join('\n');
};
const cell = (ws, ref, v, st = {}) => { const c = ws.getCell(ref); c.value = v; Object.assign(c, st); return c; };
const thin = { style: 'thin', color: { argb: LINE } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

export async function exportBoqXlsx(onProgress = () => {}) {
  const h = S.home(), b = h.flows.boq, items = b.items || [];
  if (!items.length) return { msg: 'Chưa có hạng mục để xuất.' };
  const ExcelJS = await loadExcel();
  onProgress('Đang chuẩn bị ảnh…');
  const refs = items.map(refProduct);
  const [crops, pics] = await Promise.all([pool(items, 4, crop), pool(refs, 4, (r) => (r ? productPic(r.p) : null))]);

  const wb = new ExcelJS.Workbook(); wb.creator = 'JEGA Living'; wb.created = new Date();
  const ws = wb.addWorksheet('Báo giá', { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } } });
  const COLS = [['STT', 5], ['Ảnh hạng mục', 16], ['Hạng mục', 24], ['Phòng', 13], ['Thông số / vật liệu', 34], ['SL', 7], ['ĐVT', 7], ['Ảnh mẫu', 16], ['Mẫu tham khảo · NCC', 28], ['Đơn giá (đ)', 14], ['Thành tiền (đ)', 15], ['Ghi chú NCC', 20]];
  ws.columns = COLS.map(([, w]) => ({ width: w }));
  const colPx = (c) => COLS[c][1] * 7 + 5;

  // Đầu trang: logo + tiêu đề + thông tin công trình.
  try {
    const lg = await toJpeg(await (await fetch('assets/brand/jega-logo.png')).blob(), 260);
    ws.addImage(wb.addImage({ base64: lg.base64, extension: 'jpeg' }), { tl: { col: 0.1, row: 0.15 }, ext: { width: Math.round((lg.w / lg.h) * 34), height: 34 } });
  } catch {}
  ws.mergeCells('C1:L1'); ws.mergeCells('C2:L2');
  cell(ws, 'C1', 'BẢNG BÓC TÁCH · YÊU CẦU BÁO GIÁ', { font: { bold: true, size: 16, color: { argb: BRAND } }, alignment: { vertical: 'middle' } });
  const name = S.F('name') || h.name || '';
  cell(ws, 'C2', [name && `Công trình: ${name}`, S.F('location') && `Khu vực: ${S.F('location')}`, `Ngày: ${new Date().toLocaleDateString('vi-VN')}`, `${items.length} hạng mục`].filter(Boolean).join('   ·   '), { font: { size: 10, color: { argb: MUTED } } });
  ws.getRow(1).height = 26; ws.getRow(2).height = 18;

  const head = ws.getRow(4); head.values = COLS.map(([t]) => t); head.height = 22;
  head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = border; });

  const place = (pic, col, row) => {
    if (!pic) return;
    const k = Math.min(IMG_PX / pic.w, IMG_PX / pic.h, 1.6), w = Math.round(pic.w * k), hh = Math.round(pic.h * k);
    const rowPx = (ROW_PT * 96) / 72, cw = colPx(col);
    ws.addImage(wb.addImage({ base64: pic.base64, extension: 'jpeg' }), { tl: { col: col + Math.max(0, (cw - w) / 2) / cw, row: row - 1 + Math.max(0, (rowPx - hh) / 2) / rowPx }, ext: { width: w, height: hh }, editAs: 'oneCell' });
  };

  let r = 5, n = 0; const firstItemRow = r;
  for (const c of BOQ_CATS) {
    const list = items.map((i, k) => [i, k]).filter(([i]) => (i.cat || catOfGroup(i.group)) === c.id);
    if (!list.length) continue;
    ws.mergeCells(`A${r}:L${r}`);
    cell(ws, `A${r}`, `${c.label.toUpperCase()}  (${list.length} mục)`, { font: { bold: true, color: { argb: BRAND } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT } }, alignment: { vertical: 'middle' } });
    ws.getRow(r).height = 20; r++;
    for (const [i, k] of list) {
      const ref = refs[k], row = ws.getRow(r);
      const prod = ref ? [ref.p.name, [ref.p.brand, ref.p.supplier && ref.p.supplier !== ref.p.brand ? `NCC: ${ref.p.supplier}` : ''].filter(Boolean).join(' · '), ref.p.sku ? `Mã: ${ref.p.sku}` : '', `(${ref.tag}${ref.more ? ` +${ref.more} mẫu khác` : ''})`].filter(Boolean).join('\n')
        : i.group === 'Đồ gỗ đóng' ? 'Làm theo kích thước — nhà thầu báo giá' : 'NCC đề xuất mẫu';
      row.values = [++n, '', i.desc, i.room || '', specText(i), i.qty ?? '', i.unit || '', '', prod, null, null, i.qty == null ? 'Cần xác nhận số lượng' : ''];
      row.height = ROW_PT;
      row.eachCell({ includeEmpty: true }, (cl, col) => { cl.border = border; cl.alignment = { vertical: 'middle', wrapText: true, horizontal: [1, 6, 7].includes(col) ? 'center' : undefined }; });
      row.getCell(3).font = { bold: true };
      row.getCell(5).font = { size: 9.5 }; row.getCell(9).font = { size: 9.5 };
      if (ref?.p.url) { row.getCell(9).value = { text: prod, hyperlink: ref.p.url }; row.getCell(9).font = { size: 9.5, color: { argb: 'FF1F5FA8' } }; }
      row.getCell(10).numFmt = '#,##0'; row.getCell(11).numFmt = '#,##0';
      row.getCell(11).value = { formula: `IF(AND(ISNUMBER(F${r}),ISNUMBER(J${r})),F${r}*J${r},"")` };
      row.getCell(10).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEA' } }; // ô NCC điền
      place(crops[k], 1, r); place(pics[k], 7, r);
      r++;
    }
  }
  // Tổng cộng + ghi chú.
  ws.mergeCells(`A${r}:J${r}`);
  cell(ws, `A${r}`, 'TỔNG CỘNG (chưa gồm hạng mục chưa có đơn giá)', { font: { bold: true }, alignment: { horizontal: 'right', vertical: 'middle' } });
  cell(ws, `K${r}`, { formula: `SUM(K${firstItemRow}:K${r - 1})` }, { numFmt: '#,##0', font: { bold: true, color: { argb: BRAND } } });
  ws.getRow(r).height = 22; r += 2;
  for (const t of ['NCC điền Đơn giá (ô vàng); Thành tiền tự tính. Ảnh mẫu chỉ để tham khảo kiểu dáng — NCC có thể đề xuất mẫu tương đương.', 'Lập từ JEGA Living (living.jega.asia).']) {
    ws.mergeCells(`A${r}:L${r}`); cell(ws, `A${r}`, t, { font: { italic: true, size: 9, color: { argb: MUTED } } }); r++;
  }

  // Sheet 2: dữ liệu thô.
  const raw = wb.addWorksheet('Dữ liệu');
  const keys = Object.keys(ATTR_LABEL);
  raw.addRow(['Nhóm lớn', 'Phòng', 'Nhóm', 'Hạng mục', 'Loại sản phẩm', 'Vật liệu/Thông số', ...keys.map((x) => ATTR_LABEL[x]), 'Số lượng', 'Đơn vị', 'Cách tính', 'Xác minh', 'Mẫu quan tâm', 'Link mẫu']).font = { bold: true };
  items.forEach((i, k) => raw.addRow([BOQ_CATS.find((c) => c.id === (i.cat || catOfGroup(i.group)))?.label, i.room, i.group, i.desc, i.ptype && i.ptype !== 'other' ? typeLabel(i.ptype) : '', i.spec === '—' ? '' : i.spec, ...keys.map((x) => i.attrs?.[x] || ''),
    i.qty ?? 'Cần xác nhận', i.unit, i.qtyBasis || '', VERIFY[i.verify] || '', (i.picks || []).map((x) => pickedProduct(i, x)).filter(Boolean).map((p) => `${p.brand} ${p.sku || p.name}`).join('; '), refs[k]?.p.url || '']));
  raw.columns.forEach((c) => { c.width = 18; });
  raw.views = [{ state: 'frozen', ySplit: 1 }];

  onProgress('Đang tạo tệp…');
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `bao-gia-boc-tach-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  const miss = pics.filter((x, k) => refs[k] && !x).length;
  return { msg: `Đã tải bảng báo giá ${items.length} mục${miss ? ` (${miss} ảnh mẫu không tải được)` : ''}.` };
}
