// Đọc thông tin bộ combo từ đường dẫn sản phẩm (MOHO Haravan .js, Shopify .json, SHOME HTML, JSON-LD/OG, dự phòng Gemini).
// Dùng chung cho: scripts/refresh-collection-prices.mjs, Admin thêm/cập nhật giá, NCC dán link đăng combo.
import { safeUrl } from './supplier.mjs';
import { safeFetch } from '../safe-fetch.mjs';
import { normalizeRoom, parseItemsFromText } from '../../public/js/combo-rules.js';
import * as gemini from '../providers/gemini.mjs';

const decode = (s) => String(s || '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const fixUrl = (u, base) => {
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  try { return new URL(u, base).href; } catch { return ''; }
};

// Link do NCC/admin dán: chỉ gọi tới máy chủ công khai, kiểm tra lại từng bước redirect (server/safe-fetch.mjs).
async function fetchWithTimeout(url, ms = 12000) {
  const r = await safeFetch(url, {
    ms,
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      accept: 'application/json,text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
  });
  if (!r) throw new Error('unsafe_url');
  return r;
}

// Trích giá VNĐ từ chuỗi mô tả / tên / tên file ảnh SHOME (vd "8.490k", "11_490", "24.042.500", "45.797.500K").
export function parsePriceFromHint(...texts) {
  const s = texts.filter(Boolean).join(' ');
  // 1) Dạng đầy đủ hàng triệu: 24.042.500 hoặc 45.797.500
  const full = s.match(/(\d{1,2})\.(\d{3})\.(\d{3})/);
  if (full) {
    const v = Number(full[1] + full[2] + full[3]);
    if (v >= 1_000_000 && v <= 500_000_000) return v;
  }
  // 2) Dạng "8.490k" / "19.953k" / "15.990" (nghìn đồng)
  const kMatch = s.match(/(\d{1,2})[._](\d{3})\s*[kK]?\b/);
  if (kMatch) {
    const v = Number(kMatch[1] + kMatch[2]) * 1000;
    if (v >= 1_000_000 && v <= 200_000_000) return v;
  }
  return null;
}

// Parse Haravan / Shopify JSON product object (.js / .json)
export function parseHaravanProduct(p, url) {
  if (!p || !p.title) return null;
  // Haravan (như MOHO) trả price & compare_at_price = VND × 100.
  const variants = Array.isArray(p.variants) ? p.variants : [];
  const rawMin = Number(p.price_min || p.price || variants[0]?.price || 0);
  const rawCmp = Number(p.compare_at_price_max || p.compare_at_price || variants[0]?.compare_at_price || 0);
  // Kiểm tra bội số 100 (Haravan/Shopify): nếu > 100_000_000 và chia hết cho 100 → chia 100
  const normPrice = (v) => {
    if (!Number.isFinite(v) || v <= 0) return null;
    // Haravan lưu giá ×100. Tên miền riêng không nhận ra được: chỉ chia khi ≥ 500 triệu (bộ nội thất thật hiếm khi tới mức này),
    // để bộ thật giá 100–499 triệu chẵn trăm không bị chia nhầm còn 1–5 triệu.
    if (v >= 500_000_000 && v % 100 === 0) return Math.round(v / 100);
    if (v >= 10_000_000 && /moho\.com\.vn|hstatic|haravan/i.test(String(url))) return Math.round(v / 100);
    return Math.round(v);
  };
  const priceVnd = normPrice(rawMin);
  const listPriceVnd = normPrice(rawCmp);
  const imgs = (Array.isArray(p.images) ? p.images : [])
    .map((im) => fixUrl(typeof im === 'string' ? im : im?.src, url))
    .filter(Boolean);
  const desc = decode(p.description || p.body_html || '').slice(0, 1800);
  const room = normalizeRoom(p.product_type || '', `${p.title} ${url}`);
  const items = parseItemsFromText(p.title, desc, room);
  return {
    name: decode(p.title).slice(0, 180),
    room,
    image: imgs[0] || '',
    images: imgs.slice(0, 8),
    priceVnd,
    listPriceVnd: listPriceVnd && priceVnd && listPriceVnd > priceVnd ? listPriceVnd : null,
    description: desc,
    items,
    sourceUrl: url,
    variants: variants.slice(0, 10).map((v) => ({
      title: decode(v.title || ''),
      priceVnd: normPrice(Number(v.price)),
      listPriceVnd: normPrice(Number(v.compare_at_price)),
    })),
  };
}

