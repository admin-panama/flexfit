// Màn chờ AI (mặt bằng, ảnh 3D, bóc tách): trái là hoạt cảnh nội thất + vòng xoay, phải là kết quả mẫu để khách biết sắp nhận gì.
// Chỉ vẽ lại khi đổi loại việc để hoạt cảnh không bị giật mỗi lần app render.
const P = 'assets/products/', I = 'assets/inspo/';

// Hoạt cảnh "Furniture isolated" (Mathieu Valloire, LottieFiles — giấy phép Lottie Simple License), ảnh đã nhúng sẵn trong JSON.
const LOTTIE_JS = 'vendor/lottie-5.12.2/lottie.min.js', ANIM = 'assets/wait/furniture.json'; // bản chép từ cdnjs, xem public/vendor/README.md
const stage = `<div class="wt-stage" aria-hidden="true"><span class="wt-ring"></span><div class="wt-scene"></div></div>`;
let libP = null, anim = null;
const loadLib = () => (libP ||= window.lottie ? Promise.resolve(window.lottie) : new Promise((res, rej) => {
  const sc = document.createElement('script'); sc.src = LOTTIE_JS; sc.onload = () => res(window.lottie); sc.onerror = () => { libP = null; rej(); }; document.head.appendChild(sc);
}));
function playScene(box) {
  loadLib().then((lottie) => {
    if (!box.isConnected) return;
    anim?.destroy(); anim = lottie.loadAnimation({ container: box, renderer: 'svg', loop: true, autoplay: true, path: ANIM });
  }).catch(() => {}); // không tải được thư viện → vẫn còn vòng xoay
}

const space = `<div class="wt-ex wt-space">
  <div class="wt-plan"><img src="assets/wait/plan-sample.jpg" alt="">
    <i style="left:22%;top:30%">1</i><i style="left:38%;top:84%">2</i><i style="left:82%;top:46%">3</i></div>
  <div class="wt-side">
    <ol class="wt-issues"><li><b>1</b>Phòng khách hẹp, sofa chắn lối ra ban công</li><li><b>2</b>Bếp sát cửa ra vào, mùi dễ lan</li><li><b>3</b>Phòng ngủ chính thiếu chỗ cất đồ</li></ol>
    <div class="wt-opts"><span>A · Giữ nguyên</span><span class="on">B · Mở bếp <em>Nên chọn</em></span><span>C · Thêm góc làm việc</span></div>
  </div>
</div>`;

const render = `<div class="wt-ex wt-render">
  <img class="wt-top" src="assets/plans/sky-forest/02.jpg" alt="">
  <div class="wt-rooms">${['pexels-6585598', 'pexels-7168069', 'pexels-19836836', 'pexels-9566052'].map((f) => `<img src="${I}${f}.jpg" alt="">`).join('')}</div>
</div>`;

const BOQ = [
  ['kes-615', 'Sàn gỗ Sồi 615', '62 m²', 'KES Group'],
  ['jysk-egense', 'Sofa 3 chỗ EGENSE', '1 chiếc', 'JYSK'],
  ['moho-mknpccdd05-m15', 'Tủ bếp Narvik', '1 bộ', 'MOHO'],
  ['moho-mfdtceo01-b16', 'Bàn ăn gỗ 1m6', '1 chiếc', 'MOHO'],
  ['toto-ms855dt2', 'Bồn cầu một khối', '2 chiếc', 'TOTO'],
  ['rang-dong-at04-90-10w', 'Đèn âm trần 10W', '24 chiếc', 'Rạng Đông'],
];
const boq = `<div class="wt-ex wt-boq">
  <img class="wt-src" src="assets/plans/sky-forest/02.jpg" alt="">
  <ul class="wt-list">${BOQ.map(([f, n, q, s]) => `<li><img src="${P}${f}.jpg" alt=""><span><b>${n}</b><small>${s}</small></span><em>${q}</em></li>`).join('')}</ul>
</div>`;

const E3D = [
  ['assets/flexfit-style-projects/modern.webp', 'Tủ bếp trên + dưới, mặt đá', '3,6 md', '~42 tr'],
  ['assets/flexfit-style-projects/japandi.webp', 'Tủ áo kịch trần', '5,8 m²', '~22 tr'],
  ['assets/flexfit-style-projects/minimalism.webp', 'Sofa + bàn trà', '1 bộ', '~11 tr'],
  ['assets/flexfit-style-projects/scandinavian.webp', 'Vách ốp trang trí sau TV', '5 m²', '~6 tr'],
  ['assets/flexfit-style-projects/modern-luxury.webp', 'Bộ bàn ăn + ghế', '1 bộ', '~9 tr'],
  ['assets/flexfit-style-projects/wabi-sabi.webp', 'Rèm cửa 2 lớp', '3 bộ', '~11 tr'],
];
const estimate3d = `<div class="wt-ex wt-boq">
  <img class="wt-src" src="assets/flexfit-style-projects/modern.webp" alt="">
  <ul class="wt-list">${E3D.map(([f, n, q, p]) => `<li><img src="${f}" alt=""><span><b>${n}</b><small>${q}</small></span><em>${p}</em></li>`).join('')}</ul>
</div>`;

