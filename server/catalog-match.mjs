// Ghép mẫu cho Danh sách bóc tách: mỗi dòng → 3 phương án thật trong catalog.
// Dòng bóc tách và sản phẩm dùng CHUNG một bộ từ vựng (public/js/product-types.js):
//   dòng: ptype + attrs + must + terms (AI bóc tách gắn) · sản phẩm: type + attrs (scripts/db/catalog-tags.mjs gắn).
// Cách ghép:
//   1. Lọc cứng theo loại (dòng chưa có loại → các loại thường gặp của nhóm bóc tách).
//   2. Chấm điểm: thuộc tính khớp (kích thước nặng nhất) + từ khóa/cách gọi + độ giống nghĩa (vector chữ) + độ giống ảnh
//      (ảnh khoanh trên phối cảnh ↔ ảnh sản phẩm, vector ảnh) — vector từ scripts/db/catalog-embed.mjs + gemini-embedding-2.
//   3. Tiêu chí `must` không khớp → loại; không đủ 3 mẫu thì nới dần (lấy thêm mẫu gần nhất).
//   4. Chọn 3 mẫu khác NCC, ưu tiên trải nhiều khoảng giá để khách có lựa chọn thật.
// Chưa có file nhãn (chưa chạy catalog-tags) → dùng luật cũ (rankSuggest theo kindOf) để không hỏng gì.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { catalogItems, usable, cleanCode, norm, rankSuggest, SUGGEST_KINDS } from './catalog.mjs';
import { TYPE_IDS, ATTR_KEYS, typeLabel, typesOfGroup, sizeKeys } from '../public/js/product-types.js';
import { kindOf } from '../public/js/data.js';
import { embed, queryText, unit, cosAt, norm2, DIMS, EMBED_MODEL } from './gemini-embed.mjs';
import { keys as geminiKeys } from './boq-detect.mjs';
import { record } from './usage.mjs';

const TAGS = new URL('./catalog-tags.json.gz', import.meta.url), VISION = new URL('./catalog-vision.json.gz', import.meta.url), VEC = new URL('./catalog-vec.json.gz', import.meta.url);
export const MAX_ITEMS = 80, MAX_IMGS = 40, IMG_MAX_B64 = 400 * 1024;
let IDX = null;

// Nạp nhãn + vector một lần (file đóng gói kèm website). Thiếu file → null (dùng luật cũ / bỏ phần vector).
export function loadIndex(force = false) {
  if (IDX && !force) return IDX;
  const idx = { tags: null, vec: null };
  try { if (existsSync(TAGS)) idx.tags = JSON.parse(gunzipSync(readFileSync(TAGS))).tags; } catch (e) { console.error('catalog-tags:', e.message); }
  // Thuộc tính AI nhìn ảnh mẫu (scripts/db/catalog-tags-vision.mjs): chỉ điền khóa nhãn chữ còn trống.
  try {
    if (idx.tags && existsSync(VISION)) for (const [id, v] of Object.entries(JSON.parse(gunzipSync(readFileSync(VISION))).tags || {})) {
      const t = idx.tags[id]; if (!t || !v?.a) continue;
      for (const [k, val] of Object.entries(v.a)) if (val && !t.a?.[k]) (t.a ||= {})[k] = val;
    }
  } catch (e) { console.error('catalog-vision:', e.message); }
  try {
    if (existsSync(VEC)) {
      const v = JSON.parse(gunzipSync(readFileSync(VEC)));
      if (v.dims === DIMS) {
        const T = Buffer.from(v.t, 'base64'), I = Buffer.from(v.i, 'base64');
        const t = new Int8Array(T.buffer, T.byteOffset, T.length), i = new Int8Array(I.buffer, I.byteOffset, I.length);
        const pos = new Map(v.ids.map((id, k) => [id, k]));
        const tn = new Float32Array(v.ids.length), inn = new Float32Array(v.ids.length);
        for (let k = 0; k < v.ids.length; k++) { tn[k] = norm2(t, k * DIMS); inn[k] = norm2(i, k * DIMS); }
        idx.vec = { pos, t, i, tn, inn };
      }
    }
  } catch (e) { console.error('catalog-vec:', e.message); }
  return (IDX = idx);
}
export const setIndex = (idx) => { IDX = idx; }; // kiểm thử

