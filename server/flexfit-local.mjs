import fs from 'node:fs';
import { q, one } from './db.mjs';
import { cleanConfig } from '../public/js/partner-rules.js';
import { ensure, forget } from './partners.mjs';
import { hashPw } from './v1/auth.mjs';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../config/${name}`, import.meta.url), 'utf8'));

export async function seedLocal() {
  if (process.env.DB_DRIVER !== 'pglite') throw new Error('Flexfit local seed requires PGlite.');
  await ensure();
  const config = read('flexfit.public.json');
  const profile = read('flexfit.profile.json');
  await q(`insert into partners (slug, config) values ('flexfit', $1::jsonb)
    on conflict (slug) do update set config = excluded.config, updated_at = now()`, [JSON.stringify(cleanConfig(config))]);
  const portfolio = (profile.projects || []).map(p => ({ ...p, homeType: p.homeTypes?.[0] || '' }));
  await q(`insert into pros (id, source, name, avatar, roles, fields, types, province, areas, styles, home_types,
    budget, projects_done, bio, is_company, verified, consulting, published, posts, views, portfolio)
    values ($1, 'directory', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15, $16, true, $17, $18, $19::jsonb)
    on conflict (id) do nothing`, [profile.id, profile.name, profile.avatar, profile.roles || [], profile.fields || [],
    profile.types || [], profile.province, profile.areas || [], profile.styles || [], profile.homeTypes || [],
    JSON.stringify(profile.budget || null), profile.projectsDone || 0, profile.bio, !!profile.company, !!profile.verified,
    !!profile.consulting, profile.posts || 0, profile.views || 0, JSON.stringify(portfolio)]);
  await q(`create table if not exists app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz not null default now())`);
  const modules = read('site-modules.public.json').modules;
  for (const [key, value] of Object.entries({ site_modules: modules, combo_settings: { showOnHome: modules.combo === true } })) {
    await q('insert into app_settings (key,value) values ($1,$2::jsonb) on conflict (key) do nothing', [key, JSON.stringify(value)]);
  }
  // Seed a development-only partner account; never grant JEGA/global administrator roles.
  let account = await one("select id from accounts where lower(username) = 'admin'");
  if (!account) account = await one(`insert into accounts (username, name, roles, first_source, password_hash)
    values ('admin', 'Quản trị Flexfit local', '{partner_admin}', 'flexfit', $1) returning id`, [hashPw('flexfit-local-only')]);
  else await q("update accounts set roles = '{partner_admin}' where id = $1", [account.id]);
  await q(`insert into partner_members (partner_slug, account_id, role) values ('flexfit', $1, 'admin')
    on conflict (partner_slug, account_id) do nothing`, [account.id]);
  forget();
  console.log('Flexfit: local database ready; partner portal /flexfit/admin');
}
