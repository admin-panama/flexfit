// Trang đối tác white-label: living.jega.asia/<slug> → index.html kèm cấu hình đối tác (thẻ JSON, không chạy như script nên hợp CSP),
// tiêu đề/ảnh chia sẻ theo đối tác và màu chủ đạo. Slug lạ, đối tác tắt hoặc hết hạn hợp đồng → chuyển về bản chung (F4).
// Dùng chung: server.mjs (máy local) và api/share.js (Vercel, vercel.json chuyển /:slug → /api/share?partner=:slug).
import { partnerOf, partnerAny, publicView } from './partners.mjs';
import { slugFromPath } from '../public/js/partner-rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Màu chủ đạo → 4 biến CSS của giao diện (nút chính, lúc rê chuột, nền nhạt, chữ đậm).
const mix = (hex, to, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + to * t).toString(16).padStart(2, '0')).join('');
export const brandCss = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? `:root{--brand:${c};--brand-hover:${mix(c, 0, 0.15)};--brand-soft:${mix(c, 255, 0.9)};--brand-ink:${mix(c, 0, 0.35)}}` : '');
const SITE = process.env.FLEXFIT_STANDALONE === '1' ? process.env.SITE_URL : 'https://living.jega.asia';

// Trang quản trị của đối tác: living.jega.asia/<slug>/admin → index.html chạy chế độ "cổng đối tác" (public/js/pro-portal.js),
// không có khung app của khách. <base href="/"> để css/js/ảnh đường dẫn tương đối vẫn đúng ở thư mục /<slug>/. Không cho tìm kiếm lập chỉ mục.
export async function portalPage(slug, indexHtml) {
  const p = await partnerAny(slug);
  if (!p) return { redirect: '/' };
  const cfg = JSON.stringify({ slug: p.slug || slug, name: p.name, logo: p.logo || '' }).replace(/</g, String.fromCharCode(92) + 'u003c');   // = \u003c, như cấu hình đối tác bên dưới
  const css = brandCss(p.color);
  const html = indexHtml
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(`Quản trị · ${p.name}`)}</title>`)
    .replace('<head>', '<head>\n  <base href="/">')
    .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${SITE}/${slug}/admin"`)
    .replace('</head>', `  <meta name="robots" content="noindex">\n${css ? `  <style id="partner-brand">${css}</style>\n` : ''}  <script id="portal-config" type="application/json">${cfg}</script>\n</head>`);
  return { html, headers: { 'Content-Security-Policy': "frame-ancestors 'self'", 'Cache-Control': 'no-store' } };
}

export async function partnerPage(pathname, indexHtml) {
  const adm = /^\/([a-z0-9-]+)\/admin\/?$/.exec(String(pathname).toLowerCase());
  if (adm) return portalPage(adm[1], indexHtml);
  if (/\/$/.test(pathname) && pathname.length > 1) return { redirect: pathname.replace(/\/+$/, '') };   // /flexfit/ → /flexfit (đường dẫn tương đối của trang mới đúng)
  const slug = slugFromPath(pathname);
  const p = slug ? await partnerOf(slug) : null;
  if (!p) return { redirect: '/' };
  const v = publicView(p), title = `${p.name} · Thiết kế nhà cùng AI`;
  const desc = p.tagline || `Tìm gu nhà, xem mặt bằng, dựng ảnh 3D, ước tính chi phí — cùng ${p.name}.`;
  const css = brandCss(p.color);
  let html = indexHtml
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(title)}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(desc)}"`)
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(desc)}"`)
    .replace(/(<link rel="canonical" href=")[^"]*"/, slug === 'flexfit' ? '$1https://living.flexfit.vn/"' : `$1${SITE}/${slug}"`);
  if (slug !== 'flexfit' && /^https:\/\//.test(p.logo || '')) html = html.replace(/(<meta property="og:image" content=")[^"]*"/, `$1${esc(p.logo)}"`);
  // JSON trong thẻ script không bao giờ chứa "</" (chặn đóng thẻ sớm).
  const cfg = JSON.stringify(v).replace(/</g, '\\u003c');
  html = html.replace('</head>', `${css ? `  <style id="partner-brand">${css}</style>\n` : ''}  <script id="partner-config" type="application/json">${cfg}</script>\n</head>`);
  // Nhúng iframe: chỉ cho phép tên miền đối tác đã khai (A2). Mặc định chỉ chính JEGA.
  const anc = ["'self'", ...(p.embed?.mode === 'iframe' ? p.embed.domains || [] : [])].join(' ');
  return { html, headers: { 'Content-Security-Policy': `frame-ancestors ${anc}` } };
}
