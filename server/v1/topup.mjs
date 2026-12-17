// Nạp credit JEGA Pro qua PayOS: đối tác chọn gói → mã QR chuyển khoản (hiệu lực 4 giờ) → PayOS báo đã nhận tiền → cộng credit.
// Hai đường xác nhận, cùng chống cộng trùng bằng idem_key 'payos:<orderCode>' trên sổ credit:
//  • webhook PayOS (POST /api/v1/payos/webhook, có chữ ký HMAC)
//  • trang Credit hỏi lại trạng thái mỗi vài giây khi đang mở QR (server tra thẳng PayOS) — phòng khi webhook lỡ.
import crypto from 'node:crypto';
import { q, one, tx } from '../db.mjs';
import { fail, str, int, json, audit } from './util.mjs';
import { ledger } from './core.mjs';
import { siteUrl } from '../mail.mjs';
import { payosReady, createLink, getLink, cancelLink, verifyWebhook } from '../payos.mjs';
import { PACKS, packOf, QR_HOURS } from '../../public/js/credit-packs.js';
import { PLAN_PACK, planSettings, applyPlan } from './supplier.mjs';

// Bảng đơn nạp (docs/db/schema.sql) — tạo một lần mỗi tiến trình cho CSDL chưa chạy migrate.
let ready = null;
export const ensureTopup = () => (ready ||= (async () => {
  await q(`create table if not exists credit_orders (
    order_code bigint primary key, pro_id text not null references pros(id), account_id uuid references accounts(id),
    pack text not null, credits int not null, amount_vnd bigint not null, status text not null default 'pending',
    payment_link_id text, checkout_url text, qr_code text, bin text, account_number text, account_name text, description text,
    expires_at timestamptz not null, paid_at timestamptz, paid_vnd bigint, ledger_id bigint references credit_ledger(id), via text,
    raw jsonb, created_at timestamptz not null default now())`);
  await q('create index if not exists credit_orders_pro_idx on credit_orders(pro_id, created_at desc)');
})().catch((e) => { ready = null; throw e; }));

// Mã ứng viên PayOS: số nguyên an toàn. Khóa chính giữ chỗ mã trước khi gọi PayOS.
const newCode = () => Number(`${Math.floor(Date.now() / 1000)}${crypto.randomInt(0, 1000).toString().padStart(3, '0')}`);
const STATUS = { PAID: 'paid', CANCELLED: 'cancelled', EXPIRED: 'expired' };

export function orderView(o) {
  if (!o) return null;
  const live = o.status === 'pending' && new Date(o.expires_at) > new Date();
  return {
    code: String(o.order_code), pack: o.pack, name: packOf(o.pack)?.name || (o.pack === PLAN_PACK ? 'Gói NCC 1 tháng' : o.pack), credits: o.credits, amount: Number(o.amount_vnd),
    status: o.status === 'pending' && !live ? 'expired' : o.status, createdAt: o.created_at, expiresAt: o.expires_at, paidAt: o.paid_at,
    ...(live && o.checkout_url ? { qr: o.qr_code, checkoutUrl: o.checkout_url, bank: { bin: o.bin, accountNumber: o.account_number, accountName: o.account_name }, description: o.description } : {}),
  };
}

export async function ordersOf(t, proId, limit = 10) {
  return (await t.q('select * from credit_orders where pro_id = $1 order by created_at desc limit $2', [proId, limit])).map(orderView);
}
export const topupInfo = () => ({ packs: PACKS, payReady: payosReady(), qrHours: QR_HOURS });

