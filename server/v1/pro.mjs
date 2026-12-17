// API phía đối tác (KTS / nhà thầu / NCC): hồ sơ gắn tài khoản, hộp thư yêu cầu, lead, mở khóa bằng credit, phản hồi khách, nhận hồ sơ.
import { vrUrl } from '../../public/js/vr.js';
import crypto from 'node:crypto';
import { hasSavedPortfolio } from '../portfolio.mjs';
import { q, one, tx } from '../db.mjs';
import { fail, str, list, num, int, json, isUuid, maskPhone, maskName, sha, audit } from './util.mjs';
import { addRecipient, event, refillJega, setStage, slotState, leadOf, partnersFor, asPartner, ledger, balance, priceOf, canUnlock,
  WELCOME_CREDITS, MAX_SLOTS } from './core.mjs';
import { PRO_SET, canMove } from '../../public/js/stages.js';
import { TERMS_VERSION } from '../../public/js/pro-terms.js';
import * as TU from './topup.mjs';
import * as NCC from './supplier.mjs';
import { sendMail, mailSiteUrl } from '../mail.mjs';

const PTYPES = ['architect', 'contractor', 'supplier', 'brand'];
const ROLE = { architect: 'KTS/Thiết kế', contractor: 'Nhà thầu', supplier: 'Nhà cung cấp', brand: 'Thương hiệu' };
const needLogin = (ctx) => { if (!ctx.account?.email) fail(401, 'login_required', 'Bạn đăng nhập bằng email trước nhé.'); return ctx.account; };

export async function myPro(t, accountId) {
  return t.one(`select p.*, m.role as member_role from pro_members m join pros p on p.id = m.pro_id where m.account_id = $1 order by m.created_at limit 1`, [accountId]);
}
async function needPro(t, ctx) {
  const acc = needLogin(ctx);
  const p = await myPro(t, acc.id);
  if (!p) fail(403, 'no_pro_profile', 'Tạo hồ sơ đối tác trước nhé.');
  return p;
}

