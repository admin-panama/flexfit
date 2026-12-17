// SpeedSMS OTP fallback. Credentials are read only from SPEEDSMS_ACCESS_TOKEN.
const API = 'https://api.speedsms.vn/index.php';
const BRANDNAME = 'Verify';
const SMS_TYPE_BRANDNAME = 3;
const configured = () => !!String(process.env.SPEEDSMS_ACCESS_TOKEN || '').trim();

function providerError(code, status = 502) {
  const n = String(code ?? 'network').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'unknown';
  const error = Object.assign(new Error('speedsms_failed'), { code: 'speedsms_failed', providerCode: n, statusCode: status });
  return error;
}

function authHeaders() {
  const token = String(process.env.SPEEDSMS_ACCESS_TOKEN || '').trim();
  if (!token) throw Object.assign(new Error('speedsms_not_configured'), { code: 'speedsms_not_configured', statusCode: 503 });
  return {
    Authorization: `Basic ${Buffer.from(`${token}:x`).toString('base64')}`,
    Accept: 'application/json',
  };
}

// Phản hồi lỗi của SpeedSMS cho log: bỏ dãy số dài (SĐT/OTP), giới hạn độ dài.
const safeDetail = (s) => String(s ?? '').replace(/\d{5,}/g, '#').replace(/\s+/g, ' ').slice(0, 200);

async function readResponse(response) {
  const raw = await response.text().catch(() => '');
  let body;
  try { body = JSON.parse(raw); } catch {
    console.error('[speedsms] non-json response status=', response.status, 'body=', safeDetail(raw));
    throw providerError(`http_${response.status}`);
  }
  const code = String(body?.code ?? '').padStart(2, '0');
  if (!response.ok || body?.status !== 'success' || code !== '00') {
    console.error('[speedsms] provider rejected status=', response.status, 'body=', safeDetail(JSON.stringify(body)));
    throw providerError(body?.code || `http_${response.status}`, ['009', '09'].includes(code) ? 503 : 502);
  }
  return body;
}

export function speedSmsConfigured() { return configured(); }

export const smsOutbox = []; // giả lập gửi SMS ở chế độ chạy thử / kiểm thử

// Gửi mã voucher combo qua SpeedSMS (tiếng Việt không dấu theo giới hạn Brandname).
// Khi chưa cấu hình SPEEDSMS_ACCESS_TOKEN hoặc đang chạy thử (không phải production): chỉ ghi vào smsOutbox, không gửi tin thật.
export async function sendComboVoucherSms(phone, code, comboName = '') {
  const cleanName = String(comboName || 'combo noi that')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9 .,\-+]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const content = `JEGA Living: Ma voucher ${code} cho ${cleanName}. Dua ma cho nha cung cap de nhan uu dai.`;
  if (!configured() || process.env.MAIL_SILENT === '1' || process.env.NODE_ENV === 'test') {
    smsOutbox.push({ phone, code, content, at: Date.now(), dev: true });
    if (smsOutbox.length > 50) smsOutbox.shift();
    if (!process.env.MAIL_SILENT) console.log(`[sms:dev] → ${phone} · ${content}`);
    return { accepted: true, dev: true };
  }
  await checkSpeedSmsAccount();
  const headers = { ...authHeaders(), 'Content-Type': 'application/json' };
  const response = await fetch(`${API}/sms/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ to: [phone], content, sms_type: SMS_TYPE_BRANDNAME, sender: BRANDNAME }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await readResponse(response);
  return { accepted: true, tranId: result?.data?.tranId || null };
}

// SpeedSMS exposes balance and API permission through /user/info. Do this before
// every paid send so disabled accounts and empty balances never reach /sms/send.
export async function checkSpeedSmsAccount() {
  const headers = authHeaders();
  let response;
  try {
    response = await fetch(`${API}/user/info`, { headers, signal: AbortSignal.timeout(10000) });
  } catch {
    console.error('[speedsms] account check failed reason=network');
    throw providerError('network');
  }
  let result;
  try { result = await readResponse(response); }
  catch (error) {
    console.error('[speedsms] account check failed code=', error.providerCode || 'invalid_response');
    throw error;
  }
  const balance = Number(result?.data?.balance);
  if (!Number.isFinite(balance) || balance <= 0) {
    console.warn('[speedsms] account check failed reason=insufficient_balance');
    throw Object.assign(new Error('speedsms_insufficient_balance'), { code: 'speedsms_insufficient_balance', statusCode: 503 });
  }
  console.info('[speedsms] account check passed');
  return { balance, currency: String(result?.data?.currency || '') };
}

export async function sendSpeedSmsOtp(phone, code) {
  await checkSpeedSmsAccount();
  const headers = { ...authHeaders(), 'Content-Type': 'application/json' };
  let response;
  try {
    response = await fetch(`${API}/sms/send`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: [phone],
        content: `Ma xac thuc JEGA Living: ${code}. Ma co hieu luc 10 phut. Khong chia se ma nay.`,
        sms_type: SMS_TYPE_BRANDNAME,
        sender: BRANDNAME,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    console.error('[speedsms] send failed reason=network');
    throw providerError('network');
  }
  try {
    const result = await readResponse(response);
    if (Array.isArray(result?.data?.invalidPhone) && result.data.invalidPhone.length) {
      console.warn('[speedsms] send rejected code=invalid_phone');
      throw Object.assign(new Error('speedsms_invalid_phone'), { code: 'speedsms_invalid_phone', statusCode: 400 });
    }
    console.info('[speedsms] send accepted');
    return { accepted: true, tranId: result?.data?.tranId || null };
  } catch (error) {
    if (error.code === 'speedsms_invalid_phone') throw error;
    console.error('[speedsms] send failed code=', error.providerCode || 'invalid_response');
    throw error;
  }
}