// Tạo đơn nạp (hoặc trả lại đơn cùng gói còn hạn > 20 phút để khách không bị 2 mã QR cho cùng một khoản).
export async function createOrder(ctx, pro, body) {
  const pack = packOf(str(body?.pack, 20));
  if (!pack) fail(400, 'invalid_pack', 'Chọn một gói nạp.');
  return makeOrder(ctx, pro, pack);
}
// Gói NCC tháng (giá admin đặt ở trang Nhà cung cấp): trả xong → đặt lại credit gói + cộng 1 tháng (supplier.applyPlan).
export async function createPlanOrder(ctx, pro) {
  const s = await planSettings();
  if (!s.today.price) fail(409, 'plan_unpriced', 'Flexfit chưa mở bán gói NCC — liên hệ Flexfit để kích hoạt.');
  return makeOrder(ctx, pro, { id: PLAN_PACK, name: 'NCC thang', credits: s.credits, price: s.today.price });
}
// Đơn đã giữ chỗ nhưng chưa có link (lần gọi PayOS trước lỗi): hỏi PayOS để gỡ kẹt thay vì chặn khách tới gần hết hạn QR.
// PayOS trả lời rõ (không có đơn / đã hủy / hết hạn) → đóng đơn cũ, cho tạo mã mới. Có đơn đang chờ → hủy bên PayOS rồi tạo mới.
// Đã trả tiền → cộng credit. Mạng lỗi, không biết chắc → giữ nguyên (không tạo 2 link).
async function resolveUnconfirmed(order) {
  const code = order.order_code;
  const close = () => one("update credit_orders set status = 'cancelled' where order_code = $1 and status = 'pending' and checkout_url is null returning *", [code]);
  let info;
  try { info = await getLink(code); }
  catch (e) { if (e.payos) { await close(); return 'closed'; } return 'unknown'; }
  if (info?.status === 'PENDING' || info?.status === 'PROCESSING') {
    try { info = await cancelLink(code, 'Tao lai ma QR'); } catch { return 'unknown'; }
  }
  const after = await applyStatus(order, info, 'recover');
  if (after.status === 'paid') return 'paid';
  if (after.status === 'pending') { if (['CANCELLED', 'EXPIRED'].includes(info?.status)) { await close(); return 'closed'; } return 'unknown'; }
  return 'closed';
}

async function makeOrder(ctx, pro, pack, retried = false) {
  if (!payosReady()) fail(503, 'payos_off', 'Nạp qua QR đang tạm tắt — liên hệ Flexfit để nạp bằng chuyển khoản.');
  await ensureTopup();
  const { order, reused } = await tx(async (t) => {
    await t.q("select pg_advisory_xact_lock(hashtext('payos-order'), hashtext($1))", [`${pro.id}:${pack.id}`]);
    const existing = await t.one(`select * from credit_orders where pro_id = $1 and pack = $2 and status = 'pending' and expires_at > now() + interval '20 minutes'
      order by created_at desc limit 1`, [pro.id, pack.id]);
    if (existing) return { order: existing, reused: true };
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = newCode();
      const expiresAt = new Date(Date.now() + QR_HOURS * 3600e3);
      const description = `JEGA${String(code).slice(-5)}`;
      const reserved = await t.one(
        `insert into credit_orders (order_code, pro_id, account_id, pack, credits, amount_vnd, description, expires_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (order_code) do nothing returning *`,
        [code, pro.id, ctx.account?.id || null, pack.id, pack.credits, pack.price, description, expiresAt],
      );
      if (reserved) return { order: reserved, reused: false };
    }
    fail(503, 'payos_order_conflict', 'Chưa tạo được mã đơn. Bạn thử lại sau ít phút nhé.');
  });
  if (reused) {
    if (order.checkout_url) return { order: orderView(order) };
    const state = retried ? 'unknown' : await resolveUnconfirmed(order);
    if (state === 'closed') return makeOrder(ctx, pro, pack, true);
    if (state === 'paid') return { order: orderView(await one('select * from credit_orders where order_code = $1', [order.order_code])) };
    fail(409, 'payos_create_unconfirmed', 'Flexfit đang xác nhận đơn đã tạo. Bạn kiểm tra mục Credit trước khi tạo mã mới.');
  }
  const code = Number(order.order_code);
  const expires = new Date(order.expires_at);
  const back = `${siteUrl()}/#/pro/credits`;
  let link;
  try {
    link = await createLink({
      orderCode: code, amount: pack.price, description: order.description,
      returnUrl: back, cancelUrl: back, expiredAt: Math.floor(expires / 1000),
      items: [{ name: `Goi ${pack.name} - ${pack.credits} credit`, quantity: 1, price: pack.price }], buyerEmail: ctx.account?.email,
    });
  } catch (e) {
    console.error('payos create:', e.message);
    // PayOS trả lời từ chối rõ ràng → chắc chắn chưa có link: đóng đơn giữ chỗ để lần sau tạo mã mới ngay.
    if (e.payos) {
      await one("update credit_orders set status = 'cancelled' where order_code = $1 and status = 'pending' and checkout_url is null returning order_code", [code]);
      fail(502, 'payos_error', 'Chưa tạo được mã QR, bạn thử lại sau ít phút nhé.');
    }
    fail(502, 'payos_error', 'Chưa xác nhận được mã QR. Bạn kiểm tra mục Credit trước khi tạo mã mới.');
  }
  const o = await one(`update credit_orders set payment_link_id = $2, checkout_url = $3, qr_code = $4, bin = $5,
     account_number = $6, account_name = $7, description = coalesce($8, description) where order_code = $1 returning *`,
    [code, link.paymentLinkId, link.checkoutUrl, link.qrCode, link.bin, link.accountNumber, link.accountName, link.description]);
  return { order: orderView(o) };
}

