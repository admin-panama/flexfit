import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const files = ['public/js', 'server', 'scripts', 'tests'].filter(dir => fs.existsSync(path.join(root, dir))).flatMap(dir => walk(path.join(root, dir))).filter(f => /\.(mjs|js)$/.test(f));
files.push(path.join(root, 'server.mjs'));
for (const file of files) {
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`${file}\n${r.stderr || r.error}`);
}
const profilePath = path.join(root, 'config/flexfit.profile.json');
const profile = fs.existsSync(profilePath)
  ? JSON.parse(fs.readFileSync(profilePath, 'utf8'))
  : JSON.parse(fs.readFileSync(path.join(root, 'server/flexfit.seed.json'), 'utf8')).profile;
const assets = new Set([profile.avatar, ...profile.projects.flatMap(p => [p.cover, ...(p.images || [])])].filter(p => p?.startsWith('assets/')));
const missing = [...assets].filter(p => !fs.existsSync(path.join(root, 'public', p)));
if (missing.length) throw new Error(`Missing Flexfit assets: ${missing.join(', ')}`);
console.log(`Checked syntax of ${files.length} files and ${assets.size} Flexfit profile assets. No bundle step is needed for the upstream native ES modules.`);