// Kiểm thử đối tác nhúng (living.jega.asia/<slug>) trên PGlite: cấu hình, trang, nguồn khách, độc quyền ngành, SLA không chuyển lead.
import assert from 'node:assert/strict';
process.env.MAIL_SILENT = '1';
delete process.env.ADMIN_EMAILS;
const { makePglite, setDriver } = await import('../server/db.mjs');
const db = await makePglite();
setDriver(db);
const { handle } = await import('../server/v1/index.mjs');
const { hashPw } = await import('../server/v1/auth.mjs');
const { outbox } = await import('../server/mail.mjs');
const { sweepSla } = await import('../server/v1/core.mjs');
const { listExperts } = await import('../server/experts.mjs');
const PT = await import('../server/partners.mjs');
const { partnerPage, brandCss } = await import('../server/partner-page.mjs');
const R = await import('../public/js/partner-rules.js');
const { forPartner } = await import('../server/catalog.mjs');

let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };
const sql = async (s, p) => (await db.query(s, p)).rows;
function browser() {
  let cookie = '';
  const call = async (method, path, body) => {
    const [p, qs] = path.split('?');
    const r = await handle({ method, path: p, query: Object.fromEntries(new URLSearchParams(qs || '')), body,
      headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test', cookie }, ip: '10.1.0.' + (1 + (n % 200)) });
    for (const c of r.cookies || []) { const [kv] = c.split(';'); cookie = kv.endsWith('=') ? '' : kv; }
    return r;
  };
  return { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b) => call('PUT', p, b), patch: (p, b) => call('PATCH', p, b) };
}
async function login(b, email) {
  await b.post('auth/start', { email });
  const code = outbox.filter((m) => m.to === email).at(-1).text.match(/\b(\d{6})\b/)[1];
  return (await b.post('auth/verify', { email, code })).body.account;
}
const home = (key) => ({ key, name: 'Căn hộ thử', facts: { location: { value: 'Hà Nội' } }, flows: {} });
const consent = { consent: true, consentText: 'Tôi đồng ý gửi thông tin.' };

for (let i = 1; i <= 4; i++) await sql(`insert into pros (id, source, name, types, province, areas, styles, budget, published) values ($1,'directory',$2,'{architect}','Hà Nội','{Hà Nội}','{Japandi}','[100,2000]'::jsonb, true)`, ['ex-' + i, 'KTS ' + i]);
await sql(`insert into pros (id, source, name, types, roles, fields, province, published) values ('ex-tile','directory','Gạch Đối Thủ','{supplier}','{Nhà cung cấp}','{Gạch ốp lát}','Hà Nội', true)`);
await sql(`insert into pros (id, source, name, types, province, published) values ('ex-ff','directory','Flexfit','{architect,contractor}','Hà Nội', false)`);   // chưa công khai ở danh bạ chung

const admin = browser();
await login(admin, 'admin@jega.test');
const legacyAdminEmail = browser();
await login(legacyAdminEmail, 'admin@jega.test');
await sql("update accounts set username = 'jega-admin', roles = '{admin}', password_hash = $1 where lower(email) = 'admin@jega.test'", [hashPw('test-only-admin-password')]);
const staffLogin = await admin.post('auth/admin/login?p=flexfit', { username: 'jega-admin', password: 'test-only-admin-password' });
assert.equal(staffLogin.status, 200, JSON.stringify(staffLogin.body));
const flexfitSale = browser();

await test('Luật: slug hợp lệ / tên cấm, ngành của mẫu catalog, ẩn hãng khác cùng ngành', async () => {
  assert.ok(R.validSlug('flexfit')); assert.ok(!R.validSlug('admin')); assert.ok(!R.validSlug('Flex Fit'));
  assert.equal(R.slugFromPath('/mikado'), 'mikado'); assert.equal(R.slugFromPath('/index.html'), null); assert.equal(R.slugFromPath('/'), null);
  const tile = { cat: 'Sàn & ốp', _g: '', _t: 'gach op lat 60x60', supplierKey: 'viglacera' };
  const wood = { cat: 'Sàn & ốp', _g: 'Gỗ công nghiệp & vật liệu tủ', _t: 'san go an cuong', supplierKey: 'ancuong' };
  const own = { ...tile, supplierKey: 'mikado' };
  const p = { segments: ['gach', 'tbvs'], supplierKeys: ['mikado'] };
  assert.deepEqual(R.segmentsOfItem(tile), ['gach']);
  assert.ok(R.hidesItem(p, tile)); assert.ok(!R.hidesItem(p, own)); assert.ok(!R.hidesItem(p, wood), 'sàn gỗ không thuộc ngành độc quyền → vẫn hiện');
  assert.deepEqual(forPartner([tile, wood, own], p), [wood, own]);
  assert.match(brandCss('#123456'), /--brand:#123456/);
});

await test('Admin tạo đối tác; slug trùng/cấm bị từ chối', async () => {
  const r = await admin.post('admin/partners', { slug: 'flexfit', name: 'Flexfit', kind: 'build', exclusivePros: true, proId: 'ex-ff', features: { boq: false } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await admin.post('admin/partners', { slug: 'flexfit', name: 'X' })).status, 400);
  assert.equal((await admin.post('admin/partners', { slug: 'admin', name: 'X' })).status, 400);
  const m = await admin.post('admin/partners', { slug: 'mikado', name: 'Mikado', kind: 'brand', segments: ['gach', 'tbvs'], supplierKeys: 'mikado' });
  assert.equal(m.status, 200);
  assert.equal((await browser().get('admin/partners')).status, 403, 'chỉ admin');
});

await test('Trang /flexfit chèn cấu hình + tiêu đề; slug lạ, đã tắt hay hết hạn → về bản chung', async () => {
  PT.forget();
  const html = '<html><head><title>JEGA</title><meta property="og:title" content="x"><link rel="canonical" href="https://living.jega.asia/"></head><body></body></html>';
  const r = await partnerPage('/flexfit', html);
  assert.match(r.html, /id="partner-config"/); assert.match(r.html, /<title>Flexfit · /); assert.match(r.html, /canonical" href="https:\/\/living.jega.asia\/flexfit"/);
  assert.match(r.headers['Content-Security-Policy'], /frame-ancestors 'self'$/);
  assert.equal((await partnerPage('/khongco', html)).redirect, '/');
  assert.equal((await partnerPage('/flexfit/', html)).redirect, '/flexfit');
  await admin.put('admin/partners/mikado', { name: 'Mikado', kind: 'brand', segments: ['gach'], supplierKeys: 'mikado', contractEnd: '2020-01-01' });
  PT.forget();
  assert.equal((await partnerPage('/mikado', html)).redirect, '/', 'hết hạn hợp đồng');
  const adm = await partnerPage('/mikado/admin', html);
  assert.match(adm.html, /id="portal-config"/, 'trang quản trị vẫn mở khi trang đối tác hết hạn'); assert.match(adm.html, /<base href="\/">/);
  assert.match(adm.html, /noindex/); assert.doesNotMatch(adm.html, /partner-config/, 'không chạy chế độ trang khách');
  assert.equal(JSON.parse(/<script id="portal-config" type="application\/json">(.*?)<\/script>/.exec(adm.html)[1]).slug, 'mikado');
  assert.equal((await partnerPage('/khongco/admin', html)).redirect, '/');
  await admin.put('admin/partners/mikado', { name: 'Mikado', kind: 'brand', segments: ['gach', 'tbvs'], supplierKeys: 'mikado' });
  PT.forget();
  assert.ok((await partnerPage('/mikado', html)).html);
});

await test('Copilot và link chia sẻ dùng đối tác đã xác thực', async () => {
  const { copilotSystem } = await import('../server/api.mjs');
  const { withPartner } = await import('../server/usage.mjs');
  assert.match(await withPartner({p:'flexfit'}, copilotSystem), /kết nối trực tiếp với Flexfit/);
  assert.equal(await withPartner({p:'unknown'}, copilotSystem), await copilotSystem());
  const share = await browser().post('shares?p=flexfit', {kind:'budget', html:'<p>Chi phí</p>'});
  assert.equal(share.status, 200);
  const { page } = await import('../server/v1/share.mjs');
  assert.match((await page(share.body.id, 'https://jega.test')).html, /flexfit\?utm_source=share&amp;utm_medium=budget#\/budget/);
});

await test('Danh bạ ở /flexfit: chỉ còn Flexfit (kể cả chưa công khai); bản chung không thấy Flexfit', async () => {
  const ff = await PT.partnerOf('flexfit');
  const list = (await listExperts({}, ff)).body.experts.map((e) => e.id);
  assert.deepEqual(list, ['ex-ff', 'ex-tile'], 'KTS/nhà thầu khác bị ẩn; NCC (khác ngành) vẫn hiện');
  const pub = (await listExperts()).body.experts.map((e) => e.id);
  assert.ok(!pub.includes('ex-ff') && pub.includes('ex-1'));
  const mk = await PT.partnerOf('mikado');
  const mlist = (await listExperts({}, mk)).body.experts.map((e) => e.id);
  assert.ok(!mlist.includes('ex-tile'), 'NCC gạch đối thủ bị ẩn ở trang Mikado'); assert.ok(mlist.includes('ex-1'), 'KTS vẫn hiện ở trang hãng gạch');
});

let reqId, leadGuest;
await test('Khách vào /flexfit: nguồn tài khoản + hồ sơ + yêu cầu = flexfit; lead chỉ gửi Flexfit dù chọn "JEGA chọn giúp"', async () => {
  const g = browser();
  leadGuest = g;
  await g.post('auth/guest?p=flexfit');
  const r = await g.post('requests?p=flexfit', { kind: 'lead', code: 'RQ-FF1', home: home('ff-home'), lead: { mode: 'jega', partnerType: 'any', city: 'Hà Nội' }, contact: { name: 'Chị Hoa', phone: '0912000111' }, ...consent });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  reqId = r.body.id;
  assert.deepEqual(r.body.recipients.map((x) => x.proId), ['ex-ff']);
  const src = await sql('select source from request_recipients where request_id = $1', [r.body.id]);
  assert.equal(src[0].source, 'partner', 'lead từ trang đối tác → đối tác thấy liên hệ ngay, không trừ credit');
  const row = (await sql('select r.partner, r.mode, h.source, a.first_source from requests r join homes h on h.id = r.home_id join accounts a on a.id = r.account_id where r.id = $1', [reqId]))[0];
  assert.deepEqual([row.partner, row.mode, row.source, row.first_source], ['flexfit', 'self', 'flexfit', 'flexfit']);
  const add = await g.post(`requests/${reqId}/choose?p=flexfit`, { proId: 'ex-1' });
  assert.equal(add.status, 409, 'không thêm đơn vị khác vào yêu cầu của đối tác');
});

await test('Khách bản chung giữ nguồn jega; yêu cầu gửi ở bản chung không gắn đối tác', async () => {
  const g = browser();
  await g.post('auth/guest');
  const r = await g.post('requests', { kind: 'consult', code: 'RQ-J1', home: home('j-home'), recipients: [{ proId: 'ex-1' }], ...consent });
  const row = (await sql('select r.partner, a.first_source from requests r join accounts a on a.id = r.account_id where r.id = $1', [r.body.id]))[0];
  assert.deepEqual([row.partner, row.first_source], [null, 'jega']);
});

await test('Trễ SLA: lead của đối tác không hết hạn, không chuyển ai; chỉ ghi partner_sla_late một lần', async () => {
  await sql("update request_recipients set deadline_at = now() - interval '1 hour' where request_id = $1", [reqId]);
  await sweepSla({ force: true }); await sweepSla({ force: true });
  const rec = await sql('select pro_id, status from request_recipients where request_id = $1', [reqId]);
  assert.deepEqual(rec.map((x) => [x.pro_id, x.status]), [['ex-ff', 'pending']]);
  const ev = await sql("select count(*)::int n from request_events where request_id = $1 and kind = 'partner_sla_late'", [reqId]);
  assert.equal(ev[0].n, 1);
});

await test('Tính năng tắt (Flexfit tắt bóc tách) → API AI trả 403; bật thì cho qua', async () => {
  const off = await PT.denyFeature({ p: 'flexfit' }, 'boq');
  assert.equal(off.status, 403);
  assert.equal(await PT.denyFeature({ p: 'flexfit' }, 'render'), null);
  assert.equal(await PT.denyFeature({}, 'boq'), null, 'bản chung không bị chặn');
});

await test('Admin lọc theo nguồn: tài khoản / hồ sơ nhà / yêu cầu của Flexfit', async () => {
  const rq = await admin.get('admin/requests?src=flexfit&state=');
  assert.equal(rq.status, 200, JSON.stringify(rq.body));
  assert.ok(rq.body.requests.length >= 1 && rq.body.requests.every((x) => x.src === 'flexfit'));
  const hm = await admin.get('admin/homes?src=jega');
  assert.ok(hm.body.homes.every((x) => !x.src || x.src === 'jega'));
  const list = await admin.get('admin/partners');
  const ff = list.body.partners.find((p) => p.slug === 'flexfit');
  assert.equal(ff.stats.requests, 1); assert.equal(ff.stats.homes, 1);
  const mem = await admin.post('admin/partners/flexfit/members', { email: 'sale@flexfit.test' });
  assert.equal(mem.status, 200); assert.equal(mem.body.partners.find((p) => p.slug === 'flexfit').members[0].email, 'sale@flexfit.test');
  await sql(`update accounts set username = 'admin', name = 'Flexfit', roles = '{partner_admin}', password_hash = $1
    where lower(email) = 'sale@flexfit.test'`, [hashPw('test-only-password')]);
});

await test('Trang /flexfit/admin: username/mật khẩu được phép; email thành viên không tự đăng nhập được', async () => {
  assert.equal((await legacyAdminEmail.get('portal/flexfit')).status, 401, 'phiên email cũ không mở được cổng kể cả tài khoản còn role admin');
  const sale = flexfitSale;
  const denied = await browser().post('auth/admin/login?p=flexfit', { username: 'admin', password: 'wrong-test-password' });
  assert.equal(denied.status, 400, 'mật khẩu sai bị từ chối');
  const loginResult = await sale.post('auth/admin/login?p=flexfit', { username: 'admin', password: 'test-only-password' });
  assert.equal(loginResult.status, 200, JSON.stringify(loginResult.body));
  assert.equal(loginResult.body.account.username, 'admin');
  const mine = await sale.get('portal');
  assert.deepEqual(mine.body.partners.map((x) => x.slug), ['flexfit']);
  assert.deepEqual((await sale.get('auth/admin/me')).body.account.partners, ['flexfit'], 'phiên báo trang đối tác được quản trị (lối vào thanh trên)');
  assert.equal((await sale.get('admin/partners')).status, 403, 'quản trị đối tác không vào được admin JEGA');
  assert.equal((await sale.post('admin/partners/flexfit/members', { email: 'x@flexfit.test' })).status, 403, 'không tự thêm thành viên');
  assert.equal((await sale.get('portal/mikado')).status, 403, 'không phải thành viên Mikado');
  assert.equal((await browser().get('portal/flexfit')).status, 401);
  const ov = await sale.get('portal/flexfit?days=30');
  assert.equal(ov.status, 200, JSON.stringify(ov.body));
  assert.equal(ov.body.customers.length, 1, 'chỉ khách đến từ /flexfit');
  const c = ov.body.customers[0];
  assert.equal(c.phone, '0912000111'); assert.equal(c.customerName, 'Chị Hoa'); assert.equal(c.stage, 'moi');
  assert.equal(c.verified, false, 'số điện thoại điền trong form chưa được coi là đã xác thực');
  assert.equal(ov.body.stats.requests, 1);
  assert.equal(ov.body.stats.contacts, 1, 'form gửi nhu cầu được tính dù chưa OTP');
  assert.equal((await sale.post(`portal/flexfit/homes/${c.id}`, { stage: 'da_lien_he', note: 'Đã gọi, hẹn thứ 7' })).status, 200);
  const dt = await sale.get(`portal/flexfit/homes/${c.id}`);
  assert.equal(dt.body.customer.stage, 'da_lien_he'); assert.equal(dt.body.customer.note, 'Đã gọi, hẹn thứ 7');
  assert.equal(dt.body.requests.length, 1); assert.equal(dt.body.customer.facts.location, 'Hà Nội');
  const { sha } = await import('../server/v1/util.mjs');
  const code = '123456';
  await sql('insert into login_codes (phone, code_hash, expires_at) values ($1, $2, now() + interval \'5 minutes\')', [c.phone, sha(c.phone + ':' + code)]);
  const otp = await leadGuest.post('auth/verify?p=flexfit', { phone: c.phone, code, newPassword: 'otp-test-password' });
  assert.equal(otp.status, 200, JSON.stringify(otp.body));
  const verified = await sale.get('portal/flexfit?days=30');
  assert.equal(verified.body.customers.find((x) => x.id === c.id).verified, true, 'đăng nhập OTP chuyển trạng thái sang đã xác thực');
  const other = (await sql("select id from homes where client_key = 'j-home'"))[0].id;
  assert.equal((await sale.get(`portal/flexfit/homes/${other}`)).status, 404, 'khách bản chung không thuộc Flexfit');
  assert.equal((await sale.post(`portal/flexfit/homes/${other}`, { stage: 'chot' })).status, 404);
  const f = (await sale.get('portal/flexfit?stage=chot')).body.customers;
  assert.equal(f.length, 0);
  const csv = await sale.get('portal/flexfit/export');
  assert.match(csv.type, /text\/csv/); assert.match(csv.raw.toString('utf8'), /Chị Hoa,0912000111/); assert.match(csv.raw.toString('utf8'), /Đã xác thực/); assert.match(csv.raw.toString('utf8'), /Đã liên hệ/);
});

await test('Chi phí AI ghi theo đối tác; báo cáo nguồn cho admin nhân 3 ở phía đối tác', async () => {
  const { record, withPartner } = await import('../server/usage.mjs');
  await withPartner({ p: 'flexfit' }, () => record({ route: 'render', provider: 'gemini', model: 'gemini-2.5-flash-image', usage: { promptTokenCount: 1000, candidatesTokenCount: 1000 }, ip: '1.1.1.1' }));
  await record({ route: 'copilot', provider: 'openai', model: 'gpt-6-luna', usage: { input_tokens: 100, output_tokens: 100 }, ip: '1.1.1.2' });
  const rows = await sql('select partner from ai_usage order by id');
  assert.deepEqual(rows.map((r) => r.partner), ['flexfit', null]);
  const rep = await admin.get('admin/partner-report?days=30');
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  const ff = rep.body.rows.find((r) => r.src === 'flexfit'), jg = rep.body.rows.find((r) => r.src === 'jega');
  assert.equal(ff.aiCalls, 1); assert.equal(ff.requests, 1); assert.equal(jg.aiVnd, null);
  assert.equal(ff.aiVnd, Math.round(ff.aiUsd * 3 * 26300));
  const ov = await admin.get('portal/flexfit');
  assert.equal(ov.body.stats.aiCalls, 1, 'admin JEGA mở được cổng mọi đối tác');
  assert.equal(ov.body.stats.aiVnd, undefined, 'đối tác không thấy chi phí AI'); assert.equal(ov.body.stats.ai[0].vnd, undefined);
  // Lượt AI gắn với tài khoản khách (cookie phiên) → đối tác thấy số lượt theo tính năng của từng khách.
  const { sha } = await import('../server/v1/util.mjs');
  const h = (await sql("select id, account_id from homes where source = 'flexfit' order by created_at limit 1"))[0];
  await sql("insert into sessions (id, account_id, expires_at) values ($1, $2, now() + interval '1 day')", [sha('tok-ai'), h.account_id]);
  for (const route of ['render', 'render', 'space'])
    await withPartner({ p: 'flexfit' }, () => record({ route, provider: 'gemini', model: 'gemini-2.5-flash-image', usage: { promptTokenCount: 10, candidatesTokenCount: 10 }, ip: '1.1.1.3' }), { cookie: 'x=1; jega_s=tok-ai' });
  await record({ route: 'render', provider: 'gemini', model: 'gemini-2.5-flash-image', usage: { promptTokenCount: 10, candidatesTokenCount: 10 } });
  const dt = await admin.get(`portal/flexfit/homes/${h.id}`);
  assert.deepEqual(dt.body.ai.map((r) => [r.route, r.calls]), [['render', 2], ['space', 1]], 'chỉ lượt của khách này trên trang Flexfit');
  assert.ok(dt.body.requests[0].recipients[0].stage, 'tiến trình với từng đơn vị nhận');
  assert.equal((await admin.get('portal/flexfit')).body.customers.find((x) => x.id === h.id).aiCalls, 3);
  assert.equal((await browser().get('admin/partner-report')).status, 403);
});

await test('Email: khách nhận thư mang tên Flexfit; người quản trị Flexfit được báo; tóm tắt hằng ngày', async () => {
  outbox.length = 0;
  const g = browser();
  await g.post('auth/guest?p=flexfit');
  const r = await g.post('requests?p=flexfit', { kind: 'consult', code: 'RQ-FF2', home: home('ff-home-2'), recipients: [{ proId: 'ex-ff' }], contact: { name: 'Anh Nam', phone: '0912000222', email: 'nam@khach.test' }, ...consent });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const toCustomer = outbox.find((m) => m.to === 'nam@khach.test');
  assert.match(toCustomer.subject, /^Flexfit đã nhận/); assert.match(toCustomer.text, /Flexfit/); assert.doesNotMatch(toCustomer.text + toCustomer.subject, /JEGA/i); assert.match(toCustomer.text, /\/flexfit#\/help\//);
  assert.ok(outbox.some((m) => m.to === 'sale@flexfit.test' && /\[Flexfit\] Khách mới/.test(m.subject)));
  const { digest } = await import('../server/v1/portal.mjs');
  const { sendMail, siteUrl } = await import('../server/mail.mjs');
  const dg = await digest({ sendMail, siteUrl });
  assert.ok(dg.sent >= 1); assert.ok(outbox.some((m) => m.to === 'sale@flexfit.test' && /khách mới trong 24 giờ/.test(m.subject)));
});

await test('Iframe (?f=1): cookie phiên thành SameSite=None; Secure; Partitioned', async () => {
  const r = await handle({ method: 'POST', path: 'auth/guest', query: { p: 'flexfit', f: '1' }, body: {}, headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test' }, ip: '10.9.9.9' });
  assert.match(r.cookies[0], /SameSite=None/); assert.match(r.cookies[0], /; Secure/); assert.match(r.cookies[0], /Partitioned$/);
  const n = await handle({ method: 'POST', path: 'auth/guest', query: { p: 'flexfit' }, body: {}, headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test' }, ip: '10.9.9.8' });
  assert.match(n.cookies[0], /SameSite=Lax/); assert.doesNotMatch(n.cookies[0], /Partitioned/);
});

await test('Báo giá đúng mẫu: app chính → hồ sơ NCC (không phải đối tác nhúng); kênh /mikado → đối tác (miễn phí); không có NCC → JEGA', async () => {
  await sql(`insert into pros (id, source, name, types, province, published) values ('ex-mk','directory','Mikado Showroom','{brand}','Hà Nội', true)`);
  await sql(`insert into pros (id, source, name, types, roles, published, profile) values ('ncc-mikado','directory','Mikado','{supplier}','{Nhà cung cấp}', true, '{"supplierKey":"mikado","count":1858}'::jsonb)`);
  await sql(`insert into pro_private (pro_id, emails) values ('ncc-mikado', '{sale@mikado.test}')`);
  await admin.put('admin/partners/mikado', { name: 'Mikado', kind: 'brand', segments: ['gach', 'tbvs'], supplierKeys: 'mikado', proId: 'ex-mk' });
  PT.forget();
  const g = browser();
  await g.post('auth/guest');
  const items = [{ id: 'tp-mikado-1', desc: 'Gạch A', supplierKey: 'mikado', source: 'Thử nội thất' }, { id: 'tp-x-2', desc: 'Sofa B', supplierKey: 'khac', source: 'Thử nội thất' }];
  const before = outbox.length;
  const r = await g.post('requests', { kind: 'quote', code: 'RQ-TQ1', home: home('tq-home'), items, recipients: [], contact: { phone: '0912000222' }, ...consent });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.recipients.map((x) => x.proId), ['ncc-mikado'], 'app chính: NCC, không phải đối tác nhúng');
  assert.equal(r.body.recipients[0].slaOwner, 'jega', 'NCC chưa kích hoạt → JEGA chịu SLA');
  const rec = await sql('select item_ids from request_recipients where request_id = $1', [r.body.id]);
  assert.deepEqual(rec[0].item_ids, ['tp-mikado-1']);
  assert.ok(outbox.slice(before).some((m) => m.to === 'sale@mikado.test' && /đang chờ báo giá/.test(m.subject) && /#\/claim\//.test(m.text)), 'C1-B: thư mời NCC kèm link nhận tài khoản');
  const r2 = await g.post('requests', { kind: 'quote', code: 'RQ-TQ2', home: home('tq-home'), items: [items[1]], recipients: [], contact: { phone: '0912000222' }, ...consent });
  assert.equal(r2.body.recipients.length, 0);
  const ev = await sql("select count(*)::int n from request_events where request_id = $1 and kind = 'jega_handles'", [r2.body.id]);
  assert.equal(ev[0].n, 1, 'không có NCC → JEGA gọi lại khách');
  // Kênh nhúng của chính hãng: lead thuộc đối tác (source partner, không trừ credit).
  const k = browser();
  await k.post('auth/guest?p=mikado');
  const r3 = await k.post('requests?p=mikado', { kind: 'quote', code: 'RQ-TQ3', home: home('tq-home-3'), items: [items[0]], recipients: [], contact: { phone: '0912000333' }, ...consent });
  assert.equal(r3.status, 200, JSON.stringify(r3.body));
  assert.deepEqual(r3.body.recipients.map((x) => x.proId), ['ex-mk']);
  assert.equal(r3.body.recipients[0].source, 'partner');
  // Dòng Bóc tách: khách tick nhiều NCC của các mẫu gợi ý (supplierKeys) → mỗi NCC có hồ sơ nhận dòng đó, NCC chưa có hồ sơ bị bỏ qua.
  await sql(`insert into pros (id, source, name, types, roles, published, profile) values ('ncc-kuka','directory','KUKA Home','{supplier}','{Nhà cung cấp}', true, '{"supplierKey":"kuka"}'::jsonb)`);
  const r4 = await g.post('requests', { kind: 'quote', code: 'RQ-TQ4', home: home('tq-home'), items: [{ id: 'boq-sofa', desc: 'Sofa góc', supplierKeys: ['kuka', 'mikado', 'chua-co'] }], recipients: [], contact: { phone: '0912000222' }, ...consent });
  assert.equal(r4.status, 200, JSON.stringify(r4.body));
  assert.deepEqual(r4.body.recipients.map((x) => x.proId).sort(), ['ncc-kuka', 'ncc-mikado']);
  await sql("delete from request_recipients where pro_id = 'ncc-kuka'"); await sql("delete from pros where id = 'ncc-kuka'");
});

await test('NCC: nhận tài khoản không tặng credit; chưa trả gói thì không mở được; trả gói → 100 credit, 5/yêu cầu; không thấy bảng lead chung', async () => {
  const NCC = await import('../server/v1/supplier.mjs');
  const m = browser();
  await login(m, 'sale@mikado.test');
  const me0 = await m.get('pro/me');
  assert.ok(me0.body.claimable.some((x) => x.id === 'ncc-mikado'), 'email trùng hồ sơ NCC → nhận được');
  const c = await m.post('pro/claim', { proId: 'ncc-mikado' });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const me = await m.get('pro/me');
  assert.equal(me.body.credits, 0, 'NCC không nhận credit chào mừng');
  assert.equal(me.body.ncc.plan.active, false);
  await m.post('pro/terms', { version: (await import('../public/js/pro-terms.js')).TERMS_VERSION });
  const ib = await m.get('pro/inbox');
  const q1 = ib.body.requests.find((x) => x.code === 'RQ-TQ1');
  assert.ok(q1, 'yêu cầu đang chờ chuyển sang hộp NCC'); assert.equal(q1.cost, 5);
  const u0 = await m.post(`pro/requests/${q1.id}/unlock`, {});
  assert.equal(u0.status, 402); assert.equal(u0.body.error, 'plan_required');
  const nope = await m.post('pro/plan/order', {});
  assert.equal(nope.body.error, 'plan_unpriced', 'admin chưa đặt giá');
  const st = await admin.put('admin/suppliers/settings', { priceVnd: 990000, credits: 100, perRequest: 5 });
  assert.equal(st.body.settings.priceVnd, 990000);
  // Mô phỏng PayOS báo đã trả (applyPlan trong giao dịch, như markPaid).
  const { tx } = await import('../server/db.mjs');
  await tx((t) => NCC.applyPlan(t, 'ncc-mikado', 100, { idem: 'payos:test-1', ref: 'test' }));
  await tx((t) => NCC.applyPlan(t, 'ncc-mikado', 100, { idem: 'payos:test-1', ref: 'test' }));   // báo trùng: không cộng 2 lần
  let me2 = await m.get('pro/me');
  assert.equal(me2.body.credits, 100); assert.equal(me2.body.ncc.plan.active, true); assert.equal(me2.body.ncc.plan.left, 100);
  const u1 = await m.post(`pro/requests/${q1.id}/unlock`, {});
  assert.equal(u1.status, 200, JSON.stringify(u1.body));
  assert.equal(u1.body.request.contact.phone, '0912000222');
  me2 = await m.get('pro/me');
  assert.equal(me2.body.credits, 95); assert.equal(me2.body.ncc.plan.left, 95);
  // Gia hạn: credit gói còn dư bị thu lại rồi đặt lại 100 (không cộng dồn); credit mua thêm giữ nguyên.
  await admin.post('admin/pros/ncc-mikado/credits', { amount: 20, note: 'nạp thêm', idem: 'adm-ncc-1' });
  await tx((t) => NCC.applyPlan(t, 'ncc-mikado', 100, { idem: 'payos:test-2', ref: 'test' }));
  me2 = await m.get('pro/me');
  assert.equal(me2.body.credits, 120, '100 gói mới + 20 mua thêm'); assert.equal(me2.body.ncc.plan.left, 100);
  // Hết hạn → thu lại credit gói, giữ phần mua thêm; không mở được nữa.
  await sql("update supplier_plans set paid_until = now() - interval '1 day' where pro_id = 'ncc-mikado'");
  me2 = await m.get('pro/me');
  assert.equal(me2.body.ncc.plan.active, false); assert.equal(me2.body.credits, 20);
  const lb = await m.get('pro/leads');
  assert.deepEqual(lb.body.leads, []); assert.equal(lb.body.supplierOnly, true);
});

await test('NCC: tạo sẵn hồ sơ không trùng, admin xem danh sách + sửa liên hệ; NCC không lẫn vào danh bạ KTS; tự xác minh theo tên miền', async () => {
  const NCC = await import('../server/v1/supplier.mjs');
  const s1 = await admin.post('admin/suppliers/sync');
  assert.equal(s1.status, 200, JSON.stringify(s1.body));
  assert.ok(s1.body.total >= 50, 'mọi NCC trong catalog');
  const s2 = await admin.post('admin/suppliers/sync');
  assert.equal(s2.body.created, 0, 'chạy lại không tạo trùng');
  const n1 = (await sql("select count(*)::int n from pros where 'supplier' = any(types) and profile->>'supplierKey' is not null"))[0].n;
  assert.equal(n1, s1.body.total);
  assert.equal((await sql("select name from pros where id = 'ncc-mikado'"))[0].name, 'Mikado', 'hồ sơ đã nhận: không đè tên');
  const list = await admin.get('admin/suppliers');
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const mk = list.body.suppliers.find((x) => x.id === 'ncc-mikado');
  assert.equal(mk.status, 'kich_hoat'); assert.equal(mk.key, 'mikado');
  const anon = await handle({ method: 'PATCH', path: 'admin/suppliers/ncc-mikado', query: {}, body: { phone: '0243 123 456' }, headers: { 'content-type': 'application/json', host: 'jega.test', origin: 'http://jega.test' }, ip: '10.7.7.7' });
  assert.ok([401, 403].includes(anon.status), 'không phải admin → bị chặn');
  const ok = await admin.patch('admin/suppliers/ncc-mikado', { phone: '0243 123 456', note: 'Anh Tuấn phụ trách', status: 'da_lien_he' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const row = (await sql("select phone, note, contact_status from pro_private where pro_id = 'ncc-mikado'"))[0];
  assert.equal(row.phone, '0243 123 456'); assert.equal(row.contact_status, 'da_lien_he');
  const ex = await listExperts({});
  assert.ok(!ex.body.experts.some((e) => e.id === 'ncc-mikado'), 'NCC hiện ở Sản phẩm, không ở danh bạ KTS');
  const pub = await NCC.publicInfo('mikado');
  assert.equal(pub.supplier.name, 'Mikado'); assert.equal(pub.supplier.verified, true);
  const { domainMatch } = await import('../server/v1/pro.mjs');
  assert.equal(domainMatch('a@mikado.com.vn', 'https://www.mikado.com.vn/san-pham'), true);
  assert.equal(domainMatch('a@gmail.com', 'gmail.com'), false);
  assert.equal(domainMatch('a@shop.vn', 'mikado.com.vn'), false);
  const c = NCC.contactsFrom('<a href="tel:0243.123.456">Gọi</a> Email: sale@mikado.com.vn <img src="x@2x.png">');
  assert.deepEqual(c.emails, ['sale@mikado.com.vn']); assert.deepEqual(c.phones, ['0243123456']);
  assert.equal(NCC.safeUrl('http://127.0.0.1/x'), null); assert.ok(NCC.safeUrl('mikado.com.vn'));
  const S = { priceVnd: 3000000, promoVnd: 990000, promoFrom: '2026-12-01', promoTo: '2027-03-31' };
  assert.deepEqual(NCC.priceToday(S, new Date('2026-11-28T05:00:00Z')), { price: 3000000, list: 3000000, promo: false, upcoming: true });
  assert.equal(NCC.priceToday(S, new Date('2026-11-30T18:00:00Z')).price, 990000, '01/12 giờ VN đã là giá ưu đãi');
  assert.equal(NCC.priceToday(S, new Date('2027-03-31T16:00:00Z')).price, 990000);
  assert.equal(NCC.priceToday(S, new Date('2027-03-31T17:30:00Z')).price, 3000000, '01/4 giờ VN về giá niêm yết');
  const bad = await admin.put('admin/suppliers/settings', { promoFrom: '2027-04-01', promoTo: '2027-03-01' });
  assert.equal(bad.status, 400);
});

await test('Catalog SKU without lookup metadata falls back to JEGA without losing the quote', async () => {
  const { createRequest } = await import('../server/v1/customer.mjs');
  const [account] = await sql("insert into accounts(guest_id) values ('catalog-fallback-test') returning id");
  const result = await createRequest({ account }, {
    kind: 'quote',
    code: 'quote-catalog-fallback',
    consent: true,
    consentText: 'Đồng ý',
    home: { key: 'catalog-fallback-home', name: 'Nhà thử' },
    items: [{ id: 'item', sku: 'db:unknown-fixture' }],
  });
  assert.equal(result.request.status, 'sent');
  assert.equal(result.recipients.length, 0);
  const [fallback] = await sql("select kind from request_events where request_id=$1 and kind='jega_handles'", [result.id]);
  assert.equal(fallback.kind, 'jega_handles');
});
await test('Partner CSV returns every matching row above the previous 500-row limit', async () => {
  const { exportCsv } = await import('../server/v1/portal.mjs');
  const [account] = await sql("insert into accounts(email,roles) values ('csv-fixture@example.test','{admin}') returning id,email,roles");
  await sql("insert into homes(account_id, name, source) select $1, 'export-probe-'||i, 'flexfit' from generate_series(1,501) i", [account.id]);
  const csv = await exportCsv({ account: { ...account, admin_login: true } }, 'flexfit', { q: 'export-probe' });
  assert.equal(csv.raw.toString('utf8').split('\r\n').length, 502);
});
await test('Admin sửa hồ sơ và chuyển tài khoản quản lý Pro/NCC, giữ nguyên lead và credit', async () => {
  const old = browser(), next = browser();
  const oldAccount = await login(old, 'sale@mikado.test');
  const path = 'admin/pros/ncc-mikado';
  const before = (await admin.get(path)).body;
  const takeover = `${path}/members/${oldAccount.id}`;
  const contact = { phones: ['+84 912 345 678', '0243123456'], emails: ['Sales@mikado.test', 'support@mikado.test'], address: 'Hà Nội' };
  const profile = { name: 'Mikado Việt Nam', province: 'Hà Nội', areas: ['Hà Nội', 'Hải Phòng'], bio: 'Giới thiệu mới' };
  assert.equal((await old.patch(`${path}/details`, { profile })).status, 403);
  assert.equal((await old.put(takeover, { email: 'new-owner@mikado.test' })).status, 403);
  const update = await admin.patch(`${path}/details`, { profile, contact });
  assert.equal(update.status, 200, JSON.stringify(update.body));
  assert.equal((await admin.patch(`${path}/details`, { contact: { website: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await admin.patch(`${path}/details`, { contact: { address: 'Địa chỉ cập nhật' } })).status, 200);
  const moved = await admin.put(takeover, { email: 'New-Owner@mikado.test' });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  const after = (await admin.get(path)).body;
  assert.equal(after.pro.name, profile.name);
  assert.deepEqual(after.pro.areas, profile.areas);
  assert.equal(after.pro.bio, profile.bio);
  assert.equal(after.pro.profile.supplierKey, before.pro.profile.supplierKey);
  assert.equal(after.private.address, 'Địa chỉ cập nhật');
  assert.deepEqual(after.private.phones_all, ['0912345678', '0243123456']);
  assert.equal(after.private.phone_e164, '+84912345678');
  assert.deepEqual(after.private.emails, ['sales@mikado.test', 'support@mikado.test']);
  assert.equal(after.credits, before.credits);
  assert.deepEqual(after.recent, before.recent);
  assert.deepEqual(after.members.map((m) => [m.email, m.role]), [['new-owner@mikado.test', 'owner']]);
  assert.equal((await admin.put(takeover, { email: 'also-new@mikado.test' })).status, 409);
  assert.equal((await old.get('pro/me')).body.pro, null);
  assert.equal((await old.get('pro/inbox')).status, 403);
  const newAccount = await login(next, 'new-owner@mikado.test');
  assert.equal(newAccount.id, after.members[0].id);
  assert.equal((await next.get('pro/me')).body.pro.id, 'ncc-mikado');
  assert.equal((await next.get('pro/inbox')).status, 200);

  await sql("insert into pro_members (pro_id, account_id) values ('ex-ff', $1)", [oldAccount.id]);
  const conflict = await admin.put(`admin/pros/ex-ff/members/${oldAccount.id}`, { email: newAccount.email });
  assert.equal(conflict.body.error, 'has_profile');
  assert.equal((await old.get('pro/me')).body.pro.id, 'ex-ff');
  assert.equal((await admin.put(`admin/pros/ex-ff/members/${oldAccount.id}`, { email: 'new-pro@flexfit.test' })).status, 200);
  assert.equal((await old.get('pro/me')).body.pro, null);
});

await test('Đối tác nhúng chuyển từng tài khoản quản lý và lưu đầu mối liên hệ nội bộ', async () => {
  const old = flexfitSale, next = browser(), other = browser();
  const oldAccount = (await old.get('auth/admin/me')).body.account;
  await login(other, 'other@flexfit.test');
  const path = 'admin/partners/flexfit';
  assert.equal((await admin.post(`${path}/members`, { email: 'other@flexfit.test' })).status, 200);
  const contact = { name: 'Chị Lan', email: 'Contact@flexfit.test', phone: '0912345678' };
  const details = (await admin.get('admin/partners')).body.partners.find((p) => p.slug === 'flexfit');
  assert.equal((await admin.put(path, { ...details, contact })).status, 200);
  assert.equal((await admin.put(path, details)).status, 200);
  const move = `${path}/members/${oldAccount.id}`;
  assert.equal((await old.put(move, { email: 'new-sale@flexfit.test' })).status, 403);
  const moved = await admin.put(move, { email: 'new-sale@flexfit.test' });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal((await old.get('portal/flexfit')).status, 403);
  await login(next, 'new-sale@flexfit.test');
  assert.equal((await next.get('portal/flexfit')).status, 401, 'chỉ được gán email chưa đủ quyền đăng nhập');
  assert.equal((await other.get('portal/flexfit')).status, 401, 'email thành viên không cấp quyền cổng');
  const edited = (await admin.get('admin/partners')).body.partners.find((p) => p.slug === 'flexfit');
  assert.deepEqual(edited.contact, { ...contact, email: 'contact@flexfit.test' });
  assert.equal(PT.publicView(edited).contact, undefined);
  const rows = await sql("select action from audit_log where action in ('pro_manager_replace', 'partner_member_replace')");
  assert.equal(rows.length, 3);
});
console.log(`${n} partner tests passed.`);
await db.end?.();