// Cộng credit cho đơn đã thanh toán — một lần duy nhất (khóa dòng đơn + idem_key trên sổ).
async function markPaid(code, via, paidVnd, raw) {
  return tx(async (t) => {
    const o = await t.one('select * from credit_orders where order_code = $1 for update', [code]);
    if (!o || o.status === 'paid') return o;
    if (!Number.isSafeInteger(paidVnd) || paidVnd < Number(o.amount_vnd)) {
      console.warn('[payos] payment amount needs reconciliation', { code, via });
      return o;
    }
    const l = o.pack === PLAN_PACK
      ? (await applyPlan(t, o.pro_id, o.credits, { ref: `PayOS #${o.order_code}`, idem: 'payos:' + o.order_code })) || { id: null }
      : await ledger(t, o.pro_id, o.credits, 'payos_topup', { ref: `PayOS #${o.order_code}`, idem: 'payos:' + o.order_code });
    const row = await t.one(`update credit_orders set status = 'paid', paid_at = now(), paid_vnd = $2, ledger_id = $3, via = $4, raw = $5::jsonb
      where order_code = $1 returning *`, [code, paidVnd, l.id, via, json(raw)]);
    await audit(t, { account: null, ip: null }, 'credit_topup', o.pro_id, { order: String(code), credits: o.credits, vnd: paidVnd, via });
    return row;
  });
}

async function applyStatus(order, info, via) {
  const code = order.order_code;
  if (!info || (info.orderCode != null && String(info.orderCode) !== String(code))) return order;
  if (info.id && order.payment_link_id && info.id !== order.payment_link_id) return order;
  if (info.status === 'PAID') {
    if (info.amountRemaining != null && Number(info.amountRemaining) !== 0) {
      console.warn('[payos] payment still has an outstanding amount', { code, via });
      return order;
    }
    return markPaid(code, via, Number(info.amountPaid), { status: info.status, amountPaid: info.amountPaid });
  }
  const status = STATUS[info.status];
  if (order.status !== 'pending' || !['cancelled', 'expired'].includes(status)) return order;
  return await one("update credit_orders set status = $2 where order_code = $1 and status = 'pending' returning *", [code, status])
    || await one('select * from credit_orders where order_code = $1', [code]);
}

// Hỏi PayOS trạng thái đơn và cập nhật (trang Credit đang mở QR, hoặc admin bấm "Kiểm tra lại").
export async function settle(code, via = 'poll') {
  await ensureTopup();
  const o = await one('select * from credit_orders where order_code = $1', [code]);
  if (!o || o.status === 'paid' || !payosReady()) return o;
  let info;
  try { info = await getLink(code); } catch (e) { console.error('payos get:', e.message); return o; }
  return applyStatus(o, info, via);
}

// Đối tác xem một đơn của mình (đang chờ thì hỏi lại PayOS).
export async function getOrder(pro, code) {
  await ensureTopup();
  const c = int(code);
  let o = c && await one('select * from credit_orders where order_code = $1 and pro_id = $2', [c, pro.id]);
  if (!o) fail(404, 'not_found');
  if (o.status === 'pending') o = await settle(c, 'poll');
  return { order: orderView(o) };
}

