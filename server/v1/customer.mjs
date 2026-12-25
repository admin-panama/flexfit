// API phía khách: đồng bộ hồ sơ nhà, gửi yêu cầu, theo dõi người nhận/phản hồi, từ chối hoặc chọn thêm đơn vị.
import { q, one, tx } from '../db.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { fail, str, list, num, json, phone as cleanPhone, email as cleanEmail, isUuid } from './util.mjs';
import { addRecipient, event, refillJega, slotState, MAX_SLOTS, VISIBLE_SQL } from './core.mjs';
import { sendMail, mailSiteUrl } from '../mail.mjs';
import { notifyPartner } from './portal.mjs';
import { hidesPro } from '../../public/js/partner-rules.js';
import { partnerOf } from '../partners.mjs';
import { ensurePwCols } from './auth.mjs';
import * as NCC from './supplier.mjs';

const KINDS = ['consult', 'quote', 'lead'];
const MODES = ['self', 'jega', 'open'];
const TYPES = ['architect', 'contractor', 'any', 'build']; // 'build' = đơn vị có thi công / cải tạo; // 'any' = KTS và nhà thầu là một nhóm chung
const needAccount = (ctx) => { if (!ctx.account) fail(401, 'login_required', 'Cần phiên khách để gửi yêu cầu.'); return ctx.account; };

// Ghi/ cập nhật hồ sơ nhà theo khóa phía trình duyệt. Chỉ giữ phần cần cho ghép đối tác và quản trị nhu cầu.
// source: trang đối tác nơi hồ sơ được tạo lần đầu (null = bản chung); cập nhật sau đó không đổi nguồn.
export async function upsertHome(t, accountId, h, source = null) {
  const key = str(h?.key, 80);
  if (!key) fail(400, 'invalid_home', 'Thiếu mã ngôi nhà.');
  const row = await t.one(`insert into homes (account_id, client_key, name, facts, milestones, flows, selected_results, source)
      values ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8)
    on conflict (account_id, client_key) do update set name = excluded.name, facts = excluded.facts, milestones = excluded.milestones,
      flows = excluded.flows || case when excluded.flows ? 'profile' or homes.flows->'profile' is null then '{}'::jsonb else jsonb_build_object('profile', homes.flows->'profile') end,
      selected_results = excluded.selected_results, deleted_at = null
    returning id`, [accountId, key, str(h.name, 120), json(h.facts || {}), json(h.milestones || {}), json(withProfile(h.flows, h.profile)), json(h.selectedResults || {}), source]);
  return row.id;
}

// Hồ sơ đầy đủ gửi đối tác (tóm tắt nhu cầu + ảnh mặt bằng/tham khảo đã nén). Ảnh: data URL JPEG/PNG/WEBP ≤ 450 KB
// hoặc ảnh có sẵn trên site (assets/...). Tổng ≤ 3,5 MB; tóm tắt ≤ 40 KB. Không hợp lệ → bỏ qua, không làm hỏng yêu cầu.
const MEDIA_OK = (s) => typeof s === 'string' && ((/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 450_000) || /^assets\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(s));
export function cleanHomeProfile(p) {
  if (!p || typeof p !== 'object') return null;
  let brief = p.brief && typeof p.brief === 'object' ? p.brief : null;
  if (brief && JSON.stringify(brief).length > 40_000) brief = null;
  let total = 0;
  const media = (Array.isArray(p.media) ? p.media : []).slice(0, 10).filter((m) => m && MEDIA_OK(m.src)).filter((m) => (total += m.src.length) <= 3_500_000)
    .map((m) => ({ label: str(m.label, 60) || 'Ảnh khách gửi', kind: ['plan', 'ref', 'style', 'room', 'render'].includes(m.kind) ? m.kind : 'ref', src: m.src }));
  return brief || media.length ? { brief, media, at: new Date().toISOString() } : null;
}
const withProfile = (flows, profile) => { const c = cleanHomeProfile(profile); return c ? { ...(flows || {}), profile: c } : (flows || {}); };

