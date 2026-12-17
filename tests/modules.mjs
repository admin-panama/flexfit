// Kiểm thử hệ module (public/js/modules.js): danh sách chung, công tắc trang chính (server/site-modules.mjs), chặn API AI,
// đường thay thế khi tắt, CTA cuối bước không dẫn vào module tắt, chuyển hướng link cũ, trợ lý không mở module tắt.
import assert from 'node:assert/strict';
process.env.MAIL_SILENT = '1';
process.env.ADMIN_EMAILS = 'admin@jega.test';

let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const M = await import('../public/js/modules.js');
const R = await import('../public/js/partner-rules.js');
const { FLOWS: ALL_FLOWS } = await import('../public/js/data.js');
const ALL_IDS = ALL_FLOWS.map((f) => f.id);

// ---------- 1. Danh sách chung ----------
await test('Danh sách: mỗi ô trang chủ là một module; đối tác dùng đúng danh sách này; đường thay thế trỏ tới module có thật', () => {
  for (const id of [...ALL_IDS, 'combo']) assert.ok(M.moduleOf(id), `thiếu module ${id}`);
  assert.deepEqual(R.FEATURES.map(([k]) => k), M.MODULE_IDS, 'đối tác bật/tắt đúng danh sách module');
  assert.equal(R.FEATURES.find(([k]) => k === 'combo')[1], 'Combo trọn gói');
  for (const m of M.MODULES) if (m.id !== 'chat') assert.ok(M.FALLBACK[m.id]?.length, `module ${m.id} chưa có đường thay thế`);
  for (const [k, xs] of Object.entries(M.FALLBACK)) for (const x of xs) { assert.ok(M.moduleOf(x), `${k} → ${x} không tồn tại`); assert.notEqual(x, k); }
  assert.deepEqual(M.LEAD_IDS, ['experts', 'tryon', 'boq', 'combo']);
});

await test('Mặc định: bật hết trừ combo (giữ như cũ); khóa lạ / sai kiểu bị bỏ qua', () => {
  const d = M.siteDefaults();
  assert.equal(d.combo, false);
  for (const id of M.MODULE_IDS.filter((x) => x !== 'combo')) assert.equal(d[id], true);
  const v = M.normalizeSite({ render: false, hack: false, budget: 'no', combo: true });
  assert.equal(v.render, false); assert.equal(v.budget, true); assert.equal(v.combo, true); assert.ok(!('hack' in v));
  assert.deepEqual(M.normalizeSite(null), d);
});

await test('Đường thay thế: bật → giữ nguyên; tắt → bước kế tiếp hợp lý, rồi tới module ra lead; tắt hết → null', () => {
  const st = (off) => (id) => !off.includes(id);
  assert.equal(M.resolveFlow('render', st([])), 'render');
  assert.equal(M.resolveFlow('render', st(['render'])), 'budget');
  assert.equal(M.resolveFlow('render', st(['render', 'budget'])), 'experts');
  assert.equal(M.resolveFlow('experts', st(['experts'])), 'boq');
  assert.equal(M.resolveFlow('tryon', st(['tryon', 'boq'])), 'experts');
  // Bước gốc + chuỗi thay thế đều tắt → module ra lead bất kỳ đang bật.
  assert.equal(M.resolveFlow('space', st(['space', 'style', 'budget', 'experts'])), 'tryon');
  // Không quay lại bước đang đứng.
  assert.equal(M.resolveFlow('tryon', st(['tryon']), ['boq']), 'experts');
  assert.equal(M.resolveFlow('render', st([...M.MODULE_IDS])), null);
  // Combo tắt thì không bao giờ được chọn làm bước thay thế.
  assert.equal(M.resolveFlow('boq', st(['boq', 'experts', 'tryon', 'combo'])), 'space');
});

// ---------- 2. Server: công tắc trang chính + chặn API ----------
const { makePglite, setDriver } = await import('../server/db.mjs');
const db = await makePglite();
setDriver(db);
const { handle } = await import('../server/v1/index.mjs');
const { outbox } = await import('../server/mail.mjs');
const PT = await import('../server/partners.mjs');
const SM = await import('../server/site-modules.mjs');
const sql = async (s, p) => (await db.query(s, p)).rows;
let ipn = 0;
function browser() {
  let cookie = '';
  const call = async (method, path, body) => {
    const [p, qs] = path.split('?');
    const r = await handle({ method, path: p, query: Object.fromEntries(new URLSearchParams(qs || '')), body,
      headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test', cookie }, ip: '10.9.0.' + (1 + (ipn++ % 200)) });
    for (const c of r.cookies || []) { const [kv] = c.split(';'); cookie = kv.endsWith('=') ? '' : kv; }
    return r;
  };
  return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b) => call('PUT', p, b), cookie: () => cookie };
}
async function login(b, email) {
  await b.post('auth/start', { email });
  const code = outbox.filter((m) => m.to === email).at(-1).text.match(/\b(\d{6})\b/)[1];
  return (await b.post('auth/verify', { email, code })).body.account;
}
const guest = browser(), admin = browser(), ops = browser(), user = browser();
await login(admin, 'admin@jega.test');
await login(user, 'khach@jega.test');
const opsAcc = await login(ops, 'ops@jega.test');

