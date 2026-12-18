// Cổng đăng nhập: các việc tốn phí AI hoặc cần liên hệ (tư vấn mặt bằng, ảnh 3D, báo giá, thử đồ, bóc tách, kết nối Pro)
// yêu cầu đăng nhập (mã 6 số gửi qua Zalo theo số điện thoại) trước. Đăng nhập xong thì tự làm tiếp đúng việc khách vừa bấm.
// Chỉ import store/api để tránh vòng import với actions.js và flows/*.
import * as S from './store.js';
import { partner } from './partner.js';
export const contactLogin = partner?.slug === 'flexfit';
import { net, loggedIn, refreshMe, loginStart, msgOf } from './api.js';

export const GATE_TEXT = {
  space: 'Lưu tư vấn mặt bằng vào hồ sơ nhà bạn',
  render: 'Lưu ảnh 3D vào hồ sơ nhà bạn',
  quote: 'Nhận báo giá ngay trong hồ sơ nhà bạn',
  tryon: 'Lưu đồ bạn thử vào hồ sơ nhà bạn',
  collection: 'Lưu ảnh thử combo vào hồ sơ nhà bạn',
  boq: 'Lưu bảng bóc tách vào hồ sơ nhà bạn',
  estimate3d: 'Lưu bảng tính giá sơ bộ từ 3D vào hồ sơ nhà bạn',
  connect: 'Để Flexfit liên hệ với bạn',
  unlock: 'Đăng nhập để mở tất cả tính năng',
};

// Loại việc bị chặn → công cụ (để đo phễu theo công cụ).
export const GATE_FLOW = { space: 'space', render: 'render', tryon: 'tryon', collection: 'combo', boq: 'boq', estimate3d: 'estimate3d', quote: 'boq', connect: 'experts', unlock: 'account' };
let opener = null;
export const setOpener = (fn) => { opener = fn; };

// Câu chat/trợ lý nói khi bị chặn (hộp đăng nhập đã hiện).
export const GATE_MSG = 'Bạn điền thông tin đăng nhập để tiếp tục nhé.';

// Đã chặn → trả { gated, msg } (đang mở hộp đăng nhập); không cần chặn → null.
// Không có máy chủ tài khoản thì không chặn — app vẫn chạy trên máy.
export function needLogin(kind, replay, login = null) {
  if (!net.available || loggedIn()) return null;
  S.ui.gate = { kind, replay };
  S.ui.login = login;
  savePending(login);
  S.track('gate', GATE_FLOW[kind] || kind);
  opener?.();
  // Bước mật khẩu: KHÔNG có tin Zalo nào được gửi (khách đã có mật khẩu = mã Zalo lần đầu) → đừng bảo khách chờ Zalo.
  const msg = login?.step === 'code' && login?.deliveryChannel === 'sms'
    ? login.smsSent ? 'Đang gửi lại mã qua SMS — nhập mã vào hộp vừa hiện, xong mình gửi ngay.'
      : login.smsFallbackAvailable ? 'Chưa gửi được mã. Bấm "Gửi lại mã qua SMS" trong hộp đăng nhập.'
        : 'Zalo không nhận được tin và SMS dự phòng hiện chưa sẵn sàng. Bạn thử lại sau nhé.'
    : login?.step === 'code' ? (net.google ? 'Hãy check Zalo để lấy mã xác thực — chưa nhận được thì bấm “Đăng nhập bằng Google” trong hộp đăng nhập.' : 'Hãy check Zalo để lấy mã xác thực.')
    : login?.step === 'password' ? 'Nhập mật khẩu vào hộp vừa hiện, xong mình gửi ngay.' : GATE_MSG;
  return { gated: true, kind, msg };
}
// Khách vừa điền SĐT trong form (vd. Tìm chuyên gia): không hỏi lại số — gửi mã Zalo luôn, hộp đăng nhập mở thẳng ở bước nhập mã 6 số.
// SĐT vẫn phải xác thực bằng mã để chắc là khách thật.
const PHONE_RE = /^(\+?84|0)\d{8,10}$/;
export async function needLoginWithPhone(kind, replay, phone) {
  if (!net.available || loggedIn()) return null;
  const ph = String(phone || '').replace(/[^\d+]/g, '');
  if (contactLogin) return needLogin(kind, replay, { phone: ph });
  if (!PHONE_RE.test(ph)) return needLogin(kind, replay);
  const r = await loginStart({ phone: ph });
  const login = r.ok
    ? { step: r.data.password ? 'password' : 'code', phone: r.data.phone, deliveryChannel: r.data.channel || 'zalo', smsSent: !!r.data.smsSent,
      smsSends: Number(r.data.smsSends) || 0, smsFallbackAvailable: !!r.data.smsFallbackAvailable, error: r.data.deliveryError || '' }
    : { step: 'id', phone: ph, error: msgOf(r) };
  return needLogin(kind, replay, login);
}