const STOP = new Set(['cho', 'va', 'cac', 'loai', 'phong', 'mau', 'theo', 'kich', 'thuoc', 'chuan', 'bo', 'cai', 'chiec', 'co', 'mot', 'hai', 'ba', 'kieu', 'dang', 'mau', 'sac', 'be', 'mat']);
const words = (s) => [...new Set(norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w.length > 1 && !STOP.has(w)))];
// Tên chỉ là mã (vd “9743”, “ML 107 T”) → thêm tên loại cho khách đọc hiểu (“Gạch ốp lát 9743”).
const shortType = (t) => typeLabel(t).split(/[(,/]/)[0].trim();
const display = (it, t) => (!/[a-zà-ỹ]{3,}/i.test(it.name) && t && t !== 'other' ? `${shortType(t)} ${it.name}` : it.name);

// Dòng bóc tách → loại cần tìm. Có ptype thì dùng; không có thì các loại của nhóm (vd “Đồ rời” → sofa, giường…).
// AI đã nói rõ 'other' (không thuộc loại nào) → KHÔNG đoán theo nhóm: để trống cho NCC đề xuất, còn hơn gợi ý lạc loại.
export function wantTypes(item) {
  const t = fixType(item);
  if (t === 'other') return [];
  if (TYPE_IDS.includes(t)) return [t];
  return typesOfGroup(item.group);
}
// Dòng bóc tách trước 27/11 còn mang loại cũ 'aircon' = “điều hòa, quạt, thông gió” → quạt trần bị gợi ý điều hòa. Sửa theo tên dòng.
const itemText = (it) => ' ' + norm([it.desc, ...(it.terms || [])].join(' ')).replace(/[^a-z0-9]+/g, ' ') + ' ';
export function fixType(item) {
  const t = item.ptype;
  if ((t === 'aircon' || !t || t === 'other') && / quat /.test(itemText(item)) && !/ dieu hoa | may lanh /.test(itemText(item))) return 'fan';
  return t;
}
// Loại con: dòng ghi rõ loại con (quạt TRẦN, điều hòa ÂM TRẦN…) → mẫu phải cùng loại con, không lấp chỗ bằng loại con khác.
const SUBKIND = {
  fan: [['tran'], ['dung', 'cay'], ['treo tuong'], ['thong gio', 'hut gio'], ['ban', 'de ban'], ['cam tay']],
  aircon: [['treo tuong'], ['am tran', 'cassette'], ['giau tran', 'noi ong gio'], ['tu dung'], ['di dong']],
  pendant_light: [['chum'], ['tha']],
};
export function subkindOk(type, item, it) {
  const subs = SUBKIND[type]; if (!subs) return true;
  const want = itemText(item), hay = ' ' + norm(it.name).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const need = subs.filter((alts) => alts.some((w) => want.includes(' ' + w + ' ')));
  return need.every((alts) => alts.some((w) => hay.includes(' ' + w + ' ')));
}

const band = (p) => (!p ? -1 : p < 1e6 ? 0 : p < 5e6 ? 1 : p < 2e7 ? 2 : 3);
// ---------- Mức ngân sách khách chọn → ưu tiên mẫu cùng tầm giá (chỉ để xếp hạng, KHÔNG hiện nhãn cho khách) ----------
// Không cần thêm trường vào CSDL: tầm giá tính tự động theo giá có sẵn, CHIA THEO TỪNG LOẠI sản phẩm
// (sofa rẻ ≠ gạch rẻ): 1/3 giá thấp nhất của loại = 'save', 1/3 giữa = 'balance', 1/3 cao = 'premium'. Mẫu giá “Liên hệ” → trung lập.
export const LEVEL_IDS = ['save', 'balance', 'premium'];
const TIER_CACHE = new WeakMap();
export function priceTiers(products, tags) {
  let m = TIER_CACHE.get(products);
  if (m && m.tags === tags) return m.cuts;
  const by = new Map();
  for (const it of products) { const t = tags[it.id]?.t; if (t && it._p > 0) (by.get(t) || by.set(t, []).get(t)).push(it._p); }
  const cuts = new Map();
  for (const [t, ps] of by) { if (ps.length < 6) continue; ps.sort((a, b) => a - b); cuts.set(t, [ps[Math.floor(ps.length / 3)], ps[Math.floor((2 * ps.length) / 3)]]); }
  TIER_CACHE.set(products, { tags, cuts });
  return cuts;
}
const tierOf = (cuts, t, p) => { const c = cuts?.get(t); if (!c || !(p > 0)) return -1; return p < c[0] ? 0 : p < c[1] ? 1 : 2; };

// Phần thuần để kiểm thử: items = mẫu catalog (toItem), tags = { id: { t, a } }, q = { t?: Float32Array, i?: Float32Array } vector câu hỏi.
export function rankMatch(products, tags, item, { vec = null, q = {}, n = 3, level = null, tiers = null } = {}) {
  const want = LEVEL_IDS.indexOf(level), cuts = want >= 0 ? (tiers || priceTiers(products, tags)) : null;
  const types = new Set(wantTypes(item));
  if (!types.size) return [];
  const attrs = item.attrs || {}, must = new Set(item.must || []);
  const wantSize = sizeKeys(attrs.size || [item.spec, item.desc].filter(Boolean).join(' ')); // AI đã tách kích thước thì chỉ tin nó
  const attrW = Object.fromEntries(ATTR_KEYS.filter((k) => k !== 'size' && attrs[k]).map((k) => [k, words(attrs[k])]));
  const typeWords = new Set(words([...types].map(typeLabel).join(' ')));
  const kw = words([...(item.terms || []), ...(item.keywords || []), item.desc].join(' ')).filter((w) => !typeWords.has(w)).slice(0, 14);
  const scored = [];
  for (const it of products) {
    const tg = tags[it.id];
    if (!tg || tg.t === 'not_product' || !types.has(tg.t) || !usable(it, true) || !subkindOk(tg.t, item, it)) continue;
    let s = 0, fail = false;
    const why = [];
    // Kích thước: khớp +3; cả hai cùng ghi mà lệch −1,5 (và loại nếu là tiêu chí bắt buộc).
    if (wantSize.length) {
      const have = sizeKeys([tg.a?.size, it.size, it.name].filter(Boolean).join(' '));
      if (have.some((z) => wantSize.includes(z))) { s += 3; why.push('size'); } else if (have.length) { s -= 1.5; if (must.has('size')) fail = true; } else if (must.has('size')) s -= 0.5;
    }
    // Thuộc tính khác: tỉ lệ từ khớp (giá trị thuộc tính của mẫu + tên/thông số mẫu) × 1,5.
    for (const [k, ws] of Object.entries(attrW)) {
      if (!ws.length) continue;
      const hay = norm(tg.a?.[k] || '') + ' ' + it._s;
      const r = ws.filter((w) => hay.includes(w)).length / ws.length;
      // Có ảnh khoanh để so → màu/họa tiết tin ảnh hơn chữ (tên mẫu hay ghi màu của biến thể khác với ảnh trong kho).
      const wk = q.i && (k === 'color' || k === 'pattern') ? 0.5 : 1.5;
      s += wk * r; if (r >= 0.5) why.push(k);
      if (must.has(k) && r === 0) fail = true;
    }
    s += Math.min(1.5, 0.25 * kw.filter((w) => it._s.includes(w)).length);
    let ct = null, ci = null;
    if (vec) {
      const k = vec.pos.get(it.id);
      if (k != null) {
        if (q.t) ct = cosAt(q.t, vec.t, k, vec.tn);
        if (q.i && vec.inn[k]) ci = cosAt(q.i, vec.i, k, vec.inn);
      }
    }
    if (it._p) s += 0.3;
    scored.push({ it, t: tg.t, s, fail, why, ct, ci });
  }
  // Độ giống (chữ/ảnh) của các mẫu cùng loại chỉ chênh nhau rất ít (vd ảnh 0,50–0,74) → chấm theo VỊ TRÍ trong nhóm ứng viên:
  // mẫu giống nhất = 1, mẫu ở mức trung vị trở xuống = 0. Nhờ vậy mẫu trông giống ảnh khoanh thật sự được đẩy lên đầu.
  const rel = (key, w, tag) => {
    const xs = scored.map((x) => x[key]).filter((v) => v != null).sort((a, b) => a - b);
    if (xs.length < 2) return;
    const med = xs[Math.floor(xs.length / 2)], max = xs[xs.length - 1];
    for (const x of scored) if (x[key] != null && max > med) { const r = Math.max(0, (x[key] - med) / (max - med)); x.s += w * r; if (tag && r >= 0.6) x.why.push(tag); }
  };
  rel('ct', 4);
  rel('ci', 9, 'look');
  scored.sort((a, b) => b.s - a.s);
  const ok = scored.filter((x) => !x.fail);
  const pool = ok.length >= n ? ok : [...ok, ...scored.filter((x) => x.fail)];
  return pick(pool, n, cuts ? { cuts, want } : null).map(({ it, t, why, fail }) => ({
    key: `db:${it.id}`, sku: cleanCode(it.code, it.name), name: display(it, t), brand: it.brand, supplier: it.supplier,
    supplierKey: it.supplierKey, img: it.img, url: it.url, price: it.price, size: it.size, real: true, db: true, ptype: t, why, loose: fail || undefined,
  }));
}
// Chọn n mẫu: SÁT SẢN PHẨM TRƯỚC, giá/ngân sách SAU.
//   1. Nhóm sát nhất = các mẫu kém mẫu tốt nhất ≤ NEAR điểm (độ giống coi như ngang nhau). Không đủ n mẫu thì lấy thêm theo điểm.
//   2. Trong nhóm đó mới xét giá: khách đã chọn mức ngân sách → ưu tiên mẫu đúng tầm giá (rồi tầm kề bên);
//      chưa chọn → trải khoảng giá để khách có lựa chọn; ưu tiên NCC khác. Hết nhóm sát thì lấy theo điểm.
const NEAR = 1.5;
function pick(pool, n, budget = null) {
  if (!pool.length) return [];
  // Mẫu trượt tiêu chí bắt buộc (fail) chỉ dùng để lấp chỗ trống, không được giành chỗ nhờ giá.
  let near = pool.filter((x) => !x.fail && x.s >= pool[0].s - NEAR);
  if (near.length < n) near = pool.filter((x) => !x.fail).slice(0, n);   // mẫu trượt vẫn lấp chỗ sau cùng, theo điểm
  const fit = (x) => { if (!budget) return 0; const tr = tierOf(budget.cuts, x.t, x.it._p); return tr < 0 ? -1 : -Math.abs(tr - budget.want); };
  const out = [];
  while (out.length < n) {
    const rest = near.filter((x) => !out.includes(x));
    if (!rest.length) { const more = pool.filter((x) => !out.includes(x)); if (!more.length) break; out.push(more[0]); continue; }
    const sup = new Set(out.map((x) => x.it.supplierKey)), bands = new Set(out.map((x) => band(x.it._p)));
    const key = (x) => [
      budget ? fit(x) : 0,                                              // đúng tầm ngân sách (0) > lệch 1 bậc (−1) > lệch 2 bậc / không rõ giá
      !budget && out.length && x.it._p && !bands.has(band(x.it._p)) ? 1 : 0, // chưa chọn ngân sách: khoảng giá chưa có
      sup.has(x.it.supplierKey) ? 0 : 1,                                 // NCC khác
      x.s,                                                               // cuối cùng: điểm sát sản phẩm
    ];
    const cmp = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i]; return 0; };
    out.push(rest.slice().sort(cmp)[0]);
  }
  return out;
}

