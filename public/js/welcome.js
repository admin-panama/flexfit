// Màn chào lần đầu: chat luôn sẵn sàng, bốn điểm bắt đầu được xem như bốn cảnh trong cùng một màn hình.
import * as S from './store.js';
import { A, run } from './actions.js';
import { net, loggedIn } from './api.js';
import { esc, attr, icon, brandLogo } from './ui.js?v=20261214-flexfit-logo';
import * as Gate from './gate.js';
import { partner, noChat, on as moduleOn } from './partner.js';

export const KEY_FEATURES = [
  { id: 'style', tag: 'Gu nội thất', title: 'Khám phá gu nội thất', image: 'assets/welcome/jega-home.webp',
    line: 'Chọn những căn phòng bạn thích để tìm màu sắc và chất liệu hợp với mình.', cta: 'Trả lời câu hỏi',
  },
  { id: 'space', tag: 'Mặt bằng', title: 'Mặt bằng đã hợp lý chưa?', image: 'assets/inspo/pexels-5461586.jpg',
    line: 'Chuyên gia giúp cải thiện công năng, bố trí.', cta: 'Tải mặt bằng',
  },
  { id: 'budget', tag: 'Ngân sách', title: 'Cần chuẩn bị bao nhiêu tiền?', image: 'assets/styles3d/contemp-2.jpg',
    line: 'Nhận ước tính chi phí cải tạo, hoàn thiện nội thất.', cta: 'Ước tính chi phí',
  },
  { id: 'tryon', tag: 'Thử nội thất', title: 'Món này đặt vào có hợp không?', image: 'assets/styles3d/mclassic-2.jpg',
    line: 'Thử sofa, bàn ghế, gạch, sơn... trước khi mua.', cta: 'Tải không gian',
  },
];

// Chỉ các điểm bắt đầu có module đang bật (trang chính + đối tác).
const shown = () => KEY_FEATURES.filter((f) => moduleOn(f.id));
const count = (i, n) => `0${i + 1} / ${String(n).padStart(2, '0')}`;

// Mỗi luồng mở sẵn: tính năng khách chọn + bước kế tiếp tự nhiên + tìm KTS/nhà thầu (luôn mở — nguồn doanh thu).
const OPEN = {
  style: ['style', 'render', 'experts'],
  space: ['space', 'budget', 'experts'],
  budget: ['budget', 'space', 'experts'],
  tryon: ['tryon', 'boq', 'experts'],
  skip: ['style', 'space', 'budget', 'tryon', 'experts'],
};

const hasHistory = () => Object.values(S.db.homes).some((h) => h.lastFlow || Object.values(h.results || {}).some((v) => v?.length) || h.chat?.some((m) => m.role === 'user'));

// Hiện màn chào: lần đầu vào trang chủ, chưa chọn luồng, chưa đăng nhập, chưa làm gì.
// #/welcome: luôn hiện (để xem thử / gửi link cho khách).
// Đối tác tắt trợ lý AI: màn chào là ô hỏi AI → không hiện, vào thẳng trang công cụ.
export const showWelcome = (route) => !noChat && (route === 'welcome' || (!route && !S.db.path && !loggedIn() && !hasHistory()));

// Bị làm mờ: có máy chủ tài khoản (mới đăng nhập được), chưa đăng nhập, đã chọn luồng và tính năng không thuộc luồng đó.
export function locked(flow) {
  if (flow === 'combo' || String(flow || '').startsWith('combo-')) return false;
  if (flow === 'materials') flow = 'tryon';
  const open = OPEN[S.db.path];
  if (!open || !net.available || loggedIn() || open.includes(flow)) return false;
  // Bước khách đã có kết quả (mục “Đã có” trong Hồ sơ nhà) luôn mở: kết quả của mình thì xem lại được, không bị làm mờ.
  return !S.journey().some((m) => m.flow === flow && ['done', 'stale', 'confirmed'].includes(m.status));
}
export const anyLocked = () => !!OPEN[S.db.path] && net.available && !loggedIn();

export function portalHero() {
  const list = shown(), feature = list[0];
  return `<section class="portal-hero" aria-label="Bắt đầu cùng ${esc(partner?.name || 'Flexfit')}">
    <div class="portal-scene-images" aria-hidden="true">${list.map((item, index) => `<img class="portal-photo${index === 0 ? ' is-active' : ''}" src="${item.image}" alt="" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>`).join('')}<img class="portal-mobile-scene" src="assets/mobile/style.webp" alt="" width="900" height="900"></div>
    <div class="portal-hero-content">
      <header class="portal-headline">
        <h1 id="wk-h">Từ một lời kể,<em>đến ngôi nhà của bạn.</em></h1>
        <p class="portal-lead">Kể điều bạn muốn làm, gửi ảnh hoặc mặt bằng — ${esc(partner?.name || 'Flexfit')} sẽ giúp bạn tìm đúng bước tiếp theo.</p>
      </header>
      <jega-home-question data-home="${esc(S.home().id)}" data-label="wk-h" data-off="${esc(['space', 'style', 'budget'].filter((id) => !moduleOn(id)).join(','))}"></jega-home-question>
    </div>
    <aside class="portal-spotlight" aria-live="polite">
      ${feature ? `<span class="portal-spotlight-count">${count(0, list.length)} <span>·</span> Bắt đầu theo cách của bạn</span>
      <h2>${esc(feature.title)}</h2><p>${esc(feature.line)}</p>
      <div class="portal-spotlight-actions"><button class="portal-start" data-a="pickPath" data-args="${attr({path:feature.id})}">${esc(feature.cta)} <span aria-hidden="true">↗</span></button></div>` : ''}
    </aside>
    <nav class="portal-scene-nav" aria-label="Chọn điểm bắt đầu">${list.map((item, index) => `<button type="button" data-portal-scene="${item.id}" aria-pressed="${index === 0}"><span>0${index + 1}</span><strong>${esc(item.tag)}</strong></button>`).join('')}</nav>
  </section>`;
}

