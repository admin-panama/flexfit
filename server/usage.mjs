// Ghi số token thật của MỖI lần gọi AI + quy ra tiền theo đơn giá chính thức → bảng ai_usage (Neon) và một dòng log [ai-usage].
// Mục đích: tính chi phí AI / khách bằng số đo thật thay vì ước lượng. Không lưu nội dung prompt, chỉ số lượng.
// Khách nhận diện bằng mã băm IP (không lưu IP gốc). Lỗi ghi không bao giờ làm hỏng lượt gọi AI của khách.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { q, configured as dbConfigured } from './db.mjs';

// USD / 1 triệu token. Nguồn: developers.openai.com/api/docs/pricing, aistudio.google.com/docs/pricing (tra 16/11/2026).
// in: vào chưa cache · cached: vào có cache · out: ra (gồm suy luận) · img_in/img_out: token ảnh (model ảnh).
// Gemini Flash tăng gấp đôi từ 01/01/2027 → khóa 'from' chọn bảng theo ngày gọi.
export const PRICES = {
  'gpt-6-sol': { in: 2, cached: 0.2, out: 10 },
  'gpt-6-luna': { in: 0.1, cached: 0.01, out: 0.5 },
  'gpt-image-2': { in: 5, img_in: 8, cached: 2, out: 30 },
  // Nano Banana 3 cùng đơn giá 2.1 (Google công bố 12/2026). Giữ dòng 2.1 để tính đúng các lượt cũ.
  'gemini-nano-banana-3': { in: 1.5, out: 7.5, img_out: 30 },
  'gemini-nano-banana-2.1': { in: 1.5, out: 7.5, img_out: 30 },
  // Embedding (ghép mẫu catalog): chữ 0,20 · ảnh 0,45 $/1M token. Google chưa công bố số token/ảnh → ước 258 (bằng 1 trang PDF).
  'gemini-embedding-2': { in: 0.2, img_in: 0.45, out: 0 },
  'gemini-3.6-flash': [{ until: '2027-01-01', in: 0.75, cached: 0.075, out: 3.75 }, { in: 1.5, cached: 0.15, out: 7.5 }],
  'gemini-3.8-flash': [{ until: '2027-01-01', in: 0.75, cached: 0.075, out: 3.75 }, { in: 1.5, cached: 0.15, out: 7.5 }],
  // Meta Muse (thử nội thất): tính theo ẢNH, không theo token — 250đ / ảnh (JEGA báo 26/11/2026). Quy USD theo USD_VND.
  'muse-image-1.0': { vnd_per_image: 250 },
};

function priceOf(model, at = new Date()) {
  const key = Object.keys(PRICES).find((k) => model === k || String(model || '').startsWith(k + '-'));
  const p = key && PRICES[key];
  if (!Array.isArray(p)) return p || null;
  return p.find((x) => !x.until || at < new Date(x.until)) || p[p.length - 1];
}

// Chuẩn hóa usage của từng nhà cung cấp về: in (chữ chưa cache), cached, img_in, out (chữ + suy luận), img_out, reasoning.
export function normalize(provider, u) {
  const n = (v) => Math.max(0, Number(v) || 0);
  const t = { in: 0, cached: 0, img_in: 0, out: 0, img_out: 0, reasoning: 0 };
  if (!u) return t;
  if (provider === 'gemini-embed') { t.in = n(u.text); t.img_in = n(u.images) * 258; return t; }
  if (provider === 'meta') { t.images = n(u.images); return t; } // Muse: chỉ đếm số ảnh (không có cột token tương ứng)
  if (provider === 'gemini') {
    const imgOut = (u.candidatesTokensDetails || []).filter((d) => d.modality === 'IMAGE').reduce((s, d) => s + n(d.tokenCount), 0);
    t.cached = n(u.cachedContentTokenCount);
    t.in = n(u.promptTokenCount) - t.cached;
    t.img_out = imgOut;
    t.reasoning = n(u.thoughtsTokenCount);
    t.out = n(u.candidatesTokenCount) - imgOut + t.reasoning;
  } else if (provider === 'openai-image') {
    // Images API: input_tokens_details { text_tokens, image_tokens, cached_tokens? }.
    const d = u.input_tokens_details || {};
    t.cached = n(d.cached_tokens);
    t.img_in = n(d.image_tokens);
    t.in = Math.max(0, n(d.text_tokens ?? n(u.input_tokens) - t.img_in) - t.cached);
    t.img_out = n(u.output_tokens);
  } else if (provider === 'anthropic') {
    t.cached = n(u.cache_read_input_tokens);
    t.in = n(u.input_tokens) + n(u.cache_creation_input_tokens);
    t.out = n(u.output_tokens);
  } else {
    // OpenAI Responses (input_tokens…) hoặc Chat Completions (prompt_tokens…).
    const inTok = n(u.input_tokens ?? u.prompt_tokens);
    t.cached = n((u.input_tokens_details || u.prompt_tokens_details || {}).cached_tokens);
    t.in = inTok - t.cached;
    t.out = n(u.output_tokens ?? u.completion_tokens);
    t.reasoning = n((u.output_tokens_details || u.completion_tokens_details || {}).reasoning_tokens);
  }
  return t;
}