await test('Khách đọc công tắc: chưa ai đổi → bật hết, combo ẩn', async () => {
  const r = await guest.get('site/modules');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.modules, M.siteDefaults());
});

await test('Chỉ admin đổi được: khách thường và chưa đăng nhập bị từ chối; module lạ báo lỗi', async () => {
  assert.equal((await guest.put('admin/modules/render', { on: false })).status, 403);
  assert.equal((await user.put('admin/modules/render', { on: false })).status, 403);
  assert.equal((await user.get('admin/modules')).status, 403);
  // Vận hành (ops) không đổi được công tắc — liên quan chi phí AI (luật vai trò 05/12).
  const promote = await handle({ method: 'PATCH', path: `admin/accounts/${opsAcc.id}`, query: {}, body: { roles: ['customer', 'ops'] },
    headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test', cookie: admin.cookie() }, ip: '10.9.9.9' });
  assert.equal(promote.status, 200);
  assert.ok((await ops.get('me')).body.account.roles.includes('ops'));
  assert.equal((await ops.put('admin/modules/render', { on: false })).status, 403);
  assert.equal((await ops.get('admin/modules')).status, 403);
  assert.equal((await admin.put('admin/modules/khong-co', { on: false })).status, 400);
  assert.equal((await guest.get('site/modules')).body.modules.render, true, 'không đổi gì');
});

await test('Admin tắt Ảnh 3D → khách thấy ngay; ghi nhật ký quản trị; màn quản trị liệt kê đủ module', async () => {
  const r = await admin.put('admin/modules/render', { on: false });
  assert.equal(r.status, 200); assert.equal(r.body.modules.render, false);
  assert.equal((await guest.get('site/modules')).body.modules.render, false);
  const log = await sql("select action, target, detail from audit_log where action = 'site_module_set' order by id desc limit 1");
  assert.equal(log[0].target, 'render'); assert.equal(log[0].detail.on, false);
  const a = await admin.get('admin/modules');
  assert.deepEqual(a.body.list.map((x) => x.id), M.MODULE_IDS);
  assert.equal(a.body.list.find((x) => x.id === 'render').on, false);
});

await test('Server chặn API AI của module tắt ở trang chính — kể cả gọi từ trang đối tác', async () => {
  await admin.post('admin/partners', { slug: 'mikado', name: 'Mikado', kind: 'brand', features: { boq: false } });
  PT.forget();
  const d = await PT.denyFeature({}, 'render');
  assert.equal(d.status, 403); assert.equal(d.body.error, 'feature_off'); assert.match(d.body.message, /Ảnh 3D đang tạm đóng/);
  assert.equal((await PT.denyFeature({ p: 'mikado' }, 'render')).status, 403, 'đối tác không mở lại được module trang chính đã tắt');
  assert.equal(await PT.denyFeature({}, 'space'), null, 'module khác vẫn chạy');
  assert.equal((await PT.denyFeature({ p: 'mikado' }, 'boq')).status, 403, 'đối tác tắt riêng vẫn chặn');
  assert.equal(await PT.denyFeature({}, 'boq'), null, 'đối tác tắt không ảnh hưởng trang chính');
  await admin.put('admin/modules/render', { on: true });
  assert.equal(await PT.denyFeature({}, 'render'), null, 'bật lại → chạy lại');
});

await test('Combo: tắt ở trang chính chỉ ẩn (link vẫn mở, AI không bị chặn); dùng chung cờ với tab Combo; tắt thử đồ không khóa combo', async () => {
  // Bật qua mục Module → tab Combo thấy bật, ngưỡng giá giữ nguyên.
  await admin.get('admin/combos');   // tạo dữ liệu combo + ngưỡng mặc định
  const before = (await sql("select value from app_settings where key = 'combo_settings'"))[0].value;
  await admin.put('admin/modules/combo', { on: false });
  let cs = (await sql("select value from app_settings where key = 'combo_settings'"))[0].value;
  assert.equal(cs.showOnHome, false); assert.deepEqual(cs.thresholds, before.thresholds, 'không mất ngưỡng giá');
  assert.equal((await admin.get('admin/combos')).body.settings.showOnHome, false);
  assert.equal((await guest.get('site/modules')).body.modules.combo, false);
  assert.equal(await PT.denyFeature({}, 'combo'), null, 'combo tắt ở trang chính: không chặn AI (link #/combo vẫn dùng được)');
  // Bật lại từ tab Combo → mục Module thấy bật ngay (không chờ bộ nhớ đệm).
  await admin.put('admin/combos/settings', { showOnHome: true });
  assert.equal((await guest.get('site/modules')).body.modules.combo, true);
  cs = (await sql("select value from app_settings where key = 'combo_settings'"))[0].value;
  assert.deepEqual(cs.thresholds, before.thresholds);
  // Tắt thử đồ: khóa API thử đồ nhưng không khóa thử combo.
  await admin.put('admin/modules/tryon', { on: false });
  assert.equal((await PT.denyFeature({}, 'tryon')).status, 403);
  assert.equal(await PT.denyFeature({}, 'combo'), null);
  await admin.put('admin/modules/tryon', { on: true });
  // Đối tác tắt combo → chặn thật ở trang đối tác.
  await admin.put('admin/partners/mikado', { name: 'Mikado', kind: 'brand', features: { boq: false, combo: false } });
  PT.forget();
  assert.equal((await PT.denyFeature({ p: 'mikado' }, 'combo')).status, 403);
});

await test('Lỗi CSDL khi đọc công tắc → bật hết (không ẩn nhầm), không ném lỗi', async () => {
  await admin.put('admin/modules/space', { on: false });
  SM.forgetSiteModules();
  setDriver({ query: async () => { throw new Error('db down'); } });
  try {
    const v = await SM.siteModules();
    assert.deepEqual(v, M.siteDefaults());
    assert.equal(await SM.siteModuleOn('space'), true);
  } finally { setDriver(db); SM.forgetSiteModules(); }
  assert.equal((await guest.get('site/modules')).body.modules.space, false, 'CSDL về → đúng trạng thái đã lưu');
  await admin.put('admin/modules/space', { on: true });
});

await test('Mã nguồn API: thử combo gửi ?src=combo; route render chọn đúng công tắc', async () => {
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(new URL('../public/js/flows/combo.js', import.meta.url), 'utf8'), /\/api\/collection\?src=combo/);
  const api = fs.readFileSync(new URL('../api/render.js', import.meta.url), 'utf8');
  assert.match(api, /src === 'combo' \? 'combo'/);
  const local = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(local, /cq\.src === 'combo' \? 'combo' : 'tryon'/);
});

// ---------- 3. Trình duyệt: bản lưu trên máy tắt Ảnh 3D + Tìm KTS ----------
const disk = new Map([['jega.modules', JSON.stringify({ ...M.siteDefaults(), render: false, experts: false })]]);
let serverState = { ...M.siteDefaults(), render: false, experts: false };
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) };
globalThis.location = { hash: '#/', href: 'http://jega.test/', origin: 'http://jega.test' };
globalThis.document = { addEventListener() {}, getElementById: () => null, documentElement: { dataset: {} } };
const fetchLog = [];
globalThis.window = globalThis;
globalThis.fetch = async (u) => { fetchLog.push(String(u)); return new Response(JSON.stringify({ modules: serverState }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
const Mod = await import('../public/js/partner.js');
const { FLOWS, MILESTONES } = await import('../public/js/data.js');
const S = await import('../public/js/store.js');
const { A } = await import('../public/js/actions.js');
await import('../public/js/welcome.js');
const { nextStep } = await import('../public/js/cta.js');
const { renderEntry, renderStart } = await import('../public/js/flows/home.js');
const { ROUTES } = await import('../public/js/agent-context.js');
const { interpret, quickFor } = await import('../public/js/copilot.js');
const dec = (h) => h.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

await test('Mở trang: đọc bản lưu trên máy ngay (không chờ mạng), bỏ module tắt khỏi trang chủ và Hồ sơ nhà', () => {
  assert.ok(!FLOWS.some((f) => f.id === 'render' || f.id === 'experts'));
  assert.ok(!MILESTONES.some((m) => m.flow === 'render' || m.flow === 'experts'));
  assert.equal(S.journey().length, 5, 'tiến độ chỉ đếm module đang bật');
  assert.ok(Mod.off('render') && Mod.off('experts') && !Mod.off('budget') && !Mod.off('home') && !Mod.off('pro'));
  assert.ok(fetchLog.some((u) => u.endsWith('/api/v1/site/modules')), 'vẫn hỏi server để cập nhật ngầm');
  const html = dec(renderEntry());
  assert.doesNotMatch(html, /"flow":"render"|"flow":"experts"/);
  assert.match(html, /"flow":"budget"/);
});

await test('CTA cuối bước: không dẫn vào module tắt; tắt Tìm KTS → thẻ chính chuyển sang nhận báo giá NCC (vẫn ra lead)', () => {
  for (const from of ['space', 'spaceRenovate', 'style', 'renderNoPlan', 'render', 'budget', 'experts', 'boq']) {
    const html = dec(nextStep(from));
    assert.doesNotMatch(html, /ctaPro/, `${from}: không mở Tìm KTS`);
    assert.doesNotMatch(html, /"flow":"(render|experts)"/, `${from}: không dẫn vào module tắt`);
    assert.match(html, /data-ui="partners"/, `${from}: luôn có thẻ ra lead`);
  }
  // Phong cách: bước gốc là Ảnh 3D (tắt) → thay bằng Ước tính chi phí.
  const st = dec(nextStep('style'));
  assert.match(st, /"flow":"budget"/); assert.match(st, /Ước tính chi phí/); assert.match(st, /Nhận báo giá vật liệu, đồ nội thất/);
  // Cải tạo: lối phụ "tìm nhà thầu" (Tìm KTS tắt) → bước ra lead NCC kế tiếp.
  assert.match(dec(nextStep('spaceRenovate')), /"flow":"boq"/);
  // Bóc tách: không gợi ý quay lại chính nó.
  assert.doesNotMatch(dec(nextStep('boq')), /"flow":"boq"/);
});

await test('Link cũ / nút cũ vào module tắt → mở module thay thế; Tìm KTS tắt thì nút KTS cũng chuyển hướng', async () => {
  globalThis.location.hash = '#/';
  await A.openFlow({ flow: 'render' });
  assert.equal(globalThis.location.hash, '/budget');
  await A.openFlow({ flow: 'experts' });
  assert.equal(globalThis.location.hash, '/boq');
  await A.ctaPro({ type: 'architect', from: 'style' });
  assert.equal(globalThis.location.hash, '/boq');
  await A.openFlow({ flow: 'space' });
  assert.equal(globalThis.location.hash, '/space', 'module đang bật mở bình thường');
});

await test('"Nên bắt đầu từ đâu": gợi ý tìm KTS (tắt) → gợi ý bước thay thế, không lỗi', () => {
  S.ui.tri = { worry: 'who' };
  const html = dec(renderStart());
  assert.match(html, /"flow":"boq"/); assert.doesNotMatch(html, /"flow":"experts"/);
  S.ui.tri = { worry: 'money' };
  assert.match(dec(renderStart()), /"flow":"budget"/);
  S.ui.tri = null;
});

await test('Trợ lý: không mở / gợi ý module tắt (cả AI lẫn trả lời theo luật)', () => {
  assert.ok(!ROUTES.has('render') && ROUTES.has('budget') && ROUTES.has('home'));
  // Gợi ý nhanh dưới khung chat không mời vào module tắt.
  const chips = [quickFor({ route: 'space', status: { space: 'done' } }), quickFor({ route: 'style', status: { needs: 'done' } }), quickFor({ route: '', status: {} }), quickFor({ route: 'budget', flows: { budget: { scopes: ['noi-that'] } }, status: { budget: 'done' } })].flat();
  assert.ok(chips.length > 4);
  assert.ok(!chips.some((x) => /3D|kiến trúc sư|chuyên gia/i.test(x)), 'còn gợi ý: ' + chips.join(' | '));
  assert.ok(chips.includes('Tôi cần ước tính ngân sách'), 'gợi ý module đang bật vẫn còn');
  const r = interpret('cho tôi xem ảnh 3d nhà tôi', { route: '' });
  assert.notEqual(r.suggestedRoute, 'render');
  assert.ok(!(r.actions || []).some((a) => a.args?.flow === 'render'));
});

await test('Admin đổi công tắc giữa phiên → danh sách tự dựng lại, màn hình được báo vẽ lại, bản lưu cập nhật', async () => {
  let redraw = 0; const off = Mod.onModulesChange(() => redraw++);
  serverState = { ...M.siteDefaults(), experts: false };   // bật lại Ảnh 3D
  assert.equal(await Mod.refreshModules(), true);
  assert.equal(redraw, 1);
  assert.ok(FLOWS.some((f) => f.id === 'render'));
  assert.deepEqual(FLOWS.map((f) => f.id), ALL_IDS.filter((x) => x !== 'experts'), 'giữ đúng thứ tự gốc');
  assert.equal(JSON.parse(disk.get('jega.modules')).render, true);
  assert.equal(await Mod.refreshModules(), false, 'không đổi → không vẽ lại');
  assert.equal(redraw, 1);
  // Server lỗi → giữ nguyên trạng thái, không ẩn thêm gì.
  globalThis.fetch = async () => new Response('x', { status: 503 });
  assert.equal(await Mod.refreshModules(), false);
  assert.ok(FLOWS.some((f) => f.id === 'render'));
  off();
});

console.log(`\n${n} kiểm thử hệ module đều đạt.`);
process.exit(0);
