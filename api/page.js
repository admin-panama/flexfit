import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partnerPage } from '../server/partner-page.mjs';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'flexfit-template.html'), 'utf8');

export default async function handler(req, res) {
  const route = String(req.query?.route || '/flexfit');
  const result = await partnerPage(route, html);
  if (result.redirect) { res.writeHead(302, { Location: result.redirect }); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...result.headers });
  return res.end(result.html.includes('<base ') ? result.html : result.html.replace('<head>', '<head>\n  <base href="/">'));
}
