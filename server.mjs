// Máy chủ cục bộ: phục vụ public/ và endpoint Copilot (khóa API giữ phía server). Trên Vercel dùng api/*.js thay file này.
// Chạy: OPENAI_API_KEY=... node server.mjs → http://127.0.0.1:4320
import http from 'node:http';
import { waitUntil } from '@vercel/functions';
import { collection } from './server/collection.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as API from './server/api.mjs';
import * as EXPERTS from './server/experts.mjs';
import * as CATALOG from './server/catalog.mjs';
import { matchItems } from './server/catalog-match.mjs';
import { fetchImage } from './server/img-proxy.mjs';
import { generateTop, generateRoom, verifyRoomToken } from './server/combo-plan.mjs';
import * as TRYON from './server/tryon.mjs';
import { handle as V1 } from './server/v1/index.mjs';
import { requireLogin } from './server/require-login.mjs';
import { saveRender } from './server/render-log.mjs';
import { page as sharePage } from './server/v1/share.mjs';
import { configured } from './server/db.mjs';
import { saveCspReport } from './server/csp-report.mjs';
import { partnerFromQuery, denyFeature } from './server/partners.mjs';
import { withPartner, record } from './server/usage.mjs';
import { partnerPage } from './server/partner-page.mjs';

// Header khai báo trong vercel.json (CSP chế độ chỉ ghi nhận…) cũng áp ở máy chủ chạy thử; luật sau đè luật trước như Vercel.
const HEADER_RULES = (() => { try { return (JSON.parse(fs.readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).headers || []).map((r) => ({ re: new RegExp('^' + r.source.replace('(.*)', '.*') + '$'), headers: r.headers })); } catch { return []; } })();
const extraHeaders = (pathname) => Object.fromEntries(HEADER_RULES.filter((r) => r.re.test(pathname)).flatMap((r) => r.headers.map((h) => [h.key, h.value])));

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' };
const port = Number(process.env.PORT) || 4320;
const standalone = process.env.FLEXFIT_STANDALONE === '1';
const MAX_BODY = 2 * 1024 * 1024;
const MAX_BOQ_BODY = 20 * 1024 * 1024; // bản vẽ đã nén ở trình duyệt; giới hạn trên Vercel thấp hơn (~4,5 MB)

const clientIp = (req) => req.socket?.remoteAddress || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || null;
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': TYPES.json, 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