// Ảnh hồ sơ: ảnh đã tải lên JEGA (/api/v1/media/<id>), data URL đã nén ở trình duyệt (≤ 300 KB, bản cũ) hoặc ảnh có sẵn trên site (assets/...). Khác → bỏ.
const MEDIA_URL = /^\/api\/v1\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_PHOTOS = 10;   // ảnh mỗi công trình
const pic = (s) => typeof s === 'string' && MEDIA_URL.test(s) ? s : picLegacy(s);
const picLegacy = (s) => (typeof s === 'string' && ((/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 300_000) || /^assets\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(s)) ? s : null);
// Phần hồ sơ hiển thị cho khách (không gồm trường nội bộ).
export function cleanProfile(p = {}, saved = []) {
  // Thương hiệu gộp vào Nhà cung cấp: bản nháp / client cũ còn gửi 'brand' thì lưu thành 'supplier'.
  const type = p.type === 'brand' ? 'supplier' : PTYPES.includes(p.type) ? p.type : null;
  const name = str(p.name, 120), areas = list(p.areas, 10);
  const lo = num(p.budgetMin), hi = num(p.budgetMax);
  return {
    name, type, areas, styles: list(p.styles), homeTypes: list(p.homeTypes), cats: list(p.cats),
    intro: str(p.intro, 1200), strengths: str(p.strengths, 1200), website: str(p.website, 200),
    logo: pic(p.logo), cover: pic(p.cover), projectsDone: num(p.projectsDone), founded: num(p.founded), team: str(p.team, 40), warranty: str(p.warranty, 80),
    budget: lo || hi ? [lo || 0, hi || 99999] : null,
    portfolio: (Array.isArray(p.portfolio) ? p.portfolio : []).slice(0, Math.max(30, saved.length)).map((x) => {
      const previous = saved.find(work => work.title === x.title);
      const known = new Set([previous?.cover, ...(previous?.images || [])].filter(Boolean));
      const photo = url => known.has(url) ? url : pic(url);
      const limit = Math.max(MAX_PHOTOS, known.size);
      const images = [...new Set((Array.isArray(x.imgs) ? x.imgs : Array.isArray(x.images) ? x.images : []).map(photo).filter(Boolean))].slice(0, limit);
      const cover = photo(x.img || x.cover) || images[0] || null;
      return { title: str(x.title, 140), desc: str(x.desc, 400), vr_url: vrUrl(x.vr_url), homeType: str(x.homeType, 40), area: num(x.area), scope: str(x.scope, 120), year: str(x.year, 4), cover,
        images: cover && !images.includes(cover) ? [cover, ...images].slice(0, limit) : images,
        budget: x.publishBudget ? num(x.budget) : null, publishBudget: !!x.publishBudget };
    }).filter((x) => x.title),
    catalog: (Array.isArray(p.catalog) ? p.catalog : []).slice(0, 200).map((c) => ({ id: str(c.id, 40), sku: str(c.sku, 60), name: str(c.name, 140), unit: str(c.unit, 20), priceNote: str(c.priceNote, 80),
      img: /^https:\/\/[^\s"'<>]{4,600}$/.test(String(c.img || '')) ? c.img : pic(c.img), url: /^https?:\/\/[^\s"'<>]{4,600}$/.test(String(c.url || '')) ? c.url : null })).filter((c) => c.name),
  };
}

async function nccInfo(t, p) {
  await NCC.expirePlan(t, p.id);
  return { plan: await NCC.planOf(t, p.id), supplierKey: p.profile?.supplierKey || null, count: Number(p.profile?.count) || 0 };
}
export async function getMe(ctx) {
  const acc = needLogin(ctx);
  await NCC.ensureSupplier();
  const plan = await NCC.planSettings();
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const claimable = p ? [] : await t.q(`select p.id, p.name, p.province, p.avatar from pros p join pro_private x on x.pro_id = p.id
        where p.source = 'directory' and lower($1) = any(select lower(e) from unnest(x.emails) e)
          and not exists (select 1 from pro_members m where m.pro_id = p.id) limit 5`, [acc.email]);
    // Hồ sơ nhận từ danh bạ: công trình nằm ở pro_projects → đưa về để đối tác thấy và sửa trong “Hồ sơ của tôi”.
    const projects = p && !hasSavedPortfolio(p) ? await t.q("select title, year::text as year, area_m2::float8 as area, cover, coalesce(home_types[1], '') as \"homeType\" from pro_projects where pro_id = $1 order by sort limit 30", [p.id]) : [];
    const priv = p ? await t.one('select tax_code, pro_note, terms_version, terms_at from pro_private where pro_id = $1', [p.id]) : null;
    const ncc = p && NCC.isSupplier(p) ? await nccInfo(t, p) : null;
    return { planSettings: plan, pro: p && { ...proView(p), projects, taxCode: priv?.tax_code || '', internalNote: priv?.pro_note || '',
        terms: { version: priv?.terms_version || null, at: priv?.terms_at || null, current: TERMS_VERSION, ok: priv?.terms_version === TERMS_VERSION } },
      ncc,   // tính trước số dư: hết hạn gói thì credit gói được thu lại ngay
      credits: p ? await balance(t, p.id) : 0, claimable,
      docs: await docsOf(t, acc.id, p?.id) };
  });
}
const normType = (t) => (t === 'brand' ? 'supplier' : t || null);
// visible: cùng luật với VISIBLE_SQL (core.mjs). Hồ sơ tự đăng ký hoặc đang chờ/cần duyệt lại (vd. đổi loại đối tác) phải được JEGA xác minh.
const needsReview = (p) => !p.verified && (p.source === 'pro' || ['pending', 'rejected'].includes(p.verify_status));
const proView = (p) => ({ id: p.id, source: p.source, name: p.name, avatar: p.avatar, types: p.types, areas: p.areas, styles: p.styles, homeTypes: p.home_types,
  budget: p.budget, bio: p.bio, portfolio: p.portfolio, profile: p.profile, published: p.published, verified: p.verified, slaMisses: p.sla_misses, responses: p.responses, role: p.member_role,
  verifyStatus: p.verified ? 'approved' : p.verify_status || 'none', verifyNote: p.verify_note || null, visible: !!(p.published && !needsReview(p)) });

// Tạo/cập nhật hồ sơ. Lần đầu: tạo hồ sơ 'pro-…', gắn chủ sở hữu, tặng credit chào mừng, lưu liên hệ nội bộ (email đăng nhập).
export async function saveProfile(ctx, body) {
  const acc = needLogin(ctx);
  const publish = body?.publish === true;
  let reverifyInfo = null;
  const out = await tx(async (t) => {
  let p = await myPro(t, acc.id);
  if (!p) {
    await t.one('select id from accounts where id = $1 for update', [acc.id]);
    p = await myPro(t, acc.id);
  }
  const c = cleanProfile(body?.profile, p?.portfolio || []);
  const prevType = normType((p?.types || [])[0]);
  const nextType = normType(c.type || prevType);
  const typeChanged = !!(p && prevType && nextType && prevType !== nextType);
  const requiresReverify = !!(typeChanged && (p.verified || p.source !== 'pro'));
  if (publish && (!c.name || !c.type || !c.areas.length)) fail(400, 'invalid', 'Cần tên, loại đối tác và khu vực phục vụ.');
  // KTS / nhà thầu: phong cách (chọn nhiều, theo đúng danh sách phong cách của khách) và tầm ngân sách là bắt buộc để ghép khách.
  if (publish && ['architect', 'contractor'].includes(c.type) && (!c.styles.length || !c.budget)) fail(400, 'match_required', 'Tick ít nhất 1 phong cách thế mạnh và điền tầm ngân sách nhận làm để Flexfit gửi đúng khách.');
  const priv = { tax: str(body?.profile?.taxCode, 20), note: str(body?.profile?.internalNote, 1000) };
    // Gửi JEGA duyệt: hồ sơ tự đăng ký chưa xác minh hoặc đổi loại đối tác phải có hồ sơ năng lực (không tự duyệt qua tên miền khi đổi loại).
    const autoOk = !requiresReverify && c.type === 'supplier' && domainMatch(acc.email, c.website);
    if (publish && (!p || needsReview(p) || requiresReverify) && !autoOk && !(await t.one("select 1 as ok from pro_docs where kind = 'capability' and (pro_id = $2 or (account_id = $1 and pro_id is null))", [acc.id, p?.id || '']))) {
      fail(400, 'docs_required', 'Tải hồ sơ năng lực (PDF hoặc ảnh) để Flexfit xác minh trước khi hiển thị cho khách.');
    }
    // Gửi duyệt phải cam kết Điều khoản dịch vụ & SLA phiên bản hiện hành (tích trong lần gửi này hoặc đã cam kết trước đó).
    const agreed = body?.terms === TERMS_VERSION;
    if (publish && !agreed && !(p && await hasTerms(t, p.id))) fail(400, 'terms_required', 'Bạn đọc và tích cam kết Điều khoản dịch vụ & SLA trước khi gửi duyệt nhé.');
    const fields = nextType === 'supplier' ? [] : c.cats;
    const cols = [c.name || p?.name || 'Hồ sơ chưa đặt tên', [ROLE[c.type] || 'Đối tác'], fields, c.type ? [c.type] : (p?.types || []), c.areas[0] || null, c.areas, c.styles, c.homeTypes,
      c.budget ? json(c.budget) : null, c.intro, json(c.portfolio), Math.max(c.portfolio.length, c.projectsDone || 0),
      json({ portfolioSaved: true, strengths: c.strengths, catalog: c.catalog, cats: fields, cover: c.cover, founded: c.founded, team: c.team, warranty: c.warranty, projectsDone: c.projectsDone, website: c.website, intro: c.intro }), c.logo];
    if (!p) {
      const id = 'pro-' + crypto.randomUUID();
      await t.q(`insert into pros (id, source, name, roles, fields, types, province, areas, styles, home_types, budget, bio, portfolio, projects_done, profile, avatar, published, claimed_at)
        values ($1,'pro',$2,$3::text[],$4::text[],$5::text[],$6,$7::text[],$8::text[],$9::text[],$10::jsonb,$11,$12::jsonb,$13,$14::jsonb,$15,$16, now())`, [id, ...cols, publish]);
      await t.q("insert into pro_members (pro_id, account_id, role) values ($1,$2,'owner')", [id, acc.id]);
      await t.q("insert into pro_private (pro_id, emails, phone, contact_status, consent, consent_at, tax_code, pro_note) values ($1, $2::text[], $3, 'dong_y', true, now(), $4, $5)", [id, [acc.email], acc.phone || null, priv.tax, priv.note]);
      await t.q('update pro_docs set pro_id = $1 where account_id = $2 and pro_id is null', [id, acc.id]);
      if (agreed) await acceptTerms(t, ctx, id);
      if (publish) await t.q("update pros set verify_status = 'pending', verify_requested_at = now() where id = $1", [id]);
      await t.q("update accounts set roles = array_append(roles, 'pro') where id = $1 and not ('pro' = any(roles))", [acc.id]);
      if (c.type !== 'supplier') await ledger(t, id, WELCOME_CREDITS, 'welcome', { idem: 'welcome:' + id });
      await autoVerify(t, id, c, acc.email);
      await audit(t, ctx, 'pro_create', id, { publish });
      p = await myPro(t, acc.id);
    } else {
      await t.q(`update pros set name = $2, roles = $3::text[], fields = $4::text[], types = $5::text[], province = $6, areas = $7::text[], styles = $8::text[], home_types = $9::text[],
        budget = $10::jsonb, bio = $11, portfolio = $12::jsonb, projects_done = greatest(projects_done, $13), profile = coalesce(profile, '{}'::jsonb) || $14::jsonb, avatar = coalesce($15, avatar),
        published = case when $16 then true else published end
        where id = $1`, [p.id, ...cols, publish]);
      await t.q('insert into pro_private (pro_id) values ($1) on conflict do nothing', [p.id]);
      await t.q('update pro_private set tax_code = $2, pro_note = $3 where pro_id = $1', [p.id, priv.tax, priv.note]);
      await t.q('update pro_docs set pro_id = $1 where account_id = $2 and pro_id is null', [p.id, acc.id]);
      if (agreed && !(await hasTerms(t, p.id))) await acceptTerms(t, ctx, p.id);
      if (requiresReverify) {
        const goPending = publish || p.published;
        await t.q(
          `update pros set verified = false, verified_at = null, verify_status = $2, verify_note = null,
             verify_requested_at = case when $3 then now() else null end where id = $1`,
          [p.id, goPending ? 'pending' : 'none', goPending],
        );
      } else {
        await autoVerify(t, p.id, c, acc.email);
        // Gửi duyệt (lần đầu hoặc sau khi JEGA yêu cầu bổ sung) → vào hàng chờ của JEGA.
        if (publish && needsReview(p) && p.verify_status !== 'pending') await t.q("update pros set verify_status = 'pending', verify_note = null, verify_requested_at = now() where id = $1", [p.id]);
      }
      if (nextType === 'supplier' && prevType !== 'supplier') {
        const dropped = await t.q(
          `update request_recipients rr set status = 'withdrawn', closed_reason = 'type_changed', updated_at = now()
             from requests r
             where rr.request_id = r.id and rr.pro_id = $1 and rr.status = 'pending' and rr.source <> 'partner' and r.kind = 'lead'
             returning r.id, r.mode, r.partner_type, r.lead`,
          [p.id],
        );
        for (const r of dropped) {
          await event(t, r.id, 'withdrawn', { proId: p.id, actor: acc.id, detail: { reason: 'type_changed' } });
          if (r.mode === 'jega') await refillJega(t, r, acc.id);
        }
      }
      await audit(t, ctx, 'pro_update', p.id, requiresReverify ? { publish, reverify: true, fromType: prevType, toType: nextType } : { publish });
      p = await myPro(t, acc.id);
    }
    const view = proView(p);
    if (requiresReverify && view.verifyStatus === 'pending') reverifyInfo = { id: view.id, name: view.name, fromType: prevType, toType: nextType };
    return { pro: view, credits: await balance(t, p.id), docs: await docsOf(t, acc.id, p.id), reverify: requiresReverify };
  });
  if (reverifyInfo) {
    const to = (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase();
    await sendMail({
      to,
      subject: '[Flexfit Pro] Đối tác đổi loại hình — cần xác minh lại',
      text: `Đối tác "${reverifyInfo.name}" vừa đổi loại đối tác từ ${ROLE[reverifyInfo.fromType] || reverifyInfo.fromType} sang ${ROLE[reverifyInfo.toType] || reverifyInfo.toType}.\n\nHồ sơ đã tạm ẩn khỏi danh bạ và chuyển về hàng chờ xác minh lại:\n${mailSiteUrl()}/#/admin/pros/${reverifyInfo.id}\n\nFlexfit`,
    }).catch((e) => console.error('pro reverify mail', e.message));
  }
  return out;
}

// B2: NCC đăng ký bằng email cùng tên miền website công ty (vd. @mikado.com.vn ↔ mikado.com.vn) → tự xác minh, không cần gửi GPKD.
const host = (u) => { try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const FREE_MAIL = /^(gmail|yahoo|hotmail|outlook|icloud|live|msn|ymail|proton(mail)?)\./;
export function domainMatch(email, website) {
  const d = String(email || '').split('@')[1]?.toLowerCase() || '', h = host(website || '');
  return !!(d && h && !FREE_MAIL.test(d) && (d === h || d.endsWith('.' + h) || h.endsWith('.' + d)));
}
async function autoVerify(t, proId, c, email) {
  if (c.type !== 'supplier' || !domainMatch(email, c.website)) return;
  await t.q("update pros set verified = true, verified_at = coalesce(verified_at, now()), verify_status = 'approved', verify_note = 'Email trùng tên miền website' where id = $1 and not verified", [proId]);
}

// ---------- Ảnh hồ sơ (công khai) ----------
// Ảnh đã nén ở trình duyệt → lưu CSDL, trả đường dẫn /api/v1/media/<id> để gắn vào hồ sơ (hồ sơ không còn chứa data URL → nhiều ảnh mỗi công trình).
const MEDIA_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
export async function uploadMedia(ctx, body) {
  const acc = needLogin(ctx);
  const m = MEDIA_RE.exec(String(body?.data || ''));
  if (!m || m[2].length > 420_000) fail(400, 'bad_image', 'Ảnh chưa đúng định dạng hoặc quá lớn.');
  return tx(async t => {
    await t.q('select id from accounts where id=$1 for update', [acc.id]);
    const bytes = Math.round(m[2].length * 0.75);
    const match = await t.one('select id from pro_media where account_id=$1 and bytes=$2 and mime=$3 and data=$4 limit 1', [acc.id, bytes, m[1], m[2]]);
    if (match) return { url: `/api/v1/media/${match.id}` };
    const n = await t.one('select count(*)::int as n from pro_media where account_id = $1', [acc.id]);
    if (n.n >= 600) fail(429, 'too_many', 'Bạn đã tải quá nhiều ảnh. Liên hệ Flexfit nếu cần thêm.');
    const r = await t.one('insert into pro_media (account_id, mime, data, bytes) values ($1,$2,$3,$4) returning id', [acc.id, m[1], m[2], bytes]);
    return { url: `/api/v1/media/${r.id}` };
  });
}
export async function serveMedia(id) {
  if (!isUuid(id)) fail(404, 'not_found');
  const r = await one('select mime, data from pro_media where id = $1', [id]);
  if (!r) fail(404, 'not_found');
  return { raw: Buffer.from(r.data, 'base64'), type: r.mime, cache: 'public, max-age=31536000, immutable' };
}

// ---------- Tài liệu xác minh (riêng tư: chủ hồ sơ + admin) ----------
const DOC_KINDS = ['capability', 'license', 'other'];
const DOC_RE = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
export const DOC_MAX_B64 = 3_600_000;   // ≈ 2,7 MB tệp gốc (giới hạn thân yêu cầu 4 MB)
const MINE = '(pro_id = $2 or (account_id = $1 and pro_id is null))';
export async function docsOf(t, accountId, proId) {
  return t.q(`select id, kind, name, mime, bytes, status, note, created_at as at from pro_docs where ${MINE} order by created_at desc limit 30`, [accountId, proId || '']);
}
export async function uploadDoc(ctx, body) {
  const acc = needLogin(ctx);
  const kind = DOC_KINDS.includes(body?.kind) ? body.kind : 'other';
  const m = DOC_RE.exec(String(body?.data || ''));
  if (!m) fail(400, 'bad_file', 'Chỉ nhận PDF hoặc ảnh JPG/PNG/WEBP.');
  if (m[2].length > DOC_MAX_B64) fail(413, 'too_large', 'Tệp lớn hơn 2,5 MB — bạn nén PDF hoặc chụp ảnh từng trang nhé.');
  const name = str(body?.name, 140) || (kind === 'license' ? 'Giấy ĐKKD' : 'Hồ sơ năng lực');
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const n = await t.one(`select count(*)::int as n from pro_docs where ${MINE}`, [acc.id, p?.id || '']);
    if (n.n >= 20) fail(429, 'too_many', 'Tối đa 20 tài liệu — bạn xóa bớt tài liệu cũ nhé.');
    await t.q('insert into pro_docs (account_id, pro_id, kind, name, mime, data, bytes) values ($1,$2,$3,$4,$5,$6,$7)', [acc.id, p?.id || null, kind, name, m[1], m[2], Math.round(m[2].length * 0.75)]);
    // JEGA đã yêu cầu bổ sung → tài liệu mới đưa hồ sơ quay lại hàng chờ.
    if (p && needsReview(p) && p.published && p.verify_status === 'rejected') await t.q("update pros set verify_status = 'pending', verify_requested_at = now() where id = $1", [p.id]);
    if (p) await audit(t, ctx, 'pro_doc_upload', p.id, { kind, name });
    return { docs: await docsOf(t, acc.id, p?.id) };
  });
}
export async function removeDoc(ctx, id) {
  const acc = needLogin(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const d = await t.one(`select id, status from pro_docs where id = $3 and ${MINE}`, [acc.id, p?.id || '', id]);
    if (!d) fail(404, 'not_found');
    if (d.status === 'approved') fail(409, 'approved', 'Tài liệu đã được Flexfit duyệt, không xóa được.');
    await t.q('delete from pro_docs where id = $1', [id]);
    return { docs: await docsOf(t, acc.id, p?.id) };
  });
}
export async function serveDoc(ctx, id) {
  const acc = needLogin(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const d = await t.one(`select mime, data from pro_docs where id = $3 and ${MINE}`, [acc.id, p?.id || '', id]);
    if (!d) fail(404, 'not_found');
    return { raw: Buffer.from(d.data, 'base64'), type: d.mime };
  });
}

