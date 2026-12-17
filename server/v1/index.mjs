// Bộ định tuyến API v1 — độc lập khung chạy: server.mjs (local) và api/v1.js (Vercel) cùng gọi handle().
// handle({ method, path, query, body, headers, ip }) → { status, body, cookies[] }
import crypto from 'node:crypto';
import { configured, q, one } from '../db.mjs';
import { isSupplier } from './supplier.mjs';
import { HttpError, audit } from './util.mjs';
import * as SM from '../site-modules.mjs';
import * as Auth from './auth.mjs';
import * as C from './customer.mjs';
import * as P from './pro.mjs';
import * as ST from './staff.mjs';
import * as AD from './admin.mjs';
import * as SH from './share.mjs';
import * as TU from './topup.mjs';
import * as FN from './funnel.mjs';
import * as RL from './renders.mjs';
import * as WS from './workspace.mjs';
import * as WJ from './workspace-jobs.mjs';
import { sweepSla, ensureStageCols, ensureVerifyCols } from './core.mjs';
import { SLA_HOURS } from '../sla.mjs';
import { zaloKeepAlive } from '../zalo.mjs';
import * as KH from '../key-health.mjs';
import * as PT from '../partners.mjs';
import * as PA from './partner-admin.mjs';
import * as PO from './portal.mjs';
import * as NCC from './supplier.mjs';
import * as CB from './combo.mjs';
import { sendMail, mailSiteUrl as siteUrl } from '../mail.mjs';
import { withPartner } from '../usage.mjs';

const R = [];
const route = (method, pattern, fn) => R.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
route('GET','workspaces',(c,p,b,qy)=>WS.list(c,qy));
route('POST','workspace-jobs',(c,p,b)=>WJ.start(c,b));
route('GET','workspace-jobs/:id',(c,p,b,qy)=>WJ.get(c,p.id,qy));
route('POST','workspace-jobs/:id/retry',(c,p,b)=>WJ.retry(c,p.id,b));
route('GET','workspaces/:id',(c,p,b,qy)=>WS.get(c,p.id,qy));
route('PUT','workspaces/:id',(c,p,b)=>WS.put(c,p.id,b));
route('PUT','workspace-files/:project/:id',(c,p,b)=>WS.upload(c,p.project,p.id,b));
route('POST','workspace-files/:project/:id/link',(c,p,b)=>WS.fileLink(c,p.project,p.id,b));
route('GET','workspace-files/:project/:id',(c,p,b,qy)=>WS.download(c,p.project,p.id,qy));
route('GET','preferences',c=>WS.preferences(c));
route('PUT','preferences',(c,p,b)=>WS.preferences(c,b));

// ---- tài khoản ----
async function sessionAccount(account) {
  const result = Auth.publicAccount(account);
  if (!result || result.guest) return result;
  if (result.email) {
    const profile = await P.myPro({ one }, account.id);
    if (profile || result.roles?.includes('pro')) result.proArea = isSupplier(profile) ? 'supplier' : 'pro';
    result.proAreas = [];
    if (result.proArea === 'pro' || profile?.types?.some(t => ['architect', 'contractor'].includes(t))) result.proAreas.push('pro');
    if (isSupplier(profile)) result.proAreas.push('supplier');
  }
  // Chỉ tài khoản quản trị có username/password hoặc nhân sự JEGA mới thấy lối vào cổng.
  if (result.adminLogin && result.roles?.some((role) => ['admin', 'ops', 'partner_admin'].includes(role)))
    result.partners = await q('select partner_slug as slug from partner_members where account_id = $1 order by created_at', [account.id]).then((r) => r.map((x) => x.slug), () => []);
  return result;
}
route('POST', 'auth/guest', async (c) => { const r = await Auth.guestLogin(c); return { body: { account: await sessionAccount(r.account) }, cookies: r.cookie ? [r.cookie] : [] }; });
route('POST', 'auth/start', (c, p, b) => Auth.startLogin(c, b));
route('POST', 'auth/admin/login', async (c, p, b) => {
  const r = await Auth.adminLogin(c, b);
  if (r.error) return { status: r.error.status, body: { error: r.error.code, message: r.error.message } };
  return { body: { account: await sessionAccount(r.account) }, cookies: [r.cookie] };
});
route('POST', 'auth/verify', async (c, p, b) => {
  const r = await Auth.verifyLogin(c, b);
  if (r.error) return { status: r.error.status, body: { error: r.error.code, message: r.error.message } };
  return { body: { account: await sessionAccount(r.account) }, cookies: [r.cookie] };
});
// Đăng nhập Google (server/v1/auth.mjs googleStart/googleCallback): trả { redirect } → chuyển trang 303.
route('GET', 'auth/google/start', (c, p, b, qy) => Auth.googleStart(c, qy));
route('POST', 'auth/google/callback', (c, p, b) => Auth.googleCallback(c, b));
route('GET', 'auth/admin/me', async (c) => ({ body: { account: await sessionAccount(c.account) } }));
route('POST', 'auth/admin/logout', async (c) => ({ body: { ok: true }, cookies: [(await Auth.logout(c, true)).cookie] }));
route('POST', 'auth/logout', async (c) => ({ body: { ok: true }, cookies: [(await Auth.logout(c)).cookie] }));
route('GET', 'me', async (c) => ({ body: { account: await sessionAccount(c.account), sla: { hours: SLA_HOURS }, google: Auth.googleConfigured() } }));
route('PATCH', 'me', async (c, p, b) => ({ body: { account: await sessionAccount(await Auth.updateMe(c, b)) } }));