export async function api(req, res, pathname) {
  if (pathname === '/api/collection' && req.method === 'POST') {
    const cq = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    const off = await denyFeature(cq, cq.src === 'combo' ? 'combo' : 'tryon'); if (off) { req.resume(); return json(res, off.status, off.body); }
    const deny = await requireLogin(req.headers, { trial: 'collection', ip: clientIp(req) }); if (deny) { req.resume(); return json(res, deny.status, deny.body); }
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 8000000) return json(res, 413, { message: 'Ảnh quá lớn.' }); chunks.push(c); }
    try {
      const r = await collection(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (r.status === 200 && r.body?.image) await record({ route: 'collection', step: 'room',
        provider: r.body.model?.startsWith('gpt') ? 'openai-image' : 'gemini', model: r.body.model || 'collection',
        usage: r.body.usage || {}, ok: true, ip: clientIp(req) });
      return json(res, r.status, r.body);
    } catch { return json(res, 502, { message: 'Không xử lý được ảnh. Vui lòng thử lại.' }); }
  }
  const ex = pathname.match(/^\/api\/experts(?:\/([^/]+))?$/);
  if (ex && req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    const partner = await partnerFromQuery({ p: q.get('p') });
    const r = await EXPERTS.guard(() => (ex[1] ? EXPERTS.getExpert(ex[1], partner) : EXPERTS.listExperts({ province: q.get('province') || undefined, type: q.get('type') || undefined }, partner)));
    return json(res, r.status, r.body);
  }
  if (pathname === '/api/csp-report' && req.method === 'POST') {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 16 * 1024) { res.writeHead(413); return res.end(); } chunks.push(c); }
    res.writeHead(await saveCspReport(Buffer.concat(chunks).toString('utf8'), clientIp(req))); return res.end();
  }
  if (pathname === '/api/img' && req.method === 'GET') {
    const sp = new URL(req.url, 'http://x').searchParams;
    const r = sp.get('id') ? await TRYON.productImage(sp.get('id')) : await fetchImage(sp.get('u'));
    res.writeHead(r.status, r.headers); return res.end(r.body);
  }
  if (pathname === '/api/catalog/match' && req.method === 'POST') {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 8 * 1024 * 1024) return json(res, 413, { error: 'too_large' }); chunks.push(c); }
    let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'bad_json' }); }
    const partner = await partnerFromQuery({ p: new URL(req.url, 'http://x').searchParams.get('p') });
    const r = await CATALOG.guard(() => matchItems(body, { ip: clientIp(req), partner }));
    return json(res, r.status, r.body);
  }
  if (pathname === '/api/catalog' && req.method === 'GET') {
    const p = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    const partner = await partnerFromQuery(p);
    const r = await CATALOG.guard(() => (p.view === 'suppliers' ? CATALOG.listSuppliers(partner) : p.view === 'suggest' ? CATALOG.suggestProducts(p, partner) : p.view === 'product' ? CATALOG.getProduct(p.id, partner) : CATALOG.listProducts(p, partner)));
    return json(res, r.status, r.body);
  }
  if (pathname.startsWith('/api/v1/')) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 4 * 1024 * 1024) return json(res, 413, { error: 'too_large' }); chunks.push(c); }
    let body = {};
    if (chunks.length) {
      const raw = Buffer.concat(chunks).toString('utf8');
      // Google POST form (application/x-www-form-urlencoded) về auth/google/callback.
      if (/^application\/x-www-form-urlencoded/i.test(req.headers['content-type'] || '')) body = Object.fromEntries(new URLSearchParams(raw));
      else { try { body = JSON.parse(raw); } catch { return json(res, 400, { error: 'bad_json' }); } }
    }
    const u = new URL(req.url, 'http://x');
    const r = await V1({ method: req.method, path: pathname.slice(8), query: Object.fromEntries(u.searchParams), body, headers: req.headers, ip: clientIp(req) });
    if (r.background) waitUntil(r.background);
    if (r.redirect) { res.writeHead(303, { Location: r.redirect, 'Cache-Control': 'no-store', ...(r.cookies?.length ? { 'Set-Cookie': r.cookies } : {}) }); return res.end(); }
    if (r.raw) { res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': r.cache || 'private, max-age=3600', ...(r.filename ? { 'Content-Disposition': `attachment; filename="${r.filename}"` } : {}) }); return res.end(r.raw); }
    res.writeHead(r.status, { 'Content-Type': TYPES.json, 'Cache-Control': 'no-store', ...(r.cookies?.length ? { 'Set-Cookie': r.cookies } : {}) });
    return res.end(JSON.stringify(r.body ?? {}));
  }
  if (pathname === '/api/copilot/status' && req.method === 'GET') return json(res, 200, API.status());
  const query = new URL(req.url, 'http://localhost').searchParams;
  const mode = query.get('mode');
  if (pathname === '/api/render' && req.method === 'POST' && ['combo-plan-top', 'combo-plan-room'].includes(mode)) {
    const off = await denyFeature(Object.fromEntries(query), 'combo');
    if (off) return json(res, off.status, off.body);
    const ip = clientIp(req);
    if (await API.limited(ip)) return json(res, 429, { message: 'Bạn thử lại sau ít phút nhé.' });
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BOQ_BODY) return json(res, 413, { message: 'Ảnh quá lớn.' });
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks)); } catch { return json(res, 400, { error: 'bad_json' }); }
    const top = mode === 'combo-plan-top';
    if (top || !verifyRoomToken(body?.roomToken)) {
      const deny = await requireLogin(req.headers, top ? { trial: 'combo_plan', ip } : {});
      if (deny) return json(res, deny.status, deny.body);
    }
    const result = await (top ? generateTop : generateRoom)(body, { ip });
    return json(res, result.status, result.body);
  }
  // Thử nội thất (Meta Muse) — giống api/render.js ?mode=tryon.
  if (pathname === '/api/render' && req.method === 'POST' && new URL(req.url, 'http://x').searchParams.get('mode') === 'tryon') {
    const off = await denyFeature(Object.fromEntries(new URL(req.url, 'http://x').searchParams), 'tryon'); if (off) { req.resume(); return json(res, off.status, off.body); }
    const ip = clientIp(req), deny = await requireLogin(req.headers, { trial: 'tryon', ip }); if (deny) { req.resume(); return json(res, deny.status, deny.body); }
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > MAX_BOQ_BODY) return json(res, 413, { error: 'too_large', message: 'Ảnh quá lớn, bạn thử từng vùng một nhé.' }); chunks.push(c); }
    let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'bad_json' }); }
    try { const out = await TRYON.preview(body, { ip }); return json(res, 200, { ...out, logId: await TRYON.saveTryon({ headers: req.headers, ip, body, out }) }); }
    catch (e) { return json(res, e.status || 500, { error: e.status === 503 ? 'config' : 'tryon_failed', message: e.status ? e.message : 'Chưa tạo được ảnh, bạn thử lại nhé.' }); }
  }
  const boq = pathname === '/api/boq/extract' || pathname === '/api/boq/detect' || pathname === '/api/space/analyze' || pathname === '/api/render' || pathname === '/api/estimate3d/analyze'; // có tệp bản vẽ → giới hạn lớn hơn
  if ((pathname !== '/api/copilot' && pathname !== '/api/render' && !boq) || req.method !== 'POST') return json(res, 404, { error: 'not_found' });
  // Trang đối tác đã tắt tính năng này → chặn (server/partners.mjs denyFeature).
  { const off = await denyFeature(Object.fromEntries(new URL(req.url, 'http://x').searchParams), { '/api/copilot': 'chat', '/api/render': 'render', '/api/space/analyze': 'space', '/api/estimate3d/analyze': 'estimate3d' }[pathname] || 'boq'); if (off) { req.resume(); return json(res, off.status, off.body); } }
  // Ảnh 3D / mặt bằng / bóc tách tốn phí AI → phải đăng nhập email (kiểm tra trước khi đọc thân yêu cầu lớn).
  if (boq) { const deny = await requireLogin(req.headers, pathname === '/api/space/analyze' ? { trial: 'space', ip: clientIp(req) } : pathname === '/api/render' ? { trial: 'render', ip: clientIp(req) } : pathname === '/api/estimate3d/analyze' ? { trial: 'estimate3d', ip: clientIp(req) } : {}); if (deny) { req.resume(); return json(res, deny.status, deny.body); } }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > (boq ? MAX_BOQ_BODY : MAX_BODY)) return json(res, 413, { error: 'too_large', message: boq ? 'Hồ sơ quá lớn, hãy bớt tệp hoặc tách PDF.' : 'Hội thoại quá dài, hãy bắt đầu cuộc trò chuyện mới.' }); chunks.push(c); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'bad_json' }); }
  if(pathname === '/api/copilot' && body.stream) {
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'});
    const result=await API.copilot(body,clientIp(req),text=>{if(!res.destroyed)res.write(JSON.stringify({type:'delta',text})+'\n');});
    return res.end(JSON.stringify({type:'result',...result})+'\n');
  }
  const r = await ({ '/api/boq/extract': API.boqExtract, '/api/boq/detect': API.boqDetect, '/api/space/analyze': API.spaceAnalyze, '/api/render': API.render, '/api/estimate3d/analyze': API.estimate3dAnalyze }[pathname] || API.copilot)(body, clientIp(req));
  if (pathname === '/api/render' && r.status === 200) { const id = await saveRender({ headers: req.headers, ip: clientIp(req), body, out: r }); if (id) r.body.logId = id; }
  json(res, r.status, r.body);
}

