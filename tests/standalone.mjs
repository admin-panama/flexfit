import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexfit-test-'));
const portProbe = net.createServer().listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const base = `http://127.0.0.1:${port}`;
let child, output = '';
async function start() {
  output = '';
  child = spawn(process.execPath, ['scripts/start-local.mjs'], { cwd: root, windowsHide: true,
    env: { ...process.env, PORT: String(port), PGLITE_DIR: path.join(dataDir, 'nested', 'pglite'), MAIL_SILENT: '1', NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  for (let i = 0; i < 200; i++) {
    if (child.exitCode !== null) throw new Error(output);
    try { if ((await fetch(base)).ok) return; } catch { /* startup */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Startup timed out: ${output}`);
}
async function stop() {
  if (child && child.exitCode === null) { const done = once(child, 'exit'); child.kill(); await done; }
}
function browser() {
  const jar = new Map();
  return async (url, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Origin: base, Cookie: [...jar.values()].join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) jar.set(c.split('=')[0], c.split(';')[0]);
    return { status: r.status, body: await r.json() };
  };
}
try {
  await start();
  for (const route of ['/', '/index.html', '/flexfit', '/flexfit/']) {
    const html = await (await fetch(base + route)).text();
    assert.match(html, /<title>Flexfit/);
    assert.match(html, /id="partner-config"/);
    assert.match(html, /"chat":false/);
  }
  const portal = await (await fetch(base + '/flexfit/admin')).text();
  assert.match(portal, /id="portal-config"/);
  for (const route of ['/mikado', '/api/v1/admin/partners', '/api/v1/portal/mikado']) assert.equal((await fetch(base + route)).status, 404);
  const guest = browser();
  const experts = await guest('/api/experts?p=mikado');
  assert.equal(experts.status, 200);
  assert.deepEqual(experts.body.experts.map(e => e.id), ['ex-3373']);
  assert.equal(experts.body.experts[0].projects.length, 63);
  const catalog = await guest('/api/catalog');
  assert.equal(catalog.status, 200);
  assert.ok(catalog.body.items.length);
  assert.equal((await guest('/api/copilot?p=other', { message: 'test' })).status, 403);
  assert.equal((await guest('/api/boq/extract', {})).status, 403);
  assert.equal((await guest('/api/v1/portal/flexfit')).status, 401);
  await guest('/api/v1/auth/guest', {});
  const request = await guest('/api/v1/requests?p=other', { kind: 'lead', code: 'FF-LOCAL-TEST',
    home: { key: 'standalone-test', name: 'Nhà thử local', facts: { location: { value: 'Hà Nội' } }, flows: {} },
    contact: { phone: '0912345678', referralCode: 'FF-REF-99' },
    lead: { mode: 'jega', partnerType: 'any', city: 'Hà Nội' },
    consent: true, consentText: 'Đồng ý kiểm thử local' });
  assert.equal(request.status, 200, JSON.stringify(request.body));
  assert.deepEqual(request.body.recipients.map(r => r.proId), ['ex-3373']);
  const admin = browser();
  const customer = (await admin('/api/v1/auth/guest', {})).body.account;
  const login = await admin('/api/v1/auth/admin/login?p=flexfit', { username: 'admin', password: 'flexfit-local-only' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  assert.ok(!login.body.account.roles.includes('admin'));
  const dashboard = await admin('/api/v1/portal/flexfit');
  assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
  assert.ok(JSON.stringify(dashboard.body).includes('Nhà thử local'));
  assert.equal(dashboard.body.customers.find(c => c.name === 'Nhà thử local')?.referralCode, 'FF-REF-99');
  const byRef = await admin('/api/v1/portal/flexfit?q=FF-REF-99');
  assert.equal(byRef.status, 200);
  assert.equal(byRef.body.customers.length, 1);
  assert.equal(byRef.body.customers[0].referralCode, 'FF-REF-99');
  await stop();
  await start();
  const persisted = await admin('/api/v1/portal/flexfit');
  assert.equal(persisted.status, 200);
  assert.ok(JSON.stringify(persisted.body).includes('Nhà thử local'));
  assert.ok(!/catalog load:|api v1:|db_error/.test(output), output);
  const ids = new Set();
  for (const [idx, client] of [browser(), browser()].entries()) {
    const { id } = (await client('/api/v1/auth/guest', {})).body.account;
    const data = { expectedAccountId: id, contactLogin: true, name: 'Test', phone: '0912345678' };
    assert.equal((await client('/api/v1/me', data, 'PATCH')).status, 400);
    const ref = idx === 0 ? 'VOUCHER-2026' : '';
    const result = await client('/api/v1/me', { ...data, contactEmail: 'contact@example.com', referralCode: ref }, 'PATCH');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const { account } = (await client('/api/v1/me')).body;
    assert.equal(account.id, id);
    assert.equal(account.guest, false);
    assert.equal(account.verified, false);
    assert.equal(account.email, null);
    assert.equal(account.referralCode, idx === 0 ? 'VOUCHER-2026' : null);
    assert.equal((await client('/api/v1/portal/flexfit')).status, 401);
    ids.add(account.id);
  }
  assert.equal(ids.size, 2);
  const sendLead = (client, code, note, file = null, phone = '0912345678') => client('/api/v1/requests', {
    kind: 'lead', code, note, contact: { phone }, consent: true, consentText: 'Test',
    home: { key: 'standalone-test', name: 'Test', profile: { media: file ? [file] : [] } },
    lead: { mode: 'self', partnerType: 'any', followUp: true, hasAttachment: !!file }
  });
  assert.equal((await sendLead(guest, 'EMPTY', '   ')).status, 409);
  assert.equal((await sendLead(guest, 'EMPTY2', '', null, '0912345679')).status, 400);
  const fresh = await sendLead(guest, 'LD-NEXT', 'New kitchen');
  assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
  assert.equal(fresh.body.request.code, 'LD-NEXT');
  assert.equal((await sendLead(guest, 'LD-NEXT', 'New kitchen')).body.request.id, fresh.body.request.id);
  const other = browser();
  await other('/api/v1/auth/guest', {});
  assert.equal((await sendLead(other, 'LD-DUP', ' NEW   kitchen ', null, '+84912345678')).status, 409);
  const image = { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', kind: 'plan', leadAttachment: true };
  assert.equal((await sendLead(guest, 'LD-FILE', '', image)).status, 200);
  assert.equal((await sendLead(other, 'LD-RENAME', '', { ...image, label: 'renamed.png' })).status, 409);
  assert.equal((await admin('/api/v1/me')).body.account.id, customer.id);
  assert.equal((await admin('/api/v1/auth/admin/me')).body.account.adminLogin, true);
  await admin('/api/v1/auth/logout', {});
  assert.equal((await admin('/api/v1/me')).body.account, null);
  assert.equal((await admin('/api/v1/portal/flexfit')).status, 200);
  const second = (await admin('/api/v1/auth/guest', {})).body.account;
  await admin('/api/v1/auth/admin/logout', {});
  assert.equal((await admin('/api/v1/portal/flexfit')).status, 401);
  assert.equal((await admin('/api/v1/me')).body.account.id, second.id);

  // Combo Nhà phố / nhà tầng: 15 combo căn (5 loại nhà × 3 mức), không chứa từ MOHO, tính lại giá theo số phòng khai báo
  const combos = await guest('/api/v1/combos');
  assert.equal(combos.status, 200, JSON.stringify(combos.body));
  assert.equal(combos.body.allBundlesCount, 15, 'đủ 15 combo căn (gồm 3 combo nhà phố)');
  const nhaphoBundles = combos.body.bundles.filter((b) => b.unitType === 'nhapho');
  assert.equal(nhaphoBundles.length, 3, 'đủ 3 mức cho Nhà phố / nhà tầng');
  assert.ok(combos.body.bundles.every((b) => !/\bMOHO\b/i.test(b.name)), 'tên combo không chứa MOHO');
  const detail = await guest('/api/v1/combos/bundle-moho-nhapho-tieu-chuan');
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  const dSets = detail.body.item.sets;
  const priceOf = (r) => dSets.find((x) => x.room === r).priceVnd;
  const nguSets = dSets.filter((x) => x.room === 'ngu');
  const bathAddon = detail.body.bathAddons[0];
  const expectedHousePrice = priceOf('khach') * 2 + [0, 1, 2, 3, 4].reduce((t, i) => t + nguSets[i % nguSets.length].priceVnd, 0) + priceOf('an');
  const vRes = await guest('/api/v1/combos/voucher', {
    consent: true, consentText: 'Đồng ý kiểm thử combo nhà phố',
    comboId: 'bundle-moho-nhapho-tieu-chuan', addonSetId: bathAddon?.id || null,
    phone: '0977111222', province: 'Hà Nội', address: 'Nhà phố Cầu Giấy',
    house: { bedrooms: 5, living: 2, baths: 2 },
  });
  assert.equal(vRes.status, 200, JSON.stringify(vRes.body));
  assert.equal(vRes.body.voucher.comboName, 'Combo Nhà phố Tiêu chuẩn · 5PN');
  assert.equal(vRes.body.voucher.totalVnd, expectedHousePrice);
  const bathV = (vRes.body.vouchers || []).find((v) => v.isAddon);
  if (bathAddon && bathV) assert.equal(bathV.totalVnd, bathAddon.priceVnd * 2);

  // Chia sẻ tổng thể hồ sơ nhà (kind: 'dossier') gồm mặt bằng, style, 3D sơ bộ, dự toán
  const shareRes = await guest('/api/v1/shares', {
    kind: 'dossier',
    title: 'Hồ sơ nhà: Căn hộ thử nghiệm',
    description: 'Mặt bằng · Phong cách Japandi · Ảnh 3D · Dự toán ~250 tr',
    html: '<div class="dossier"><h3>1. Mặt bằng</h3><img src="__SHARE_IMG_0__" alt="3D"></div>',
    images: ['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='],
  });
  assert.equal(shareRes.status, 200, JSON.stringify(shareRes.body));
  assert.match(shareRes.body.path, /^\/s\/[\w-]+$/);
  const sharePage = await fetch(base + shareRes.body.path);
  assert.equal(sharePage.status, 200);
  const shareHtml = await sharePage.text();
  assert.ok(shareHtml.includes('Hồ sơ nhà'), 'trang chia sẻ hiển thị nhãn Hồ sơ nhà');
  assert.ok(shareHtml.includes('/assets/brand/logo-ngang-mau.svg'), 'trang chia sẻ dùng logo Flexfit');
  assert.ok(shareHtml.includes(`/api/v1/shares/${shareRes.body.id}/img/0`), 'ảnh đính kèm được thay đúng URL');
  const shareImg = await fetch(`${base}/api/v1/shares/${shareRes.body.id}/img/0`);
  assert.equal(shareImg.status, 200);
  assert.equal(shareImg.headers.get('content-type'), 'image/png');

  console.log('Standalone HTTP checks passed: branding, Flexfit scoping, disabled features, catalog, local login, lead routing, portal, combo nhapho, dossier share and restart persistence.');
} finally {
  await stop();
  if (path.dirname(dataDir) === os.tmpdir() && path.basename(dataDir).startsWith('flexfit-test-')) fs.rmSync(dataDir, { recursive: true, force: true });
}
