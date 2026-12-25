// JEGA Pro — hồ sơ khách hàng đầy đủ (dùng chung cho Khách hàng tiềm năng và Khách & yêu cầu).
// Mọi thông tin khách đã điền đều hiện: mặt bằng, ảnh tham khảo, phong cách, gia đình, phòng & phạm vi, ngân sách, vật liệu…
// Chỉ che số điện thoại, email và địa chỉ chi tiết đến khi đối tác mở khóa.
const bText = ([lo, hi]) => {
  const f = (n) => (n >= 1000 ? `${String(n / 1000).replace('.', ',')} tỷ` : `${n} triệu`);
  return lo === hi ? f(lo) : hi >= 1000 && lo < 1000 ? `${lo} triệu – ${f(hi)}` : hi >= 1000 ? `${String(lo / 1000).replace('.', ',')} – ${f(hi)}` : `${lo} – ${hi} triệu`;
};
import { FACT_LABELS, STYLES, INSPIRATION } from './data.js';
import { esc } from './ui.js';

const yes = (v) => (v === true ? 'Có' : v === false ? 'Không' : v);
const maskAddr = (a = '', district = '', city = '') => [district, city].filter(Boolean).length ? `••• ${[district, city].filter(Boolean).join(', ')}` : '•••';
const maskPhone = (p = '') => (p ? String(p).replace(/\s+/g, '').slice(0, 4) + ' ••• •••' : null);
export const budgetLabel = (b) => (Array.isArray(b) && (b[0] || b[1]) ? bText(b) : null);

// ---------- Lead thật (server) → cùng hình dạng ----------
export function fromServer(l) {
  const L = l.lead || {}, H = l.home || {}, f = H.facts || {}, b = H.brief || {};
  // Bỏ các dòng đã có ở phần thông số chính (loại nhà, diện tích, phòng ngủ, hiện trạng, tiến độ, khu vực).
  const SHOWN = ['Loại nhà', 'Khu vực', 'Diện tích căn hộ (m²)', 'Diện tích cần làm (m²)', 'Số phòng ngủ', 'Số phòng tắm', 'Hiện trạng bàn giao', 'Khi nào làm', 'Tên ngôi nhà'];
  const homeRows0 = b.home?.length ? b.home : Object.entries(f).filter(([k]) => FACT_LABELS[k] && !['location', 'homeType', 'timeline', 'needs'].includes(k)).map(([k, v]) => [FACT_LABELS[k], String(yes(v))]);
  const homeRows = homeRows0.filter(([k]) => !SHOWN.includes(k)).map(([k, v]) => [k, String(v)]);
  const rooms = (b.rooms || []).map((r) => [r.name, [r.needs && `Ưu tiên: ${r.needs}`, r.keep && `Giữ: ${r.keep}`, r.avoid && `Tránh: ${r.avoid}`, r.variant && `Phương án: ${r.variant}`, r.products?.length && `Sản phẩm: ${r.products.join(', ')}`].filter(Boolean).join(' · ')]);
  // Ảnh phong cách khách tick ♥: bản mới đi trong brief.style.liked; lead cũ nằm trong media (kind 'style'). Hiện riêng ở mục Phong cách.
  const media = H.media || [];
  const liked = b.style?.liked?.length ? b.style.liked : media.filter((m) => m.kind === 'style').map((m) => ({ src: m.src, caption: String(m.label || '').replace(/^Khách thích:\s*/, '') || null }));
  const images = media.filter((m) => m.kind !== 'style');
  if (!images.some((m) => m.kind === 'plan') && L.plan?.url) images.unshift({ src: L.plan.url, label: 'Mặt bằng khách chọn', kind: 'plan' });
  return {
    id: l.id, code: l.code || l.id.slice(0, 8), demo: false, closed: false, real: l,
    title: L.title || b.name || 'Nhu cầu từ Flexfit', homeType: L.homeType || f.homeType, city: L.city || f.location, area: L.area || f.areaApartment || f.areaWork,
    layout: L.bedrooms || f.bedrooms ? `${L.bedrooms || f.bedrooms} phòng ngủ${f.bathrooms ? ` · ${f.bathrooms} WC` : ''}` : null,
    style: L.style || b.style?.primary || f.stylePrimary, budget: L.budget, budgetNote: b.budget || f.budgetHint || null, timeline: L.timeline || f.timeline,
    current: f.handover || null, household: L.household, quote: l.note || b.note || null,
    rooms, priorities: [...new Set([...(L.needs || []), ...(b.needs || [])])], needs: [], cats: [], materials: null,
    images, liked, homeRows, styleInfo: b.style, space: b.space, references: (b.references || []).filter((r) => r.like || r.dislike), feedback: b.feedback || [],
    ago: (Date.now() - Date.parse(l.createdAt)) / 36e5, cost: l.cost, items: l.items || [],
    contact: l.contact,
  };
}

