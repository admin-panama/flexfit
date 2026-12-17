import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('This launcher is for local development only.');
}
process.env.DB_DRIVER = 'pglite';
process.env.PGLITE_DIR ||= path.join(root, 'data', 'pglite');
fs.mkdirSync(process.env.PGLITE_DIR, { recursive: true });
process.env.PORT ||= '4321';
process.env.SITE_URL = `http://127.0.0.1:${process.env.PORT}`;
process.env.FLEXFIT_STANDALONE = '1';
const { seedLocal } = await import('../server/flexfit-local.mjs');
await seedLocal();
await import('../server.mjs');