// ---------- Cam kết Điều khoản dịch vụ & SLA ----------
const hasTerms = async (t, proId) => !!(await t.one('select 1 as ok from pro_private where pro_id = $1 and terms_version = $2', [proId, TERMS_VERSION]));
async function acceptTerms(t, ctx, proId) {
  await t.q('insert into pro_private (pro_id) values ($1) on conflict do nothing', [proId]);
  await t.q('update pro_private set terms_version = $2, terms_at = now() where pro_id = $1', [proId, TERMS_VERSION]);
  await audit(t, ctx, 'pro_terms_accept', proId, { version: TERMS_VERSION });
}
// Đồng ý riêng (hồ sơ đã có: nhận từ danh bạ, hoặc điều khoản vừa đổi phiên bản).
export async function terms(ctx, body) {
  if (body?.version !== TERMS_VERSION) fail(409, 'terms_outdated', 'Điều khoản vừa được cập nhật — bạn tải lại trang để đọc bản mới nhé.');
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    if (!(await hasTerms(t, p.id))) await acceptTerms(t, ctx, p.id);
    return { ok: true, version: TERMS_VERSION };
  });
}

export async function unpublish(ctx) {
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    await t.q('update pros set published = false where id = $1', [p.id]);
    await audit(t, ctx, 'pro_unpublish', p.id);
    return { pro: proView({ ...p, published: false }) };
  });
}

