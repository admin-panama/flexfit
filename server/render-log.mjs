// Lưu mỗi lần tạo ảnh 3D để team xem lại chất lượng (JL-15): mặt bằng đầu vào + ảnh kết quả + thông tin dựng + 👍/👎 của khách.
// Ảnh nén JPEG (≤ 1400px) để nhẹ CSDL. Lỗi lưu không bao giờ làm hỏng việc tạo ảnh của khách.
import crypto from 'node:crypto';
import sharp from 'sharp';
import { configured, one, q } from './db.mjs';
import { sessionFrom } from './v1/auth.mjs';

let ready = null;
export const ensure = () => (ready ||= (async () => {
  await q(`create table if not exists render_logs (
    id uuid primary key default gen_random_uuid(),
    account_id uuid references accounts(id) on delete set null,
    ip_hash text,
    plan text,                         -- data URL JPEG mặt bằng khách dùng
    images jsonb not null default '[]', -- [{ kind: 'top'|'rooms', src: data URL JPEG }]
    input jsonb not null default '{}',  -- phong cách, ghi chú, bố trí, loại nhà, diện tích, khu vực, model…
    feedback smallint,                 -- 1 👍 · -1 👎
    feedback_reason text,
    feedback_at timestamptz,
    created_at timestamptz not null default now())`);
  await q('create index if not exists render_logs_at_idx on render_logs(created_at desc)');
})().catch((e) => { ready = null; throw e; }));

const jpeg = async (buf, max) => 'data:image/jpeg;base64,' + (await sharp(buf).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer()).toString('base64');
const fromDataUrl = (s) => { const m = /^data:image\/[\w+.-]+;base64,(.+)$/.exec(String(s || '')); return m ? Buffer.from(m[1], 'base64') : null; };
const KEEP = ['style', 'note', 'room', 'layout', 'homeType', 'area', 'location', 'bedrooms', 'bathrooms', 'purpose', 'budget'];

// Trả về id bản lưu (để gắn 👍/👎 sau) hoặc null.
export async function saveRender({ headers = {}, ip = '', body = {}, out = {} }) {
  try {
    if (!configured() || out.status !== 200 || !Array.isArray(out.body?.images) || !out.body.images.length) return null;
    await ensure();
    const s = await sessionFrom(headers).catch(() => null);
    const planBuf = body.plan?.data && /^image\//.test(body.plan.mime || '') ? Buffer.from(body.plan.data, 'base64') : null;
    const plan = planBuf ? await jpeg(planBuf, 1400).catch(() => null) : null;
    const images = [];
    for (const x of out.body.images.slice(0, 3)) { const b = fromDataUrl(x.image); if (b) images.push({ kind: String(x.kind || 'top').slice(0, 10), src: await jpeg(b, 1400) }); }
    const input = Object.fromEntries(KEEP.map((k) => [k, typeof body[k] === 'string' ? body[k].slice(0, 300) : body[k] ?? null]).filter(([, v]) => v != null && v !== ''));
    input.model = out.body.model || null; input.rooms = out.body.rooms || []; input.planName = body.plan?.name ? String(body.plan.name).slice(0, 120) : null;
    const r = await one('insert into render_logs (account_id, ip_hash, plan, images, input) values ($1,$2,$3,$4::jsonb,$5::jsonb) returning id',
      [s?.account?.id || null, ip ? crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 16) : null, plan, JSON.stringify(images), JSON.stringify(input)]);
    return r?.id || null;
  } catch (e) { console.error('[render-log]', e.message); return null; }
}
