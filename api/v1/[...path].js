import { api } from '../../server.mjs';
import { withPartner } from '../../server/usage.mjs';

export default async function handler(req, res) {
  const pathname = new URL(req.url, 'https://flexfit.vercel.app').pathname;
  const query = { ...(req.query || {}), p: 'flexfit' };
  const url = new URL(req.url, 'https://flexfit.vercel.app');
  url.searchParams.set('p', 'flexfit');
  req.url = url.pathname + url.search;
  if (/^\/api\/v1\/(admin|cron|payos|topup)(\/|$)/.test(pathname) ||
      (/^\/api\/v1\/portal\/[^/]+/.test(pathname) && !/^\/api\/v1\/portal\/flexfit(\/|$)/.test(pathname))) {
    res.statusCode = 404;
    return res.end(JSON.stringify({ error: 'not_found' }));
  }
  return withPartner(query, () => api(req, res, pathname), req.headers);
}