// ---------- Hộp thư & lead ----------
// Hồ sơ khách gửi kèm (facts + tóm tắt + danh sách ảnh). Ảnh data URL được phục vụ qua pro/media/:id/:i (không nhét vào danh sách).
const HOME_COLS = `h.facts as home_facts, h.flows->'profile'->'brief' as home_brief,
  (select coalesce(jsonb_agg(jsonb_build_object('label', m->>'label', 'kind', m->>'kind', 'url', case when m->>'src' like 'data:%' then null else m->>'src' end)), '[]'::jsonb)
     from jsonb_array_elements(coalesce(h.flows->'profile'->'media', '[]'::jsonb)) m) as home_media`;
const FACT_KEYS = ['purpose', 'rentType', 'location', 'homeType', 'areaApartment', 'areaWork', 'areaFromPlan', 'bedrooms', 'bathrooms', 'members', 'adults', 'children',
  'kids', 'elderly', 'pets', 'handover', 'budgetHint', 'budgetRange', 'timeline', 'orientation', 'stylePrimary', 'needs'];
function homeFor(r) {
  const f = r.home_facts || {};
  const facts = Object.fromEntries(FACT_KEYS.filter((k) => f[k]?.value != null && f[k].value !== '').map((k) => [k, f[k].value]));
  const media = (r.home_media || []).map((m, i) => ({ label: m.label, kind: m.kind, src: m.url || `/api/v1/pro/media/${r.id}/${i}` }));
  return { facts, brief: r.home_brief || null, media };
}
// Giá mở + lý do (hạng chất lượng, tín hiệu đạt) để đối tác thấy vì sao lead này đắt/rẻ.
const priced = (req) => { const p = priceOf(req); return { cost: p.cost, price: { tier: p.tier, grade: p.grade, gradeLabel: p.gradeLabel, score: p.score, hits: p.hits } }; };
const maskEmail = (e) => { if (!e) return null; const [u, d] = String(e).split('@'); return `${u.slice(0, 2)}•••@${d || ''}`; };
// Gói thông tin một yêu cầu cho đối tác. Mọi thông tin khách điền đều hiện; chỉ SĐT/email (và địa chỉ nếu có) được che đến khi mở khóa.
function forPro(req, rec, unlocked, mine) {
  // Khách đến từ trang của chính đối tác (source 'partner'): thấy liên hệ ngay, miễn phí (D4, G1).
  const own = rec?.source === 'partner';
  if (own) unlocked = true;
  const lead = req.lead || {}, c = req.contact || null;
  const items = req.kind === 'quote' ? (req.items || []).filter((i) => !rec?.item_ids?.length || rec.item_ids.includes(i.id)) : [];
  return {
    id: req.id, code: req.code, kind: req.kind, mode: req.mode, partnerType: req.partner_type, status: req.status, createdAt: req.created_at,
    lead: { city: lead.city, style: lead.style, budget: lead.budget, homeType: lead.homeType, area: lead.area, bedrooms: lead.bedrooms, timeline: lead.timeline,
      household: lead.household, needs: lead.needs || [], title: lead.title, plan: lead.plan || null },
    home: homeFor(req),
    scope: req.scope || {}, note: req.note, deadline: req.deadline, items, tryon: !!(req.scope?.tryonLogId),
    me: rec ? { status: rec.status, source: rec.source, deadlineAt: rec.deadline_at, respondedAt: rec.responded_at, notifiedAt: rec.notified_at, stage: rec.stage || 'sent', stageLog: rec.stage_log || {} } : null,
    unlocked: !!unlocked, ...priced(req), ...(own ? { cost: 0, partnerLead: true } : {}),
    contact: unlocked ? (c || { note: 'Khách chọn liên hệ qua Flexfit' }) : (c ? { name: c.name ? maskName(c.name) : null, phone: maskPhone(c.phone), email: maskEmail(c.email), address: c.address ? '•••' : null, masked: true } : null),
    myResponses: mine || [],
  };
}

export async function inbox(ctx) {
  const plan = await NCC.planSettings();
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    const ncc = NCC.isSupplier(p);
    const pureNcc = ncc && !(p.types || []).some((t) => ['architect', 'contractor'].includes(t));
    const rows = await t.q(`select r.*, rr.status as rr_status, rr.source as rr_source, rr.deadline_at as rr_deadline, rr.responded_at as rr_responded,
        rr.notified_at as rr_notified, rr.item_ids as rr_items, rr.stage as rr_stage, rr.stage_log as rr_stage_log, (u.pro_id is not null) as unlocked, u.at as u_at, u.report_reason as u_reason, u.report_status as u_status, ${HOME_COLS}
      from request_recipients rr join requests r on r.id = rr.request_id
      left join homes h on h.id = r.home_id
      left join lead_unlocks u on u.request_id = r.id and u.pro_id = rr.pro_id
      where rr.pro_id = $1${pureNcc ? " and (r.kind <> 'lead' or rr.source = 'partner' or u.pro_id is not null)" : ''} order by rr.notified_at desc limit 200`, [p.id]);
    const resp = await t.q('select request_id, body, amount_vnd, at from request_responses where pro_id = $1', [p.id]);
    return {
      requests: rows.map((r) => ({ ...forPro(r, { status: r.rr_status, source: r.rr_source, deadline_at: r.rr_deadline, responded_at: r.rr_responded, notified_at: r.rr_notified, item_ids: r.rr_items, stage: r.rr_stage, stage_log: r.rr_stage_log },
        r.unlocked, resp.filter((x) => x.request_id === r.id)), ...reportInfo(r.unlocked ? { at: r.u_at, report_reason: r.u_reason, report_status: r.u_status } : null),
        ...(ncc && r.rr_source !== 'partner' ? { cost: r.kind === 'combo_voucher' ? NCC.comboVoucherCost(r) : plan.perRequest } : {}) })),
      credits: await balance(t, p.id),
    };
  });
}

