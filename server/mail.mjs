// Gửi email qua Resend (RESEND_API_KEY + MAIL_FROM, ví dụ "JEGA Living <no-reply@jega.vn>").
// Chưa cấu hình:
//   • chạy trên máy (không phải Vercel production): in nội dung ra console để thử, coi như gửi thành công;
//   • production: báo lỗi 'mail_not_configured' — không bao giờ trả mã đăng nhập về trình duyệt.
export const mailConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.MAIL_FROM;
export const isProduction = () => process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production';
// Preview/production trên Vercel đều chạy HTTPS và có log chung → không bao giờ in mã đăng nhập ra log.
export const isDeployed = () => !!process.env.VERCEL || isProduction();

export const mailSiteUrl = () => 'https://flexfit-standalone.vercel.app';
export const outbox = [];   // bản sao thư gửi ở chế độ thử (kiểm thử đọc mã từ đây)

export async function sendMail({ to, subject, text, html }) {
  if (!mailConfigured()) {
    if (isDeployed()) { const e = new Error('mail_not_configured'); e.code = 'mail_not_configured'; throw e; }
    outbox.push({ to, subject, text, at: Date.now() });
    if (outbox.length > 50) outbox.shift();
    if (!process.env.MAIL_SILENT) console.log(`[mail:dev] → ${to} · ${subject}\n${text}`);
    return { dev: true };
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM.replace(/^.*?(?=<[^<>]+>$)/, 'Flexfit '), to: [to], subject, text, html: html || undefined }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) { const e = new Error('mail_failed: ' + r.status); e.code = 'mail_failed'; throw e; }
  return r.json();
}

// Mặc định trùng tên miền chia sẻ ở public/js/share.js; production đặt SITE_URL trên Vercel.
export const SITE = 'https://living.jega.asia';
// Link gửi khách/đối tác luôn là tên miền JEGA — bỏ qua SITE_URL trỏ về *.vercel.app (khách sợ link lạ, không dám bấm).
export const siteUrl = () => { const u = String(process.env.SITE_URL || '').trim().replace(/\/$/, ''); return /^https?:\/\/[^/]*jega\.(asia|vn)$/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u) ? u : SITE; };
