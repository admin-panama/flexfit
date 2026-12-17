// Quản trị JEGA: tạo/sửa đối tác white-label, gán tài khoản quản trị của đối tác (dùng cho cổng #/pro/<slug> ở giai đoạn 2).
import { q, tx } from '../db.mjs';
import { fail, email as cleanEmail, isUuid, audit, managerAccount } from './util.mjs';
import { needAdmin } from './admin.mjs';
import { needStaff, isOps } from './staff.mjs';
import * as PT from '../partners.mjs';

export async function list(ctx) {
  needStaff(ctx);
  return { partners: await PT.list() };
}
async function write(ctx, slug, body, create) {
  if (create) needAdmin(ctx); else needStaff(ctx);
  // Ops chỉ sửa nhận diện (tên, logo, màu, dòng giới thiệu); mọi cấu hình khác giữ nguyên (E3).
  if (isOps(ctx.account)) {
    await PT.ensure();
    const cur = (await q('select config from partners where slug = $1', [String(slug || '').toLowerCase()]))[0];
    if (!cur) fail(404, 'not_found');
    body = { ...cur.config, name: body?.name, logo: body?.logo, color: body?.color, tagline: body?.tagline, contact: undefined };
  } else if (body?.contact) {
    const email = cleanEmail(body.contact.email);
    if (String(body.contact.email ?? '').trim() && !email) fail(400, 'invalid_email', 'Email liên hệ chưa đúng.');
    body = { ...body, contact: { ...body.contact, email } };
  }
  const r = await PT.save(slug, body, { create });
  if (r.error) fail(400, 'invalid_partner', r.error);
  await tx((t) => audit(t, ctx, create ? 'partner_create' : 'partner_update', r.slug, { name: r.config.name, active: r.config.active }));
  return { slug: r.slug, partners: await PT.list() };
}
export const create = (ctx, body) => write(ctx, body?.slug, body, true);
export const update = (ctx, slug, body) => write(ctx, slug, body, false);

// Gán tài khoản (theo email) làm quản trị của đối tác. Chưa có tài khoản → tạo sẵn, đăng nhập email lần đầu là dùng được.
export async function addMember(ctx, slug, body) {
  needStaff(ctx);
  await PT.ensure();
  const em = cleanEmail(body?.email);
  if (!em) fail(400, 'invalid_email', 'Email chưa đúng.');
  await tx(async (t) => {
    const p = await t.one('select slug from partners where slug = $1 for update', [slug]);
    if (!p) fail(404, 'not_found');
    const a = await managerAccount(t, em, slug);
    await t.q("insert into partner_members (partner_slug, account_id) values ($1, $2) on conflict do nothing", [slug, a.id]);
    await audit(t, ctx, 'partner_member_add', slug, { email: em });
  });
  return { ok: true, partners: await PT.list() };
}
export async function removeMember(ctx, slug, id) {
  needStaff(ctx);
  if (!isUuid(id)) fail(404, 'not_found');
  await tx(async (t) => {
    await t.one('select slug from partners where slug = $1 for update', [slug]);
    await t.q('delete from partner_members where partner_slug = $1 and account_id = $2', [slug, id]);
    await audit(t, ctx, 'partner_member_remove', slug, { account: id });
  });
  return { ok: true, partners: await PT.list() };
}

export async function replaceMember(ctx, slug, fromId, body) {
  needAdmin(ctx);
  await PT.ensure();
  const em = cleanEmail(body?.email);
  if (!em) fail(400, 'invalid_email', 'Email chưa đúng.');
  if (!isUuid(fromId)) fail(404, 'not_found');
  await tx(async (t) => {
    const p = await t.one('select slug from partners where slug = $1 for update', [slug]);
    if (!p) fail(404, 'not_found');
    const current = await t.one('select role from partner_members where partner_slug = $1 and account_id = $2', [slug, fromId]);
    if (!current) fail(409, 'manager_changed', 'Tài khoản quản lý đã thay đổi. Tải lại trang rồi thử lại.');
    const next = await managerAccount(t, em, slug);
    if (next.id === fromId.toLowerCase()) return;
    await t.q('insert into partner_members (partner_slug, account_id, role) values ($1,$2,$3) on conflict do nothing', [slug, next.id, current.role]);
    await t.q('delete from partner_members where partner_slug = $1 and account_id = $2', [slug, fromId]);
    await audit(t, ctx, 'partner_member_replace', slug, { from: fromId, to: next.id });
  });
  return { ok: true };
}