export function costUsd(model, t, at = new Date()) {
  const p = priceOf(model, at);
  if (!p) return null;
  if (p.vnd_per_image) return ((t.images || 0) * p.vnd_per_image) / (Number(process.env.USD_VND) || 26300);
  const imgIn = p.img_in ?? p.in, cached = p.cached ?? p.in, imgOut = p.img_out ?? p.out;
  return (t.in * p.in + t.cached * cached + t.img_in * imgIn + t.out * p.out + t.img_out * imgOut) / 1e6;
}

let ready = null;
export const ensure = () => (ready ||= q(`create table if not exists ai_usage (
    id bigserial primary key, at timestamptz not null default now(), route text not null, step text,
    provider text not null, model text, ok boolean not null default true, visitor text,
    tok_in int not null default 0, tok_cached int not null default 0, tok_img_in int not null default 0,
    tok_out int not null default 0, tok_img_out int not null default 0, tok_reasoning int not null default 0,
    cost_usd numeric(12,6))`)
  .then(() => q('create index if not exists ai_usage_at_idx on ai_usage(at desc)'))
  .then(() => q('create index if not exists ai_usage_visitor_idx on ai_usage(visitor, at desc)'))
  .then(() => q('alter table ai_usage add column if not exists partner text'))
  .then(() => q('create index if not exists ai_usage_partner_idx on ai_usage(partner, at desc) where partner is not null'))
  .then(() => q('alter table ai_usage add column if not exists account_id uuid'))
  .then(() => q('create index if not exists ai_usage_account_idx on ai_usage(account_id, at desc) where account_id is not null'))
  .catch((e) => { ready = null; throw e; }));

// Lượt gọi AI từ trang đối tác (?p=<slug>) ghi kèm slug để tính chi phí theo đối tác (C3). Mỗi hàm AI bọc handler bằng withPartner.
const scope = new AsyncLocalStorage();
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
// headers: để biết lượt AI của tài khoản nào (cổng đối tác đếm lượt AI theo từng khách) — chỉ đọc cookie phiên, không lưu.
export const withPartner = (query, fn, headers = null) => { const p = Array.isArray(query?.p) ? query.p[0] : query?.p; return scope.run({ partner: SLUG.test(p || '') ? p : null, cookie: headers?.cookie || '' }, fn); };
export const currentPartner = () => scope.getStore()?.partner || null;

// Tài khoản đang gọi AI (cookie phiên jega_s → bảng sessions), hoặc null. Không bao giờ ném lỗi.
async function accountOfScope() {
  const m = /(?:^|;\s*)jega_s=([^;]{1,300})/.exec(scope.getStore()?.cookie || '');
  if (!m) return null;
  let tok = m[1]; try { tok = decodeURIComponent(tok); } catch {}
  const sid = crypto.createHash('sha256').update(tok).digest('hex');
  try { return (await q('select account_id from sessions where id = $1 and not admin_login and revoked_at is null and expires_at > now()', [sid]))[0]?.account_id || null; } catch { return null; }
}

export const visitorOf = (ip) => (ip ? crypto.createHash('sha256').update('ai-usage:' + ip).digest('hex').slice(0, 16) : null);

// route: copilot | space | boq | detect | render · step: phần việc trong route (vd render: top / layout / rooms).
// usage: object usage gốc của nhà cung cấp; provider: openai | openai-image | gemini | anthropic.
export async function record({ route, step = null, provider, model, usage, ok = true, ip = null }) {
  try {
    if (!usage) return null;
    const t = normalize(provider, usage);
    const cost = costUsd(model, t);
    const row = { route, step, provider, model, ok, visitor: visitorOf(ip), partner: currentPartner(), ...t, cost_usd: cost };
    console.log('[ai-usage]', JSON.stringify(row));
    if (!dbConfigured() || process.env.AI_USAGE_DB === 'off') return row;
    await ensure();
    const account = await accountOfScope();
    await q(`insert into ai_usage (route, step, provider, model, ok, visitor, tok_in, tok_cached, tok_img_in, tok_out, tok_img_out, tok_reasoning, cost_usd, partner, account_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [route, step, provider, model || null, ok, row.visitor, t.in, t.cached, t.img_in, t.out, t.img_out, t.reasoning, cost, row.partner, account]);
    return row;
  } catch (e) { console.error('[ai-usage] không ghi được', e?.message || e); return null; }
}
