// Tiện ích hiển thị dùng chung.
import { partner } from './partner.js';
import { fileUrl, cachedUrl } from './files.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const attr = (o) => esc(JSON.stringify(o));
// Nút gọi hành động: mọi thao tác đi qua data-a để chat và nút dùng chung một bộ xử lý.
export const btn = (label, a, args = {}, cls = '') => `<button class="${cls}" data-a="${a}" data-args="${attr(args)}">${label}</button>`;

export function money(m) {
  if (m == null) return '—';
  if (m >= 1000) return (m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ';
  return Math.round(m).toLocaleString('vi-VN') + ' tr';
}
export const range = (lo, hi) => (lo == null ? 'Chưa đủ dữ liệu' : `${money(lo)} – ${money(hi)}`);
export const approx = (m) => (m == null ? 'Chưa đủ dữ liệu' : `~${money(m)}`);
export const vnd = (n) => (n == null ? '—' : Math.round(n).toLocaleString('vi-VN') + ' đ');
// Thay nút "Lưu kết quả": kết quả được tự lưu sau mỗi thao tác của khách.
export const autoSaved = (v) => (v ? `<span class="autosaved" title="Tự lưu lúc ${when(v.at)}">✓ Đã tự lưu</span>` : '');
export const when = (t) => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

// Nhãn phân biệt mức độ tin cậy của kết quả (tiêu chí nghiệm thu 7).
const TAGS = {
  estimate: ['tag est', 'Tham khảo'], demo: ['tag demo', 'Bản thử'], illus: ['tag illus', 'Ảnh minh họa'],
  verify: ['tag warn', 'Cần xác minh'], real: ['tag ok', 'Sản phẩm thật'], sample: ['tag demo', 'Mẫu minh họa'], user: ['tag user', 'Khách nhập'],
  quote: ['tag ok', 'Báo giá đối tác'], assume: ['tag est', 'Theo giả định'], nodata: ['tag warn', 'Chưa đủ dữ liệu'], schematic: ['tag est', 'Minh họa'],
};
export const tag = (k, text) => `<span class="${TAGS[k][0]}">${esc(text || TAGS[k][1])}</span>`;

export const SOURCE_LABEL = { user: 'Bạn nhập', doc: 'Từ mặt bằng', ai: 'AI dự đoán', default: 'Giả định' };

// Ảnh phong cách 3D có 2 cỡ: 640px cho ô nhỏ (thẻ chọn, điện thoại) và 1600px chỉ cho ô lớn (moodboard, ảnh chính).
// sizes khai đúng bề rộng ô để trình duyệt không tải bản 1600px cho thẻ 170px (máy DPR 3 vẫn chỉ cần ~540px).
const SRCSET = /^assets\/styles3d\/[\w-]+\.jpg$/;
const SIZES = { small: '(max-width: 700px) 48vw, 220px', big: '(max-width: 700px) 92vw, 560px' };
export function img(src, alt = '', cls = '') {
  const big = /(^| )(mb|big)( |$)/.test(cls);
  const set = SRCSET.test(src) ? ` srcset="${esc(src.replace(/\.jpg$/, '-sm.webp'))} 640w, ${esc(src)} 1600w" sizes="${big ? SIZES.big : SIZES.small}"` : '';
  return `<img src="${esc(SRCSET.test(src) && !big ? src.replace(/\.jpg$/, '-sm.jpg') : src)}"${set} alt="${esc(alt)}" class="${cls}" loading="lazy" decoding="async">`;
}
// Ảnh từ IndexedDB: chèn placeholder rồi gán src sau khi đọc xong.
export function fileImg(id, alt = '', cls = '') {
  const u = cachedUrl(id);
  return u ? img(u, alt, cls) : `<img data-file="${esc(id)}" alt="${esc(alt)}" class="${cls}">`;
}
export async function hydrateFiles(root) {
  for (const el of root.querySelectorAll('img[data-file]:not([src])')) {
    const u = await fileUrl(el.dataset.file);
    if (u) el.src = u; else el.alt = 'Không tìm thấy tệp';
  }
}

export function csv(rows) {
  return '﻿' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Trang đối tác white-label: ảnh logo đối tác (đối tác tự tải ảnh đã gồm chữ “by JEGA Living”); chưa có logo → tên đối tác + “by JEGA Living”. Bản chung: logo JEGA.
export function partnerLogo() {
  const p = partner; if (!p) return '';
  const logo = p.slug === 'flexfit' ? '/assets/brand/logo-ngang-mau.svg' : p.logo;
  return `<a class="logo partner-logo" href="#/" aria-label="${esc(p.name)} — trang chính">${logo ? `<img src="${esc(logo)}" alt="${esc(p.name)}">` : `<b>${esc(p.name)}</b><small class="by-jega">by JEGA Living</small>`}</a>`;
}
export const brandLogo = () => partnerLogo() || '<a class="logo" href="#/" aria-label="JEGA Living — trang chính"><img src="assets/brand/jega-logo.png" alt="JEGA"><span>LIVING</span></a>';

// JEGA line icons: local SVG, no external UI dependency.
export function icon(name) {
  const paths = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z"/>',
    chat: '<path d="M4 5h16v12H9l-5 4V5Z"/><path d="M8 10h8m-8 3h5"/>',
    forward: '<path d="m9 5 7 7-7 7"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    attach: '<path d="m8 12 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9M6 14l8-8"/>',
    like: '<path d="M7 10v10H3V10h4Zm0 0 5-7c2 0 2 2 1 6h6a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7"/>',
    dislike: '<path d="M7 14V4H3v10h4Zm0 0 5 7c2 0 2-2 1-6h6a2 2 0 0 0 2-2l-2-7a3 3 0 0 0-3-2H7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    undo: '<path d="m8 4-5 5 5 5M3 9h11a7 7 0 0 1 0 14"/>',
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    back: '<path d="m14 5-7 7 7 7"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    edit: '<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z"/>',
    space: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 3v9h9M3 14h5m4 3v4"/>',
    style: '<path d="m12 3 9 9-9 9-9-9 9-9Zm0 0v18M3 12h18"/>',
    budget: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8M8 11h2m4 0h2m-8 4h2m4 0h2m-8 4h2m4 0h2"/>',
    tryon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 5 5 3-3 5 5M16 8h.01"/>',
    boq: '<path d="M8 3h12v18H4V7m4-4v4H4m5 4h7m-7 4h7"/>',
    experts: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    share: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.7 7.4-4.3M8.3 13.3l7.4 4.3"/>',
    materials: '<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Zm-9 9 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>'
  };
  return '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.grid) + '</svg>';
}
export const iconBtn = (label, action, args, name, cls = '', pressed) => '<button class="icon-button ' + cls + '" data-a="' + action + '" data-args="' + attr(args) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + '>' + icon(name) + '</button>';