// ---------- Vector câu hỏi (Gemini) ----------
const QCACHE = new Map(); // chữ câu hỏi → Float32Array (giữ tối đa 2000)
const qtext = (it) => queryText([typeLabel(it.ptype) || it.group, it.desc, it.spec, ...Object.values(it.attrs || {}), ...(it.terms || [])].filter(Boolean).join('. '));
async function embedQueries(items, ip) {
  const ks = geminiKeys(); if (!ks.length) return { t: [], i: [] };
  const texts = items.map(qtext), needT = [...new Set(texts.filter((x) => !QCACHE.has(x)))];
  const imgs = items.map((it, k) => (it.img ? k : -1)).filter((k) => k >= 0);
  const outI = [];
  let est = { text: 0, images: 0 };
  for (const key of ks) {
    try {
      if (needT.length) {
        const vs = await embed(needT.map((text) => ({ text })), key, { timeout: 12000 });
        needT.forEach((x, j) => { if (vs[j]) { QCACHE.set(x, unit(vs[j])); est.text += Math.ceil(x.length / 3.5); } });
        needT.length = 0;
        while (QCACHE.size > 2000) QCACHE.delete(QCACHE.keys().next().value);
      }
      for (let k = outI.length; k < imgs.length; k += 6) {
        const b = imgs.slice(k, k + 6);
        const vs = await embed(b.map((j) => ({ image: items[j].img })), key, { timeout: 15000 });
        b.forEach((j, m) => { outI[k + m] = unit(vs[m]); }); est.images += b.length;
      }
      break;
    } catch (e) {
      console.error('[catalog-match] embed', e.status, e.message);
      if (e.status !== 429) break; // hết hạn mức khóa miễn phí → thử khóa trả phí
    }
  }
  if (est.text || est.images) record({ route: 'match', provider: 'gemini-embed', model: EMBED_MODEL, usage: est, ip }).catch(() => {});
  const byItem = new Map(imgs.map((j, k) => [j, outI[k]]));
  return { t: texts.map((x) => QCACHE.get(x) || null), i: items.map((_, k) => byItem.get(k) || null) };
}

