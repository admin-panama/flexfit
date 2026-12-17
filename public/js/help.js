// Trang "Báo JEGA hỗ trợ" — mở từ nút trong email xác nhận gửi khách (#/help/<mã yêu cầu>).
// Khách chọn một lý do bằng một chạm; JEGA nhận sự kiện + email nội bộ để gọi lại khách.
import * as S from './store.js';
import { A, run } from './actions.js';
import { api, net } from './api.js';
import { needLogin } from './gate.js';
import { esc, attr } from './ui.js';

const REASONS = [
  ['no_contact', 'Chưa có ai liên hệ tôi'],
  ['unhappy', 'Chưa hài lòng với dịch vụ tư vấn'],
  ['other', 'Tôi cần hỗ trợ về vấn đề khác'],
];

A.helpSend = async ({ id, reason }, via) => {
  { const g = needLogin('connect', () => run('helpSend', { id, reason }, via)); if (g) return g; }
  S.ui.help = { id, busy: true }; S.touch('ui');
  const r = await api(`requests/${encodeURIComponent(id)}/help`, { method: 'POST', body: { reason } });
  S.ui.help = { id, done: r.ok, err: r.ok ? null : (r.status === 404 ? 'Không tìm thấy yêu cầu này trong tài khoản của bạn.' : 'Chưa gửi được, bạn thử lại nhé.') };
  S.touch('ui');
  return {};
};

export function render(id) {
  const st = S.ui.help?.id === id ? S.ui.help : {};
  if (st.done) return `<div class="help-page card"><h1>Đã nhận</h1>
    <p class="lead">Bộ phận hỗ trợ sẽ gọi lại cho bạn trong 4 giờ làm việc để khắc phục.</p>
    <a class="button primary" href="#/experts">Xem yêu cầu của tôi</a></div>`;
  return `<div class="help-page card"><h1>Flexfit có thể giúp gì cho bạn?</h1>
    <div class="help-opts">${REASONS.map(([k, l]) => `<button class="help-opt" data-a="helpSend" data-args="${attr({ id, reason: k })}" ${st.busy ? 'disabled' : ''}>${esc(l)}<span aria-hidden="true">→</span></button>`).join('')}</div>
    ${st.err ? `<p class="warnline">${esc(st.err)}</p>` : ''}
    ${net.available ? '' : '<p class="fine">Chưa kết nối được máy chủ, bạn thử lại sau nhé.</p>'}</div>`;
}
