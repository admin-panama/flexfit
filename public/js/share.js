// Nút "Chia sẻ" ở mỗi kết quả: tạo link xem lại đúng màn đó (kiểu "share chat" của ChatGPT / "share artifact" của Claude).
// Chụp HTML màn kết quả đang hiển thị (bỏ nút bấm, ô nhập) + ảnh riêng của khách (ảnh 3D, mặt bằng tải lên) → server lưu → /s/<id>.
// Không gọi AI, không tạo ảnh mới → không tốn phí. Điện thoại: mở bảng chia sẻ của máy (có Zalo, Messenger). Máy tính: hộp link + Sao chép.
import * as S from './store.js';
import { esc, attr, icon } from './ui.js';
import { api, msgOf } from './api.js';
import { buildDossierSnapshot } from './dossier-share.js?v=20261218-dossier4';

const base = () => location.origin;

// d = { title, sub }: tiêu đề link + mô tả ngắn hiện khi dán vào Zalo/Facebook.
export const shareBtn = (kind, d) => `<button class="share-btn" data-ui="share" data-kind="${esc(kind)}" data-share="${attr(d)}" aria-label="Chia sẻ" title="Gửi link cho người thân hoặc lưu lại">${icon('share')}<span>Chia sẻ</span></button>`;

// Phần chỉ dùng để thao tác → bỏ khỏi bản chia sẻ.
const DROP = ['.next-cta', '.actions-bar', '.fb', '.share-btn', '.versions', 'form', 'textarea', 'script', 'iframe', 'input[type=file]', 'input[type=range]',
  '.seg.tabs', '.alts', '.restyle', '.space-banner', '.taskbar', '.like-hint', '.slider', 'label.switch', '.lvl-like', 'details:not([open])', '[data-pick]', '.space-fork', '.why-pro .row'];
const links = new Map(); // bản chụp giống hệt → dùng lại link cũ

async function shrink(el) {
  const iw = el.naturalWidth, ih = el.naturalHeight;
  if (!iw) return null;
  const s = Math.min(1, 1400 / Math.max(iw, ih));
  const cv = document.createElement('canvas'); cv.width = Math.round(iw * s); cv.height = Math.round(ih * s);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(el, 0, 0, cv.width, cv.height);
  for (const qy of [0.82, 0.7, 0.55]) { const u = cv.toDataURL('image/jpeg', qy); if (u.length < 600_000) return u; }
  return null;
}

// Điểm bắt đầu phần kết quả trên từng màn (phía trên là ô nhập liệu).
const FROM = { budget: '#budget-result', render: '.render-img, .render-grid', space: '.split.wide', style: '.portrait' };

async function snapshot(kind) {
  const live = document.querySelector('#ws .canvas');
  if (!live) return null;
  const liveImgs = [...live.querySelectorAll('img')];
  const root = live.cloneNode(true);
  [...root.querySelectorAll('img')].forEach((c, i) => { c.__live = liveImgs[i]; });
  // Chỉ giữ phần kết quả: bỏ các khối nhập liệu nằm trước điểm bắt đầu kết quả của từng luồng.
  const from = FROM[kind] && root.querySelector(FROM[kind]);
  if (from) { let top = from; while (top.parentElement && top.parentElement !== root) top = top.parentElement; while (top.previousElementSibling) top.previousElementSibling.remove(); }
  root.querySelectorAll(DROP.join(',')).forEach((e) => e.remove());
  // Nút thao tác thuần chữ (Xem, Tạo lại…) vô nghĩa với người xem; nút có ảnh (thẻ phong cách, mức chi phí) giữ lại như hình.
  root.querySelectorAll('button[data-a], button[data-ui]').forEach((e) => { if (!e.querySelector('img') && !e.classList.contains('on')) e.remove(); });
  // Ô nhập/chọn → chữ thường (giữ giá trị khách đã chọn).
  root.querySelectorAll('input, select').forEach((e) => {
    const v = e.tagName === 'SELECT' ? e.selectedOptions?.[0]?.text : e.type === 'checkbox' || e.type === 'radio' ? '' : e.value;
    const span = document.createElement('b'); span.textContent = v || ''; e.replaceWith(span);
  });
  const images = [];
  for (const im of root.querySelectorAll('img')) {
    const src = im.getAttribute('src') || '';
    im.removeAttribute('loading'); im.removeAttribute('data-file');
    if (/^(blob:|data:)/.test(src) || !src) {
      const u = images.length < 5 && im.__live ? await shrink(im.__live).catch(() => null) : null;
      if (u) { im.setAttribute('src', `__SHARE_IMG_${images.length}__`); images.push(u); } else im.remove();
    } else if (src.startsWith(location.origin)) im.setAttribute('src', src.slice(location.origin.length + 1));
  }
  root.querySelectorAll('*').forEach((e) => {
    for (const a of [...e.attributes]) if (/^on|^data-(a|args|ui|q|kind|share|tip)/i.test(a.name) || a.name === 'href') e.removeAttribute(a.name);
    if (e.tagName === 'BUTTON') e.setAttribute('type', 'button');
  });
  return { html: root.innerHTML, images };
}