const EX = { space, render, boq, estimate3d };
let shown = null, hidden = null, timer = null, t0 = 0;
// Các bước theo thời gian ước lượng (giây) — chữ ngắn; quá 2 lần tổng thời gian thì báo “lâu hơn thường lệ”.
const STEPS = {
  space: [['Đọc bản vẽ', 10], ['Tìm điểm cần lưu ý', 15], ['Lên 3 phương án', 15]],
  render: [['Đọc bản vẽ', 15], ['Dựng mặt bằng 3D', 30], ['Vẽ 4 góc phòng', 25]],
  boq: [['Đọc bản vẽ', 15], ['Tách hạng mục', 20], ['Tìm mẫu phù hợp', 15]],
  estimate3d: [['Chuẩn bị bản vẽ 3D', 10], ['Bóc tách hạng mục từng phòng', 25], ['Áp đơn giá Flexfit & tổng hợp', 15]],
};
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function tick(el, k) {
  const box = el.querySelector('.wt-steps'); if (!box) return;
  const sec = Math.floor((Date.now() - t0) / 1000), steps = STEPS[k], total = steps.reduce((a, x) => a + x[1], 0);
  if (k === 'render') {
    box.textContent = 'Bạn có thể ẩn cửa sổ này và tiếp tục làm việc.';
    el.querySelector('.wt-time').textContent = 'Đã chờ ' + mmss(sec);
    return;
  }
  let acc = 0, cur = steps.length - 1;
  for (let i = 0; i < steps.length; i++) { acc += steps[i][1]; if (sec < acc) { cur = i; break; } }
  box.innerHTML = steps.map(([t], i) => `<li class="${i < cur ? 'done' : i === cur ? 'on' : ''}">${i < cur ? '✓' : i === cur ? '◌' : '·'} ${t}</li>`).join('');
  const slow = sec > total * 2;
  el.querySelector('.wt-time').innerHTML = slow
    ? `Lâu hơn thường lệ · ${mmss(sec)} <button class="tiny" data-wait-close>Chờ tiếp</button> <button class="tiny ghost" data-wait-retry>Thử lại</button>`
    : `Khoảng ${total >= 60 ? Math.round(total / 60) + ' phút' : total + ' giây'} · đã ${mmss(sec)}`;
}

// kind: 'space' | 'render' | 'boq' | 'estimate3d' | null
function showCutaway(el, preview) {
  const side = el.querySelector('.wt-right');
  if (!preview || !side || side.querySelector('.wt-cutaway')) return;
  side.innerHTML = '<small class="wt-tag">Ảnh cắt mái đã lưu</small><button type="button" class="wt-cutaway zoomable" style="padding:0;border:0"><img alt="Xem ảnh cắt mái" style="width:100%;max-height:50dvh;object-fit:contain;display:block"></button>';
  side.querySelector('img').src = preview;
}
export function paintWait(kind, detail = '', preview) {
  let el = document.getElementById('wait');
  if (!el) { el = document.createElement('div'); el.id = 'wait'; document.body.appendChild(el); el.addEventListener('click', (e) => { if (e.target.closest('[data-wait-retry]')) { location.reload(); return; } if (e.target.closest('[data-wait-close]')) { clearInterval(timer); hidden = shown; shown = null; anim?.destroy(); anim = null; el.className = ''; el.innerHTML = ''; } }); }
  if (kind !== hidden) hidden = null;
  const k = kind && kind !== hidden ? kind : null;
  if (k === shown) {
    if (k === 'render') showCutaway(el, preview);
    if (k && detail) {
      const sub = el.querySelector('.wt-detail');
      if (sub && sub.textContent !== detail) sub.textContent = detail;
    }
    return;
  }
  shown = k;
  anim?.destroy(); anim = null; clearInterval(timer);
  if (!k) { el.className = ''; el.innerHTML = ''; return; }
  t0 = Date.now();
  el.className = 'wait-on';
  el.innerHTML = `<div class="wt-box" role="status" aria-live="polite">
    <button class="ghost wt-x" data-wait-close aria-label="Ẩn">✕</button>
    <div class="wt-left">${stage}<p class="wt-msg">AI đang làm<span class="wt-dots"><i>.</i><i>.</i><i>.</i></span></p><p class="wt-detail fine"></p><ol class="wt-steps"></ol><p class="wt-time fine"></p></div>
    <div class="wt-right"><small class="wt-tag">Kết quả mẫu</small>${EX[k]}</div>
  </div>`;
  if (k === 'render') showCutaway(el, preview);
  if (detail) el.querySelector('.wt-detail').textContent = detail;
  playScene(el.querySelector('.wt-scene'));
  tick(el, k); timer = setInterval(() => tick(el, k), 1000);
}