export async function cancelOrder(pro, code) {
  await ensureTopup();
  const c = int(code);
  const o = c && await one('select * from credit_orders where order_code = $1 and pro_id = $2', [c, pro.id]);
  if (!o) fail(404, 'not_found');
  if (o.status !== 'pending') return { order: orderView(o) };
  // Tiền đã vào nhưng chưa kịp báo → cộng credit thay vì hủy.
  const now = await settle(c, 'poll');
  if (now.status !== 'pending') return { order: orderView(now) };
  let info;
  try { info = await cancelLink(c, 'Doi tac huy'); }
  catch (e) { console.error('payos cancel:', e.message); }
  let updated = await applyStatus(now, info, 'cancel');
  if (updated.status === 'pending') updated = await settle(c, 'cancel');
  if (updated.status === 'pending') fail(502, 'payos_cancel_unconfirmed', 'Chưa xác nhận được việc hủy mã QR. Bạn kiểm tra lại trạng thái trước khi tạo mã mới.');
  return { order: orderView(updated) };
}

// Webhook PayOS. Luôn trả 200 cho đơn không có trong CSDL (PayOS gửi đơn mẫu khi xác nhận địa chỉ webhook).
export async function webhook(body) {
  const d = verifyWebhook(body);
  if (!d) return { status: 400, body: { error: 'bad_signature' } };
  await ensureTopup();
  const code = int(d.orderCode);
  const o = code && await one('select * from credit_orders where order_code = $1', [code]);
  if (!o) return { body: { success: true } };
  // Giao dịch thành công, đủ số tiền (có chữ ký PayOS) → cộng ngay; còn lại hỏi lại PayOS cho chắc.
  if (d.code === '00' && (!o.payment_link_id || d.paymentLinkId === o.payment_link_id) && Number(d.amount) >= Number(o.amount_vnd)) {
    await markPaid(code, 'webhook', Number(d.amount), { reference: d.reference, at: d.transactionDateTime });
  } else await settle(code, 'webhook');
  return { body: { success: true } };
}

// ---------- Quản trị ----------
const like = (v) => '%' + String(v).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
export async function adminList(qy = {}) {
  await ensureTopup();
  const s = str(qy.q, 80), limit = Math.min(100, Math.max(1, int(qy.limit) || 50)), offset = Math.max(0, int(qy.offset) || 0);
  const pros = await q(`select p.id, p.name,
      coalesce((select balance_after from credit_ledger l where l.pro_id = p.id order by l.id desc limit 1), 0) as balance,
      (select max(at) from credit_ledger l where l.pro_id = p.id) as last_at,
      (select coalesce(sum(coalesce(paid_vnd, amount_vnd)), 0)::bigint from credit_orders o where o.pro_id = p.id and o.status = 'paid') as paid_vnd,
      exists (select 1 from pro_members m where m.pro_id = p.id) as claimed
    from pros p
    where case when $1::text is null then exists (select 1 from pro_members m where m.pro_id = p.id) or exists (select 1 from credit_ledger l where l.pro_id = p.id)
               else p.name ilike $1 or p.id ilike $1 end
    order by last_at desc nulls last, p.name limit $2 offset $3`, [s ? like(s) : null, limit, offset]);
  const orders = await q(`select o.*, p.name as pro_name from credit_orders o join pros p on p.id = o.pro_id
    where $1::text is null or p.name ilike $1 or o.pro_id ilike $1 or o.order_code::text like $1 order by o.created_at desc limit 50`, [s ? like(s) : null]);
  const stats = await one(`select
      (select coalesce(sum(coalesce(paid_vnd, amount_vnd)), 0)::bigint from credit_orders where status = 'paid' and paid_at > now() - interval '30 days') as paid_30d,
      (select count(*)::int from credit_orders where status = 'paid' and paid_at > now() - interval '30 days') as paid_30d_n,
      (select count(*)::int from credit_orders where status = 'pending' and expires_at > now()) as pending,
      (select coalesce(sum(delta), 0)::int from credit_ledger where reason in ('admin_grant', 'admin_transfer') and at > now() - interval '30 days') as manual_30d,
      (select coalesce(sum(b), 0)::bigint from (select distinct on (pro_id) balance_after as b from credit_ledger order by pro_id, id desc) x) as outstanding`);
  return {
    pros: pros.map((p) => ({ ...p, paid_vnd: Number(p.paid_vnd) })),
    orders: orders.map((o) => ({ ...orderView(o), proId: o.pro_id, proName: o.pro_name, via: o.via, paidVnd: o.paid_vnd == null ? null : Number(o.paid_vnd) })),
    stats: { ...stats, paid_30d: Number(stats.paid_30d), outstanding: Number(stats.outstanding) },
    packs: PACKS, payReady: payosReady(),
  };
}
