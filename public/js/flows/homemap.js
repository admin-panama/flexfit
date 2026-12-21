// Bản đồ tổ ấm — dashboard theo ngày sinh gia chủ, hiện dưới kết quả phong cách.
// La bàn hướng tốt/xấu (cung phi), năm làm nhà (Kim Lâu/Hoang Ốc/Tam Tai), vật liệu & con số hợp mệnh, thần số học.
// Khách lowtech: chữ ngắn, nhiều hình (la bàn, ô màu, số lớn). Thiếu ngày sinh/giới tính → điền ngay tại chỗ.
import { esc, attr } from '../ui.js';
import { DIR_ORDER, dobText } from '../destiny.js';

const SHORT = { N: 'B', NE: 'ĐB', E: 'Đ', SE: 'ĐN', S: 'N', SW: 'TN', W: 'T', NW: 'TB' };

// Ô nhập ngày sinh dương lịch (3 ô số) + giới tính + nút Xem. Một form: không vẽ lại giữa lúc khách đang gõ.
// Dùng chung cho màn phong thủy và thẻ mời ở kết quả.
export function dobInputs(f = {}, idp = 'dob', cta = 'Xem', cls = 'primary') {
  const dob = f.dob || {}, g = f.gender;
  const box = (k, ph, max, w) => `<input id="${idp}-${k}" name="${k}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="${String(max).length}" autocomplete="off" required placeholder="${ph}" aria-label="${ph}" value="${esc(dob[k] ?? '')}" data-msg="Bạn điền đủ ngày, tháng, năm sinh nhé." style="--w:${w}">`;
  const radio = (v, l) => `<label class="chip ${g === v ? 'on' : ''}"><input type="radio" name="g" value="${v}" ${g === v ? 'checked' : ''}>${l}</label>`;
  return `<form class="dob" data-form="styleDob"><div class="dob-row">${box('d', 'Ngày', 31, '76px')}<span>/</span>${box('m', 'Tháng', 12, '84px')}<span>/</span>${box('y', 'Năm', 2015, '96px')}</div>
    <div class="chips dob-g">${radio('male', 'Nam')}${radio('female', 'Nữ')}</div><button class="${cls}">${cta}${cls.includes('primary') ? ' →' : ''}</button></form>`;
}
const genderChips = (g) => `<div class="chips dob-g">${[['male', 'Nam'], ['female', 'Nữ']].map(([v, l]) => `<button class="chip ${g === v ? 'on' : ''}" aria-pressed="${g === v}" data-a="styleDob" data-args="${attr({ k: 'g', value: v })}">${l}</button>`).join('')}</div>`;

// La bàn 8 hướng: xanh = tốt, đỏ = xấu. Bắc ở trên.
function compass(kua) {
  const R = 100, c = 110, pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [c + r * Math.cos(a), c + r * Math.sin(a)].map((v) => v.toFixed(1)).join(' '); };
  const wedges = DIR_ORDER.map((d, i) => {
    const s = kua.dirs[d], a0 = i * 45 - 22.5, a1 = i * 45 + 22.5;
    const [lx, ly] = pt(i * 45, 70).split(' '), [sx, sy] = pt(i * 45, 46).split(' ');
    const [starFirst, ...starRest] = String(s.good ? s.star : 'Cân nhắc').split(/\s+/);
    return `<g class="${s.good ? 'good' : 'bad'}"><path d="M ${c} ${c} L ${pt(a0, R)} A ${R} ${R} 0 0 1 ${pt(a1, R)} Z"/>
      <text x="${lx}" y="${ly}" class="cd">${SHORT[d]}</text><text x="${sx}" y="${sy}" class="cs"><tspan x="${sx}" dy="-4">${esc(starFirst || '')}</tspan><tspan x="${sx}" dy="9">${esc(starRest.join(' '))}</tspan></text></g>`;
  }).join('');
  return `<svg class="hm-compass" viewBox="0 0 220 220" role="img" aria-label="La bàn hướng tốt: ${esc(kua.good.join(', '))}">${wedges}<circle cx="${c}" cy="${c}" r="22" class="hub"/><text x="${c}" y="${c + 4}" class="hubt">${esc(kua.cung)}</text></svg>`;
}

