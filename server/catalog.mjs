// Catalog sản phẩm + nhà cung cấp, đọc từ Neon "jega-living" (bảng material_reference_products, ~21k mẫu từ ~68 hãng/NCC).
// CSDL riêng với danh bạ KTS → biến môi trường riêng: CATALOG_DATABASE_URL. Website chỉ đọc (select), không bao giờ ghi.
// Chỉ hiện dòng du_dieu_kien_up = true (cột chấm bởi scripts/db/catalog-eligibility.mjs, luật ở server/catalog-quality.mjs).
// Bảng nhỏ (vài MB khi rút gọn) → nạp một lần vào bộ nhớ, giữ 10 phút; lọc/tìm không dấu chạy trong bộ nhớ (vài ms).
// Lúc server vừa khởi động (Vercel “nguội”), nạp từ bản chụp đóng gói sẵn server/catalog-snapshot.json.gz (~0,2 s)
// thay vì kéo ~10 MB từ Neon (~3 s); 10 phút sau mới làm mới từ CSDL ở nền. Tạo bản chụp: scripts/db/catalog-snapshot.mjs.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { proxied } from './img-proxy.mjs';
import { parsePrice, CATS, fixCategory } from './catalog-quality.mjs';
import { hidesItem } from '../public/js/partner-rules.js';
const PAGE = 24, TTL = 10 * 60 * 1000;
let sql = null, cache = null, loading = null;

export const configured = () => !!process.env.CATALOG_DATABASE_URL;
const UP = 'du_dieu_kien_up is true';
// Gọi Neon qua HTTPS (driver serverless) thay vì mở kết nối TCP bằng pg: không tốn bước bắt tay kết nối
// → lượt đầu ~0,25 s thay vì ~1,5 s, các lượt sau ~50 ms thay vì ~400 ms (đo 16/11/2026).
async function q(text, params = [], options) {
  if (!sql) { const { neon } = await import('@neondatabase/serverless'); sql = neon(process.env.CATALOG_DATABASE_URL); }
  return sql.query(text, params, options);
}

// Kiểm tra kết nối CSDL catalog (server/key-health.mjs).
export const ping = () => q('select 1 as ok');

export async function supplierKeysForIds(ids) {
  if (!configured() || !ids.length) return new Map();
  const rows = await q(
    `select id, source_key from material_reference_products where id = any($1::text[]) and ${UP}`,
    [[...new Set(ids)]],
    { fetchOptions: { signal: AbortSignal.timeout(4000) } },
  );
  return new Map(rows.map(({ id, source_key }) => [String(id), source_key]));
}

// Tìm không dấu: khách hay gõ "gach van go" thay cho "gạch vân gỗ".
export const norm = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

export { CATS };
// Khoảng giá cho bộ lọc (đồng). Mẫu "Liên hệ" không thuộc khoảng nào.
export const PRICES = [['lt1', 'Dưới 1 triệu', 0, 1e6], ['1-5', '1–5 triệu', 1e6, 5e6], ['5-20', '5–20 triệu', 5e6, 2e7], ['gt20', 'Trên 20 triệu', 2e7, Infinity]];
const inPrice = (v, key) => { const b = PRICES.find((x) => x[0] === key); return !b || (v > 0 && v >= b[2] && v < b[3]); };
const priceLabel = (p) => { const n = parsePrice(p); return n ? `${n.toLocaleString('vi-VN')} đ` : 'Liên hệ'; };
const site = (u) => { try { return new URL(u).origin; } catch { return ''; } };
// Hãng ghim lên đầu danh sách sản phẩm (theo thứ tự trong mảng) — ảnh sản phẩm đồng bộ, trang đầu nhìn gọn.
// Nội thất: KUKA Home trước (ảnh và tên chuẩn chỉnh nhất — JEGA chốt 27/11/2026). Mikado không có đồ nội thất nên không chen vào.
const PIN = ['mikado', 'brand-kuka-home'];
const pinRank = (k) => { const i = PIN.indexOf(k); return i < 0 ? PIN.length : i; };
const SQL_PIN = `(case source_key ${PIN.map((k, i) => `when '${k}' then ${i}`).join(' ')} else ${PIN.length} end)`;