// Parse HTML bất kỳ (JSON-LD Product, meta OG, giá trên trang SHOME/WC)
export function parseHtmlProduct(html, url) {
  if (!html) return null;
  let name = '', image = '', priceVnd = null, listPriceVnd = null, description = '';
  const images = [];

  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1].trim());
      const flat = [].concat(j['@graph'] || j).flat();
      const prod = flat.find((x) => x && [].concat(x['@type']).some((t) => /^product$/i.test(String(t))));
      if (prod) {
        if (prod.name) name = decode(prod.name);
        if (prod.description) description = decode(prod.description);
        for (const im of [].concat(prod.image || [])) {
          const u = fixUrl(typeof im === 'string' ? im : im?.url, url);
          if (u && !images.includes(u)) images.push(u);
        }
        const off = [].concat(prod.offers || [])[0] || {};
        const p = Number(String(off.price || off.lowPrice || '').replace(/[^\d]/g, ''));
        const hi = Number(String(off.highPrice || '').replace(/[^\d]/g, ''));
        if (p >= 100_000) priceVnd = p;
        if (hi > priceVnd) listPriceVnd = hi;
      }
    } catch { /* bỏ qua JSON-LD lỗi */ }
  }

  const meta = (k) => decode(
    (new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]+content=["']([^"']+)`, 'i').exec(html)
      || new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${k}["']`, 'i').exec(html) || [])[1]
  );

  if (!name) name = meta('og:title') || decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1]);
  if (!description) description = meta('og:description') || meta('description');
  const ogImg = fixUrl(meta('og:image'), url);
  if (ogImg && !images.includes(ogImg)) images.unshift(ogImg);
  // SHOME gốc dùng ảnh nshpos.com
  const nsh = html.match(/"image"\s*:\s*"(https:\/\/nshpos\.com\/[^"\n]+)"/);
  if (nsh) {
    const u = fixUrl(nsh[1], url);
    if (u && !images.includes(u)) images.unshift(u);
  }
  image = images[0] || '';

  if (!priceVnd) {
    const mp = Number(String(meta('product:price:amount') || '').replace(/[^\d]/g, ''));
    if (mp >= 100_000) priceVnd = mp;
  }
  // Tìm giá phổ biến trong HTML Việt Nam (vd. 8.490.000₫, 13.490.000 đ, class="price")
  if (!priceVnd) {
    const priceBlocks = [
      ...html.matchAll(/(?:class=["'][^"']*(?:price|gia)[^"']*["'][^>]*>)([\s\S]{0,160})/gi),
    ].map((m) => decode(m[1]));
    const nums = [];
    for (const b of priceBlocks) {
      for (const n of b.matchAll(/(\d{1,3}(?:[.,]\d{3}){2})\s*(?:₫|đ|vnd)?/gi)) {
        const v = Number(n[1].replace(/[.,]/g, ''));
        if (v >= 500_000 && v <= 500_000_000) nums.push(v);
      }
    }
    if (nums.length) {
      priceVnd = Math.min(...nums);
      const max = Math.max(...nums);
      if (max > priceVnd) listPriceVnd = max;
    }
  }
  if (!priceVnd) priceVnd = parsePriceFromHint(name, description, image);

  if (!name) return null;
  const room = normalizeRoom('', `${name} ${description} ${url}`);
  return {
    name: name.slice(0, 180),
    room,
    image,
    images: images.slice(0, 8),
    priceVnd: priceVnd || null,
    listPriceVnd: listPriceVnd && priceVnd && listPriceVnd > priceVnd ? listPriceVnd : null,
    description: description.slice(0, 1800),
    items: parseItemsFromText(name, description, room),
    sourceUrl: url,
  };
}

// Dùng Gemini đọc trang khi trang không có dữ liệu cấu trúc (nếu đã cấu hình GEMINI_API_KEY).
async function parseWithGemini(html, url) {
  if (!gemini.configured() || process.env.AI_PROVIDER === 'off') return null;
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')).slice(0, 8000);
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY_PAID || '';
  const model = (process.env.GEMINI_DETECT_MODELS || 'gemini-2.5-flash').split(',')[0].trim();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `Đọc nội dung trang sản phẩm nội thất sau (${url}) và trích xuất JSON: {name, room ("khach"|"ngu"|"an"|"tam"), priceVnd (số nguyên VND hoặc null), listPriceVnd (số nguyên VND hoặc null), items: [{name, qty, size, material}]}.\n\n${text}` }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const out = JSON.parse(j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '{}');
    if (!out.name) return null;
    return {
      name: String(out.name).slice(0, 180),
      room: normalizeRoom(out.room, out.name),
      priceVnd: Number(out.priceVnd) > 0 ? Math.round(Number(out.priceVnd)) : null,
      listPriceVnd: Number(out.listPriceVnd) > 0 ? Math.round(Number(out.listPriceVnd)) : null,
      items: Array.isArray(out.items) ? out.items.slice(0, 20).map((i) => ({ name: String(i.name || '').slice(0, 120), qty: Math.max(1, Number(i.qty) || 1), size: String(i.size || '').slice(0, 80), material: String(i.material || '').slice(0, 80), color: '' })).filter((i) => i.name) : [],
    };
  } catch {
    return null;
  }
}