// Làm sạch đầu vào từ trình duyệt.
const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
export function cleanInput(body, { allowImg = false } = {}) {
  if (!body || !Array.isArray(body.items)) return null;
  let nImg = 0;
  return body.items.slice(0, MAX_ITEMS).map((x) => {
    const attrs = {}; for (const k of ATTR_KEYS) { const v = s(x?.attrs?.[k], 60).trim(); if (v) attrs[k] = v; }
    const okImg = allowImg && x?.img && /^image\/(jpeg|png|webp)$/.test(x.img.mime) && typeof x.img.data === 'string' && x.img.data.length <= IMG_MAX_B64 && /^[A-Za-z0-9+/=]+$/.test(x.img.data.slice(0, 200)) && nImg++ < MAX_IMGS;
    return {
      id: s(x?.id, 40), group: s(x?.group, 40), desc: s(x?.desc, 120), spec: s(x?.spec, 200),
      ptype: TYPE_IDS.includes(x?.ptype) ? x.ptype : null, attrs,
      must: (Array.isArray(x?.must) ? x.must : []).filter((k) => attrs[k]).slice(0, 2),
      terms: (Array.isArray(x?.terms) ? x.terms : []).slice(0, 4).map((t) => s(t, 40)),
      keywords: (Array.isArray(x?.keywords) ? x.keywords : []).slice(0, 6).map((t) => s(t, 30)),
      img: okImg ? { mime: x.img.mime, data: x.img.data } : null,
    };
  });
}

