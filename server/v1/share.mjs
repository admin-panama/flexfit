// Link chia sẻ kết quả (kiểu "share chat" của ChatGPT): trình duyệt gửi bản chụp HTML của màn kết quả + ảnh riêng của khách,
// server lưu lại và trả /s/<id>. Người nhận mở link thấy đúng màn đó (chỉ xem) + lời mời tự làm cho nhà mình.
// An toàn: HTML khách gửi chỉ hiển thị trong iframe sandbox KHÔNG cho chạy script; ảnh chỉ nhận data:image (jpeg/png/webp).
import { partnerOf } from '../partners.mjs';
import crypto from 'node:crypto';
import { q, one } from '../db.mjs';
import { fail, str, sha } from './util.mjs';

export const KINDS = { space: 'Mặt bằng', style: 'Phong cách', render: 'Ảnh 3D', budget: 'Chi phí', dossier: 'Hồ sơ nhà' };
const MAX_HTML = 400_000, MAX_IMGS = 8, MAX_IMG = 900_000, PER_HOUR = 40;
const IMG_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

// Bỏ mọi thứ có thể điều hướng/nhúng/gửi đi (tự chuyển trang, khung lồng, biểu mẫu, mã chạy, liên kết javascript:).
// Màn kết quả thật chỉ có thẻ trình bày + ảnh nên trông y như cũ. Lọc cả lúc lưu lẫn lúc hiển thị (link cũ cũng được lọc).
const DANGER = /<(script|iframe|frame|frameset|object|embed|applet|form|meta|base|link|noscript|template|portal)\b[\s\S]*?(?:<\/\1\s*>|>)/gi;
export function cleanHtml(h) {
  let s = String(h || ''), prev;
  do { prev = s; s = s.replace(DANGER, ''); } while (s !== prev);
  return s.replace(/<\/?(script|iframe|frame|object|embed|form|meta|base|link)\b[^>]*>/gi, '')
    .replace(/\s(on[a-z]+|formaction|action|srcdoc|href|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(src|poster|background)\s*=\s*(["'])\s*(javascript|vbscript|data:text)[^"']*\2/gi, '$1=""');
}
// CSP bên trong khung: không mã chạy, không gửi dữ liệu đi đâu; chỉ ảnh, font, CSS của JEGA.
const FRAME_CSP = "default-src 'none'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'none'";

let ready = null;
const ensure = () => (ready ||= q(`create table if not exists shares (
    id text primary key, kind text not null, title text, description text, html text not null,
    images jsonb not null default '[]', account_id uuid, ip_hash text, views int not null default 0,
    created_at timestamptz not null default now())`)
  .then(() => q('alter table shares add column if not exists partner text'))
  .then(() => q('create index if not exists shares_ip_idx on shares(ip_hash, created_at desc)'))
  .catch((e) => { ready = null; throw e; }));

export async function create(ctx, b) {
  await ensure();
  const kind = KINDS[b.kind] ? b.kind : fail(400, 'bad_kind', 'Loại kết quả không hợp lệ.');
  const html = typeof b.html === 'string' && b.html.length <= MAX_HTML ? cleanHtml(b.html) : fail(413, 'too_large', 'Màn này quá lớn để chia sẻ.');
  const images = Array.isArray(b.images) ? b.images.slice(0, MAX_IMGS) : [];
  if (images.some((s) => typeof s !== 'string' || s.length > MAX_IMG || !IMG_RE.test(s))) fail(400, 'bad_image', 'Ảnh không hợp lệ.');
  const ipHash = sha('share:' + (ctx.ip || ''));
  const n = await one("select count(*)::int as n from shares where ip_hash = $1 and created_at > now() - interval '1 hour'", [ipHash]);
  if (n.n >= PER_HOUR) fail(429, 'rate_limited', 'Bạn chia sẻ hơi nhiều, thử lại sau ít phút nhé.');
  const id = crypto.randomBytes(9).toString('base64url');
  await q('insert into shares (id, kind, title, description, html, images, account_id, ip_hash, partner) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [id, kind, str(b.title, 140), str(b.description, 300), html, JSON.stringify(images), ctx.account?.id || null, ipHash, ctx.partner?.slug || null]);
  return { id, path: `/s/${id}` };
}

export async function image(id, i) {
  await ensure();
  if (!/^[\w-]{6,20}$/.test(id) || !/^\d+$/.test(String(i))) fail(404, 'not_found');
  const r = await one('select images->($2::int) as s from shares where id = $1', [id, Number(i)]);
  const m = r?.s && IMG_RE.exec(r.s);
  if (!m) fail(404, 'not_found');
  return { raw: Buffer.from(m[2], 'base64'), type: m[1] };
}

// ---------- Trang công khai /s/<id> (server dựng sẵn để Zalo/Facebook đọc được tiêu đề + ảnh xem trước) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROUTE = { space: 'space', style: 'style', render: 'render', budget: 'budget', dossier: '' };

export async function page(id, origin) {
  if (!/^[\w-]{6,20}$/.test(id || '')) return { status: 404, html: notFound(origin) };
  await ensure();
  const s = await one('update shares set views = views + 1 where id = $1 returning id, partner, kind, title, description, html, jsonb_array_length(images) as n', [id]);
  if (!s) return { status: 404, html: notFound(origin) };
  const imgUrl = (i) => `${origin}/api/v1/shares/${s.id}/img/${i}`;
  const body = cleanHtml(s.html).replace(/__SHARE_IMG_(\d+)__/g, (_, i) => imgUrl(i));
  // Ảnh xem trước khi dán link: ảnh riêng của khách (3D, mặt bằng) nếu có, không thì ảnh đầu tiên trên màn, cuối cùng là ảnh chung.
  const firstAsset = /<img[^>]+src="(assets\/[^"]+)"/.exec(s.html)?.[1];
  const og = s.n > 0 ? imgUrl(0) : firstAsset ? `${origin}/${firstAsset}` : 'https://living.flexfit.vn/assets/brand/anh-chia-se-1200x630.jpg';
  const partner = await partnerOf(s.partner);
  const brand = partner?.name || 'Flexfit';
  const isFlexfit = !partner || partner.slug === 'flexfit';
  const brandColor = partner?.color || '#0b2b4c';
  const bg = isFlexfit ? '#f4f6f9' : '#f7f0f2';
  const title = s.title ? `${s.title} — ${brand}` : brand;
  const desc = s.description || 'Xem kết quả làm nhà trên Flexfit — bạn cũng làm được, miễn phí.';
  const cta = `${origin}/${partner?.slug || ''}?utm_source=share&utm_medium=${s.kind}#/${ROUTE[s.kind] || ''}`;
  const isDossier = s.kind === 'dossier';
  const doc = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}"><base href="${origin}/">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="css/app.css?v=20261218-dossier4"><link rel="stylesheet" href="css/taste.css">
<style>:root{color-scheme:light;--cream:#f4f6f9;--paper:#ffffff;--surface-soft:#eef3f8;--line:#dce5ee;--navy:#173b5f;--navy2:#4c6175;--muted:#53677b;--brand:${esc(brandColor)};--brand-soft:#e7eff7;--brand-ink:${esc(brandColor)}}html,body{background:${isDossier ? 'transparent' : '#fff'};margin:0;color:var(--navy)}body{padding:${isDossier ? '0' : '16px'};overflow:hidden}*{pointer-events:none!important}a,button{cursor:default}</style><link rel="icon" href="/assets/brand/favicon.svg"></head>
<body><section class="canvas shared">${body}</section></body></html>`;
  return { status: 200, html: `<!doctype html><html lang="vi"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="${esc(brand)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(og)}"><meta property="og:url" content="${esc(origin + '/s/' + s.id)}">
<meta name="twitter:card" content="summary_large_image"><meta name="robots" content="noindex">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&display=swap">
<style>
:root{--brand:${esc(brandColor)};--ink:#242a28;--line:#e1e5e2}
*{box-sizing:border-box}body{margin:0;font-family:"Be Vietnam Pro",system-ui,sans-serif;color:var(--ink);background:${bg}}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:2}
header img{width:min(180px,48vw);height:auto;display:block}header .tag{font-size:13px;color:#66716b}
main{max-width:920px;margin:0 auto;padding:16px 16px 120px}
h1{font-size:22px;margin:4px 0 12px}iframe{width:100%;border:0;border-radius:16px;background:${isDossier ? 'transparent' : '#fff'};display:block;min-height:70vh}
.cta{position:fixed;left:0;right:0;bottom:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid var(--line);display:flex;justify-content:center;z-index:2}
.cta a{display:block;width:100%;max-width:520px;text-align:center;background:var(--brand);color:#fff;text-decoration:none;font-weight:800;font-size:17px;padding:15px 20px;border-radius:999px}
</style></head><body>
<header><a href="${esc(cta)}">${isFlexfit ? '<img src="/assets/brand/logo-ngang-mau.svg" alt="Flexfit">' : esc(brand)}</a><span class="tag">${esc(KINDS[s.kind])}</span></header>
<main>${isDossier ? '' : `<h1>${esc(s.title || KINDS[s.kind])}</h1>`}
<iframe id="f" sandbox="allow-same-origin" title="${esc(s.title || 'Kết quả')}" srcdoc="${esc(doc)}"></iframe></main>
<div class="cta"><a href="${esc(cta)}">Làm cho nhà bạn — miễn phí →</a></div>
<script>const f=document.getElementById('f');let ro;const fit=()=>{try{const d=f.contentDocument;f.style.height=d.documentElement.scrollHeight+'px';if(!ro&&d.body&&window.ResizeObserver){ro=new ResizeObserver(fit);ro.observe(d.body)}}catch(e){}};f.addEventListener('load',fit);const t=setInterval(fit,300);setTimeout(()=>clearInterval(t),8000);addEventListener('resize',fit);</script>
</body></html>` };
}

function notFound(origin) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flexfit</title></head>
<body style="font-family:system-ui;text-align:center;padding:60px 16px"><p>Link này không còn nữa.</p><p><a href="${esc(origin)}/">Mở Flexfit →</a></p></body></html>`;
}