const yearRow = (y) => `<div class="hm-year ${y.ok ? 'ok' : 'warn'}"><div><b>${y.year}</b><small>${esc(y.canChi)} · ${y.age} tuổi</small></div>
  <span class="hm-badge">${y.ok ? '✓ Tuổi đẹp' : '💡 Nên nhờ chuyên gia tư vấn'}</span></div>`;

export function homeMap(x, fs) {
  if (!x) return '';
  const k = x.kua, y0 = x.years[0], h = x.home;
  const chips = [`Tuổi ${x.animal}`, k ? `Cung ${k.cung}` : null, k ? k.group : null, `Số ${x.life.n}`].filter(Boolean);
  const dirTile = k
    ? `<div class="hm-tile hm-dir"><h4>Hướng hợp tuổi</h4><div class="hm-dir-in">${compass(k)}
        <ul class="hm-place">${k.place.map((p) => `<li class="${p.why === 'Tuyệt Mệnh' ? 'bad' : ''}"><span>${esc(p.what)}</span><b>${esc(p.dir)}</b></li>`).join('')}</ul></div></div>`
    : `<div class="hm-tile hm-dir need"><h4>Hướng hợp tuổi</h4><p>Gia chủ là:</p>${genderChips(null)}</div>`;
  return `<section class="hm" aria-label="Bản đồ tổ ấm">
    <header class="hm-hero">
      <div><small class="eyebrow">Bản đồ tổ ấm</small><h3>${esc(x.canChi)} <span>· ${esc(x.nap.name)}</span></h3>
        <p class="hm-sub">${dobText(x.dob)} · âm ${x.lunar.day}/${x.lunar.month}${x.lunar.leap ? ' nhuận' : ''} · <i>${esc(x.nap.mean)}</i></p>
        <div class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></div>
    </header>
    <div class="hm-grid">
      ${dirTile}
      <div class="hm-tile hm-years"><h4>Năm làm nhà</h4>${x.years.map(yearRow).join('')}
        <p class="fine">${y0.ok ? 'Năm nay hợp để sửa sang, làm nội thất.' : 'Nếu gia đình coi trọng phong tục, bạn có thể chọn ngày phù hợp hoặc mượn tuổi người thân để an tâm khởi công.'}</p>
        <button class="hm-cta" data-a="ctaPro" data-args="${attr({ type: 'architect', from: 'homemap' })}">Nhờ Flexfit tư vấn chọn ngày đẹp →</button></div>
      <div class="hm-tile hm-mat"><h4>Hợp mệnh ${esc(x.element)}</h4>
        ${fs ? `<span class="sw">${fs.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span>` : ''}
        <dl><div><dt>Vật liệu</dt><dd>${esc(h.materials.join(', '))}</dd></div><div><dt>Hình khối</dt><dd>${esc(h.shape)}</dd></div>
        <div><dt>Điểm nhấn</dt><dd>${esc(h.decor)}</dd></div><div><dt>Số may mắn</dt><dd class="hm-nums">${h.numbers.map((n) => `<b>${n}</b>`).join('')}</dd></div></dl></div>
      <div class="hm-tile hm-life"><h4>Thần số học</h4><div class="hm-life-in"><b class="hm-num">${x.life.n}</b><div><strong>${esc(x.life.title)}</strong><p>${esc(x.life.tip)}</p></div></div></div>
    </div>
    <p class="fine hm-note">Theo quan niệm dân gian — để tham khảo.</p>
  </section>`;
}

// Chưa có ngày sinh: thẻ mời nhập ngay tại kết quả (không bắt quay lại bước cũ).
export function homeMapInvite(f) {
  return `<section class="hm hm-invite"><div><small class="eyebrow">Bản đồ tổ ấm</small><h3>Ngày sinh gia chủ?</h3><p class="hm-sub">Thêm ngày sinh để xem màu và hướng hợp mệnh</p></div>${dobInputs(f, 'hmi', 'Xem bản đồ')}</section>`;
}