// Điện thoại có thể tải lại trang khi khách sang Zalo lấy mã → lưu tạm “đang chờ nhập mã” (10 phút) để mở lại đúng hộp.
const PKEY = 'jega-pending-login';
export function savePending(login) {
  try { if (login?.step === 'code' || login?.step === 'password') sessionStorage.setItem(PKEY, JSON.stringify({ kind: S.ui.gate?.kind || null, login, at: Date.now() })); } catch {}
}
const dropPending = () => { try { sessionStorage.removeItem(PKEY); } catch {} };
// Gọi lúc mở app (sau khi biết đăng nhập chưa). replays: { kind: () => việc cần làm tiếp } cho các việc không cần dữ liệu form.
// Trước khi chuyển sang trang Google: nhớ việc đang chờ để đăng nhập xong (trang tải lại) làm tiếp.
export function saveGooglePending() {
  try { sessionStorage.setItem(PKEY, JSON.stringify({ kind: S.ui.gate?.kind || null, google: true, at: Date.now() })); } catch {}
}
export function restorePending(replays = {}) {
  let p = null; try { p = JSON.parse(sessionStorage.getItem(PKEY) || 'null'); } catch {}
  if (p?.google) { dropPending(); if (loggedIn() && Date.now() - p.at < 10 * 60e3 && replays[p.kind]) setTimeout(replays[p.kind], 0); return false; }
  if (!p || Date.now() - p.at > 10 * 60e3 || loggedIn() || !net.available) { dropPending(); return false; }
  dropPending();
  return !!needLogin(p.kind || 'unlock', replays[p.kind] || null, p.login);
}

// Gọi sau khi đăng nhập thành công: làm tiếp việc đang chờ (nếu có).
export function resume() {
  dropPending();
  const g = S.ui.gate; S.ui.gate = null;
  if (g?.replay) setTimeout(() => g.replay(), 0);
}
// Máy chủ báo 401 login_required (vd. phiên hết hạn trên máy khác): cập nhật trạng thái rồi mời đăng nhập lại.
export async function sessionLost(kind, replay) {
  await refreshMe();
  return needLogin(kind, replay);
}
export const pending = () => !!S.ui.gate;

// Dùng thử: khách mới (chưa đăng nhập, chưa dùng lượt nào) được 1 lượt AI ở tư vấn mặt bằng HOẶC thử đồ HOẶC ảnh 3D.
// Máy chủ vẫn kiểm tra lại (1 lượt / tài khoản khách, giới hạn theo IP); hết lượt thì hiện hộp đăng nhập như cũ.
const TRIAL_KINDS = ['space', 'tryon', 'render', 'collection', 'estimate3d'];
export const trialOk = (kind) => TRIAL_KINDS.includes(kind) && net.available && !loggedIn() && !S.db.trialUsed;
export function useTrial(kind) { S.db.trialUsed = kind; S.persist(); }
export const clear = () => { S.ui.gate = null; dropPending(); };