// Trạng thái slot dựng từ danh sách người nhận đã tải sẵn (cùng kết quả với core.slotState, không truy vấn từng lead).
const slotFrom = (req, rs) => ({
  mode: req.mode,
  chosen: rs.filter((r) => r.source === 'chosen' && !['declined', 'expired'].includes(r.status)).map((r) => r.pro_id),
  registered: rs.filter((r) => ['pending', 'responded'].includes(r.status)).map((r) => r.pro_id),
  declined: rs.filter((r) => ['declined', 'expired'].includes(r.status)).map((r) => r.pro_id),
  all: rs.map((r) => r.pro_id),
});

// Bảng lead chung: mọi tài khoản đối tác đều xem được (kể cả chưa xác minh / chưa tạo hồ sơ) để thấy quy mô và chất lượng khách —
// liên hệ, tên, địa chỉ luôn che. Gồm lead đăng nhu cầu (3 phương án) và yêu cầu khách gửi thẳng một đơn vị (consult): đơn vị khác
// thấy nhưng không mở được. Quyền mở theo phương án khách chọn (lead-access.js) + phải có hồ sơ đã được JEGA xác minh.
// 3 truy vấn cho cả danh sách (trước đây 3 truy vấn cho MỖI lead → chậm khi CSDL ở xa).
const BOARD_KINDS = ['lead', 'consult'];
const onBoard = (r) => BOARD_KINDS.includes(r.kind) && r.status === 'sent';
function accessFor(r, rs, rec, me) {
  const active = rec && ['pending', 'responded'].includes(rec.status);
  if (r.kind === 'consult') return active ? { ok: true, code: 'chosen', reason: 'Khách gửi yêu cầu trực tiếp cho bạn.' }
    : { ok: false, code: 'direct', reason: 'Khách đã chỉ định đơn vị khác — chỉ đơn vị được khách chọn mới mở được.' };
  // PA3: theo luật ghép + slot. PA1/PA2: chỉ đơn vị đang được giao (danh sách giao lưu ở server, không xếp hạng lại).
  if (r.mode === 'open') return me ? canUnlock(leadOf(r), slotFrom(r, rs), me, []) : { ok: true };
  return active ? { ok: true, code: r.mode === 'self' ? 'chosen' : 'picked', reason: r.mode === 'self' ? 'Khách chỉ định bạn.' : 'Flexfit chỉ định bạn trong 3 đơn vị phù hợp nhất.' }
    : { ok: false, code: r.mode === 'self' ? 'not_chosen' : 'not_picked', reason: r.mode === 'self' ? 'Khách tự chọn đơn vị — chỉ đơn vị được khách chỉ định mới mở được.' : 'Flexfit đã chỉ định 3 đơn vị khác phù hợp hơn với lead này.' };
}
export async function leads(ctx) {
  const acc = needLogin(ctx);
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    // NCC chỉ thấy yêu cầu đúng hàng của mình (hộp Yêu cầu), không thấy bảng lead KTS / nhà thầu (C4).
    if (NCC.isSupplier(p) && !p.types?.some(t => ['architect', 'contractor'].includes(t))) return { leads: [], supplierOnly: true, credits: await balance(t, p.id) };
    const me = p ? asPartner(p) : null;
    const reqs = await t.q(`select r.*, ${HOME_COLS} from requests r left join homes h on h.id = r.home_id
      where r.kind = any($1::text[]) and r.status = 'sent' and r.created_at > now() - interval '60 days' order by r.created_at desc limit 200`, [BOARD_KINDS]);
    const ids = reqs.map((r) => r.id);
    const recs = ids.length ? await t.q("select rr.*, ('supplier' = any(p.types)) as to_ncc from request_recipients rr join pros p on p.id = rr.pro_id where rr.request_id = any($1::uuid[])", [ids]) : [];
    const unRows = ids.length && p ? await t.q('select request_id, at, report_reason, report_status from lead_unlocks where pro_id = $1 and request_id = any($2::uuid[])', [p.id, ids]) : [];
    const uns = new Set(unRows.map((x) => x.request_id)), unBy = new Map(unRows.map((x) => [x.request_id, x]));
    const out = reqs.filter((r) => { const rs = recs.filter((x) => x.request_id === r.id); return !(r.kind === 'consult' && rs.length && rs.every((x) => x.to_ncc)); }).map((r) => {   // nhờ NCC tư vấn: không phải việc của KTS
      const rs = recs.filter((x) => x.request_id === r.id);
      const rec = p ? rs.find((x) => x.pro_id === p.id) || null : null;
      let a = accessFor(r, rs, rec, me);
      // Lead mở được với mình nhưng hồ sơ chưa đủ điều kiện → vẫn xem, chưa mở.
      if (a.ok && !p) a = { ok: false, code: 'no_profile', reason: 'Tạo hồ sơ và gửi Flexfit xác minh để mở liên hệ khách.' };
      else if (a.ok && needsReview(p)) a = { ok: false, code: 'not_verified', reason: 'Hồ sơ đang chờ Flexfit xác minh — xác minh xong mới mở được liên hệ.' };
      return { ...forPro(r, rec, uns.has(r.id), []), ...reportInfo(unBy.get(r.id)), mode: r.kind === 'consult' ? 'self' : r.mode, access: { ok: a.ok, code: a.code, reason: a.reason },
        active: rs.filter((x) => ['pending', 'responded'].includes(x.status)).length, slots: MAX_SLOTS };
    });
    return { leads: out, credits: p ? await balance(t, p.id) : 0 };
  });
}

// Ai được xem hồ sơ khách: mọi tài khoản đối tác với lead/yêu cầu còn mở trên bảng lead (đã che liên hệ); còn lại chỉ đơn vị nhận.
async function canSee(t, p, r) {
  if (onBoard(r)) return true;
  return !!(p && await t.one('select 1 as ok from request_recipients where request_id = $1 and pro_id = $2', [r.id, p.id]));
}
export async function detail(ctx, id) {
  if (!isUuid(id)) fail(404, 'not_found');
  const acc = needLogin(ctx);
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const r = await t.one(`select r.*, ${HOME_COLS} from requests r left join homes h on h.id = r.home_id where r.id = $1`, [id]);
    if (!r || !(await canSee(t, p, r))) fail(404, 'not_found');
    const rec = p ? await t.one('select * from request_recipients where request_id = $1 and pro_id = $2', [id, p.id]) : null;
    const un = p ? await t.one('select at, report_reason, report_status from lead_unlocks where request_id = $1 and pro_id = $2', [id, p.id]) : null;
    return { request: { ...forPro(r, rec, !!un, []), ...reportInfo(un) } };
  });
}
// Ảnh khách gửi kèm (mặt bằng, ảnh tham khảo) — trả nhị phân, chỉ cho đối tác được xem yêu cầu.
export async function media(ctx, id, i) {
  if (!isUuid(id) || !/^\d{1,2}$/.test(String(i))) fail(404, 'not_found');
  const acc = needLogin(ctx);
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const r = await t.one(`select r.id, r.kind, r.status, h.flows->'profile'->'media'->($2::int) as m from requests r left join homes h on h.id = r.home_id where r.id = $1`, [id, Number(i)]);
    if (!r?.m?.src || !(await canSee(t, p, r))) fail(404, 'not_found');
    const mm = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(r.m.src);
    if (!mm) fail(404, 'not_found');
    return { raw: Buffer.from(mm[2], 'base64'), type: mm[1] };
  });
}

