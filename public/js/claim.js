// Trang nhận hồ sơ (#/claim/<mã mời>): KTS/nhà thầu xem hồ sơ JEGA đang giới thiệu, đăng nhập đúng email được mời,
// rồi chọn: nhận hồ sơ + đồng ý để JEGA liên hệ/gửi khách, hoặc không đồng ý (hồ sơ được ẩn khỏi danh bạ).
import * as S from './store.js';
import { A } from './actions.js';
import { api, net, msgOf, refreshMe } from './api.js';
import { loginBox } from './flows/home.js';
import { esc, btn } from './ui.js';

const C = { token: null, data: null, err: null, done: null };
async function load(tok) {
  C.token = tok; C.data = null; C.err = null; C.done = null;
  const r = await api('claims/' + encodeURIComponent(tok));
  C.data = r.ok ? r.data : null; C.err = r.ok ? null : msgOf(r, 'Lời mời không hợp lệ.');
  S.touch('ui');
}
A.claimAccept = async ({ consent }) => {
  const r = await api('claims/' + encodeURIComponent(C.token), { method: 'POST', body: { consent: consent !== false } });
  if (!r.ok) return { msg: msgOf(r) };
  C.done = consent === false ? 'refused' : 'claimed';
  await refreshMe(); S.ui.proReload = true;
  return { msg: consent === false ? 'Đã ghi nhận. Hồ sơ đã được ẩn.' : 'Đã nhận hồ sơ.' };
};

export function render(tok) {
  if (C.token !== tok) { load(tok); return '<div class="page"><p class="fine">Đang tải…</p></div>'; }
  if (C.err) return `<div class="page"><h1>Nhận hồ sơ</h1><p class="notice">${esc(C.err)}</p></div>`;
  if (!C.data) return '<div class="page"><p class="fine">Đang tải…</p></div>';
  const p = C.data.pro;
  if (C.done === 'claimed') return `<div class="page"><h1>Chào mừng ${esc(p.name)}!</h1><p>Hồ sơ đã gắn với tài khoản của bạn. Khách có nhu cầu phù hợp sẽ được gửi tới bạn — hãy phản hồi trong ${net.slaHours} giờ làm việc.</p><a class="button primary" href="#/pro/profile">Cập nhật hồ sơ</a></div>`;
  if (C.done === 'refused') return '<div class="page"><h1>Đã ghi nhận</h1><p>Hồ sơ đã được ẩn khỏi danh bạ Flexfit. Cảm ơn bạn.</p></div>';
  const blocked = C.data.used ? 'Lời mời này đã được dùng.' : C.data.expired ? 'Lời mời đã hết hạn. Bạn liên hệ Flexfit để gửi lại nhé.' : null;
  return `<div class="page claim"><h1>Hồ sơ của bạn trên Flexfit</h1>
    <div class="pcard">${p.avatar ? `<img class="plogo" src="${esc(p.avatar)}" alt="">` : `<span class="plogo ph">${esc(p.name[0])}</span>`}<div><b>${esc(p.name)}</b><small>${esc(p.province || '')}</small><p class="fine">${esc(p.bio || '')}</p></div></div>
    ${p.ncc ? `<div class="kpis"><div><small>Mẫu đang hiển thị</small><b>${Number(p.products || 0).toLocaleString('vi-VN')}</b><span>trên Flexfit</span></div><div><small>Khách đang chờ báo giá</small><b>${p.waiting || 0}</b><span>liên hệ khách hiện sau khi kích hoạt</span></div></div>` : ''}
    ${blocked ? `<p class="notice">${blocked}</p>` : !net.me?.email ? `<p>Đăng nhập bằng email nhận lời mời (<b>${esc(C.data.email)}</b>):</p><div class="card">${loginBox('email')}</div>`
      : `<p>${p.ncc ? 'Khách trên Flexfit hỏi giá mẫu nào của bạn, yêu cầu về thẳng tài khoản này.' : 'Flexfit giới thiệu hồ sơ này tới chủ nhà cần thiết kế, thi công.'} Bạn chọn:</p>
        <div class="row">${btn('Nhận hồ sơ — đồng ý để Flexfit liên hệ và gửi khách', 'claimAccept', { consent: true }, 'primary')}${btn('Không đồng ý — ẩn hồ sơ', 'claimAccept', { consent: false }, 'ghost')}</div>
        <p class="fine">Khi nhận hồ sơ, bạn cam kết phản hồi khách trong ${net.slaHours} giờ làm việc. Bạn có thể sửa hồ sơ hoặc gỡ bất cứ lúc nào.</p>`}
  </div>`;
}
