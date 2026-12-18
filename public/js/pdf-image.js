// Đổi trang 1 của PDF mặt bằng thành ảnh PNG ngay trên trình duyệt (pdf.js nạp lúc cần).
// Nhờ vậy AI nhận đúng ảnh khách đang xem và chấm điểm cần chú ý lên bản vẽ thật, kể cả khi khách gửi PDF.
// pdf.js 4.0.379 chép về public/vendor (trước đây tải từ cdnjs lúc chạy) — xem public/vendor/README.md.
const BASE = new URL('../vendor/pdfjs-4.0.379/', import.meta.url).href;
let lib;

export async function pdfToImage(file, maxW = 2000) {
  lib ||= await import(BASE + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(3, maxW / base.width) });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/png'));
  const name = file.name.replace(/\.pdf$/i, '') + ' (trang 1).png';
  return { file: new File([blob], name, { type: 'image/png' }), pages: doc.numPages };
}

// Đọc số trang và tạo ảnh thu nhỏ trang 1 của PDF (nhẹ, dùng để hiển thị 1 thẻ PDF gọn gàng).
export async function pdfMeta(file, thumbW = 480) {
  lib ||= await import(BASE + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(2, thumbW / Math.max(1, base.width)) });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { pages: doc.numPages, thumb: c.toDataURL('image/jpeg', 0.75) };
}

// Đổi nhiều trang PDF thiết kế 3D thành ảnh JPEG nén (tối đa maxPages trang) khi file PDF quá lớn để gửi thẳng.
export async function pdfToImages(file, maxPages = 100, maxW = 1360, onProgress = null) {
  lib ||= await import(BASE + 'pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const count = Math.min(doc.numPages, maxPages);
  const baseName = file.name.replace(/\.pdf$/i, '');
  const files = [];
  for (let i = 1; i <= count; i++) {
    onProgress?.(i, count);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(2.2, maxW / Math.max(1, base.width)) });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/jpeg', 0.78));
    files.push(new File([blob], `${baseName} (trang ${i}).jpg`, { type: 'image/jpeg' }));
  }
  return { files, totalPages: doc.numPages, truncated: doc.numPages > count };
}
