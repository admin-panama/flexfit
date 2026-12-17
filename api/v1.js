import { api } from '../server.mjs';
import { withPartner } from '../server/usage.mjs';

export default async function handler(req, res) {
  const url = new URL(req.url, 'https://flexfit.vercel.app');
  const part = String(req.query?.__path || '');
  const pathname = '/api/v1/' + part.replace(/^\/+/, '');
  url.searchParams.delete('__path');
  url.searchParams.set('p', 'flexfit');
  req.url = pathname + url.search;
  const query = { ...(req.query || {}), p: 'flexfit' };
  if (/^\/api\/v1\/(admin|cron|payos|topup)(\/|$)/.test(pathname) ||
      (/^\/api\/v1\/portal\/[^/]+/.test(pathname) && !/^\/api\/v1\/portal\/flexfit(\/|$)/.test(pathname))) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ error: 'not_found' }));
  }
  return withPartner(query, () => api(req, res, pathname), req.headers);
}