// Ảnh khách đã thử sản phẩm trong phòng (yêu cầu báo giá gửi từ Thử nội thất, C3) — chỉ đơn vị nhận yêu cầu xem được.
export async function tryonImage(ctx, id) {
  if (!isUuid(id)) fail(404, 'not_found');
  const acc = needLogin(ctx);
  return tx(async (t) => {
    const p = await myPro(t, acc.id);
    const r = await t.one("select r.id, r.kind, r.status, r.scope->>'tryonLogId' as log from requests r where r.id = $1", [id]);
    if (!r?.log || !isUuid(r.log) || !p || !(await t.one('select 1 as ok from request_recipients where request_id = $1 and pro_id = $2', [id, p.id]))) fail(404, 'not_found');
    const g = await t.one("select images->0->>'src' as src from render_logs where id = $1", [r.log]).catch(() => null);
    const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(g?.src || '');
    if (!m) fail(404, 'not_found');
    return { raw: Buffer.from(m[2], 'base64'), type: m[1] };
  });
}

// Báo lead sai (sai số / trùng / không có nhu cầu): chỉ trong 48 giờ sau khi mở liên hệ, mỗi lead báo một lần.
// Admin duyệt ở trang Quản trị → hoàn đúng số credit đã trừ (admin.mjs resolveReport).
export const REPORT_REASONS = { wrong_phone: 'Sai số / không liên lạc được', duplicate: 'Trùng khách đã có', no_need: 'Khách không có nhu cầu' };
export const REPORT_HOURS = 48;
export async function reportLead(ctx, id, body = {}) {
  if (!isUuid(id)) fail(404, 'not_found');
  const reason = String(body.reason || '');
  if (!REPORT_REASONS[reason]) fail(400, 'invalid_reason', 'Bạn chọn lý do nhé.');
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    const u = await t.one('select at, reported_at from lead_unlocks where request_id = $1 and pro_id = $2', [id, p.id]);
    if (!u) fail(404, 'not_found', 'Bạn chưa mở liên hệ khách này.');
    if (u.reported_at) fail(409, 'already_reported', 'Bạn đã báo lead này rồi.');
    if (Date.now() - new Date(u.at).getTime() > REPORT_HOURS * 3600e3) fail(403, 'report_expired', `Chỉ báo lead sai trong ${REPORT_HOURS} giờ sau khi mở liên hệ.`);
    await t.q(`update lead_unlocks set report_reason = $3, report_note = $4, reported_at = now(), report_status = 'pending' where request_id = $1 and pro_id = $2`, [id, p.id, reason, String(body.note || '').slice(0, 300) || null]);
    await event(t, id, 'lead_reported', { proId: p.id, actor: ctx.account.id, detail: { reason } });
    return one1(t, p, id);
  });
}

// Mở khóa: PA3 = đăng ký giữ slot (bắt đầu tính SLA từ lúc này); PA1/PA2/gửi thẳng = đã được giao, trả credit để xem liên hệ.
export async function unlock(ctx, id) {
  if (!isUuid(id)) fail(404, 'not_found');
  const plan = await NCC.planSettings();   // đọc trước giao dịch (PGlite một kết nối)
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    if (needsReview(p)) fail(403, 'not_verified', 'Hồ sơ của bạn đang chờ Flexfit xác minh — xác minh xong mới mở được liên hệ khách.');
    if (!(await hasTerms(t, p.id))) fail(403, 'terms_required', 'Bạn đọc và tích cam kết Điều khoản dịch vụ & SLA ở “Hồ sơ của tôi” trước khi mở liên hệ khách nhé.');
    const req = await t.one(`select r.*, ${HOME_COLS} from requests r left join homes h on h.id = r.home_id where r.id = $1 and r.status = 'sent' for update of r`, [id]);
    if (!req) fail(404, 'not_found', 'Yêu cầu không còn hiệu lực.');
    if (await t.one('select 1 as ok from lead_unlocks where request_id = $1 and pro_id = $2', [id, p.id])) return { already: true, ...(await one1(t, p, id)) };
    let rec = await t.one('select * from request_recipients where request_id = $1 and pro_id = $2', [id, p.id]);
    const pureNcc = NCC.isSupplier(p) && !(p.types || []).some((x) => ['architect', 'contractor'].includes(x));
    if (pureNcc && req.kind === 'lead') fail(403, 'supplier_no_lead', 'Hồ sơ Nhà cung cấp không nhận yêu cầu tìm KTS/nhà thầu.');
    const ncc = NCC.isSupplier(p) && rec?.source !== 'partner';
    // lead từ trang của chính đối tác: miễn phí; NCC: phải còn gói tháng, giá cố định mỗi yêu cầu (thường 5, combo voucher 8)
    const cost = rec?.source === 'partner' ? 0 : ncc ? await NCC.gateUnlock(t, p, plan, req) : priceOf(req).cost;
    if (req.kind === 'lead' && req.mode === 'open' && !(rec && ['pending', 'responded'].includes(rec.status))) {
      const a = canUnlock(leadOf(req), await slotState(t, req), asPartner(p), []);
      if (!a.ok) fail(403, a.code, a.reason);
      const l = await ledger(t, p.id, -cost, 'lead_unlock', { ref: id, idem: `unlock:${p.id}:${id}` });
      await addRecipient(t, id, p.id, { source: 'registered', actor: ctx.account.id });
      await t.q('insert into lead_unlocks (pro_id, request_id, ledger_id) values ($1,$2,$3) on conflict do nothing', [p.id, id, l.id]);
    } else {
      if (!rec || !['pending', 'responded'].includes(rec.status)) fail(403, 'not_recipient', 'Yêu cầu này không giao cho bạn.');
      const l = await ledger(t, p.id, -cost, req.kind === 'lead' ? 'lead_unlock' : 'request_unlock', { ref: id, idem: `unlock:${p.id}:${id}` });
      await t.q('insert into lead_unlocks (pro_id, request_id, ledger_id) values ($1,$2,$3) on conflict do nothing', [p.id, id, l.id]);
    }
    if (ncc) await NCC.spendPlan(t, p.id, cost);
    await event(t, id, 'unlocked', { proId: p.id, actor: ctx.account.id, detail: { cost } });
    await setStage(t, id, p.id, 'seen', { actor: ctx.account.id });   // mở số điện thoại = đã nhận thông tin
    return one1(t, p, id);
  });
}
async function one1(t, p, id) {
  const r = await t.one(`select r.*, ${HOME_COLS} from requests r left join homes h on h.id = r.home_id where r.id = $1`, [id]);
  const rec = await t.one('select * from request_recipients where request_id = $1 and pro_id = $2', [id, p.id]);
  const un = await t.one('select at, report_reason, report_status from lead_unlocks where request_id = $1 and pro_id = $2', [id, p.id]);
  return { request: { ...forPro(r, rec, true, []), ...reportInfo(un) }, credits: await balance(t, p.id) };
}
// Trạng thái “báo lead sai” cho màn chi tiết: còn báo được không (48 giờ), đã báo thì đang chờ / đã hoàn / bị từ chối.
const reportInfo = (un) => (un ? { unlockedAt: un.at, report: un.report_status ? { status: un.report_status, reason: un.report_reason } : null,
  canReport: !un.report_status && Date.now() - new Date(un.at).getTime() < REPORT_HOURS * 3600e3 } : {});

