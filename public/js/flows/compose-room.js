import { toDataUrl, getBlob, fileUrl } from '../files.js';
import { COMPOSE_LIMIT as LIMIT } from '../tryon-guide.js';

// Ngân sách tính theo ký tự base64, còn dư cho metadata trong giới hạn 4,2 MiB.
async function photo(file, max, budget) {
  const url = await toDataUrl(file, max, budget).catch(() => null);
  if (!url) throw Error('Không đọc hoặc nén được ảnh. Hãy thử ảnh JPG hoặc PNG nhỏ hơn.');
  return url;
}
const part = (url) => ({ mimeType: 'image/jpeg', data: url.split(',')[1] });

export function openComposer(host, homeId, login, save, saved = []) {
  const d = document.createElement('div');
  d.dataset.home = homeId;
  d.className = 'jl-compose';
  d.setAttribute('aria-label', 'Phối nội thất');
  d.innerHTML = `
    <header><button class="exit" aria-label="Trở về sản phẩm">‹ Sản phẩm</button><h1>Phối nội thất</h1>
      <button class="history" disabled>Lịch sử</button></header>
    <div class="jc-scroll">
      <div class="jc-preview">
      <div class="jc-photo">
        <img class="jc-stage" alt="Ảnh phòng">
        <input hidden type="file" accept="image/*">
        <button class="upload">＋ Tải ảnh phòng của bạn</button>
        <small class="example">Ảnh mẫu</small>
        <div class="working" hidden><progress></progress>Đang phối nội thất…</div>
      </div>
      <div class="views"></div>
      </div>
      <div class="jc-options">
      <fieldset>
        <label>Loại không gian
          <select><option>Phòng khách</option><option>Phòng ngủ</option><option>Phòng ăn</option><option>Phòng bếp</option><option>Phòng làm việc</option><option>Phòng tắm</option><option>Khác</option></select>
        </label>
        <div class="jc-line"><strong>Ảnh phong cách</strong><small>Tuỳ chọn</small></div>
        <input hidden class="style" type="file" accept="image/*">
        <div class="jc-line"><button class="inspiration">＋ Thêm ảnh tham khảo</button><button class="clear" hidden>Bỏ ảnh</button></div>
      </fieldset>
      <div class="jc-line"><strong>Sản phẩm trong phòng</strong><small class="count"></small></div>
      <div class="picked"></div>
    <footer><small role="status"></small><button class="edit" hidden>Chỉnh sửa lại</button>
      <a class="button primary" hidden download>Tải ảnh</a><button class="go primary">Tạo phối cảnh</button></footer>
      </div>
    </div>
    <dialog class="jc-sheet" aria-label="Chọn sản phẩm">
      <header><button class="back" aria-label="Danh mục">‹</button><strong>Chọn sản phẩm</strong><button class="done">Xong</button></header>
      <input type="search" placeholder="Tìm tên hoặc mã sản phẩm" aria-label="Tìm sản phẩm">
      <div class="jc-groups"></div>
      <div class="filters"></div>
      <div class="jc-grid"></div>
      <div class="pages"><button class="prev">‹ Trước</button><small></small><button class="next">Sau ›</button></div>
      <div class="tray"></div>
    </dialog>
    <dialog class="jc-history" aria-label="Lịch sử phối phòng">
      <header><strong>Lịch sử phối phòng</strong><button>Đóng</button></header><div></div>
    </dialog>`;
  host.replaceChildren(d);
  const $ = (s) => d.querySelector(s);
  const stage = $('.jc-stage'), status = $('[role=status]'), search = $('input[type=search]');
  const sheet = $('.jc-sheet'), history = $('.jc-history'), grid = $('.jc-grid');
  const selected = new Map();
  let room, style, result, page = 1, seq = 0, busy = false, pending = 0, timer;

  function button(parent, title, click, item) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    if (item) {
      const img = document.createElement('img');
      img.src = item.img; img.alt = item.name;
      b.prepend(img);
      if (title && item.code) {
        const code = document.createElement('small');
        code.textContent = item.code;
        b.append(code);
      }
    }
    b.onclick = click;
    parent.append(b);
    return b;
  }

  function show(url) {
    stage.src = url || '/tryon/rooms/rough-living-room.jpg';
    $('.example').hidden = !!url;
    $('.views').replaceChildren();
    if (room && (style || result)) {
      for (const [label, src] of [['Ảnh gốc', room], ['Phong cách', style], ['Phối cảnh', result]]) {
        if (src) button($('.views'), label, () => show(src), { img: src, name: '' }).setAttribute('aria-pressed', src === url);
      }
    }
  }

  function ready() {
    $('.go').disabled = busy || pending > 0 || !room || selected.size < 2;
    $('.upload').disabled = $('.inspiration').disabled = $('.clear').disabled = busy || pending > 0;
    $('.history').disabled = busy || pending > 0 || !$('.jc-history div').childElementCount;
    $('.working').hidden = !busy;
    $('.picked').inert = busy;
  }

  function draw() {
    const finished = !!result;
    $('fieldset').hidden = $('.upload').hidden = $('.go').hidden = finished;
    $('.edit').hidden = $('a').hidden = !finished;
    $('.upload').textContent = room ? 'Đổi ảnh phòng' : '＋ Tải ảnh phòng của bạn';
    $('.inspiration').textContent = style ? 'Đổi ảnh tham khảo' : '＋ Thêm ảnh tham khảo';
    if (style && !room) {
      const thumb = document.createElement('img');
      thumb.src = style; thumb.alt = 'Phong cách';
      $('.inspiration').prepend(thumb);
    }
    $('.clear').hidden = !style;
    $('.count').textContent = selected.size + '/' + LIMIT + ' món';
    show(result || room);
    $('.picked').replaceChildren();
    $('.tray').replaceChildren();
    for (const p of selected.values()) {
      const b = button($('.picked'), p.name, () => toggle(p), p);
      b.title = p.name;
      b.disabled = finished;
      if (!finished) b.setAttribute('aria-label', 'Bỏ ' + p.name);
      const mini = button($('.tray'), '', () => toggle(p), p);
      mini.setAttribute('aria-label', 'Bỏ ' + p.name);
    }
    if (!finished && selected.size < LIMIT) {
      button($('.picked'), selected.size ? '＋ Thêm' : '＋ Chọn sản phẩm', () => {
        sheet.showModal(); groups();
      }).className = 'add';
    }
    const counter = document.createElement('strong');
    counter.textContent = selected.size ? selected.size + '/' + LIMIT + ' món' : 'Chọn từ 2 đến ' + LIMIT + ' món';
    $('.tray').prepend(counter);
    for (const b of grid.querySelectorAll('[data-id]')) b.setAttribute('aria-pressed', selected.has(b.dataset.id));
    if (finished) {
      $('a').download = 'phoi-phong.' + (result.match(/^data:image\/(png|jpeg|webp)/)?.[1] || 'png');
      $('a').href = result;
    } else {
      $('a').removeAttribute('href');
      status.textContent = !room ? 'Tải ảnh phòng để bắt đầu' : selected.size < 2 ? 'Chọn thêm ' + (2 - selected.size) + ' sản phẩm' : selected.size + ' món · 1 lượt AI';
    }
    ready();
  }

  function changed() { result = null; draw(); }
  $('.upload').onclick = () => $('input[type=file]').click();
  $('.inspiration').onclick = () => $('.style').click();
  $('.edit').onclick = () => {
    changed();
    $('.picked').scrollIntoView({ block: 'nearest' });
  };
  $('.history').onclick = () => history.showModal();
  $('.jc-history button').onclick = () => history.close();

  function remember(products, roomType, original, mood, output, docId, at = Date.now()) {
    const list = $('.jc-history div');
    const entry = button(list, roomType + ' · ' + products.length + ' món', async () => {
      if (docId) {
        const source = await getBlob(docId + '-compose').then(async (b) => b && JSON.parse(await b.text())).catch(() => null);
        if (!history.open) return;
        original = source?.room; mood = source?.style;
      }
      selected.clear();
      for (const p of products) selected.set(String(p.id), p);
      room = original; style = mood; result = output; $('select').value = roomType;
      history.close(); draw(); status.textContent = original ? 'Đã mở bản phối' : 'Tải lại ảnh phòng để chỉnh sửa.';
      d.scrollIntoView({ block: 'start' });
    }, { img: output, name: '' });
    const time = document.createElement('small');
    time.textContent = new Date(at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
    entry.append(document.createElement('br'), time);
    list.prepend(entry);
    if (list.childElementCount > 10) list.lastChild.remove();
  }

  function toggle(p) {
    const id = String(p.id);
    if (!selected.delete(id)) {
      if (selected.size >= LIMIT) { $('.tray strong').textContent = 'Đã đủ ' + LIMIT + ' món'; return; }
      selected.set(id, p);
    }
    changed();
  }

  for (const input of d.querySelectorAll('input[type=file]')) input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.value = ''; pending++; input.disabled = true; ready();
    try {
      if (input === $('.style')) style = await photo(file, 900, 540000);
      else room = await photo(file, 1536, 1450000);
      changed();
    } catch (e) {
      input.value = '';
      status.textContent = e.message;
    } finally { pending--; input.disabled = false; ready(); }
  };
  $('.clear').onclick = () => { style = null; $('.style').value = ''; changed(); };
  $('select').onchange = changed;

  const categories = {
    'Nội thất': ['Sofa', 'Bàn trà', 'Ghế thư giãn', 'Kệ tivi', 'Bàn ăn', 'Ghế ăn', 'Giường', 'Tủ quần áo', 'Tủ đầu giường'],
    'Hoàn thiện': ['Sàn gỗ', 'Gạch ốp', 'Gạch lát', 'Rèm cửa'],
    'Phòng tắm': ['Vòi chậu', 'Bồn cầu', 'Sen tắm', 'Bồn tắm'],
  };

  function browsing(active) {
    $('.jc-groups').hidden = active;
    for (const el of [grid, $('.filters'), $('.pages'), $('.back')]) el.hidden = !active;
    $('.jc-sheet header strong').textContent = active ? 'Chọn mẫu' : 'Danh mục sản phẩm';
  }
  function groups() {
    clearTimeout(timer); seq++; search.value = ''; browsing(false);
    $('.jc-groups').scrollTop = 0;
  }
  function choose(q) {
    clearTimeout(timer); search.value = q; catalog();
  }
  button($('.jc-groups'), 'Tất cả sản phẩm', () => choose(''));
  for (const [label, names] of Object.entries(categories)) {
    const title = document.createElement('strong');
    title.textContent = label;
    $('.jc-groups').append(title);
    for (const q of names) button($('.jc-groups'), q, () => choose(q));
  }
  for (const q of ['', ...Object.values(categories).flat()]) {
    button($('.filters'), q || 'Tất cả', () => choose(q)).className = 'chip';
  }
  $('.back').onclick = groups;
  $('.done').onclick = () => sheet.close();
  sheet.onclick = (e) => {
    if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top) sheet.close();
  };
  sheet.onclose = () => { clearTimeout(timer); seq++; };

  async function catalog(target = 1) {
    browsing(true);
    for (const b of $('.filters').children) {
      const active = b.textContent === (search.value.trim() || 'Tất cả');
      b.classList.toggle('on', active);
      if (active) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    const token = ++seq;
    grid.textContent = 'Đang tải…';
    $('.prev').disabled = $('.next').disabled = true;
    $('.pages small').textContent = '';
    try {
      const params = new URLSearchParams({ tryon: '1', page: target, q: search.value.trim() });
      const r = await fetch('/api/catalog?' + params);
      if (!r.ok) throw Error();
      const data = await r.json();
      if (token !== seq) return;
      page = data.page;
      grid.textContent = data.items.length ? '' : 'Không tìm thấy sản phẩm.';
      for (const p of data.items) {
        const b = button(grid, p.name, () => toggle(p), p);
        b.title = p.name;
        b.dataset.id = String(p.id);
        b.setAttribute('aria-pressed', selected.has(b.dataset.id));
      }
      grid.scrollTop = 0;
      $('.pages small').textContent = page + '/' + (data.pages || 1) + ' · ' + data.total + ' mẫu';
      $('.prev').disabled = page <= 1;
      $('.next').disabled = page >= data.pages;
    } catch {
      if (seq === token) { grid.textContent = ''; button(grid, 'Tải lại danh mục', () => catalog(target)); }
    }
  }
  search.oninput = () => { clearTimeout(timer); seq++; timer = setTimeout(catalog, 300); };
  $('.prev').onclick = () => catalog(page - 1);
  $('.next').onclick = () => catalog(page + 1);

  $('.go').onclick = async () => {
    busy = true; ready();
    for (const el of d.querySelectorAll('fieldset,.exit')) el.disabled = true;
    const products = [...selected.values()], roomType = $('select').value;
    try {
      status.textContent = 'Đang lấy ảnh sản phẩm…';
      const placements = [];
      const budget = Math.min(440000, Math.floor((4200000 - room.length - (style?.length || 0)) / products.length));
      // Tải theo nhóm nhỏ để tránh giải mã 10 ảnh lớn cùng lúc trên điện thoại.
      for (let i = 0; i < products.length; i += 3) {
        placements.push(...await Promise.all(products.slice(i, i + 3).map(async (p) => {
          const r = await fetch('/api/img?id=' + encodeURIComponent(p.id), { signal: AbortSignal.timeout(20000) });
          if (!r.ok) throw Error('Không tải được ảnh ' + p.name);
          return { productName: p.name.slice(0, 180), productImage: part(await photo(await r.blob(), 640, budget)) };
        })));
      }
      const meta = { homeId, room: roomType, products: products.map(({ id, name, supplierKey }) => ({ id, name, supplierKey })) };
      const body = JSON.stringify({ kind: 'compose', roomType, roomImage: part(room), styleImage: style && part(style), placements, meta });
      if (new Blob([body]).size > 4.2 * 1024 * 1024) throw Error('Ảnh quá lớn. Thử giảm kích thước ảnh phòng hoặc bỏ ảnh phong cách.');
      status.textContent = 'Đang phối ' + products.length + ' món…';
      const send = async () => {
        const r = await fetch('/api/render?mode=tryon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(125000) });
        return [r, await r.json().catch(() => ({}))];
      };
      let [r, data] = await send();
      if (r.status === 401 && data.error === 'login_required') {
        if (!await login() || !d.isConnected) throw Error('Bạn cần đăng nhập để tạo ảnh.');
        [r, data] = await send();
      }
      if (!r.ok || !data.imageDataUrl) throw Error(data.message || 'Chưa tạo được ảnh. Hãy thử lại.');
      result = data.imageDataUrl;
      remember(products, roomType, room, style, result);
      draw(); d.scrollIntoView({ block: 'start' });
      status.textContent = 'Đang lưu…';
      try {
        await save({ blob: await (await fetch(result)).blob(), products, room: roomType, logId: data.logId, sources: { room, style } });
        status.textContent = 'Đã lưu vào hồ sơ nhà.';
      } catch { status.textContent = 'Chưa lưu được. Bạn hãy tải ảnh về.'; }
    } catch (e) { status.textContent = e.name === 'TimeoutError' ? 'Quá thời gian chờ. Hãy thử lại.' : e.message; }
    finally {
      busy = false; ready();
      for (const el of d.querySelectorAll('fieldset,.exit')) el.disabled = false;
    }
  };
  $('.exit').onclick = () => { location.hash = '/tryon'; };
  changed();

  async function restoreHistory() {
    for (const item of saved.slice(-10)) {
      const url = await fileUrl(item.docId).catch(() => null);
      if (!d.isConnected) return;
      if (url) remember(item.products, item.room, null, null, url, item.docId, item.at);
    }
    ready();
  }
  restoreHistory();
}