// ---- khách ----
route('PUT', 'homes', (c, p, b) => C.putHome(c, b));
route('POST', 'requests', (c, p, b) => C.createRequest(c, b));
route('GET', 'requests', (c, p, b, qy) => C.listRequests(c, qy));
route('POST', 'requests/:id/decline', (c, p, b) => C.declineRecipient(c, p.id, b));
route('POST', 'requests/:id/choose', (c, p, b) => C.chooseRecipient(c, p.id, b));
route('POST', 'requests/:id/cancel', (c, p) => C.cancelRequest(c, p.id));
route('POST', 'requests/:id/help', (c, p, b) => C.requestHelp(c, p.id, b));

// ---- link chia sẻ kết quả ----
route('POST', 'shares', (c, p, b) => SH.create(c, b));
route('GET', 'shares/:id/img/:i', (c, p) => SH.image(p.id, p.i));

// ---- đối tác ----
route('GET', 'pro/me', (c) => P.getMe(c));
route('PUT', 'pro/profile', (c, p, b) => P.saveProfile(c, b));
route('POST', 'pro/unpublish', (c) => P.unpublish(c));
route('GET', 'pro/inbox', (c) => P.inbox(c));
route('GET', 'pro/leads', (c) => P.leads(c));
route('GET', 'pro/requests/:id', (c, p) => P.detail(c, p.id));
route('GET', 'pro/media/:id/:i', (c, p) => P.media(c, p.id, p.i));
route('GET', 'pro/requests/:id/tryon', (c, p) => P.tryonImage(c, p.id));
route('POST', 'pro/requests/:id/unlock', (c, p) => P.unlock(c, p.id));
route('POST', 'pro/requests/:id/report', (c, p, b) => P.reportLead(c, p.id, b));
route('POST', 'pro/requests/:id/respond', (c, p, b) => P.respond(c, p.id, b));
route('POST', 'pro/requests/:id/stage', (c, p, b) => P.stage(c, p.id, b));
route('GET', 'pro/credits', (c) => P.credits(c));
route('POST', 'pro/credits/orders', (c, p, b) => P.topupCreate(c, b));
route('GET', 'pro/credits/orders/:code', (c, p) => P.topupGet(c, p.code));
route('POST', 'pro/credits/orders/:code/cancel', (c, p) => P.topupCancel(c, p.code));
route('POST', 'pro/plan/order', (c) => P.planOrder(c));
route('POST', 'pro/sync-website', (c, p, b) => P.syncWebsite(c, b));
route('GET', 'suppliers/:key', (c, p) => NCC.publicInfo(p.key));
// PayOS báo đã nhận tiền (kiểm chữ ký HMAC bằng PAYOS_CHECKSUM_KEY, không cần đăng nhập).
route('POST', 'payos/webhook', (c, p, b) => TU.webhook(b));
route('POST', 'pro/claim', (c, p, b) => P.claimByEmail(c, b));
route('GET', 'pro/claimable', (c, p, b, qy) => P.findClaimable(c, qy));
route('POST', 'pro/claim-request', (c, p, b) => P.requestClaim(c, b));
route('POST', 'pro/media', (c, p, b) => P.uploadMedia(c, b));
route('POST', 'pro/terms', (c, p, b) => P.terms(c, b));
route('GET', 'media/:id', (c, p) => P.serveMedia(p.id));
route('POST', 'pro/docs', (c, p, b) => P.uploadDoc(c, b));
route('POST', 'pro/docs/:id/remove', (c, p) => P.removeDoc(c, p.id));
route('GET', 'pro/docs/:id', (c, p) => P.serveDoc(c, p.id));
route('GET', 'claims/:token', (c, p) => P.claimPreview(c, p.token));
route('POST', 'claims/:token', (c, p, b) => P.claimByInvite(c, p.token, b));

