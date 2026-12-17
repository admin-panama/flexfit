import fs from 'node:fs';
import path from 'node:path';
import { q } from '../server/db.mjs';
import { cleanConfig } from '../public/js/partner-rules.js';

const root = path.resolve(import.meta.dirname, '..');
const schema = fs.readFileSync(path.join(root, 'docs/db/schema.sql'), 'utf8');
const seed = JSON.parse(fs.readFileSync(path.join(root, 'server/flexfit.seed.json'), 'utf8'));
if (!process.env.DATABASE_URL || process.env.DB_DRIVER) throw new Error('DATABASE_URL must target the dedicated Flexfit database.');
const dbUrl = new URL(process.env.DATABASE_URL);
if (dbUrl.username !== 'neondb_owner' || !dbUrl.hostname.endsWith('.neon.tech')) throw new Error('Expected a Neon database connection.');
await (await import('../server/db.mjs')).q('select 1');
// schema.sql is intentionally idempotent: create tables/indexes and add missing columns only.
const { default: pg } = await import('pg');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL.replace(/-pooler\./, '.') });
await db.connect();
await db.query(schema);
await db.end();

await q(`insert into partners (slug, config) values ('flexfit', $1::jsonb)
  on conflict (slug) do update set config = excluded.config, updated_at = now()`, [JSON.stringify(cleanConfig(seed.partner))]);
const p = seed.profile;
const portfolio = (p.projects || []).map(x => ({ ...x, homeType: x.homeTypes?.[0] || '' }));
await q(`insert into pros (id, source, name, avatar, roles, fields, types, province, areas, styles, home_types,
  budget, projects_done, bio, is_company, verified, consulting, published, posts, views, portfolio)
  values ($1,'directory',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,true,$17,$18,$19::jsonb)
  on conflict (id) do nothing`, [p.id, p.name, p.avatar, p.roles || [], p.fields || [], p.types || [], p.province,
  p.areas || [], p.styles || [], p.homeTypes || [], JSON.stringify(p.budget || null), p.projectsDone || 0,
  p.bio, !!p.company, !!p.verified, !!p.consulting, p.posts || 0, p.views || 0, JSON.stringify(portfolio)]);
for (const item of p.projects || []) {
  await q(`insert into pro_projects (id,pro_id,title,year,area_m2,home_types,house_name,cover,sort)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (id) do nothing`, [item.id, p.id, item.title,
    Number.parseInt(item.year) || null, item.area || null, item.homeTypes || [], null, item.cover || null, Number.parseInt(item.id.split('-').at(-1)) || 0]);
}
await q(`insert into app_settings (key,value) values ('site_modules',$1::jsonb)
  on conflict(key) do update set value=excluded.value`, [JSON.stringify(seed.modules)]);
await q(`insert into app_settings (key,value) values ('combo_settings',$1::jsonb)
  on conflict(key) do update set value=excluded.value`, [JSON.stringify({ showOnHome: seed.modules.combo === true })]);
console.log(`Flexfit database schema and public seed applied; ${p.projects.length} public portfolio projects.`);