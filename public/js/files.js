// Kho tệp trong IndexedDB của trình duyệt: tệp tải lên còn sau khi tải lại trang.
// Bản sản xuất thay bằng object storage riêng tư + URL có thời hạn (xem docs/ARCHITECTURE.md).
const DB = 'jega-files', STORE = 'files';
export const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_MB = 15;

let dbp;
function open() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await open();
  return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => res(out.result); t.onerror = () => rej(t.error); });
}

// Báo giá của đơn vị thi công (Excel/CSV) — chỉ nhận ở luồng bóc tách. Windows hay báo .csv là application/vnd.ms-excel
// hoặc để trống loại tệp nên xét cả đuôi tệp.
export const SHEET = 'sheet';
const SHEET_MIME = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv'];
export const isSheet = (f) => SHEET_MIME.includes(f.type) || /\.(xlsx|xls|csv)$/i.test(f.name || '');
export function validate(file, { sheets = false, maxMb = MAX_MB } = {}) {
  if (!ACCEPT.includes(file.type) && !(sheets && isSheet(file))) return `“${file.name}” không phải ${sheets ? 'ảnh, PDF hoặc Excel' : 'JPG, PNG, WEBP hoặc PDF'}.`;
  if (maxMb > 0 && file.size > maxMb * 1024 * 1024) return `“${file.name}” lớn hơn ${maxMb} MB.`;
  return null;
}
export async function putFile(id, blob) { await tx('readwrite', (s) => s.put(blob, id)); }
const urls = {};
export async function fileUrl(id) {
  if (urls[id]) return urls[id];
  const blob = await tx('readonly', (s) => s.get(id));
  return blob ? (urls[id] = URL.createObjectURL(blob)) : null;
}
export async function getBlob(id) { return tx('readonly', (s) => s.get(id)); }
export const cachedUrl = (id) => urls[id] || null;
// Nén ảnh thành data URL JPEG để gửi lên server (ảnh hồ sơ Pro, ảnh khách gửi đối tác). Thử nhỏ dần đến khi ≤ limit ký tự.
export async function toDataUrl(blob, max = 1200, limit = 440_000) {
  const bmp = await createImageBitmap(blob);
  for (const [m, q] of [[max, 0.78], [Math.round(max * 0.8), 0.68], [Math.round(max * 0.6), 0.6]]) {
    const k = Math.min(1, m / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length <= limit) return url;
  }
  return null;
}
// Ảnh hồ sơ có thể là data URL / đường dẫn site (đã lên server) hoặc mã tệp trên máy (IndexedDB, bản cũ).
export const isUrl = (v) => typeof v === 'string' && /^(data:|https?:|\/|assets\/)/.test(v);