// ---- quản trị ----
route('GET', 'admin/overview', (c) => AD.overview(c));
// Tình trạng key dịch vụ (server/key-health.mjs): xem kết quả lần kiểm gần nhất / kiểm ngay.
route('GET', 'admin/key-health', async (c) => { AD.needAdmin(c); return { report: await KH.lastReport() }; });
route('POST', 'admin/key-health/run', async (c) => { AD.needAdmin(c); return { report: await KH.checkAndAlert('admin') }; });
route('GET', 'admin/pros', (c, p, b, qy) => AD.listPros(c, qy));
route('GET', 'admin/pros/:id', (c, p) => AD.getPro(c, p.id));
route('PATCH', 'admin/pros/:id', (c, p, b) => AD.patchPro(c, p.id, b));
route('PATCH', 'admin/pros/:id/details', (c, p, b) => AD.editPro(c, p.id, b));
route('PUT', 'admin/pros/:id/members/:accountId', (c, p, b) => AD.replaceProManager(c, p.id, p.accountId, b));
route('POST', 'admin/pros/:id/credits', (c, p, b) => AD.grantCredits(c, p.id, b));
route('GET', 'admin/credits', (c, p, b, qy) => AD.credits(c, qy));
route('GET', 'admin/lead-reports', (c) => AD.leadReports(c));
route('GET', 'admin/funnel', (c, p, b, qy) => FN.funnel(c, qy));
route('POST', 'events', (c, p, b) => FN.track(c, b));
route('POST', 'renders/:id/feedback', (c, p, b) => RL.feedback(c, p.id, b));
route('GET', 'admin/renders', (c, p, b, qy) => RL.list(c, qy));
route('GET', 'admin/renders/:id/img/:i', (c, p) => RL.image(c, p.id, p.i));
route('POST', 'admin/lead-reports/:id/:proId', (c, p, b) => AD.resolveReport(c, p.id, p.proId, b));
route('POST', 'admin/credits/orders/:code/check', (c, p) => AD.checkOrder(c, p.code));
route('POST', 'admin/pros/:id/invite', (c, p, b) => AD.invite(c, p.id, b));
route('POST', 'admin/pros/:id/verify', (c, p, b) => AD.verifyPro(c, p.id, b));
route('GET', 'admin/docs/:id', (c, p) => AD.serveDoc(c, p.id));
route('GET', 'admin/search', (c, p, b, qy) => AD.search(c, qy));
route('GET', 'admin/visitors/:v', (c, p) => AD.visitor(c, p.v));
route('GET', 'admin/accounts', (c, p, b, qy) => AD.listAccounts(c, qy));
route('POST', 'admin/accounts', (c, p, b) => AD.createAccount(c, b));
route('PATCH', 'admin/accounts/:id', (c, p, b) => AD.patchAccount(c, p.id, b));
route('GET', 'admin/homes', (c, p, b, qy) => AD.listHomes(c, qy));
route('GET', 'admin/homes/:id', (c, p) => AD.getHome(c, p.id));
route('GET', 'admin/requests', (c, p, b, qy) => AD.listRequests(c, qy));
route('GET', 'admin/requests/:id', (c, p) => AD.getRequest(c, p.id));
route('POST', 'admin/requests/:id/assign', (c, p, b) => AD.assign(c, p.id, b));
route('POST', 'admin/requests/:id/contact-notes', (c, p, b) => AD.addContactNote(c, p.id, b));
route('POST', 'admin/requests/:id/recipients/:proId/respond', (c, p, b) => AD.respondOnBehalf(c, p.id, p.proId, b));
route('GET', 'admin/sla', (c) => AD.slaReport(c));
route('GET', 'admin/audit', (c, p, b, qy) => AD.auditLog(c, qy));
route('GET', 'admin/ai-cost', (c, p, b, qy) => AD.aiCost(c, qy));
route('GET', 'admin/contact/:kind/:id', (c, p) => AD.contact(c, p.kind, p.id));
// ---- đối tác white-label (living.jega.asia/<slug>) ----
route('GET', 'partners/:slug', async (c, p) => { const x = await PT.partnerOf(p.slug); return x ? { partner: PT.publicView(x) } : { status: 404, body: { error: 'not_found' } }; });
route('GET', 'admin/partners', (c) => PA.list(c));
route('GET', 'admin/suppliers', async (c) => { ST.needStaff(c); const d = await NCC.adminList(); return ST.isAdmin(c.account) ? d : { suppliers: d.suppliers, ops: true }; });
route('POST', 'admin/suppliers/sync', (c) => (AD.needAdmin(c), NCC.syncFromCatalog(c)));
route('PUT', 'admin/suppliers/settings', (c, p, b) => (AD.needAdmin(c), NCC.savePlanSettings(c, b)));
route('PATCH', 'admin/suppliers/:id', (c, p, b) => (ST.needStaff(c), NCC.adminPatch(c, p.id, b)));
route('POST', 'admin/suppliers/:id/scan', (c, p) => (ST.needStaff(c), NCC.scanContact(c, p.id)));
route('POST', 'admin/partners', (c, p, b) => PA.create(c, b));
route('PUT', 'admin/partners/:slug', (c, p, b) => PA.update(c, p.slug, b));
route('POST', 'admin/partners/:slug/members', (c, p, b) => PA.addMember(c, p.slug, b));
route('PUT', 'admin/partners/:slug/members/:id', (c, p, b) => PA.replaceMember(c, p.slug, p.id, b));
route('POST', 'admin/partners/:slug/members/:id/remove', (c, p) => PA.removeMember(c, p.slug, p.id));
route('GET', 'admin/partner-report', (c, p, b, qy) => PO.report(c, qy));
// ---- trang quản trị đối tác /<slug>/admin (server/v1/portal.mjs) ----
route('GET', 'portal', (c) => PO.mine(c));
route('GET', 'portal/:slug', (c, p, b, qy) => PO.overview(c, p.slug, qy));
route('GET', 'portal/:slug/export', (c, p, b, qy) => PO.exportCsv(c, p.slug, qy));
route('GET', 'portal/:slug/homes/:id', (c, p) => PO.customer(c, p.slug, p.id));
route('POST', 'portal/:slug/homes/:id', (c, p, b) => PO.setLead(c, p.slug, p.id, b));
route('GET', 'portal/:slug/homes/:id/media/:i', (c, p) => PO.customerMedia(c, p.slug, p.id, p.i));