// ---------- Hiển thị ----------
const ago = (h) => (h < 1 ? 'vừa xong' : h < 24 ? `${Math.round(h)} giờ trước` : `${Math.round(h / 24)} ngày trước`);
const chips = (xs) => (xs?.length ? `<div class="chips">${xs.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : '');
const swatch = (cs) => (cs?.length ? `<span class="lsw">${cs.map((c) => `<i style="background:${esc(c)}"></i>`).join('')}</span>` : '');
export const statusTag = (n, extra = '') => n.closed ? `<span class="lstat closed">Đã đóng</span>` : extra;
const cover = (n) => n.images?.[0]?.src || n.liked?.[0]?.src || INSPIRATION.find((x) => x.id === STYLES[n.style]?.photos?.[0])?.file || 'assets/leads/pexels-35493888.jpg';

export function specs(n) {
  return [['Loại nhà', n.homeType], ['Diện tích', n.area ? `${n.area} m²` : null], ['Bố cục', n.layout], ['Khu vực', [n.district, n.city].filter(Boolean).join(', ')],
    ['Phong cách', n.style], ['Ngân sách', budgetLabel(n.budget) || n.budgetNote], ['Tiến độ', n.timeline], ['Hiện trạng', n.current], ['Gia đình', n.household]]
    .filter(([, v]) => v);
}

export function card(n, right = '') {
  const s = specs(n).filter(([k]) => ['Diện tích', 'Phong cách', 'Ngân sách', 'Tiến độ'].includes(k));
  return `<article class="lcard ${n.closed ? 'is-closed' : ''}"><a class="lcover" href="#/pro/leads/${esc(n.id)}"><img src="${esc(cover(n))}" alt="" loading="lazy">${(n.images?.length || 0) + (n.liked?.length || 0) > 1 ? `<span class="lnimg">${(n.images?.length || 0) + (n.liked?.length || 0)} ảnh</span>` : ''}</a>
    <div class="lbody"><div class="row between"><span class="lid">${esc(n.code)}</span>${statusTag(n, right)}</div>
      <h3><a href="#/pro/leads/${esc(n.id)}">${esc(n.homeType || 'Nhà ở')} · ${esc(n.title)}</a></h3>
      <p class="lloc">📍 ${esc([n.district, n.city].filter(Boolean).join(', ') || 'Chưa rõ khu vực')} · ${ago(n.ago)}</p>
      <dl class="lspec">${s.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${n.quote ? `<blockquote>${esc(n.quote)}</blockquote>` : ''}
      ${chips([...(n.needs || []), ...(n.priorities || [])].slice(0, 4))}
      <div class="row between lfoot">${n.closed ? `<small>${esc(n.closedWhy)}</small>` : `<small>${(n.images?.length || 0) + (n.liked?.length || 0)} ảnh · ${n.rooms?.length || 0} hạng mục</small>`}<a class="button small" href="#/pro/leads/${esc(n.id)}">Xem hồ sơ →</a></div></div></article>`;
}

function gallery(imgs = []) {
  if (!imgs.length) return '';
  const xs = imgs.slice(0, 7);
  return `<div class="lgallery n${Math.min(xs.length, 5)}">${xs.map((m, i) => `<a href="${esc(m.src)}" target="_blank" rel="noopener" class="${i === 0 ? 'big' : ''}"><img src="${esc(m.src)}" alt="${esc(m.label || '')}" loading="lazy"><span>${esc(m.label || 'Ảnh khách gửi')}</span></a>`).join('')}</div>`;
}

// Ảnh phong cách khách đã tick ♥ ở luồng phong cách — KTS nhìn là biết gu.
const likedGrid = (xs = []) => (xs.length ? `<h4>Ảnh khách đã tick ♥ (${xs.length})</h4><div class="lliked">${xs.map((x) => `<a href="${esc(x.src)}" target="_blank" rel="noopener"><img src="${esc(x.src)}" alt="${esc(x.caption || '')}" loading="lazy">${x.caption ? `<span>${esc(x.caption)}</span>` : ''}</a>`).join('')}</div>` : '');
// Cảm giác muốn có, bảng màu đã chọn, điều không thích, phong thủy/ngày sinh gia chủ.
const taste = (st) => {
  const rows = [['Muốn cảm thấy', st.feeling], ['Bảng màu chọn', st.palette ? `${esc(st.palette.label)} ${swatch(st.palette.colors)}` : null, true], ['Không thích', st.dislike?.length ? st.dislike.join(', ') : null], ['Phong thủy', st.fengshui]].filter(([, v]) => v);
  return rows.length ? `<dl class="lspec ltaste">${rows.map(([k, v, raw]) => `<div${k === 'Phong thủy' ? ' class="wide"' : ''}><dt>${k}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join('')}</dl>` : '';
};

// Toàn bộ hồ sơ khách (cột chính của trang chi tiết).
const FB_KIND = { space: 'Bố trí', style: 'Phong cách', render: 'Ảnh 3D', budget: 'Ước tính chi phí', experts: 'Chuyên gia', products: 'Sản phẩm', boq: 'Bóc tách' };
export function profileBody(n) {
  const st = n.styleInfo, sp = n.space;
  const sec = (title, body) => (body ? `<section class="card"><h3>${title}</h3>${body}</section>` : '');
  return `${gallery(n.images)}
  ${sec('Khách mô tả', n.quote ? `<blockquote>${esc(n.quote)}</blockquote>` : '')}
  ${sec('Nhà & gia đình', `<dl class="lspec">${[...specs(n), ...(n.homeRows || []).filter(([k]) => !specs(n).some(([s]) => s === k))].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`)}
  ${sec('Nhu cầu & ưu tiên', (n.needs?.length || n.priorities?.length || n.cats?.length) ? `${n.needs?.length ? `<h4>Cần làm</h4>${chips(n.needs)}` : ''}${n.cats?.length ? `<h4>Hạng mục</h4>${chips(n.cats)}` : ''}${n.priorities?.length ? `<h4>Ưu tiên</h4>${chips(n.priorities)}` : ''}` : '')}
  ${sec('Phong cách', st ? `${st.primary || st.secondary || st.colors?.length ? `<p><b>${esc(st.primary || '')}</b>${st.secondary ? `${st.primary ? ' + ' : ''}${esc(st.secondary)}` : ''} ${swatch(st.colors)}</p>` : ''}${likedGrid(n.liked)}${taste(st)}${st.materials?.length ? `<h4>Vật liệu</h4>${chips(st.materials)}` : ''}${st.rooms?.length ? `<ul class="lplain">${st.rooms.map((r) => `<li><b>${esc(r.room)}:</b> ${esc(r.tip)}</li>`).join('')}</ul>` : ''}`
    : n.style || n.liked?.length ? `${n.style ? `<p><b>${esc(n.style)}</b></p>` : ''}${likedGrid(n.liked)}${n.materials ? `<h4>Vật liệu mong muốn</h4><p>${esc(n.materials)}</p>` : ''}` : '')}
  ${sec('Mặt bằng & bố trí', sp ? `${sp.plan ? `<p>Mặt bằng: <b>${esc(sp.plan)}</b></p>` : ''}${sp.summary ? `<p>${esc(sp.summary)}</p>` : ''}${sp.option ? `<p>Phương án chọn: <b>${esc(sp.option)}</b>${sp.idea ? ` — ${esc(sp.idea)}` : ''}</p>` : ''}
    ${sp.changes?.length ? `<ul class="lplain">${sp.changes.map((x) => `<li><b>${esc(x.room)}:</b> ${esc(x.change)}</li>`).join('')}</ul>` : ''}${sp.issues?.length ? `<h4>Điểm cần chú ý</h4><ul class="lplain">${sp.issues.map((x) => `<li><b>${esc(x.title)}</b>${x.room ? ` (${esc(x.room)})` : ''}: ${esc(x.detail)}</li>`).join('')}</ul>` : ''}` : '')}
  ${sec('Phòng & phạm vi công việc', n.rooms?.length ? `<table class="tbl"><tr><th>Khu vực</th><th>Khách muốn</th></tr>${n.rooms.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td></tr>`).join('')}</table>` : '')}
  ${sec('Vật liệu mong muốn', n.materials && st ? `<p>${esc(n.materials)}</p>` : '')}
  ${sec('Khách đã phản hồi', n.feedback?.length ? `<ul class="lplain">${n.feedback.map((f) => `<li>${f.v > 0 ? '👍' : '👎'} ${esc(FB_KIND[f.kind] || f.kind)}${f.label ? ` · ${esc(f.label)}` : ''}${f.reason ? ` — ${esc(f.reason)}` : ''}</li>`).join('')}</ul>` : '')}
  ${sec('Ảnh tham khảo — khách ghi chú', n.references?.length ? `<ul class="lplain">${n.references.map((r) => `<li>${r.like ? `Thích: ${esc(r.like)}` : ''}${r.like && r.dislike ? ' · ' : ''}${r.dislike ? `Không thích: ${esc(r.dislike)}` : ''}</li>`).join('')}</ul>` : '')}
  ${sec('Hạng mục cần báo giá', n.items?.length ? `<table class="tbl"><tr><th>Phòng</th><th>Hạng mục</th><th>Thông số</th><th>SL</th></tr>${n.items.map((i) => `<tr><td>${esc(i.room || '')}</td><td>${esc(i.desc || '')}</td><td>${esc(i.spec || '')}</td><td>${i.qty ?? 'Cần xác nhận'} ${esc(i.unit || '')}</td></tr>`).join('')}</table>` : '')}
  ${sec('Cách làm việc với khách', n.habits ? `<dl class="lspec">${n.habits.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '')}`;
}

// Khối liên hệ: tên hiện; SĐT, email, địa chỉ che đến khi mở.
export function contactHtml(n) {
  const c = n.contact;
  if (!c) return '<p class="fine">Khách chưa để thông tin liên hệ — Flexfit sẽ kết nối.</p>';
  if (c.note) return `<p class="fine">${esc(c.note)}</p>`;
  const row = (k, v, masked) => (v ? `<div class="crow"><small>${k}</small><span>${masked ? `${esc(v)} <span class="lmask">đã che</span>` : esc(v)}</span></div>` : '');
  if (c.masked) return `${row('Khách', c.name || 'Khách hàng')}${row('Điện thoại', c.phone, true)}${row('Email', c.email, true)}${row('Mã giới thiệu', c.referralCode)}${row('Địa chỉ', c.address, true)}`;
  return `${row('Khách', c.name)}${c.phone ? `<div class="crow"><small>Điện thoại</small><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></div>` : ''}${row('Email', c.email)}${row('Mã giới thiệu', c.referralCode)}${row('Địa chỉ', c.address)}`;
}