async function handleHttp(req, res) {
  let p, pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); p = path.resolve(root, '.' + pathname); } catch { return res.writeHead(400).end(); }
  if (standalone) {
    const u = new URL(req.url, 'http://x');
    if (pathname.startsWith('/api/')) {
      // Scope at the server boundary as well as in the browser, including iframe calls.
      u.searchParams.set('p', 'flexfit');
      req.url = u.pathname + u.search;
      if (/^\/api\/v1\/(admin|cron|payos|topup)(\/|$)/.test(pathname) ||
          (/^\/api\/v1\/portal\/[^/]+/.test(pathname) && !/^\/api\/v1\/portal\/flexfit(\/|$)/.test(pathname))) {
        return json(res, 404, { error: 'not_found' });
      }
    } else if (pathname === '/' || pathname === '/index.html' || pathname === '/flexfit' || pathname === '/flexfit/' || pathname === '/flexfit/admin') {
      const target = pathname === '/flexfit/admin' ? pathname : '/flexfit';
      return partnerPage(target, fs.readFileSync(path.join(root, 'flexfit-template.html'), 'utf8')).then(r => {
        if (!r.html) return res.writeHead(503).end('Chưa nạp được cấu hình Flexfit.');
        res.writeHead(200, { 'Content-Type': TYPES.html, 'Cache-Control': 'no-store', ...extraHeaders('/'), ...r.headers });
        res.end(r.html.includes('<base ') ? r.html : r.html.replace('<head>', '<head>\n  <base href="/">'));
      }).catch(e => { console.error('Flexfit page:', e.message); res.writeHead(500).end('Không mở được trang Flexfit.'); });
    } else if (pathname === '/flexfit/admin/' || pathname === '/admin') {
      res.writeHead(302, { Location: '/flexfit/admin' }); return res.end();
    } else if (!/^\/(assets|css|js|vendor|tryon)\//.test(pathname) &&
        !/^\/s\/[^/]+$/.test(pathname) && !['/collection.html', '/collections.json', '/chinh-sach.html', '/favicon.ico', '/robots.txt'].includes(pathname)) {
      return res.writeHead(404).end('Not found');
    }
  }
  if (pathname.startsWith('/api/')) return withPartner(Object.fromEntries(new URL(req.url, 'http://x').searchParams), () => api(req, res, pathname), req.headers);
  const sh = pathname.match(/^\/s\/([^/]+)$/);
  if (sh) {
    if (!configured()) return res.writeHead(503).end('Chưa có CSDL');
    return sharePage(sh[1], `http://${req.headers.host}`).then((r) => { res.writeHead(r.status, { 'Content-Type': TYPES.html, 'Cache-Control': 'public, max-age=300', ...extraHeaders(pathname) }); res.end(r.html); })
      .catch((e) => { console.error('share page:', e); res.writeHead(500).end('Lỗi'); });
  }
  // Trang đối tác nhúng: /flexfit → index.html kèm cấu hình đối tác (server/partner-page.mjs); slug lạ / hết hạn → về trang chung.
  if ((/^\/[a-z0-9-]+\/?$/i.test(pathname) || /^\/[a-z0-9-]+\/admin\/?$/i.test(pathname)) && !fs.existsSync(p)) {
    return partnerPage(pathname, fs.readFileSync(path.join(root, 'flexfit-template.html'), 'utf8')).then((r) => {
      if (r.redirect) { res.writeHead(302, { Location: r.redirect }); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES.html, 'Cache-Control': 'no-cache', ...extraHeaders('/'), ...r.headers }); res.end(r.html);
    }).catch((e) => { console.error('partner page:', e); res.writeHead(302, { Location: '/' }); res.end(); });
  }
  if (p === root) p = path.join(root, 'flexfit-template.html');
  if (!p.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(p, (err, data) => {
    if (err) return res.writeHead(404).end('Not found');
    const type = TYPES[p.split('.').pop()] || 'application/octet-stream';
    // Ảnh tĩnh: cho trình duyệt nhớ 1 ngày (giống vercel.json) để màn phong cách không phải hỏi lại máy chủ từng ảnh.
    const headers = { 'Content-Type': type, 'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=86400, stale-while-revalidate=604800' : 'no-cache', ...extraHeaders(pathname) };
    if (pathname.startsWith('/assets/entry-film/') && type.startsWith('video/')) {
      headers['Accept-Ranges'] = 'bytes';
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]),data.length-1) : data.length-1;
        if (start > end) return res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + data.length }).end();
        return res.writeHead(206, { ...headers, 'Content-Length':end-start+1, 'Content-Range':`bytes ${start}-${end}/${data.length}` }).end(data.subarray(start,end+1));
      }
      headers['Content-Length'] = data.length;
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}

if (!process.env.VERCEL) {
  http.createServer(handleHttp).listen(port, '127.0.0.1', () => console.log(`${standalone ? 'Flexfit' : 'JEGA Living v2'}: http://127.0.0.1:${port} · Copilot AI: ${API.status().ai ? `${API.status().provider} · ${API.status().model}` : 'chưa cấu hình (dùng chế độ cơ bản)'}`));
}