// ---- nhánh Combo nội thất "Trọn gói, dọn vào ngay" (server/v1/combo.mjs) ----
// Công tắc module trang chính (public/js/modules.js): khách đọc lúc mở trang; chỉ admin (không phải ops) đổi được.
route('GET', 'site/modules', async () => ({ modules: await SM.siteModules() }));
route('GET', 'admin/modules', (c) => (AD.needAdmin(c), SM.adminModules()));
route('PUT', 'admin/modules/:id', (c, p, b) => (AD.needAdmin(c), SM.setSiteModule(c, p.id, b.on, audit)));
route('GET', 'combos/config', () => CB.publicConfig());
route('GET', 'combos', (c, p, b, qy) => CB.publicList(c, qy));
route('GET', 'combos/:id', (c, p) => CB.publicDetail(c, p.id));
route('POST', 'combos/voucher', (c, p, b) => CB.claimVoucher(c, b));
route('POST', 'combos/b2b', (c, p, b) => CB.submitB2b(c, b));
// Cổng NCC: Combo của tôi & Tra mã voucher
route('GET', 'pro/combos', (c) => CB.proListCombos(c));
route('POST', 'pro/combos/import-urls', (c, p, b) => CB.proImportUrls(c, b));
route('POST', 'pro/combos/sets', (c, p, b) => CB.proSaveSet(c, b));
route('POST', 'pro/combos/bundles', (c, p, b) => CB.proSuggestBundle(c, b));
route('GET', 'pro/vouchers/:code', (c, p) => CB.proLookupVoucher(c, p.code));
route('POST', 'pro/vouchers/:code/redeem', (c, p) => CB.proRedeemVoucher(c, p.code));
// Quản trị: Tab Combo
route('GET', 'admin/combos', (c, p, b, qy) => CB.adminOverview(c, qy));
route('PUT', 'admin/combos/settings', (c, p, b) => CB.adminSaveSettings(c, b));
route('POST', 'admin/combos/parse-url', (c, p, b) => CB.adminParseUrl(c, b));
route('POST', 'admin/combos/sets', (c, p, b) => CB.adminSaveSet(c, null, b));
route('PUT', 'admin/combos/sets/:id', (c, p, b) => CB.adminSaveSet(c, p.id, b));
route('POST', 'admin/combos/sets/:id/review', (c, p, b) => CB.adminReviewSet(c, p.id, b));
route('POST', 'admin/combos/bundles', (c, p, b) => CB.adminSaveBundle(c, null, b));
route('PUT', 'admin/combos/bundles/:id', (c, p, b) => CB.adminSaveBundle(c, p.id, b));
route('POST', 'admin/combos/bundles/:id/review', (c, p, b) => CB.adminReviewBundle(c, p.id, b));
route('POST', 'admin/combos/vouchers', (c, p, b) => CB.adminSaveVoucher(c, b));
route('POST', 'admin/combos/refresh-prices', (c) => CB.adminRefreshPrices(c));
route('PUT', 'admin/combos/rent-reference', (c, p, b) => CB.adminSaveRentRef(c, b));