export function renderWelcome() {
  return `<article class="portal portal-welcome" role="dialog" aria-modal="true" aria-labelledby="wk-h">
    <header class="portal-nav">${brandLogo()}<div class="portal-nav-actions"><button data-a="pickPath" data-args="${attr({path:'skip'})}">Vào ứng dụng <span aria-hidden="true">↗</span></button>${net.available ? '<button data-a="welcomeLogin">Đăng nhập</button>' : ''}</div></header>
    ${portalHero()}
    <section class="portal-mobile-actions" aria-label="Chọn việc bạn muốn làm"><div class="portal-mobile-actions-head"><h2>Hoặc chọn một việc cụ thể</h2></div><div class="portal-mobile-action-grid">${shown().slice(1).map((feature) => `<button data-a="pickPath" data-args="${attr({path:feature.id})}"><span class="portal-mobile-action-copy"><strong>${esc(feature.title)}</strong><small>${esc(feature.line)}</small><span class="portal-mobile-action-arrow" aria-hidden="true">Khám phá →</span></span><span class="portal-mobile-action-visual"><img src="${feature.image}" alt="" width="900" height="900" loading="lazy"></span></button>`).join('')}</div></section>
    <nav class="portal-mobile-tabs" aria-label="Điều hướng chính"><button type="button" aria-current="page" data-a="pickPath" data-args="${attr({path:'skip'})}">${icon('home')}<span>Trang chủ</span></button><button type="button" data-a="welcomeChat">${icon('chat')}<span>Trò chuyện</span></button><button type="button" data-a="welcomeWork">${icon('space')}<span>Đang làm</span></button><button type="button" data-a="welcomeProfile">${icon('user')}<span>Hồ sơ</span></button></nav>
  </article>`;
}

// Bấm 1 trong 4 tab: hiện ảnh cảm hứng của bước đó 2 giây (vạch trên tab chạy hết) rồi chuyển thẳng sang trang đích.
const SCENE_HOLD_MS = 2000;
let sceneTimer;
globalThis.document?.addEventListener('click', event => {
  const selector = event.target.closest?.('[data-portal-scene]');
  if (!selector) return;
  const root = selector.closest('.portal-welcome');
  const list = shown();
  const index = list.findIndex(item => item.id === selector.dataset.portalScene);
  if (!root || index < 0) return;
  const feature = list[index];
  clearTimeout(sceneTimer);
  root.querySelectorAll('[data-portal-scene]').forEach(button => button.classList.toggle('is-going', button === selector));
  sceneTimer = setTimeout(() => {
    if (!root.isConnected) return;
    selector.classList.remove('is-going');
    run('pickPath', { path: feature.id }, 'button');
  }, SCENE_HOLD_MS);
  if (root.dataset.scene === feature.id) return;
  root.dataset.scene = feature.id;
  root.querySelectorAll('.portal-photo').forEach((image, position) => image.classList.toggle('is-active', position === index));
  root.querySelectorAll('[data-portal-scene]').forEach(button => button.setAttribute('aria-pressed', String(button === selector)));
  root.querySelector('.portal-spotlight-count').innerHTML = `${count(index, list.length)} <span>·</span> Bắt đầu theo cách của bạn`;
  root.querySelector('.portal-spotlight h2').textContent = feature.title;
  root.querySelector('.portal-spotlight p').textContent = feature.line;
  const action = root.querySelector('.portal-start');
  action.dataset.args = JSON.stringify({path:feature.id});
  action.innerHTML = `${esc(feature.cta)} <span aria-hidden="true">↗</span>`;
});

A.pickPath = async ({ path }) => {
  S.db.path = path; S.track('welcome', path); S.persist();
  if (path === 'skip') { if (location.hash.includes('welcome')) location.hash = '/'; S.touch(); return {}; }
  // Thử nội thất: mở luôn công cụ thử đồ (khách mới dùng lượt thử ngay), khỏi bấm thêm "Bắt đầu".
  if (path === 'tryon') { await run('openFlow', { flow: path }, 'button'); return run('tryTab', { tab: 'try' }, 'button'); }
  return run('openFlow', { flow: path }, 'button');
};
A.welcomeLogin = () => { S.db.path = 'skip'; S.persist(); return Gate.needLogin('unlock', () => S.touch()) || {}; };
A.welcomeChat = async () => {
  addEventListener('hashchange', () => { S.ui.mobileTab = 'chat'; S.touch(); }, {once:true});
  await run('pickPath', {path:'skip'}, 'button');
};
A.welcomeWork = async () => { S.ui.mobileTab = 'ws'; await run('pickPath', {path:'skip'}, 'button'); location.hash = '/start'; };
A.welcomeProfile = async () => { S.ui.mobileTab = 'ws'; await run('pickPath', {path:'skip'}, 'button'); location.hash = '/home'; };

// Mở tính năng đang mờ → mời đăng nhập; đăng nhập xong mở đúng tính năng vừa bấm.
const openFlow = A.openFlow;
A.openFlow = (args, via) => {
  if (locked(args.flow)) return Gate.needLogin('unlock', () => run('openFlow', args, 'button'));
  return openFlow(args, via);
};
export function routingText(text) {
  return text.normalize('NFC')
    .replace(/tìm gu|gu nội thất|tim gu|gu noi that/gi, 'phong cách')
    .replace(/đọc bản vẽ|doc ban ve/gi, 'mặt bằng')
    .replace(/thử đồ|thu do\b/gi, 'thử nội thất');
}