let last = null; // { url, title, text, kind }

export async function share(el) {
  if (el.disabled) return null;
  const kind = el.dataset.kind, d = JSON.parse(el.dataset.share || '{}');
  el.disabled = true; el.classList.add('busy');
  try {
    const snap = await snapshot(kind);
    if (!snap) return null;
    const key = kind + ':' + snap.html.length + ':' + snap.images.map((x) => x.length).join(',') + ':' + snap.html.slice(0, 2000);
    let url = links.get(key);
    if (!url) {
      const r = await api('shares', { method: 'POST', body: { kind, title: d.title, description: d.sub, ...snap } });
      if (!r.ok) return errBox(msgOf(r, 'Chưa tạo được link, bạn thử lại nhé.'));
      url = base() + r.data.path; links.set(key, url);
    }
    const title = d.title || 'Kết quả làm nhà của tôi';
    last = { url, title, kind, text: `${title} — xem trên Flexfit` };
    S.track('share', kind, { step: 'link' });
    // Điện thoại: mở thẳng bảng chia sẻ của máy. Bị chặn (mất lượt chạm do chờ mạng) → hộp link bên dưới, có nút Gửi.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title, text: last.text, url }); S.track('share', kind, { step: 'native' }); return null; }
      catch (e) { if (e.name === 'AbortError') return null; }
    }
    return sheet();
  } finally { el.disabled = false; el.classList.remove('busy'); }
}

// Chia sẻ tổng thể hồ sơ nhà (Mặt bằng, Phong cách, 3D sơ bộ, Dự toán ngân sách) từ bất kỳ màn nào.
export async function shareDossier(el) {
  if (el?.disabled) return null;
  if (el) { el.disabled = true; el.classList.add('busy'); }
  try {
    const snap = await buildDossierSnapshot();
    if (!snap || snap.empty) {
      return errBox('Hồ sơ chưa có nội dung để chia sẻ. Bạn hãy hoàn thành ít nhất một mục (Mặt bằng, Phong cách, Ảnh 3D hoặc Dự toán ngân sách) trước nhé.');
    }
    const key = 'dossier:' + snap.html.length + ':' + snap.images.map((x) => x.length).join(',') + ':' + snap.html.slice(0, 2000);
    let url = links.get(key);
    if (!url) {
      const r = await api('shares', { method: 'POST', body: { kind: 'dossier', title: snap.title, description: snap.description, html: snap.html, images: snap.images } });
      if (!r.ok) return errBox(msgOf(r, 'Chưa tạo được link chia sẻ hồ sơ, bạn thử lại nhé.'));
      url = base() + r.data.path;
      links.set(key, url);
    }
    const title = snap.title || 'Hồ sơ nhà của tôi';
    last = { url, title, kind: 'dossier', text: `${title}${snap.description ? ' — ' + snap.description : ''}` };
    S.track('share', 'dossier', { step: 'link' });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title, text: last.text, url }); S.track('share', 'dossier', { step: 'native' }); return null; }
      catch (e) { if (e.name === 'AbortError') return null; }
    }
    return sheet();
  } finally {
    if (el) { el.disabled = false; el.classList.remove('busy'); }
  }
}

const errBox = (m) => `<div class="share-sheet"><p>${esc(m)}</p><button class="primary" data-ui="close">Đóng</button></div>`;

export function sheet() {
  if (!last) return '';
  const fb = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(last.url)}`;
  return `<div class="share-sheet">
    <b>Link chia sẻ</b>
    <input class="share-link" readonly value="${esc(last.url)}" aria-label="Link chia sẻ" onclick="this.select()">
    <div class="share-acts">
      ${navigator.share ? `<button class="primary" data-ui="shareNative">${icon('share')} Gửi</button>` : ''}
      <button class="${navigator.share ? 'ghost' : 'primary'}" data-ui="shareCopy">Sao chép link</button>
      <a class="button ghost" href="${esc(fb)}" target="_blank" rel="noopener" data-ui="shareFb">Facebook</a>
      <a class="button ghost" href="${esc(last.url)}" target="_blank" rel="noopener" data-ui="shareOpen">Xem thử</a>
    </div>
    <button class="ghost small share-x" data-ui="close" aria-label="Đóng">✕</button>
  </div>`;
}

export async function native() {
  if (!last) return;
  try { await navigator.share({ title: last.title, text: last.text, url: last.url }); S.track('share', last.kind, { step: 'native' }); } catch { /* khách hủy */ }
}
export async function copy(el) {
  if (!last) return;
  const t = `${last.text}\n${last.url}`;
  try { await navigator.clipboard.writeText(t); } catch {
    const ta = document.createElement('textarea'); ta.value = t; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  if (el) { el.textContent = '✓ Đã chép'; setTimeout(() => { el.textContent = 'Sao chép link'; }, 1800); }
  S.track('share', last.kind, { step: 'copy' });
}
export const opened = (via) => last && S.track('share', last.kind, { step: via });