// Ảnh lưu dạng tương đối (“/pictures/…”) → ghép với tên miền trang nguồn, không thì trình duyệt tải nhầm từ máy JEGA.
// Hãng chặn hiển thị ảnh chéo trang (An Cường) → đi qua /api/img của JEGA (server/img-proxy.mjs).
const absImg = (u, base) => { if (!u) return ''; try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) && x.hostname ? proxied(x.href) : ''; } catch { return ''; } };
// Chuẩn hóa nhóm hàng theo hãng + tên + đường dẫn nguồn (luật chung ở server/catalog-quality.mjs).
const catOf = (r) => fixCategory(r);
// Thử đồ vào ảnh phòng: nội thất, thiết bị vệ sinh, sàn & ốp. Bỏ máy nước nóng — không đặt vào phòng được.
const TRY_CATS = ['Nội thất', 'Thiết bị vệ sinh', 'Sàn & ốp'], NO_TRY_SUP = ['brand-ariston', 'brand-ao-smith'];
const tryable = (it) => !!it.img && TRY_CATS.includes(it.cat) && !NO_TRY_SUP.includes(it.supplierKey) && !/may nuoc nong|binh nong lanh/.test(it._t || '');
// Một dòng CSDL → mẫu trong bộ nhớ (_n/_t/_s: chuỗi không dấu để tìm; _g: ngành hàng JEGA; _p: giá số).
export const toItem = (r) => ({
  id: r.id, name: r.name, code: r.code && r.code !== 'cur.sku' ? r.code : '', brand: r.brand || r.source_name,
  supplier: r.source_name, supplierKey: r.source_key, cat: catOf(r),
  price: priceLabel(r.price), _p: parsePrice(r.price), size: r.size || '', img: absImg(r.image_url, r.source_url), url: r.source_url,
  _n: norm([r.name, r.code, r.brand].join(' ')), _t: norm(r.name), _g: r.grp || '',
  _s: norm([r.name, r.code, r.brand, r.source_name, r.category, r.size, r.st].join(' ')),
});
// Tìm kiếm theo TỪ: từ ngắn (≤ 3 ký tự: “tủ”, “áo”, “rèm”) phải khớp nguyên từ — trước đây “tu” khớp cả “tường”, “ao” khớp “bảo”, “cao”,
// “rem” khớp “remote”. Từ dài / mã số vẫn khớp một phần (gõ dở mã vẫn ra). Gộp vài cách gọi khác nhau của cùng một món.
const SYN = [[/ tu (?:dung |do )?quan ao /g, ' tu ao '], [/ so fa /g, ' sofa '], [/ ti vi /g, ' tivi ']];
export const canon = (s = '') => { let t = ' ' + norm(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' '; for (const [a, b] of SYN) t = t.replace(a, b); return t; };
const ACCESSORY = / (phu kien|san pham trung bay|bo suu tap|gia bat|he thong) /;
export const hasWord = (t, w) => (w.length <= 3 ? t.includes(' ' + w + ' ') : t.includes(w));
const wordsOf = (text) => [...new Set(canon(text).trim().split(' ').filter(Boolean))].slice(0, 8);
const textOf = (it) => (it._w ||= canon(it._s)), nameOf = (it) => (it._wn ||= canon(it._n));
// Ảnh: anh_hien_thi (đã bỏ logo/ảnh dùng chung, scripts/db/catalog-eligibility.mjs); dòng chưa chấm thì ảnh gốc.
const IMG = 'coalesce(anh_hien_thi, image_url) image_url';
export const LOAD_SQL = `select id, name, code, brand, source_key, source_name, source_url, category, price, ${IMG},
      coalesce(specs->>'Kích thước', specs->>'Quy cách', '') size, specs->>'Ngành hàng theo danh sách JEGA' grp,
      left(coalesce((select string_agg(v.value, ' ') from jsonb_each_text(specs) v
        where v.key not like 'Ngành hàng%' and v.key <> 'Mô tả sản phẩm' and length(v.value) < 80), ''), 220) || ' ' || left(coalesce(description, ''), 80) st
    from material_reference_products where ${UP} order by source_key, id`;
const SNAP = new URL('./catalog-snapshot.json.gz', import.meta.url);
function fromSnapshot() {
  try { const s = JSON.parse(gunzipSync(readFileSync(SNAP))); return { ...build(s.rows), snapshotAt: s.at }; } catch { return null; }
}
const load = async () => build(await q(LOAD_SQL, [], { fetchOptions: { signal: AbortSignal.timeout(12000) } }));
function build(rows) {
  const items = rows.map(toItem);
  // Thứ tự mặc định: hãng ghim (PIN, ảnh đồng bộ) lên đầu; còn lại xen kẽ các hãng (mẫu thứ 1 của mọi hãng, rồi mẫu thứ 2…),
  // ưu tiên có ảnh + có giá.
  const seen = {};
  for (const it of items) it._r = (seen[it.supplierKey] = (seen[it.supplierKey] || 0) + 1);
  items.sort((a, b) => (pinRank(a.supplierKey) - pinRank(b.supplierKey)) || (!a.img - !b.img) || (a._r - b._r) || (!!b._p - !!a._p) || a.supplier.localeCompare(b.supplier));
  const by = new Map();
  for (const it of items) {
    const s = by.get(it.supplierKey) || { key: it.supplierKey, name: it.supplier, count: 0, catN: {}, imgs: [], brands: new Set(), url: site(it.url) };
    s.count++; s.catN[it.cat] = (s.catN[it.cat] || 0) + 1;
    if (it.img && s.imgs.length < 3) s.imgs.push(it.img);
    if (it.brand && it.brand !== it.supplier) s.brands.add(it.brand);
    by.set(it.supplierKey, s);
  }
  const suppliers = [...by.values()].map((s) => {
    const cats = CATS.filter((c) => s.catN[c]).sort((a, b) => s.catN[b] - s.catN[a]);
    return { key: s.key, name: s.name, count: s.count, cat: cats[0], cats, img: s.imgs[0] || '', imgs: s.imgs, brands: [...s.brands].slice(0, 8), url: s.url };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { at: Date.now(), items, suppliers };
}
// Trả về bộ nhớ đệm nếu có; chưa có thì lấy bản chụp; không có bản chụp thì nạp nền và trả null → truy vấn thẳng CSDL cho lượt này.
let snapTried = false;
let retryAt = 0, retryDelay = 0;
function data() {
  if (!cache && !snapTried) { snapTried = true; cache = fromSnapshot(); }
  if (configured() && !loading && Date.now() >= retryAt && (!cache || Date.now() - cache.at > TTL)) {
    loading = load().then((d) => {
      cache = d;
      retryAt = retryDelay = 0;
    }).catch((error) => {
      retryDelay = Math.min(60_000, retryDelay ? retryDelay * 2 : 5000);
      retryAt = Date.now() + retryDelay;
      console.error('catalog load:', error.name);
    }).finally(() => { loading = null; });
  }
  return cache;
}

const FROM = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';
// Giống parsePrice(): “1.093.000” (chấm ngăn nghìn) trước, rồi “8768500” / “8768500.0000”.
const SQL_P = `(nullif(case when price ~ '^[0-9]{1,3}([.][0-9]{3})+$' then replace(price, '.', '')::bigint when price ~ '^[0-9]+([.][0-9]+)?$' then round(price::numeric)::bigint end, 0))`;
// Điều kiện lọc SQL; skip = bỏ một chiều (để đếm facet của chiều đó theo các bộ lọc còn lại, giống nhánh bộ nhớ).
function sqlWhere({ tryon, words, cat, supplier, price, sort }, skip = '') {
  const where = [UP], args = [];
  if (tryon === '1') where.push(`category in (${TRY_CATS.map((c) => "'" + c + "'").join(', ')}) and source_key not in (${NO_TRY_SUP.map((k) => "'" + k + "'").join(', ')}) and translate(lower(name), '${FROM}', '${TO}') not similar to '%(may nuoc nong|binh nong lanh)%' and nullif(coalesce(anh_hien_thi, image_url), '') is not null`);
  const b = PRICES.find((x) => x[0] === price);
  if (b && skip !== 'price') where.push(`${SQL_P} >= ${b[2]}` + (b[3] < Infinity ? ` and ${SQL_P} < ${b[3]}` : ''));
  if (sort && !skip) where.push(`${SQL_P} is not null`);
  if (cat && skip !== 'cat') { args.push(cat); where.push(`category = $${args.length}`); }
  if (supplier && skip !== 'supplier') { args.push(supplier); where.push(`source_key = $${args.length}`); }
  for (const w of words) { args.push(`%${w.replace(/[%_\\]/g, '')}%`); where.push(`translate(lower(name || ' ' || coalesce(code, '') || ' ' || coalesce(brand, '') || ' ' || source_name), '${FROM}', '${TO}') like $${args.length}`); }
  return { w: 'where ' + where.join(' and '), args };
}
// Lượt đầu khi bộ nhớ đệm chưa nạp xong: truy vấn thẳng CSDL, kèm số đếm cho 3 bộ lọc (Thương hiệu / Ngành hàng / Giá).
async function productsSql(f) {
  const { sort, page } = f, { w, args } = sqlWhere(f);
  const [{ n }] = await q(`select count(*)::int n from material_reference_products ${w}`, args);
  const pages = Math.max(1, Math.ceil(n / PAGE)), p = Math.max(1, Math.min(pages, parseInt(page, 10) || 1));
  const fc = (dim, sel) => { const x = sqlWhere(f, dim); return q(`select ${sel} k, count(*)::int n from material_reference_products ${x.w} group by 1`, x.args); };
  const priceCase = `case ${PRICES.map(([k, , lo, hi]) => `when ${SQL_P} >= ${lo}${hi < Infinity ? ` and ${SQL_P} < ${hi}` : ''} then '${k}'`).join(' ')} end`;
  const [rows, cats, sups, prs] = await Promise.all([
    q(`select id, name, code, brand, source_key, source_name, source_url, category, price, ${IMG}, coalesce(specs->>'Kích thước', specs->>'Quy cách', '') size
      from material_reference_products ${w} order by ${sort ? `${SQL_P} ${sort === 'desc' ? 'desc' : 'asc'}, ` : `${SQL_PIN}, `}(image_url is null), row_number() over (partition by source_key order by id), source_name limit ${PAGE} offset ${(p - 1) * PAGE}`, args),
    fc('cat', 'category'), fc('supplier', `source_key || '|' || source_name`), fc('price', priceCase),
  ]);
  const catN = {}; for (const r of cats) { const c = CATS.includes(r.k) ? r.k : 'Khác'; catN[c] = (catN[c] || 0) + r.n; }
  const facets = {
    cats: CATS.map((c) => ({ key: c, n: catN[c] || 0 })),
    suppliers: sups.map((r) => { const [key, ...nm] = r.k.split('|'); return { key, name: nm.join('|'), n: r.n }; }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    prices: PRICES.map(([key, name]) => ({ key, name, n: prs.find((r) => r.k === key)?.n || 0 })),
  };
  return { total: n, page: p, pages, facets, items: rows.map((r) => ({ id: r.id, name: r.name, code: r.code && r.code !== 'cur.sku' ? r.code : '', brand: r.brand || r.source_name,
    supplier: r.source_name, supplierKey: r.source_key, cat: catOf(r), price: priceLabel(r.price), size: r.size, img: absImg(r.image_url, r.source_url), url: r.source_url })) };
}
async function suppliersSql() {
  const rows = await q(`select source_key, source_name, category, count(*)::int n, min(source_url) url,
      (array_agg(coalesce(anh_hien_thi, image_url) order by id) filter (where coalesce(anh_hien_thi, image_url) is not null))[1:3] imgs,
      array_agg(distinct brand) filter (where brand is not null and brand <> source_name) brands
    from material_reference_products where ${UP} group by 1, 2, 3`);
  const by = new Map();
  for (const r of rows) {
    const s = by.get(r.source_key) || { key: r.source_key, name: r.source_name, count: 0, catN: {}, imgs: [], brands: new Set(), url: site(r.url) };
    s.count += r.n; const c = CATS.includes(r.category) ? r.category : 'Khác'; s.catN[c] = (s.catN[c] || 0) + r.n;
    for (const i of r.imgs || []) if (s.imgs.length < 3) s.imgs.push(absImg(i, r.url));
    for (const b of r.brands || []) s.brands.add(b);
    by.set(r.source_key, s);
  }
  return [...by.values()].map((s) => {
    const cats = CATS.filter((c) => s.catN[c]).sort((a, b) => s.catN[b] - s.catN[a]);
    return { key: s.key, name: s.name, count: s.count, cat: cats[0], cats, img: s.imgs[0] || '', imgs: s.imgs, brands: [...s.brands].slice(0, 8), url: s.url };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const pub = ({ _s, _n, _r, _p, _t, _g, _w, _wn, ...it }) => ({...it,priceValue:_p || null});

// ---------- Mẫu gợi ý cho Danh sách bóc tách ----------
// Mỗi loại hạng mục (khóa trùng KIND_RULES ở public/js/data.js) = luật “danh sách trắng” trên tên/danh mục/ngành hàng.
// CSDL lẫn bài viết, dự án mẫu và cả trang rác → chỉ nhận dòng khớp đúng luật, không đoán. Loại chưa có luật
// (sơn, trần, tủ bếp, rèm, thiết bị vệ sinh: CSDL chưa có hàng dùng được) trả rỗng → trình duyệt dùng mẫu dự phòng.
const JUNK = /\?|!|\b(hay quen|hay yeu|bi quyet|luu y|sai lam|cach chon|cach |y tuong|meo |thong bao|blog|team building|ban ca|doi thuong|xn88|no hu|tai sao|nen mua|o dau|kinh nghiem|huong dan|top \d|an tuong|san pham moi|ra mat)/;
const BAD_SUPPLIERS = new Set(['tin tam']);
// Mã hiển thị: bỏ mã rác do công cụ cào để lại (slug URL, biến mẫu, “product”, trùng nguyên tên).
export const cleanCode = (c, name) => (!c || /^[a-z0-9]+(-[a-z0-9]+)+$/.test(c) || /_/.test(c) || /^(product|n\/a|cur\.sku)$/i.test(c) || norm(c) === norm(name) ? '' : c);
const FURN = (it) => it.cat === 'Nội thất' && !!cleanCode(it.code, it.name); // đồ rời: chỉ nhận dòng có mã hàng thật
const KINDS = {
  floor: { noun: 'Sàn', ok: (it) => /^san (go|nhua|spc|vinyl)/.test(it._t) },
  tile: { noun: 'Gạch', ok: (it) => it.cat === 'Sàn & ốp' && !it._g },
  board: { noun: 'Ván', ok: (it) => it._g === 'Gỗ công nghiệp & vật liệu tủ' },
  sofa: { ok: (it) => FURN(it) && /^(ghe )?sofa\b/.test(it._t) && !/may|nhua|ho boi|ngoai troi/.test(it._t) },
  dining: { ok: (it) => FURN(it) && /^ban an\b/.test(it._t) },
  bed: { ok: (it) => FURN(it) && /^giuong\b/.test(it._t) && !/cui|tang|y te|gap|tre em/.test(it._t) },
  rug: { ok: (it) => it.cat === 'Nội thất' && /^tham\b/.test(it._t) && !/tham khao|chui chan|tap|ve sinh|o to|lot ghe/.test(it._t) },
  light: { ok: (it) => it.cat === 'Đèn & điện' && /downlight|am tran/.test(it._t) && !/noi tran|op tran/.test(it._t) },
  hob: { ok: (it) => it.cat === 'Thiết bị bếp' && /^bep (dien )?tu\b|^bep dien\b/.test(it._t) },
  hood: { ok: (it) => /^may hut mui\b/.test(it._t) },
};
export const SUGGEST_KINDS = Object.keys(KINDS);
// Tên quá chung (≤ 3 từ, không số, không mã — vd “Máy Hút Mùi”) thường là trang danh mục, không phải một mẫu cụ thể.
const generic = (it) => it._t.split(' ').length <= 3 && !/\d/.test(it._t) && !cleanCode(it.code, it.name);
// loose = đã có nhãn AI (catalog-tags) loại bỏ trang không phải sản phẩm → không cần luật “tên quá chung” nữa.
export const usable = (it, loose = false) => it.img && it.name.length <= (loose ? 120 : 90) && (loose || !generic(it)) && !JUNK.test(it._t) && !BAD_SUPPLIERS.has(norm(it.supplier));
// Tên chỉ là mã (vd “40502”, “ML 107 T”) → thêm danh từ chỉ loại để khách đọc hiểu.
const label = (k, it) => (KINDS[k].noun && !it._t.includes(norm(KINDS[k].noun)) ? `${KINDS[k].noun} ${it.name}` : it.name);
// Kích thước “60×60”, “600x600mm”, “60 x 60 cm” → cùng khóa “60x60” (quy mm về cm).
const sizes = (s) => [...String(s).matchAll(/(\d{2,4})\s*[x×*]\s*(\d{2,4})/g)].map(([, a, b]) => [+a, +b].map((v) => (v >= 100 && v % 10 === 0 ? v / 10 : v)).join('x'));

// Gợi ý tối đa n mẫu cho một hạng mục. q = tên + thông số hạng mục (vd “Gạch lát nền phòng tắm chống trơn”):
// mẫu khớp nhiều từ của q xếp trước, rồi mẫu có giá; mỗi hãng một mẫu để khách so được nhiều NCC.
const STOP = new Set(['cho', 'va', 'cac', 'loai', 'phong', 'mau', 'theo', 'kich', 'thuoc', 'chuan', 'bo', 'cai', 'chiec']);
// Danh sách mẫu trong bộ nhớ (đợi nạp xong nếu đang nạp) — dùng cho ghép mẫu theo loại + thuộc tính (server/catalog-match.mjs).
export async function catalogItems(partner = null) {
  let d = data();
  if (!d) { await loading; d = cache; }
  if (!d) throw new Error('catalog not loaded');
  return forPartner(d.items, partner);
}
// Trang đối tác white-label: bỏ mẫu của hãng khác thuộc ngành đối tác độc quyền (partner-rules.js hidesItem). Không có đối tác → nguyên danh sách.
export const forPartner = (items, partner) => (partner?.segments?.length ? items.filter((it) => !hidesItem(partner, it)) : items);
// Lượt đầu chưa nạp xong bộ nhớ mà đang ở trang đối tác: chờ nạp (lọc theo ngành cần dữ liệu trong bộ nhớ, không làm bằng SQL).
async function dataFor(partner) {
  let d = data();
  if (!d && partner?.segments?.length) { await loading; d = cache; }
  return d;
}
export async function suggestProducts({ kind = '', q: text = '', n = 3 } = {}, partner = null) {
  const rule = KINDS[kind];
  if (!rule) return { status: 200, body: { kind, items: [] } };
  let d = data();
  if (!d) { await loading; d = cache; }
  if (!d) throw new Error('catalog not loaded');
  return { status: 200, body: { kind, items: rankSuggest(forPartner(d.items, partner), { kind, q: text, n }) } };
}
// Phần thuần (không gọi CSDL) để kiểm thử: items = dòng đã qua toItem().
export function rankSuggest(items, { kind, q: text = '', n = 3 }) {
  const rule = KINDS[kind]; if (!rule) return [];
  // Bỏ danh từ chỉ loại (“gạch”, “sàn”…): mẫu nào cũng thuộc loại đó, giữ lại thì mẫu có chữ ấy trong tên được cộng điểm oan.
  const noun = norm(rule.noun || '');
  const words = [...new Set(norm(text).split(' ').filter((w) => w.length > 1 && w !== noun && !STOP.has(w) && !/\d/.test(w)))].slice(0, 10);
  const want = sizes(text);
  const score = (it) => words.filter((w) => it._s.includes(w)).length + (want.length && sizes(`${it.size} ${it.name}`).some((z) => want.includes(z)) ? 3 : 0);
  const xs = items.filter((it) => usable(it) && rule.ok(it))
    .map((it, i) => [score(it), !!it._p, i, it])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]).map((x) => x[3]);
  const out = [], seen = new Set();
  for (const it of xs) { if (seen.has(it.supplierKey)) continue; seen.add(it.supplierKey); out.push(it); if (out.length >= n) break; }
  for (const it of xs) { if (out.length >= n) break; if (!out.includes(it)) out.push(it); } // ít hãng → bù mẫu khác cùng hãng
  return out.map((it) => ({
    key: `db:${it.id}`, sku: cleanCode(it.code, it.name), name: label(kind, it), brand: it.brand, supplier: it.supplier,
    supplierKey: it.supplierKey, img: it.img, url: it.url, price: it.price, size: it.size, real: true, db: true,
  }));
}
// Lọc theo từ khóa + danh mục + hãng + khoảng giá; sort = '' (phù hợp) | 'asc' | 'desc' (chỉ mẫu có giá).
// facets: số mẫu theo từng danh mục / hãng / khoảng giá, mỗi nhóm tính với các bộ lọc còn lại → chip nào bấm vào cũng ra kết quả.
export async function listProducts({ tryon = '', q: text = '', cat = '', supplier = '', price = '', sort = '', page = 1 } = {}, partner = null) {
  const words = wordsOf(text), phrase = ' ' + words.join(' ') + ' ';
  if (cat && !CATS.includes(cat)) cat = '';
  supplier = String(supplier || ''); if (!PRICES.some((x) => x[0] === price)) price = ''; if (sort !== 'asc' && sort !== 'desc') sort = '';
  const d = await dataFor(partner);
  if (!d) return { status: 200, body: await productsSql({ tryon, words, cat, supplier, price, sort, page }) };
  const visible = forPartner(d.items, partner);
  const all = tryon === '1' ? visible.filter(tryable) : visible;
  const base = all.filter((it) => words.every((w) => hasWord(textOf(it), w)));
  // Khách tìm đúng ngành đối tác độc quyền mà đối tác chưa có mẫu → báo để giao diện hiện "Nhờ <đối tác> tìm mẫu tương tự" (B4).
  // = có mẫu hãng khác cùng ngành khớp từ khóa (đã bị ẩn) mà trong kết quả không có mẫu nào của chính đối tác.
  const own = (it) => (partner?.supplierKeys || []).includes(it.supplierKey);
  const partnerGap = !!partner?.segments?.length && words.length > 0 && !base.some(own) && d.items.some((it) => hidesItem(partner, it) && words.every((w) => hasWord(textOf(it), w)));
  const okC = (it) => !cat || it.cat === cat, okS = (it) => !supplier || it.supplierKey === supplier, okP = (it) => !price || inPrice(it._p, price);
  const cats = {}, sups = new Map(), prices = {};
  for (const it of base) {
    const c = okC(it), s = okS(it), p = okP(it);
    if (s && p) cats[it.cat] = (cats[it.cat] || 0) + 1;
    if (c && p) { const o = sups.get(it.supplierKey) || { key: it.supplierKey, name: it.supplier, n: 0 }; o.n++; sups.set(it.supplierKey, o); }
    if (c && s && it._p) { const k = PRICES.find((x) => inPrice(it._p, x[0]))?.[0]; if (k) prices[k] = (prices[k] || 0) + 1; }
  }
  const facets = {
    cats: CATS.map((c) => ({ key: c, n: cats[c] || 0 })),
    suppliers: [...sups.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    prices: PRICES.map(([key, name]) => ({ key, name, n: prices[key] || 0 })),
  };
  let xs = base.filter((it) => okC(it) && okS(it) && okP(it));
  if (sort) xs = xs.filter((it) => it._p).sort((a, b) => (sort === 'asc' ? a._p - b._p : b._p - a._p));
  // Khớp ngay trong tên (đủ cụm > đủ từ) xếp trước khớp ở thông số/mô tả.
  else if (words.length) {
    // Đủ cụm trong tên > đủ cụm ở thông số > đủ từ trong tên > còn lại.
    // Phụ kiện / hàng trưng bày / bộ sưu tập xếp sau món chính, trừ khi khách gõ đúng chữ đó.
    const acc = ACCESSORY.test(phrase) ? null : ACCESSORY;
    const score = (it) => (nameOf(it).includes(phrase) ? 3 : textOf(it).includes(phrase) ? 2 : words.every((w) => hasWord(nameOf(it), w)) ? 1 : 0) - (acc && acc.test(nameOf(it)) ? 0.5 : 0);
    xs = xs.map((it, i) => [score(it), i, it]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]);
  }
  const pages = Math.max(1, Math.ceil(xs.length / PAGE)), p = Math.max(1, Math.min(pages, parseInt(page, 10) || 1));
  return { status: 200, body: { total: xs.length, page: p, pages, items: xs.slice((p - 1) * PAGE, p * PAGE).map(pub), facets, ...(partnerGap ? { partnerGap: true } : {}) } };
}

// Chi tiết một mẫu (mở khi khách bấm vào thẻ): ảnh phụ, ảnh phối cảnh, thông số và mô tả đã thu thập từ trang hãng.
// Bỏ các khóa nội bộ của công cụ cào; giá trị quá dài cắt bớt; giải mã &lt; &gt; &amp; còn sót.
const HIDE_SPEC = /^(Mô tả sản phẩm|Mô tả từ nguồn|Ngành hàng theo danh sách JEGA|Mã tham chiếu|Tiêu chí|Tên sản phẩm|Giá sản phẩm|Tình trạng|Mã|Thương hiệu trên trang nguồn|\d+|[+-]?\d+ ?°C)$/i;
const unent = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
export function productDetail(r) {
  const img = absImg(r.image_url, r.source_url);
  // anh_phu_hien_thi: ảnh phụ đã bỏ logo/ảnh dùng chung (catalog-eligibility.mjs); dòng chưa chấm thì gom ảnh gốc.
  const raw = Array.isArray(r.anh_phu_hien_thi) ? [r.image_url, ...r.anh_phu_hien_thi] : [r.image_url, ...(Array.isArray(r.gallery_urls) ? r.gallery_urls : []), r.scene_image_url];
  const gallery = [...new Set(raw.map((u) => absImg(u, r.source_url)).filter(Boolean))].slice(0, 8);
  const specs = Object.entries(r.specs || {}).filter(([k, v]) => v && !HIDE_SPEC.test(k.trim()) && String(v).length < 300)
    .map(([k, v]) => [/^[\p{Lu}\s]+$/u.test(k) ? k.charAt(0) + k.slice(1).toLowerCase() : k, unent(v)]).slice(0, 24); // “KÍCH THƯỚC” → “Kích thước”
  const desc = unent(r.description || r.specs?.['Mô tả sản phẩm'] || r.specs?.['Mô tả từ nguồn'] || '').slice(0, 1200);
  const code = cleanCode(r.code && r.code !== 'cur.sku' ? r.code : '', r.name);
  return { id: r.id, name: r.name, code, brand: r.brand || r.source_name, supplier: r.source_name, supplierKey: r.source_key,
    cat: catOf(r), price: priceLabel(r.price), img, gallery, specs, desc, url: r.source_url };
}
export async function getProduct(id, partner = null) {
  if (!id) return { status: 400, body: { error: 'missing_id' } };
  if (partner?.segments?.length) { const it = (await dataFor(partner))?.items.find((p) => String(p.id) === String(id)); if (it && hidesItem(partner, it)) return { status: 404, body: { error: 'not_found' } }; }
  if(!configured()) {const item=data()?.items.find(p=>String(p.id)===String(id));return item?{status:200,body:{...pub(item),snapshot:true}}:{status:404,body:{error:'not_found'}};}
  const [r] = await q(`select id, name, code, brand, source_key, source_name, source_url, category, price, ${IMG}, anh_phu_hien_thi, gallery_urls, scene_image_url, specs, description
    from material_reference_products where id = $1 and ${UP}`, [String(id)]);
  return r ? { status: 200, body: productDetail(r) } : { status: 404, body: { error: 'not_found' } };
}

export async function listSuppliers(partner = null) {
  let suppliers = data()?.suppliers || await suppliersSql();
  // Trang đối tác: bỏ hãng/NCC có hàng thuộc ngành đối tác độc quyền (đối thủ cùng ngành), trừ chính đối tác.
  if (partner?.segments?.length) {
    const d = await dataFor(partner), rivals = new Set((d?.items || []).filter((it) => hidesItem(partner, it)).map((it) => it.supplierKey));
    suppliers = suppliers.filter((s) => !rivals.has(s.key));
  }
  return { status: 200, body: { count: suppliers.length, suppliers } };
}

export const guard = async (fn) => {
  if (!configured() && !data()) return { status: 503, body: { error: 'catalog_not_configured' } };
  try { return await fn(); } catch (e) { console.error('catalog:', e.message); return { status: 500, body: { error: 'db_error' } }; }
};