// Giới hạn lượt theo IP (mọi người): khách thường chỉ cần 1–3 lượt mỗi lần xem danh sách bóc tách.
const MATCH_WINDOW = 10 * 60e3, MATCH_MAX = Number(process.env.CATALOG_MATCH_PER_10MIN) || 60, matchHits = new Map();
export function matchAllowed(ip = '?') {
  const now = Date.now(), arr = (matchHits.get(ip) || []).filter((t) => now - t < MATCH_WINDOW);
  if (arr.length >= MATCH_MAX) { matchHits.set(ip, arr); return false; }
  arr.push(now); matchHits.set(ip, arr);
  if (matchHits.size > 5000) for (const [k, v] of matchHits) if (!v.some((t) => now - t < MATCH_WINDOW)) matchHits.delete(k);
  return true;
}

// POST /api/catalog/match { items: [...] } → { items: [{ id, items: [3 mẫu] }], mode: 'tags' | 'rules' }
// Khách chưa đăng nhập cũng được so ẢNH + nghĩa (Gemini) như khách đã đăng nhập: họ chỉ tới được đây sau lượt AI dùng thử,
// lượt sau đã bị yêu cầu đăng nhập — ghép kém thì mất khách. Chống lạm dụng bằng giới hạn lượt theo IP (matchAllowed).
// partner: trang đối tác white-label → chỉ ghép trong các mẫu còn lại sau khi bỏ hãng cùng ngành với đối tác (catalog.mjs forPartner).
export async function matchItems(body, { allowImg = true, ip, partner = null } = {}) {
  if (!matchAllowed(ip || '?')) return { status: 429, body: { error: 'rate_limit', message: 'Bạn thao tác hơi nhiều, thử lại sau ít phút nhé.' } };
  const items = cleanInput(body, { allowImg });
  if (!items) return { status: 400, body: { error: 'bad_input' } };
  const level = LEVEL_IDS.includes(body.level) ? body.level : null;
  const products = await catalogItems(partner);
  const idx = loadIndex();
  if (!idx.tags) {
    // Chưa gắn nhãn catalog → luật cũ theo kindOf.
    return { status: 200, body: { mode: 'rules', items: items.map((it) => {
      const kind = kindOf(it); const q = [it.desc, it.spec].filter(Boolean).join(' ');
      return { id: it.id, items: kind && SUGGEST_KINDS.includes(kind) ? rankSuggest(products, { kind, q, n: 5 }) : [] };
    }) } };
  }
  const useVec = !!idx.vec;
  const qv = useVec ? await embedQueries(items, ip) : { t: [], i: [] };
  return { status: 200, body: { mode: useVec ? 'vector' : 'tags', items: items.map((it, k) => ({
    id: it.id, items: rankMatch(products, idx.tags, it, { vec: idx.vec, q: { t: qv.t[k], i: qv.i[k] }, n: 5, level, tiers: level ? priceTiers(products, idx.tags) : null }),
  })) } };
}
