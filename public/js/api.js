// Cầu nối tới API v1 (cookie phiên httpOnly, cùng nguồn). Không có mạng/chưa có CSDL thì trả status 0/503 — app vẫn chạy ở chế độ trên máy.
const portalSession = typeof document !== 'undefined' && !!document.getElementById('portal-config');
export const net = { me: null, checked: false, available: false, slaHours: 4 };
const subs = new Set();
export const onNet = (fn) => (subs.add(fn), () => subs.delete(fn));
const emit = () => subs.forEach((fn) => { try { fn(net); } catch (e) { console.error(e); } });

export async function api(path, { method = 'GET', body, signal } = {}) {
  try {
    const r = await fetch('/api/v1/' + path, {
      method, credentials: 'same-origin', signal,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: { error: 'offline' } }; }
}
export const msgOf = (r, fallback = 'Có lỗi, bạn thử lại nhé.') => r?.data?.message || (r?.status === 0 ? 'Mất kết nối, bạn thử lại nhé.' : fallback);

export async function refreshMe() {
  const r = await api(portalSession ? 'auth/admin/me' : 'me');
  net.checked = true;
  net.available = r.ok;
  net.me = r.ok ? r.data.account : null;
  if (r.ok && r.data.sla?.hours) net.slaHours = r.data.sla.hours;
  net.google = !!(r.ok && r.data.google);
  emit();
  return net.me;
}
// Đã đăng nhập thật (SĐT Zalo hoặc email đã xác thực) — phiên khách không tính.
export const loggedIn = () => !!net.me && !net.me.guest;
export const isAdmin = () => !!net.me?.roles?.includes('admin');
// Đội JEGA: admin + ops (Vận hành) — đều vào được Quản trị JEGA, quyền khác nhau.
export const isStaff = () => isAdmin() || !!net.me?.roles?.includes('ops');

// Khách chưa đăng nhập vẫn gửi được yêu cầu: tạo phiên khách (không cần email).
export async function ensureSession() {
  if (!net.checked) await refreshMe();
  if (net.me) return net.me;
  if (!net.available) return null;
  const r = await api('auth/guest', { method: 'POST', body: {} });
  if (r.ok) { net.me = r.data.account; emit(); }
  return net.me;
}

function notifyAuthTabs(who) {
  try { localStorage.setItem(portalSession ? 'ff.admin.event' : 'jega.auth.event', `${Date.now()}:${who || 'out'}`); } catch {}
}
// Khách đăng nhập bằng mã Zalo. Tài khoản khách vẫn có thể dùng email cho các luồng liên kết hiện có.
export async function loginStart(id, resend = false, channel = 'zalo') { return api('auth/start', { method: 'POST', body: { ...id, resend, ...(id.phone ? { channel } : {}) } }); }
export async function loginVerify(id, code, options = {}) {
  const r = await api('auth/verify', { method: 'POST', body: { ...id, code, ...options } });
  if (r.ok) { net.me = r.data.account; notifyAuthTabs(r.data.account?.id); emit(); }
  return r;
}
// Tài khoản quản trị vào cổng đối tác bằng username và mật khẩu.
export async function adminLogin(username, password) {
  const r = await api('auth/admin/login?p=flexfit', { method: 'POST', body: { username, password } });
  if (r.ok) { net.me = r.data.account; notifyAuthTabs(r.data.account?.id); emit(); }
  return r;
}
export async function logout() {
  await api(portalSession ? 'auth/admin/logout' : 'auth/logout', { method: 'POST', body: {} });
  net.me = null; notifyAuthTabs('out'); emit();
}
export async function updateMe(patch) {
  if (!net.me) return null;
  const r = await api('me', { method: 'PATCH', body: { ...patch, expectedAccountId: net.me.id } });
  if (r.ok) { net.me = r.data.account; emit(); }
  else if (r.status === 409 && r.data?.error === 'session_changed') void refreshMe();
  return r;
}
