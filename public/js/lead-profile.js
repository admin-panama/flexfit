// Hồ sơ đầy đủ của khách gửi kèm yêu cầu/nhu cầu tới đối tác: tóm tắt nhu cầu (nhà, gia đình, phong cách, bố trí, phòng, ngân sách)
// và ảnh khách đã đưa vào (mặt bằng, ảnh tham khảo, phối cảnh, ảnh phong cách đã thích). Ảnh nén JPEG ≤ ~400 KB ngay trên trình duyệt.
// Đối tác thấy toàn bộ phần này; số điện thoại/email chỉ hiện khi đã mở khóa (server che).
import { getBlob, toDataUrl } from './files.js';
import { INSPIRATION, PALETTES, STYLE_QUESTIONS } from './data.js';
import { destinyNote } from './destiny.js';

const MAX_MEDIA = 10, MAX_LEN = 440_000;

const shrink = (blob) => toDataUrl(blob, 1200, MAX_LEN);
async function fromDoc(docId) {
  let blob = docId && (await getBlob(docId).catch(() => null));
  if (!blob) return null;
  if (blob.type === 'application/pdf') { const { pdfToImage } = await import('./pdf-image.js'); blob = (await pdfToImage(blob, 1400)).file; }
  return blob.type?.startsWith('image/') ? shrink(blob) : null;
}
const local = (u) => (typeof u === 'string' && /^assets\//.test(u) ? u : typeof u === 'string' && u.includes('/assets/') ? u.slice(u.indexOf('assets/')) : null);

export async function media(h, c) {
  const out = [], add = (label, kind, src) => { if (src && out.length < MAX_MEDIA) out.push({ label, kind, src }); };
  const attached = h.flows.experts?.attachment;
  if (attached?.docId) {
    add(attached.name || 'Ảnh/mặt bằng khách gửi', 'plan', await fromDoc(attached.docId).catch(() => null));
    if (out.length) out[0].leadAttachment = true;
  }
  const src = h.flows.space?.source;
  if (src?.type === 'library') add('Mặt bằng khách chọn', 'plan', local(src.file));
  else if (src?.docId) add('Mặt bằng khách gửi', 'plan', await fromDoc(src.docId).catch(() => null));
  for (const r of h.references || []) add(r.like ? `Tham khảo: ${String(r.like).slice(0, 40)}` : 'Ảnh tham khảo khách gửi', 'ref', await fromDoc(r.docId).catch(() => null));
  for (const { room, variant } of c.rooms) if (variant?.imageDocId) add(`Phối cảnh ${room.name}`, 'room', await fromDoc(variant.imageDocId).catch(() => null));
  // Ảnh 3D khách tạo gần nhất (JL-15) — đối tác thấy khách đang hình dung gì. Bỏ ảnh đã có trong “ảnh tham khảo” (khách bấm Gửi kèm cho KTS).
  const sent = new Set((h.references || []).map((r) => r.docId));
  const r3d = [...(h.results?.render || [])].reverse().find((v) => v.data?.ai);
  for (const x of r3d?.data?.images || []) if (!sent.has(x.docId)) add(`Ảnh 3D khách tạo · ${x.kind === 'rooms' ? '4 phòng' : 'toàn nhà'}${r3d.data.style ? ' · ' + r3d.data.style : ''}`, 'render', await fromDoc(x.docId).catch(() => null));
  // Ảnh phong cách khách đã tick ♥ đi trong brief.style.liked (ảnh có sẵn trên web JEGA, không tốn chỗ tệp) → hiện ở mục Phong cách.
  return out;
}

// Gu khách đã chọn ở luồng phong cách: ảnh đã tick ♥ (tối đa 12), cảm giác, bảng màu, điều không thích, phong thủy/ngày sinh.
const label = (qid, v) => STYLE_QUESTIONS.find((q) => q.id === qid)?.options?.find((o) => o.v === v)?.label || null;
export function styleTaste(h, p) {
  const st = h.flows.style?.answers || {};
  const liked = (st.photos || []).filter((id) => !(st.rejected || []).includes(id)).map((id) => INSPIRATION.find((x) => x.id === id)).filter(Boolean)
    .slice(0, 12).map((x) => ({ src: local(x.file), caption: x.caption || null })).filter((x) => x.src);
  const pal = PALETTES.find((x) => x.v === st.palette);
  return {
    liked, feeling: label('feeling', st.feeling), palette: pal ? { label: pal.label, colors: pal.colors } : null,
    dislike: (st.dislike || []).map((v) => label('dislike', v)).filter(Boolean),
    fengshui: p?.destiny ? destinyNote(p.destiny) : p?.fengshui?.note || null,
  };
}

// Tóm tắt có cấu trúc (không chứa tệp, không chứa liên hệ).
export async function leadProfile(h) {
  const Brief = await import('./flows/brief.js');
  const c = Brief.compose(h);
  const p = c.p, sp = c.sp;
  const brief = {
    name: c.name, home: c.home, needs: c.needs, note: c.note || null,
    style: p ? { primary: p.primary, secondary: p.secondary || null, colors: p.colors || [], materials: p.materials || [], rooms: (p.rooms || []).slice(0, 8).map((r) => ({ room: r.room, tip: r.tip })), ...styleTaste(h, p) } : null,
    space: sp ? { plan: sp.source?.name || null, summary: sp.summary || null, option: [sp.option, sp.optionName].filter(Boolean).join(' · ') || null, idea: c.opt?.idea || null,
      changes: (c.opt?.changes || []).slice(0, 10).map((x) => ({ room: x.room, change: x.change })),
      issues: (sp.issues || []).filter((i) => !i.nodata).slice(0, 6).map((i) => ({ title: i.title, room: i.room || null, detail: i.detail })) } : null,
    budget: c.budget?.label || null,
    rooms: c.rooms.map(({ room: r, variant: v }) => ({ name: r.name, needs: r.needs || null, keep: r.keep || null, avoid: r.avoid || null, variant: v?.label || null,
      products: (v?.products || []).slice(0, 12).map((x) => [x.sku, x.variantLabel].filter(Boolean).join(' ')) })),
    references: (c.references || []).map((r) => ({ like: r.like || null, dislike: r.dislike || null })),
    // 👍/👎 khách bấm dưới từng kết quả (ảnh 3D, bố trí, ước tính…) — giúp đối tác hiểu đúng ý khách.
    feedback: Object.values(h.feedback || {}).sort((a, b) => a.at - b.at).slice(0, 20).map((f) => ({ kind: f.kind, v: f.v, label: String(f.label || '').slice(0, 80) || null, reason: f.reason || null })),
  };
  let m = [];
  try { m = await media(h, c); } catch (e) { console.warn('lead media', e); }
  return { brief, media: m };
}