// Phản hồi khách (tư vấn/đề xuất hẹn hoặc báo giá). Phản hồi đầu tiên chốt SLA.
export async function respond(ctx, id, body) {
  if (!isUuid(id)) fail(404, 'not_found');
  const message = str(body?.message, 2000);
  const quote = body?.quote && typeof body.quote === 'object' ? {
    lines: Object.fromEntries(Object.entries(body.quote.lines || {}).slice(0, 300).map(([k, v]) => [str(k, 60), int(v)]).filter(([k, v]) => k && v != null && v >= 0)),
    notes: Object.fromEntries(Object.entries(body.quote.notes || {}).slice(0, 300).map(([k, v]) => [str(k, 60), str(v, 200)]).filter(([k, v]) => k && v)),
    vat: int(body.quote.vat) || 0, shipping: int(body.quote.shipping) || 0, install: int(body.quote.install) || 0,
    leadTime: str(body.quote.leadTime, 60), warranty: str(body.quote.warranty, 60) } : null;
  if (!message && !quote) fail(400, 'empty', 'Bạn nhập nội dung phản hồi nhé.');
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    const rec = await t.one(`select rr.*, r.items from request_recipients rr join requests r on r.id = rr.request_id
       where rr.request_id = $1 and rr.pro_id = $2 and r.status = 'sent' for update of rr`, [id, p.id]);
    if (!rec || !['pending', 'responded'].includes(rec.status)) fail(403, 'not_recipient', rec?.status === 'expired' ? 'Đã quá hạn phản hồi 4 giờ làm việc — slot đã chuyển cho đơn vị khác.' : 'Yêu cầu này không còn giao cho bạn.');
    const amount = quote ? Object.entries(quote.lines).reduce((s, [k, v]) => s + v * (Number((rec.items || []).find((i) => i.id === k)?.qty) || 0), 0) + quote.vat + quote.shipping + quote.install : null;
    await t.q('insert into request_responses (request_id, pro_id, body, amount_vnd) values ($1,$2,$3::jsonb,$4)', [id, p.id, json({ message, quote }), amount || null]);
    if (rec.status === 'pending') {
      const onTime = new Date() <= new Date(rec.deadline_at);
      await t.q("update request_recipients set status = 'responded', responded_at = now(), updated_at = now() where request_id = $1 and pro_id = $2", [id, p.id]);
      if (onTime) await t.q('update pros set responses = responses + 1 where id = $1', [p.id]);
      await event(t, id, 'responded', { proId: p.id, actor: ctx.account.id, detail: { onTime } });
    } else await event(t, id, 'responded_again', { proId: p.id, actor: ctx.account.id });
    await setStage(t, id, p.id, quote ? 'consulting' : 'contacted', { actor: ctx.account.id });
    return { ok: true };
  });
}

// Đối tác cập nhật tiến độ với khách: Đã liên hệ → Đang tư vấn/Đã báo giá → Ký hợp đồng | Thất bại.
// Đánh dấu "Đã liên hệ" khi còn chờ = đã phản hồi trong SLA (gọi điện cũng là phản hồi).
export async function stage(ctx, id, body) {
  if (!isUuid(id)) fail(404, 'not_found');
  const to = body?.stage;
  if (!PRO_SET.includes(to)) fail(400, 'invalid_stage');
  const note = str(body?.note, 300);
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    const rec = await t.one("select rr.*, r.status as req_status from request_recipients rr join requests r on r.id = rr.request_id where rr.request_id = $1 and rr.pro_id = $2 and r.status = 'sent' for update of rr", [id, p.id]);
    if (!rec || !['pending', 'responded'].includes(rec.status)) fail(403, 'not_recipient', 'Yêu cầu này không còn giao cho bạn.');
    if (!canMove(rec.stage, to)) fail(409, 'stage_order', 'Bước này đã qua hoặc yêu cầu đã kết thúc.');
    if (rec.status === 'pending') {
      const onTime = new Date() <= new Date(rec.deadline_at);
      await t.q("update request_recipients set status = 'responded', responded_at = now(), updated_at = now() where request_id = $1 and pro_id = $2", [id, p.id]);
      if (onTime) await t.q('update pros set responses = responses + 1 where id = $1', [p.id]);
      await event(t, id, 'responded', { proId: p.id, actor: ctx.account.id, detail: { onTime, via: 'stage' } });
    }
    // Nhảy cóc (vd. ký luôn) → ghi cả các bước giữa để lịch trình liền mạch.
    if (to !== 'lost') for (const s of ['contacted', 'consulting']) if (s !== to && canMove(rec.stage, s) && PRO_SET.indexOf(s) < PRO_SET.indexOf(to)) await setStage(t, id, p.id, s, { actor: ctx.account.id });
    await setStage(t, id, p.id, to, { actor: ctx.account.id, note });
    return one1(t, p, id);
  });
}

export async function credits(ctx) {
  await TU.ensureTopup();
  return tx(async (t) => {
    const p = await needPro(t, ctx);
    const rows = await t.q('select id, delta, reason, ref, balance_after as balance, at from credit_ledger where pro_id = $1 order by id desc limit 200', [p.id]);
    return { balance: await balance(t, p.id), ledger: rows, orders: await TU.ordersOf(t, p.id), ...TU.topupInfo() };
  });
}
// Nạp credit qua QR PayOS (server/v1/topup.mjs).
const proOf = (ctx) => tx((t) => needPro(t, ctx));
export async function topupCreate(ctx, body) { return TU.createOrder(ctx, await proOf(ctx), body); }
export async function topupGet(ctx, code) {
  const p = await proOf(ctx), r = await TU.getOrder(p, code);
  return { ...r, balance: await tx((t) => balance(t, p.id)) };
}
export async function topupCancel(ctx, code) { return TU.cancelOrder(await proOf(ctx), code); }
export async function planOrder(ctx) { const p = await proOf(ctx); if (!NCC.isSupplier(p)) fail(403, 'not_supplier', 'Gói tháng chỉ dành cho nhà cung cấp.'); return TU.createPlanOrder(ctx, p); }
// Đồng bộ sản phẩm từ website (B1): cào nhanh, trả danh sách để NCC xem lại trong form rồi lưu hồ sơ.
export async function syncWebsite(ctx, body) {
  needLogin(ctx);
  return NCC.crawlSite(str(body?.url, 200), Math.min(60, Math.max(5, int(body?.limit) || 30)));
}