// Hàm chính: lấy thông tin sản phẩm từ một link web bất kỳ (Haravan/Shopify/SHOME/chung).
export async function scrapeComboUrl(rawUrl, { useGemini = true } = {}) {
  const u = safeUrl(rawUrl);
  if (!u) return { error: 'Link sản phẩm chưa hợp lệ.', sourceUrl: String(rawUrl || '') };
  const cleanUrl = `${u.protocol}//${u.host}${u.pathname}`.replace(/\/$/, '');

  // 1) Thử Haravan / Shopify product JSON (.js hoặc .json) nếu đường dẫn dạng /products/<handle>
  if (/\/products\/[^/]+$/i.test(u.pathname)) {
    for (const ext of ['.js', '.json']) {
      try {
        const r = await fetchWithTimeout(cleanUrl + ext, 10000);
        if (r.ok && /json|javascript/i.test(r.headers.get('content-type') || '')) {
          const j = await r.json();
          const parsed = parseHaravanProduct(j.product || j, cleanUrl);
          if (parsed) return parsed;
        }
      } catch { /* thử tiếp */ }
    }
  }

  // 2) Tải HTML trang sản phẩm
  let html = '';
  try {
    const r = await fetchWithTimeout(u.href, 12000);
    if (r.ok) html = (await r.text()).slice(0, 1_500_000);
  } catch { /* lỗi mạng */ }

  if (!html) return { error: 'Không tải được trang sản phẩm. Bạn có thể tự nhập thông tin.', sourceUrl: u.href };

  let parsed = parseHtmlProduct(html, u.href);
  if (useGemini && (!parsed || !parsed.priceVnd || !parsed.items?.length)) {
    const ai = await parseWithGemini(html, u.href);
    if (ai) {
      parsed = {
        ...(parsed || { image: '', images: [], description: '', sourceUrl: u.href }),
        name: parsed?.name || ai.name,
        room: ai.room || parsed?.room || 'khach',
        priceVnd: parsed?.priceVnd || ai.priceVnd,
        listPriceVnd: parsed?.listPriceVnd || ai.listPriceVnd,
        items: ai.items?.length ? ai.items : parsed?.items || [],
      };
    }
  }
  return parsed || { error: 'Không đọc được thông tin sản phẩm từ link này.', sourceUrl: u.href };
}
