// Embedding Gemini (gemini-embedding-2): chữ và ảnh nằm CHUNG một không gian vector → so được
// “mô tả dòng bóc tách” với “sản phẩm”, và “ảnh khoanh trên phối cảnh” với “ảnh sản phẩm”.
// Dùng ở hai chỗ: scripts/db/catalog-embed.mjs (tạo vector cho cả catalog, chạy offline) và server/catalog-match.mjs (vector câu hỏi lúc khách xem).
// Model này không nhận task_type → ghi nhiệm vụ vào chính nội dung (khuyến nghị của Google):
//   câu hỏi: "task: search result | query: …"   ·   tài liệu: "title: … | text: …".
export const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-2';
export const DIMS = 256; // MRL: cắt còn 256 chiều (Google tự chuẩn hóa) — đủ để xếp hạng, file vector ~4,5 MB / 17,6k mẫu
const URL_ = (m) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:batchEmbedContents`;

export const queryText = (s) => `task: search result | query: ${s}`;
export const docText = (title, text) => `title: ${title || 'none'} | text: ${text}`;

// parts: mảng nội dung, mỗi phần tử { text } hoặc { image: { mime, data(base64) } } → mảng Float32Array (null nếu phần đó lỗi).
// Lỗi cả lượt (khóa sai, hết hạn mức…) → ném lỗi có .status để nơi gọi quyết định thử lại / bỏ qua.
export async function embed(parts, key, { timeout = 30000 } = {}) {
  if (!parts.length) return [];
  const requests = parts.map((p) => ({
    model: `models/${EMBED_MODEL}`, output_dimensionality: DIMS,
    content: { parts: [p.image ? { inline_data: { mime_type: p.image.mime, data: p.image.data } } : { text: String(p.text).slice(0, 4000) }] },
  }));
  const res = await fetch(URL_(EMBED_MODEL), {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ requests }), signal: AbortSignal.timeout(timeout),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(String(j?.error?.message || res.status).slice(0, 300)); e.status = res.status; throw e; }
  return (j.embeddings || []).map((e) => (Array.isArray(e?.values) && e.values.length ? Float32Array.from(e.values) : null));
}

// Lượng tử hóa int8 (mỗi vector tự co giãn theo giá trị lớn nhất) — cosine không đổi vì so bằng vector đã chuẩn hóa lại.
export function toInt8(v) {
  const out = new Int8Array(DIMS);
  if (!v) return out;
  let m = 0; for (let k = 0; k < DIMS; k++) m = Math.max(m, Math.abs(v[k] || 0));
  if (!m) return out;
  for (let k = 0; k < DIMS; k++) out[k] = Math.round(((v[k] || 0) / m) * 127);
  return out;
}
export function norm2(a, off = 0) { let s = 0; for (let k = 0; k < DIMS; k++) s += a[off + k] * a[off + k]; return Math.sqrt(s); }
// Cosine giữa vector câu hỏi q (Float32, đã chuẩn hóa) và vector int8 thứ i trong bảng tab (độ dài mỗi vector = DIMS, norms[i] tính sẵn).
export function cosAt(q, tab, i, norms) {
  const n = norms[i]; if (!n) return 0;
  let s = 0; const off = i * DIMS;
  for (let k = 0; k < DIMS; k++) s += q[k] * tab[off + k];
  return s / n;
}
export function unit(v) { if (!v) return null; const n = norm2(v); if (!n) return null; const o = new Float32Array(DIMS); for (let k = 0; k < DIMS; k++) o[k] = v[k] / n; return o; }