export async function putHome(ctx, body) {
  const acc = needAccount(ctx);
  const id = await tx((t) => upsertHome(t, acc.id, body, ctx.partner?.slug || null));
  return { id };
}

function cleanContact(c) {
  if (!c) return null;
  const referralCode = str(c.referralCode, 64) || null;
  const out = { name: str(c.name, 80), phone: c.phone ? cleanPhone(c.phone) : null, email: c.email ? cleanEmail(c.email) : null, address: str(c.address, 200) || null, ...(referralCode ? { referralCode } : {}) };
  if (c.phone && !out.phone) fail(400, 'invalid_phone', 'Số điện thoại chưa đúng.');
  return out.name || out.phone || out.email ? out : null;
}

// Mặt bằng thư viện: trình duyệt gửi URL tuyệt đối (https://<tên miền JEGA>/assets/plans/…). Chỉ giữ phần đường dẫn nội bộ,
// URL ngoài (có thể là link lừa đảo nhắm vào đối tác) bị bỏ. Ảnh/PDF khách tự tải lên đi qua profile.media, không qua trường này.
export function planPath(u) {
  if (typeof u !== 'string' || u.length > 400) return null;
  let p = u; try { p = new URL(u, 'https://x.invalid').pathname; } catch { return null; }
  p = decodeURIComponentSafe(p).replace(/^\/+/, '');
  return /^assets\/plans\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(p) && !p.includes('..') ? p : null;
}
const decodeURIComponentSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export async function createRequest(ctx, body) {
  const acc = needAccount(ctx);
  const kind = body?.kind;
  if (!KINDS.includes(kind)) fail(400, 'invalid_kind');
  if (body.consent !== true || !str(body.consentText, 400)) fail(400, 'consent_required', 'Cần bạn đồng ý trước khi gửi.');
  const contact = cleanContact(body.contact);
  if (kind === 'lead' && ctx.partner?.slug === 'flexfit' && !contact?.phone) fail(400, 'phone_required', 'Bạn nhập số điện thoại để Flexfit liên hệ nhé.');
  const flexLead = kind === 'lead' && ctx.partner?.slug === 'flexfit';
  const code = str(body.code, 40) || (flexLead ? 'LD-' + randomUUID().slice(0, 18).toUpperCase() : null);
  const items = kind === 'quote' && Array.isArray(body.items) ? body.items.slice(0, 300) : [];
  const direct = kind === 'lead' ? [] : (Array.isArray(body.recipients) ? body.recipients : [])
    .slice(0, 30).map((r) => ({ proId: str(r?.proId, 80), itemIds: list(r?.itemIds, 300, 60), source: 'direct' })).filter((r) => r.proId);
  const taken = new Set(direct.flatMap(r => r.itemIds));
  const rest = direct.some(r => !r.itemIds.length) ? [] : items.filter(i => i?.id && !taken.has(String(i.id)));
  const supplierKeys = await NCC.resolveItemSupplierKeys(rest);
  const out = await tx(async (t) => {
    if (code) {
      await t.q("select pg_advisory_xact_lock(hashtext('request-code'), hashtext($1))", [code]);
      const dup = await t.one('select id, account_id = $2 as same_account from requests where code = $1', [code, acc.id]);
      if (dup?.same_account) return { id: dup.id, code, duplicate: true, ...(await requestView(t, dup.id)) };
      if (dup) fail(409, 'request_code_conflict', 'Mã yêu cầu đã được sử dụng. Bạn tải lại yêu cầu rồi thử lại.');
    }
    let attachmentHash = null;
    if (flexLead) {
      const phone = contact.phone.replace(/^\+?84/, '0');
      const normalize = value => (str(value, 1000) || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
      const note = normalize(body.note);
      if (body.lead?.hasAttachment) {
        const file = body.home?.profile?.media?.[0];
        if (!file?.leadAttachment || !MEDIA_OK(file.src) || !file.src.startsWith('data:image/'))
          fail(400, 'invalid_attachment', 'Không đọc được ảnh hoặc mặt bằng. Bạn chọn lại tệp nhé.');
        attachmentHash = createHash('sha256').update(Buffer.from(file.src.split(',')[1], 'base64')).digest('hex');
      }
      await t.q("select pg_advisory_xact_lock(hashtext('flexfit-lead-phone'), hashtext($1))", [phone]);
      const recent = await t.q(`select note, lead->>'attachmentHash' as digest from requests
        where partner = 'flexfit' and kind = 'lead' and regexp_replace(contact->>'phone', '^[+]?84', '0') = $1
        and created_at > now() - interval '24 hours'`, [phone]);
      if (recent.some(r => normalize(r.note) === note && r.digest === attachmentHash))
        fail(409, 'duplicate_lead', 'Số điện thoại này đã gửi cùng nội dung trong 24 giờ qua. Hãy thay đổi mô tả hoặc tệp đính kèm.');
      if (!note && !attachmentHash && (recent.length || body.lead?.followUp || await t.one("select 1 from requests where account_id=$1 and partner='flexfit' and kind='lead' limit 1", [acc.id])))
        fail(400, 'new_content_required', 'Hãy nhập mô tả mới hoặc chọn ảnh/mặt bằng.');
      if (recent.length >= 3) fail(429, 'lead_rate_limit', 'Số điện thoại này đã gửi đủ số yêu cầu hôm nay. Bạn thử lại sau nhé.');
    }
    const homeId = await upsertHome(t, acc.id, body.home, ctx.partner?.slug || null);
    if (contact?.referralCode) {
      await ensurePwCols();
      await t.q('update accounts set referral_code = $2 where id = $1', [acc.id, contact.referralCode]);
    }
    const P = ctx.partner;
    let mode = null, partnerType = null, lead = null, recips = [];
    if (kind === 'lead') {
      mode = body.lead?.mode; partnerType = body.lead?.partnerType;
      if (!MODES.includes(mode) || !TYPES.includes(partnerType)) fail(400, 'invalid_lead');
      const b = body.lead.budget;
      lead = { city: str(body.lead.city, 60), style: str(body.lead.style, 80), budget: Array.isArray(b) && b.length === 2 ? [num(b[0]) || 0, num(b[1]) || 0] : null,
        homeType: str(body.lead.homeType, 40), area: num(body.lead.area), bedrooms: num(body.lead.bedrooms), timeline: str(body.lead.timeline, 60),
        household: str(body.lead.household, 120), needs: list(body.lead.needs, 12, 80), title: str(body.lead.title, 120),
        plan: body.lead.plan && typeof body.lead.plan === 'object' ? { name: str(body.lead.plan.name, 160), url: planPath(body.lead.plan.url) } : null };
      // Trang đối tác độc quyền nhóm KTS + nhà thầu (B2): chỉ gửi cho đối tác, bỏ 3 cách chọn.
      if (attachmentHash) lead.attachmentHash = attachmentHash;
      if (P?.exclusivePros && P.proId) { mode = 'self'; body.lead.chosen = [P.proId]; }
      if (mode === 'self') {
        const ids = list(body.lead.chosen, MAX_SLOTS, 80);
        if (!ids.length) fail(400, 'choose_first', 'Bạn chọn ít nhất 1 đơn vị nhé.');
        recips = ids.map((id) => ({ proId: id, source: 'chosen' }));
      }
    } else {
      if (kind === 'quote' && P?.slug === 'flexfit') {
        if (!P.proId) fail(503, 'partner_recipient_not_configured', 'Flexfit chưa được cấu hình người nhận báo giá.');
        // Báo giá từ catalog / thử đồ trên white-label luôn thuộc Flexfit, không chuyển theo NCC của sản phẩm.
        recips = [{ proId: P.proId, itemIds: items.map((item) => str(item?.id, 60)).filter(Boolean), source: 'partner' }];
      } else {
        recips = direct;
        // Bản chung: báo giá đúng sản phẩm gửi NCC của mẫu; kênh white-label của chính hãng gửi cho đối tác.
        if (rest.length) {
          for (const r of await NCC.routeItems(t, rest, P, supplierKeys)) { const ex = recips.find((x) => x.proId === r.proId); if (ex) ex.itemIds = [...new Set([...(ex.itemIds || []), ...r.itemIds])]; else recips.push(r); }
        }
      }
    }
    if (recips.length) {
      // Hồ sơ của chính đối tác white-label luôn nhận được (kể cả chưa công khai trong danh bạ chung); đơn vị cùng ngành với đối tác bị bỏ.
      const rows = await t.q(`select p.id, p.name, p.types, p.roles, p.fields from pros p where p.id = any($1::text[]) and (${VISIBLE_SQL} or p.id = $2)`, [recips.map((r) => r.proId), P?.proId || '']);
      const ok = new Set(rows.filter((r) => !hidesPro(P, r)).map((r) => r.id));
      recips = recips.filter((r) => ok.has(r.proId));   // còn trống → Flexfit nhận và gọi lại khách (hiện ở Quản trị)
    }
    const req = await t.one(`insert into requests (home_id, account_id, kind, status, items, items_hash, scope, contact, consent_at, consent_text, deadline,
        code, mode, partner_type, lead, note, partner)
      values ($1,$2,$3,'sent',$4::jsonb,$5,$6::jsonb,$7::jsonb, now(), $8, $9, $10,$11,$12,$13::jsonb,$14,$15) returning *`,
      [homeId, acc.id, kind, json(items), str(body.itemsHash, 80), json(body.scope || {}), contact ? json(contact) : null, str(body.consentText, 400),
        body.deadline && !isNaN(Date.parse(body.deadline)) ? new Date(body.deadline).toISOString() : null,
        code, mode, partnerType, lead ? json(lead) : null, str(body.note, 1000), P?.slug || null]);
    await event(t, req.id, 'created', { actor: acc.id, detail: { kind, mode } });
    if (!recips.length && kind !== 'lead') await event(t, req.id, 'jega_handles', { actor: acc.id, detail: { reason: 'Chưa có đối tác thật nhận — Flexfit gọi lại khách' } });
    // Yêu cầu gửi từ trang đối tác tới chính đối tác: source 'partner' → đối tác thấy liên hệ ngay, không trừ credit (D4, G1).
    for (const r of recips) await addRecipient(t, req.id, r.proId, { source: P?.proId && r.proId === P.proId ? 'partner' : r.source, itemIds: r.itemIds || [], actor: acc.id });
    if (mode === 'jega' && !P?.exclusivePros) await refillJega(t, req, acc.id);
    return { id: req.id, code, ...(await requestView(t, req.id)) };
  });
  if (!out.duplicate) {
    await notifyAdmins(out).catch((e) => console.error('notify admins:', e.message));
    await notifyCustomer(out, { contact, account: acc, body, partner: ctx.partner }).catch((e) => console.error('notify customer:', e.message));
    if (ctx.partner) await notifyPartner(ctx.partner, out, { sendMail, siteUrl: mailSiteUrl }).catch((e) => console.error('notify partner:', e.message));
    // NCC chưa nhận tài khoản (JEGA đang chịu SLA thay) mà admin đã có email → thư báo có khách + link nhận tài khoản.
    if (kind === 'quote') await NCC.notifyUnclaimed((out.recipients || []).filter((r) => r.slaOwner === 'jega' && /^ncc-/.test(r.proId)).map((r) => r.proId), { code: out.request?.code }).catch((e) => console.error('notify ncc:', e.message));
  }
  return out;
}

// Email xác nhận cho khách ngay sau khi gửi: JEGA đã báo chuyên gia, hạn liên hệ, nút báo JEGA nếu chưa ổn, và tóm tắt nhu cầu của họ.
// Mục tiêu: khách thấy được trân trọng và biết chắc yêu cầu đã tới nơi. Không có email thì bỏ qua (không làm hỏng yêu cầu).
const escHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ` : `${Math.round(m).toLocaleString('vi-VN')} triệu`);
export function customerSummary(kind, body = {}, contact = null) {
  const L = body.lead || {}, rows = [], add = (k, v) => { if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) rows.push([k, Array.isArray(v) ? v.join(', ') : String(v)]); };
  if (kind === 'lead') {
    add('Khu vực', L.city); add('Dự án / địa chỉ', contact?.address); add('Loại nhà', L.homeType);
    add('Diện tích', L.area ? `${L.area} m²` : null); add('Phòng ngủ', L.bedrooms); add('Gia đình', L.household);
    add('Phong cách', L.style); add('Ngân sách', Array.isArray(L.budget) && L.budget[1] ? `${money(L.budget[0])} – ${money(L.budget[1])}` : null);
    add('Khi nào làm', L.timeline); add('Nhu cầu', L.needs); add('Mặt bằng', L.plan?.name);
  } else {
    for (const [k, v] of Object.entries(body.scope?.facts || {})) add(k, k === 'Diện tích áp dụng' && v ? `${v} m²` : v);
    add('Dự án / địa chỉ', contact?.address || body.scope?.address);
    if (kind === 'quote') add('Hạng mục cần báo giá', Array.isArray(body.items) && body.items.length ? `${body.items.length} hạng mục` : null);
  }
  if (contact?.referralCode) add('Mã giới thiệu', contact.referralCode);
  return rows;
}
const WHAT = { lead: 'tư vấn thiết kế và thi công', consult: 'nhờ tư vấn', quote: 'nhận báo giá', combo_voucher: 'nhận voucher combo', combo_b2b: 'tư vấn combo số lượng lớn' };
// Gửi từ trang đối tác (A4): thư mang tên + màu đối tác, chữ ký theo tên đối tác, link hỗ trợ mở ở trang đối tác.
export async function notifyCustomer(v, { contact, account, body, partner = null }) {
  const to = contact?.email || account?.email || account?.contact_email;
  if (!to || !v?.request) return;
  const r = v.request, name = contact?.name || account?.name || '';
  const who = (v.recipients || []).map((x) => x.name).filter(Boolean);
  const brand = partner?.name || 'Flexfit', color = /^#[0-9a-f]{6}$/i.test(partner?.color || '') ? partner.color : '#ce244c';
  const help = `${mailSiteUrl()}/${partner ? partner.slug : ''}#/help/${r.id}`;
  const rows = customerSummary(r.kind, body, contact);
  const subject = `${brand} đã nhận yêu cầu ${WHAT[r.kind] || ''} của bạn${r.code ? ' · ' + r.code : ''}`;
  const sign = brand;
  const text = [
    `Chào ${name || 'bạn'},`, '',
    partner ? `Cảm ơn bạn đã tin tưởng ${brand}. ${brand} sẽ liên hệ lại với bạn trong vòng 24 giờ.` : `Cảm ơn bạn đã tin tưởng Flexfit. Flexfit đã báo ${who.length ? who.join(', ') : 'đội ngũ tư vấn'} liên hệ lại với bạn trong vòng 24 giờ.`, '',
    'Trường hợp chưa nhận được liên hệ hoặc không hài lòng, hãy mở liên kết dưới đây để chúng tôi khắc phục:', help, '',
    rows.length ? 'TÓM TẮT NHU CẦU CỦA BẠN' : '', ...rows.map(([k, x]) => `- ${k}: ${x}`), '',
    sign,
  ].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1f2a33;line-height:1.55">
  <p style="font-size:16px">Chào ${escHtml(name || 'bạn')},</p>
  ${partner && /^https:\/\//.test(partner.logo || '') ? `<p><img src="${escHtml(partner.logo)}" alt="${escHtml(brand)}" style="max-height:48px"></p>` : ''}
  <p style="font-size:16px">${partner ? `Cảm ơn bạn đã tin tưởng <b>${escHtml(brand)}</b>. <b>${escHtml(brand)}</b> sẽ liên hệ lại với bạn <b>trong vòng 24 giờ</b>.` : `Cảm ơn bạn đã tin tưởng <b>Flexfit</b>. Flexfit đã báo <b>${escHtml(who.length ? who.join(', ') : 'đội ngũ tư vấn')}</b> liên hệ lại với bạn <b>trong vòng 24 giờ</b>.`}</p>
  <p style="font-size:15px">Trường hợp chưa nhận được liên hệ hoặc không hài lòng, hãy nhấn nút bên dưới để chúng tôi khắc phục.</p>
  <p style="margin:20px 0"><a href="${escHtml(help)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px">Báo ${partner ? 'chúng tôi' : 'Flexfit'} hỗ trợ</a></p>
  ${rows.length ? `<div style="background:#f7f4ef;border-radius:12px;padding:14px 18px"><p style="margin:0 0 8px;font-weight:bold">Tóm tắt nhu cầu của bạn</p>
  <table style="border-collapse:collapse;width:100%;font-size:14px">${rows.map(([k, x]) => `<tr><td style="padding:5px 12px 5px 0;color:#6b7680;vertical-align:top;white-space:nowrap">${escHtml(k)}</td><td style="padding:5px 0">${escHtml(x)}</td></tr>`).join('')}</table></div>` : ''}
  <p style="font-size:13px;color:#6b7680;margin-top:20px">${escHtml(sign)}</p></div>`;
  await sendMail({ to, subject, text, html });
}

// Email thông báo cho đội JEGA chỉ gửi về MỘT hộp chung (mặc định info@jega.asia) — không gửi từng admin.
// ADMIN_EMAILS chỉ dùng để cấp quyền admin khi đăng nhập.
const notifyTo = () => (process.env.NOTIFY_EMAIL || 'info@jega.asia').trim().toLowerCase();

// Khách bấm "Báo JEGA hỗ trợ" từ email xác nhận: ghi sự kiện và báo đội JEGA (info@jega.asia) để gọi lại khách.
const HELP = { no_contact: 'Chưa có ai liên hệ', unhappy: 'Chưa hài lòng với chuyên gia', other: 'Cần Flexfit hỗ trợ khác' };
export async function requestHelp(ctx, id, body) {
  const acc = needAccount(ctx);
  const reason = HELP[body?.reason] ? body.reason : 'other', note = str(body?.note, 500);
  const req = await tx(async (t) => {
    const r = await ownRequest(t, acc, id);
    await event(t, r.id, 'customer_help', { actor: acc.id, detail: { reason, note } });
    return r;
  });
  await sendMail({ to: notifyTo(), subject: `[Flexfit] Khách cần hỗ trợ ${req.code || ''} · ${HELP[reason]}`,
    text: [`Lý do: ${HELP[reason]}`, note ? `Khách ghi: ${note}` : '', `Mở: ${mailSiteUrl()}/#/admin/requests/${req.id}`].filter(Boolean).join('\n') }).catch((e) => console.error('help mail:', e.message));
  return { ok: true, reason };
}

// Email cho đội JEGA (info@jega.asia) khi khách gửi yêu cầu: để không lỡ hạn 4 giờ làm việc. Không kèm SĐT/email khách — xem ở trang quản trị.
const KIND_VI = { consult: 'Tư vấn', quote: 'Báo giá', lead: 'Tìm người làm', combo_voucher: 'Combo voucher', combo_b2b: 'Combo B2B' };
const MODE_VI = { self: 'PA1 Tự chọn', jega: 'PA2 Flexfit chọn', open: 'PA3 Nhận đề nghị' };
export async function notifyAdmins(v) {
  if (!v?.request) return;
  const r = v.request, rs = v.recipients || [];
  const due = rs.map((x) => x.deadlineAt).filter(Boolean).sort()[0];
  const jega = !rs.length || rs.some((x) => x.slaOwner === 'jega');
  const vn = due ? new Date(+new Date(due) + 7 * 3600e3) : null, p2 = (x) => String(x).padStart(2, '0');
  const when = vn ? `${p2(vn.getUTCHours())}:${p2(vn.getUTCMinutes())} ngày ${p2(vn.getUTCDate())}/${p2(vn.getUTCMonth() + 1)}` : null; // giờ VN, định dạng cố định
  const subject = `[Flexfit] Yêu cầu mới ${r.code || ''} · ${KIND_VI[r.kind] || r.kind}${jega ? ' · Flexfit cần gọi' : ''}`;
  const text = [`Loại: ${KIND_VI[r.kind] || r.kind}${r.mode ? ' · ' + (MODE_VI[r.mode] || r.mode) : ''}`,
    rs.length ? `Giao cho: ${rs.map((x) => `${x.name}${x.slaOwner === 'jega' ? ' (chưa có tài khoản — Flexfit gọi thay)' : ''}`).join(', ')}` : 'Chưa có đối tác nhận — Flexfit gọi lại khách.',
    when ? `Hạn phản hồi sớm nhất: ${when}` : 'Phản hồi khách trong 4 giờ làm việc.',
    `Mở: ${mailSiteUrl()}/#/admin/requests/${r.id}`].join('\n');
  await sendMail({ to: notifyTo(), subject, text });
}

// Góc nhìn của khách về một yêu cầu: ai đang nhận, hạn phản hồi, phản hồi nào đã đến.
export async function requestView(t, id) {
  const req = await t.one('select id, code, kind, status, mode, partner_type, created_at from requests where id = $1', [id]);
  const recipients = await t.q(`select r.pro_id as "proId", p.name, r.status, r.source, r.notified_at as "notifiedAt", r.deadline_at as "deadlineAt",
      r.responded_at as "respondedAt", r.sla_owner as "slaOwner", r.stage, r.stage_log as "stageLog" from request_recipients r join pros p on p.id = r.pro_id
      where r.request_id = $1 order by r.notified_at`, [id]);
  const responses = await t.q(`select x.id, x.pro_id as "proId", p.name, x.body, x.amount_vnd as "amount", x.at from request_responses x join pros p on p.id = x.pro_id
      where x.request_id = $1 order by x.at`, [id]);
  return { request: req, recipients, responses };
}

// Như requestView nhưng cho nhiều yêu cầu một lúc: 3 truy vấn cho cả danh sách (trước đây 3 truy vấn MỖI yêu cầu).
export async function requestViews(t, ids) {
  if (!ids.length) return [];
  const reqs = await t.q('select id, code, kind, status, mode, partner_type, created_at from requests where id = any($1::uuid[])', [ids]);
  const recs = await t.q(`select r.request_id, r.pro_id as "proId", p.name, r.status, r.source, r.notified_at as "notifiedAt", r.deadline_at as "deadlineAt",
      r.responded_at as "respondedAt", r.sla_owner as "slaOwner", r.stage, r.stage_log as "stageLog" from request_recipients r join pros p on p.id = r.pro_id
      where r.request_id = any($1::uuid[]) order by r.notified_at`, [ids]);
  const resps = await t.q(`select x.request_id, x.id, x.pro_id as "proId", p.name, x.body, x.amount_vnd as "amount", x.at from request_responses x join pros p on p.id = x.pro_id
      where x.request_id = any($1::uuid[]) order by x.at`, [ids]);
  const strip = ({ request_id, ...x }) => x;
  const by = new Map(reqs.map((r) => [r.id, r]));
  return ids.filter((id) => by.has(id)).map((id) => ({ request: by.get(id), recipients: recs.filter((x) => x.request_id === id).map(strip), responses: resps.filter((x) => x.request_id === id).map(strip) }));
}

async function ownRequest(t, acc, id) {
  if (!isUuid(id)) fail(404, 'not_found');
  const req = await t.one('select * from requests where id = $1 and account_id = $2', [id, acc.id]);
  if (!req) fail(404, 'not_found');
  return req;
}

export async function listRequests(ctx, query) {
  const acc = needAccount(ctx);
  const key = str(query.home, 80);
  const rows = await q(`select r.id from requests r join homes h on h.id = r.home_id where r.account_id = $1 ${key ? 'and h.client_key = $2' : ''} order by r.created_at desc limit 100`,
    key ? [acc.id, key] : [acc.id]);
  return { requests: await tx((t) => requestViews(t, rows.map((r) => r.id))) };
}

// Khách từ chối một đơn vị → slot mở lại (PA2: JEGA giao đơn vị kế tiếp).
export async function declineRecipient(ctx, id, body) {
  const acc = needAccount(ctx);
  return tx(async (t) => {
    const req = await ownRequest(t, acc, id);
    const proId = str(body?.proId, 80);
    const r = await t.one("update request_recipients set status = 'declined', closed_reason = 'customer', updated_at = now() where request_id = $1 and pro_id = $2 and status in ('pending','responded') returning pro_id", [req.id, proId]);
    if (!r) fail(404, 'not_recipient');
    await event(t, req.id, 'declined', { proId, actor: acc.id });
    if (req.mode === 'jega') await refillJega(t, req, acc.id);
    return requestView(t, req.id);
  });
}

// PA1: khách chọn thêm đơn vị (tối đa 3 đang hoạt động).
export async function chooseRecipient(ctx, id, body) {
  const acc = needAccount(ctx);
  // Đọc đối tác TRƯỚC giao dịch (partnerOf có thể truy vấn CSDL; PGlite chỉ một kết nối).
  const pre = isUuid(id) ? await one('select partner from requests where id = $1 and account_id = $2', [id, acc.id]) : null;
  const P = pre?.partner ? await partnerOf(pre.partner) : null;
  return tx(async (t) => {
    const req = await ownRequest(t, acc, id);
    if (req.kind !== 'lead' || req.mode !== 'self') fail(400, 'not_self_mode');
    const proId = str(body?.proId, 80);
    // Yêu cầu gửi từ trang đối tác độc quyền: thuộc đối tác đó mãi mãi (B3) — không thêm đơn vị khác.
    if (P?.exclusivePros && proId !== P.proId) fail(409, 'partner_exclusive', `Yêu cầu này do ${P.name} phụ trách.`);
    if (!(await t.one(`select 1 as ok from pros p where p.id = $1 and ${VISIBLE_SQL}`, [proId]))) fail(404, 'pro_not_found');
    const st = await slotState(t, req);
    if (st.registered.length >= MAX_SLOTS) fail(409, 'full', `Tối đa ${MAX_SLOTS} đơn vị cùng lúc.`);
    await addRecipient(t, req.id, proId, { source: 'chosen', actor: acc.id });
    return requestView(t, req.id);
  });
}

export async function cancelRequest(ctx, id) {
  const acc = needAccount(ctx);
  return tx(async (t) => {
    const req = await ownRequest(t, acc, id);
    await t.q("update requests set status = 'cancelled' where id = $1", [req.id]);
    await t.q("update request_recipients set status = 'withdrawn', closed_reason = 'cancelled', updated_at = now() where request_id = $1 and status = 'pending'", [req.id]);
    await event(t, req.id, 'cancelled', { actor: acc.id });
    return requestView(t, req.id);
  });
}