// ---------- Nhận hồ sơ đã có trong danh bạ ----------
// consent=true: nhận hồ sơ, đồng ý để JEGA liên hệ và giới thiệu khách. consent=false: không nhận, hồ sơ bị ẩn khỏi danh bạ.
async function applyClaim(t, ctx, proId, consent, via) {
  const acc = ctx.account;
  if (consent) await t.one('select id from accounts where id = $1 for update', [acc.id]);
  const p = await t.one("select id, name, types, profile from pros where id = $1 and source = 'directory' for update", [proId]);
  if (!p) fail(404, 'not_found');
  if (via === 'email_match' && !(await t.one('select 1 as ok from pro_private where pro_id = $1 and lower($2) = any(select lower(e) from unnest(emails) e)', [proId, acc.email]))) {
    fail(403, 'email_mismatch', 'Email đăng nhập không khớp hồ sơ. Liên hệ Flexfit để nhận lời mời.');
  }
  if (await t.one('select 1 as ok from pro_members where pro_id = $1', [proId])) fail(409, 'already_claimed', 'Hồ sơ này đã có người nhận. Liên hệ Flexfit nếu có nhầm lẫn.');
  if (consent) {
    if (await myPro(t, acc.id)) fail(409, 'has_profile', 'Tài khoản của bạn đã gắn với một hồ sơ khác.');
    await t.q("insert into pro_members (pro_id, account_id, role) values ($1,$2,'owner')", [proId, acc.id]);
    await t.q("update pros set claimed_at = now(), published = true, hidden_reason = null where id = $1", [proId]);
    await t.q("update pro_private set contact_status = 'dong_y', consent = true, consent_at = now(), emails = (select array(select distinct unnest(emails || $2::text[]))) where pro_id = $1", [proId, [acc.email]]);
    await t.q("update accounts set roles = array_append(roles, 'pro') where id = $1 and not ('pro' = any(roles))", [acc.id]);
    if (!NCC.isSupplier(p)) await ledger(t, proId, WELCOME_CREDITS, 'welcome', { idem: 'welcome:' + proId });
    // Từ giờ đối tác tự chịu SLA cho các yêu cầu đang chờ.
    await t.q("update request_recipients set sla_owner = 'pro' where pro_id = $1 and status = 'pending'", [proId]);
  } else {
    await t.q("update pros set published = false, hidden_reason = 'chu_ho_so_tu_choi' where id = $1", [proId]);
    await t.q("update pro_private set contact_status = 'tu_choi', consent = false, consent_at = now() where pro_id = $1", [proId]);
  }
  await audit(t, ctx, consent ? 'pro_claim' : 'pro_claim_refuse', proId, { via });
  return { proId, consent };
}

// Tự nhận khi email đăng nhập trùng email công bố của hồ sơ.
export async function claimByEmail(ctx, body) {
  needLogin(ctx);
  return tx((t) => applyClaim(t, ctx, str(body?.proId, 80), body?.consent !== false, 'email_match'));
}

// ---------- Tìm hồ sơ cũ khi email đăng nhập không khớp danh bạ ----------
// Tìm theo tên (không phân biệt dấu) hoặc số điện thoại trong hồ sơ. Chỉ hồ sơ danh bạ đang hiện và chưa ai nhận.
const VI_FROM = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const VI_TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';
const viNorm = (s) => String(s || '').toLowerCase().normalize('NFC').split('').map((c) => { const i = VI_FROM.indexOf(c); return i < 0 ? c : VI_TO[i]; }).join('');
export async function findClaimable(ctx, qy) {
  const acc = needLogin(ctx);
  const s = str(qy?.q, 80).trim(), digits = s.replace(/\D/g, '');
  if (s.length < 3) return { pros: [] };
  const byPhone = digits.length >= 8 && digits.length >= s.replace(/[\s.+\-()]/g, '').length;
  const tail = digits.slice(-9);   // bỏ 0 / 84 đầu số
  const rows = await q(`select p.id, p.name, p.province, p.avatar,
      exists (select 1 from audit_log l where l.action = 'claim_request' and l.target = p.id and l.actor = $1::uuid) as requested
    from pros p left join pro_private x on x.pro_id = p.id
    where p.source = 'directory' and p.published and not exists (select 1 from pro_members m where m.pro_id = p.id)
      and ${byPhone ? `exists (select 1 from unnest(coalesce(x.phones_all, '{}') || coalesce(x.phone, '')) ph where right(regexp_replace(ph, '[^0-9]', '', 'g'), 9) = $2::text)`
        : `translate(lower(p.name), $3::text, $4::text) like '%' || $2::text || '%'`}
    order by p.name limit 8`, byPhone ? [acc.id, tail] : [acc.id, viNorm(s).replace(/[\\%_]/g, ''), VI_FROM, VI_TO]);
  return { pros: rows };
}

// Gửi yêu cầu nhận hồ sơ: JEGA gọi SĐT trong hồ sơ để xác nhận rồi gửi lời mời tới email đang đăng nhập.
export async function requestClaim(ctx, body) {
  const acc = needLogin(ctx);
  const proId = str(body?.proId, 80), phone = str(body?.phone, 20), note = str(body?.note, 300);
  const p = await tx(async (t) => {
    if (await myPro(t, acc.id)) fail(409, 'has_profile', 'Tài khoản của bạn đã gắn với một hồ sơ.');
    const p = await t.one("select id, name, province from pros where id = $1 and source = 'directory'", [proId]);
    if (!p) fail(404, 'not_found');
    if (await t.one('select 1 as ok from pro_members where pro_id = $1', [p.id])) fail(409, 'already_claimed', 'Hồ sơ này đã có người nhận. Liên hệ Flexfit nếu có nhầm lẫn.');
    if (await t.one("select 1 as ok from audit_log where action = 'claim_request' and target = $1 and actor = $2 and at > now() - interval '1 day'", [p.id, acc.id])) return null;
    await audit(t, ctx, 'claim_request', p.id, { email: acc.email, phone, note });
    return p;
  });
  if (!p) return { ok: true, again: true };
  await sendMail({ to: (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase(), subject: `[Flexfit] Yêu cầu nhận hồ sơ · ${p.name}`,
    text: [`Email đăng nhập: ${acc.email}`, phone ? `SĐT để lại: ${phone}` : null, note ? `Ghi chú: ${note}` : null, '',
      'Gọi SĐT trong hồ sơ để xác nhận đúng chủ, rồi bấm "Gửi lời mời" (email đã điền sẵn) ở trang hồ sơ:', `${mailSiteUrl()}/#/admin/pros/${encodeURIComponent(p.id)}`].filter((x) => x !== null).join('\n') })
    .catch((e) => console.error('claim request mail:', e.message));
  return { ok: true };
}

export async function claimPreview(ctx, tok) {
  const c = await one(`select c.email, c.expires_at, c.used_at, p.id, p.name, p.province, p.avatar, p.bio from pro_claims c join pros p on p.id = c.pro_id where c.token_hash = $1`, [sha(tok)]);
  if (!c) fail(404, 'invalid_invite', 'Lời mời không hợp lệ.');
  const [u, d] = c.email.split('@');
  return { pro: { id: c.id, name: c.name, province: c.province, avatar: c.avatar, bio: c.bio }, email: `${u.slice(0, 2)}•••@${d}`,
    expired: new Date(c.expires_at) < new Date(), used: !!c.used_at };
}

export async function claimByInvite(ctx, tok, body) {
  const acc = needLogin(ctx);
  return tx(async (t) => {
    const c = await t.one('select * from pro_claims where token_hash = $1 for update', [sha(tok)]);
    if (!c) fail(404, 'invalid_invite', 'Lời mời không hợp lệ.');
    if (c.used_at) fail(409, 'used', 'Lời mời đã được dùng.');
    if (new Date(c.expires_at) < new Date()) fail(410, 'expired', 'Lời mời đã hết hạn. Liên hệ Flexfit để gửi lại.');
    if (c.email.toLowerCase() !== acc.email.toLowerCase()) fail(403, 'email_mismatch', 'Bạn đăng nhập đúng email nhận lời mời nhé.');
    const out = await applyClaim(t, ctx, c.pro_id, body?.consent !== false, 'invite');
    await t.q('update pro_claims set used_at = now(), used_by = $2 where id = $1', [c.id, acc.id]);
    return out;
  });
}
