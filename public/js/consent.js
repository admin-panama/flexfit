// Thống kê truy cập (Google Analytics 4): chỉ chạy khi khách bấm "Đồng ý" trên thanh hỏi cookie.
// Chưa điền mã đo lường (GA_ID rỗng) thì file này không làm gì: không hiện thanh hỏi, không tải mã Google.
// Nội dung tương ứng trong /chinh-sach.html (mục 2, 3, 4, 5, 6). Đổi cách thu thập → sửa cả chính sách.
// Cấu hình bắt buộc trong GA4: lưu dữ liệu 14 tháng; tắt Google Signals; không liên kết Google Ads;
// Enhanced measurement → tắt "Page changes based on browser history events" (file này tự gửi page_view đã làm sạch).
(function () {
  'use strict';
  var GA_ID = 'G-4RFLN3ZNDV'; // Mã đo lường GA4, dạng G-XXXXXXXXXX
  var KEY = 'jega-consent-analytics'; // 'granted' | 'denied', lưu trên trình duyệt của khách
  if (!/^G-[A-Z0-9]+$/.test(GA_ID) || window.__ffConsentLoaded) return;
  window.__ffConsentLoaded = true;
  // Trang nằm trong khung của chính JEGA Living (vd. /collection.html trong popup Thử nội thất):
  // trang cha đã hỏi cookie và đếm lượt xem → không hiện thanh thứ 2, không đếm trùng.
  // Khung trên web khác (trang đối tác white-label) đọc top.location sẽ lỗi → vẫn chạy bình thường.
  try { if (window.top !== window && window.top.location.origin === location.origin) return; } catch (e) { /* khung khác tên miền */ }

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* trình duyệt chặn lưu trữ */ } }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  // Only fixed public screen names reach Google. Never copy document.title,
  // document.referrer, query strings, user-defined names or identifier segments.
  var pages = ['/', '/index.html', '/flexfit', '/collection.html', '/chinh-sach.html'];
  var screens = ['space', 'style', 'render', 'budget', 'estimate3d', 'tryon', 'boq',
    'combo', 'materials', 'rooms', 'experts', 'brief', 'help', 'welcome'];
  var enabled = false, started = false, last = '';
  function screenName() {
    var route = location.hash.replace(/^#\/?/, '').split('?')[0];
    var name = route.split('/')[0];
    if (/^(admin|pro|claim|home|requests|metrics|account|share|s)$/i.test(name)) return '';
    if (location.pathname === '/collection.html') return 'collection';
    if (location.pathname === '/chinh-sach.html') return 'policy';
    if (!route || route === 'start') return 'landing';
    if (route === 'tryon/compose') return 'tryon-compose';
    if (name === 'combo' && route.includes('/')) return 'combo-detail';
    return screens.includes(name) ? name : '';
  }

  function pageView() {
    var name = screenName();
    if (!enabled || !name) {
      last = '';
      window['ga-disable-' + GA_ID] = true;
      return;
    }
    // Compare detail routes locally only. Never pass their IDs to gtag.
    var key = name === 'combo-detail' ? location.hash.split('?')[0] : name;
    if (key === last) return;
    last = key;
    window['ga-disable-' + GA_ID] = false;
    var fields = {
      page_location: 'https://living.flexfit.vn/' + (name === 'landing' ? '' :
        name === 'collection' ? 'collection.html' : name === 'policy' ? 'chinh-sach.html' : '#/' + name),
      page_referrer: '', page_title: 'Flexfit | ' + name
    };
    if (!started) {
      started = true;
      gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      // Suppress the tag's automatic first view before initialization as well as in config.
      gtag('set', Object.assign({ send_page_view: false }, fields));
      gtag('js', new Date());
      gtag('config', GA_ID, Object.assign({ send_page_view: false, allow_google_signals: false,
        allow_ad_personalization_signals: false, ignore_referrer: true }, fields));
      var s = document.createElement('script');
      s.async = true;
      s.referrerPolicy = 'no-referrer';
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
      document.head.appendChild(s);
    }
    gtag('set', fields);
    gtag('event', 'page_view', Object.assign({ send_to: GA_ID }, fields));
  }

  function start() {
    if (location.origin !== 'https://living.flexfit.vn' || !pages.includes(location.pathname)) return;
    enabled = true;
    window.addEventListener('hashchange', pageView);
    pageView();
  }

  // Từ chối: ngừng đo và xóa cookie thống kê (_ga, _ga_<mã>) trên tên miền hiện tại và tên miền gốc.
  function stop() {
    enabled = false; last = ''; window['ga-disable-' + GA_ID] = true;
    var parts = location.hostname.split('.'), domains = ['', location.hostname];
    for (var i = 1; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^_ga/.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }

  var box = null, styled = false;
  var CSS = '.jg-consent{position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;max-width:560px;margin:0 auto;background:var(--paper,#ffffff);color:var(--navy,var(--ink,#173b5f));border:1px solid var(--line,#dce5ee);border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.15);padding:14px 16px;font:14px/1.5 "Be Vietnam Pro",system-ui,sans-serif;text-align:left}' +
    ':root[data-theme="dark"] .jg-consent{box-shadow:0 12px 36px rgba(0,0,0,.45)}' +
    '@media(max-width:820px){.jg-consent{bottom:calc(var(--tabs, 64px) + 10px)}body.pro-mode .jg-consent{bottom:calc(12px + env(safe-area-inset-bottom, 0px))}}' +
    '.jg-consent p{margin:0 0 10px}.jg-consent a{color:var(--brand-ink,var(--brand,#0b2b4c))}' +
    '.jg-consent-btns{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}' +
    '.jg-consent button{font:inherit;font-weight:600;min-height:40px;padding:8px 18px;border-radius:999px;cursor:pointer;border:1px solid var(--brand-ink,var(--brand,#0b2b4c));background:var(--paper,#ffffff);color:var(--brand-ink,var(--brand,#0b2b4c))}' +
    '.jg-consent button:hover{background:var(--brand,#0b2b4c);border-color:var(--brand,#0b2b4c);color:#ffffff}';

  function hide() { if (box) { box.remove(); box = null; } }
  function choose(v) {
    save(v);
    hide();
    if (v === 'granted') start(); else stop();
  }
  // Hai nút cùng kiểu, không chọn sẵn: khách tự quyết.
  function show() {
    if (box || !document.body) return;
    if (!styled) {
      var st = document.createElement('style');
      st.textContent = CSS;
      document.head.appendChild(st);
      styled = true;
    }
    box = document.createElement('div');
    box.className = 'jg-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Thống kê truy cập');
    box.innerHTML = '<p><b>Cho phép Flexfit thống kê lượt truy cập?</b> Flexfit dùng Google Analytics để biết trang nào hữu ích và cải thiện website. ' +
      'Không dùng cho quảng cáo, không gắn với tên hay số điện thoại của bạn. <a href="/chinh-sach.html#bao-mat">Xem chính sách</a></p>' +
      '<div class="jg-consent-btns"><button type="button" data-v="denied">Từ chối</button><button type="button" data-v="granted">Đồng ý</button></div>';
    box.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (v) choose(v);
    });
    document.body.appendChild(box);
  }

  // Nút "Cài đặt cookie" (vd. cuối trang Chính sách): phần tử có thuộc tính data-cookie-settings.
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('[data-cookie-settings]');
    if (t) { e.preventDefault(); show(); }
  });

  function init() {
    // App vẽ lại nội dung trang → gắn lại thanh hỏi nếu bị xóa mất.
    new MutationObserver(function () {
      if (box && !box.isConnected && document.body) document.body.appendChild(box);
    }).observe(document.body, { childList: true });
    var v = read();
    if (v === 'granted') start();
    else if (v !== 'denied') show();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