// ---- lịch quét SLA (Vercel Cron gọi kèm CRON_SECRET) ----
const cronAuthed = (c) => {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET || ''}`), got = Buffer.from(String(c.headers.authorization || ''));
  return !!process.env.CRON_SECRET && want.length === got.length && crypto.timingSafeEqual(want, got);
};
route('GET', 'cron/sla', async (c) => {
  if (!cronAuthed(c)) return { status: 401, body: { error: 'unauthorized' } };
  await ensureStageCols();
  const sla = await sweepSla({ force: true });
  const partners = await PO.digest({ sendMail, siteUrl }).catch((e) => ({ error: e.message }));
  const keys = await KH.checkAndAlert('cron').then((r) => ({ failed: r.failed, mailed: r.mailed })).catch((e) => ({ error: e.message }));
  return { ...sla, partners, keys, cleaned: await cleanup() };
});

// Kiểm tra key lần 2 trong ngày (lần 1 chạy cùng cron/sla). Gói Hobby: mỗi cron 1 lần/ngày nên tách 2 lịch.
route('GET', 'cron/keys', async (c) => {
  if (!cronAuthed(c)) return { status: 401, body: { error: 'unauthorized' } };
  const r = await KH.checkAndAlert('cron');
  return { failed: r.failed, mailed: r.mailed, at: r.at };
});

// Gia hạn Zalo OA Access Token trước khi hết hạn (Vercel Cron hằng ngày). Không trả token, chỉ trả hạn còn lại.
route('GET', 'cron/zalo-token', async (c) => {
  if (!cronAuthed(c)) return { status: 401, body: { error: 'unauthorized' } };
  try { return await zaloKeepAlive(); }
  catch (e) { return { status: 502, body: { error: 'zalo_refresh_failed' } }; }
});

// Dọn dữ liệu hết hạn (chạy cùng cron hằng ngày). Mỗi bảng một câu riêng: bảng chưa tạo hoặc lỗi thì bỏ qua bảng đó.
// Phiên hết hạn/đã thu hồi > 7 ngày · mã đăng nhập > 1 ngày · link chia sẻ chưa ai mở sau 90 ngày hoặc cũ hơn 1 năm · nhật ký chi phí AI > 400 ngày.
const CLEAN = {
  sessions: "delete from sessions where coalesce(revoked_at, expires_at) < now() - interval '7 days'",
  login_codes: "delete from login_codes where created_at < now() - interval '1 day'",
  shares: "delete from shares where (views = 0 and created_at < now() - interval '90 days') or created_at < now() - interval '365 days'",
  ai_usage: "delete from ai_usage where at < now() - interval '400 days'",
  csp_reports: "delete from csp_reports where day < now()::date - 120",
  workspace_links: 'delete from workspace_links where expires_at < now()',
};
export async function cleanup() {
  const out = {};
  for (const [k, sql] of Object.entries(CLEAN)) {
    try {
      const [result] = await q(`with removed as (${sql} returning 1) select count(*)::int as n from removed`);
      out[k] = result.n;
    } catch (e) { out[k] = null; if (!/does not exist/.test(e.message)) console.error('cleanup', k, e.message); }
  }
  return out;
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Chi phí AI phát sinh trong API v1 (vd. phân tích hồ sơ nền) ghi kèm slug đối tác.
// Trang đối tác white-label bằng iframe (A2): trình duyệt chặn cookie bên thứ ba → trong khung dùng cookie phân vùng (CHIPS:
// SameSite=None; Secure; Partitioned) — một phiên riêng cho khung, cùng tài khoản. Trình duyệt gắn ?f=1 khi chạy trong khung (public/js/partner.js).
const framedCookie = (c) => c.replace(/;\s*SameSite=\w+/i, '; SameSite=None') + (/;\s*Secure/i.test(c) ? '' : '; Secure') + '; Partitioned';
export const handle = (args) => withPartner(args?.query, async () => {
  const r = await handle0(args);
  return args?.query?.f === '1' && r.cookies?.length ? { ...r, cookies: r.cookies.map(framedCookie) } : r;
}, args?.headers);
async function handle0({ method, path, query = {}, body, headers = {}, ip }) {
  if (!configured()) return { status: 503, body: { error: 'db_not_configured' } };
  const clean = String(path || '').replace(/^\/+|\/+$/g, '');
  const hit = R.find((r) => r.method === method && r.re.test(clean));
  if (!hit) return { status: 404, body: { error: 'not_found' } };
  // Chống CSRF: thao tác ghi phải là JSON (trình duyệt không gửi JSON chéo trang khi chưa qua CORS) và cùng nguồn.
  // Ngoại lệ: Google POST form chéo trang về auth/google/callback — đã chống giả mạo bằng state (cookie riêng) + nonce + id_token ký bởi Google.
  if (MUTATING.has(method) && !clean.startsWith('cron/') && clean !== 'auth/google/callback') {
    if (!/^application\/json/i.test(headers['content-type'] || '')) return { status: 415, body: { error: 'json_required' } };
    const origin = headers.origin, host = headers['x-forwarded-host'] || headers.host;
    if (origin && host) { let oh = null; try { oh = new URL(origin).host; } catch {} if (oh !== host) return { status: 403, body: { error: 'bad_origin' } }; }
  }
  try {
    const adminScope = /^(?:auth\/admin|portal|admin)(?:\/|$)/.test(clean);
    const s = await Auth.sessionFrom(headers, adminScope);
    // Trang đối tác (?p=<slug>): lọc đối thủ, ghi nguồn khách, chặn tính năng tắt (server/partners.mjs).
    await PT.ensure();
    const partner = await PT.partnerFromQuery(query);
    const ctx = { account: s?.account || null, sid: s?.sid || null, ip, headers, partner };
    // Chỉ các màn có người nhận/hạn phản hồi mới cần cột lộ trình và quét trễ hạn (tối đa 1 lần/phút); đăng nhập, hồ sơ nhà, chia sẻ thì bỏ qua.
    if (/^(pro|admin|requests|media)(\/|$)/.test(clean)) await ensureVerifyCols();
    // Khách xem combo (GET combos/*) không cần bảng gói NCC, cột lộ trình hay quét SLA — chỉ khi nhận voucher / gửi B2B (tạo lead).
    const comboWrite = /^combos(\/|$)/.test(clean) && method !== 'GET';
    if (/^(pro|admin|requests|suppliers|payos)(\/|$)/.test(clean) || comboWrite) await NCC.ensureSupplier();   // bảng gói NCC — tạo trước, không tạo trong giao dịch (PGlite một kết nối)
    if (/^(pro|admin|requests)(\/|$)/.test(clean) || comboWrite) await ensureStageCols();
    if (/^(pro|admin|requests)(\/|$)/.test(clean)) await sweepSla().catch((e) => console.error('sla sweep:', e.message));
    const out = await hit.fn(ctx, clean.match(hit.re).groups || {}, body || {}, query);
    // Phiên vừa được gia hạn → gửi lại cookie (trừ khi route tự đặt cookie, vd. đăng nhập/đăng xuất).
    const slide = s?.cookie ? [s.cookie] : [];
    if (out?.raw) return { status: 200, raw: out.raw, type: out.type, cache: out.cache, filename: out.filename };
    if (out?.redirect) return { status: 303, redirect: out.redirect, body: {}, cookies: out.cookies || [] };
    if (out && (out.body !== undefined || out.cookies)) return { status: out.status || 200, body: out.body, cookies: out.cookies?.length ? out.cookies : slide, background:out.background };
    return { status: 200, body: out ?? { ok: true }, cookies: slide };
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, body: { error: e.code, message: e.message } };
    console.error('api v1:', method, clean, e);
    return { status: 500, body: { error: 'server_error' } };
  }
}
