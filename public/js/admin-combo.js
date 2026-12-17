// Quản trị JEGA — Tab "Combo" (#/admin/combos):
// bộ theo phòng, ghép combo theo căn, duyệt bài NCC, đặt voucher thay NCC, cập nhật giá, công tắc hiện trên trang chủ, rent_reference.
import * as S from './store.js';
import { A } from './actions.js';
import { api, msgOf, net } from './api.js';
// Vận hành (ops): duyệt/sửa combo NCC gửi, xem voucher; voucher mới, cài đặt, giá thuê, cập nhật giá là của admin (D3).
const OPS = () => !net.me?.roles?.includes('admin');
import { LOCATIONS } from './data.js';
import { esc, btn, attr } from './ui.js';
import { refreshComboHomeFlag } from './flows/home.js';
import {
  UNIT_TYPES, ROOMS, ROOM_LABEL, TIERS, TIER_LABEL, DELIVERY_OPTIONS,
  formatVnd, formatShortDate, comboThumb,
} from './combo-rules.js';

export const AC = {
  tab: 'sets',         // sets | bundles | vouchers | settings
  statusFilter: '',    // '' | pending | live | rejected | hidden
  draftSet: null,      // dữ liệu đang thêm / sửa bộ
  bundleSup: 'moho',   // NCC đang chọn khi ghép combo căn
  bundleUnit: '1pn',
  bundlePick: [],      // mảng set_id đang ghép
  vScope: 'bundle',
  busy: false,
};

let reloadAdmin = () => {};
export function bindReload(fn) { reloadAdmin = fn; }

// ---------- Hành động quản trị Combo ----------
A.adComboTab = ({ tab }) => { AC.tab = tab; S.touch('ui'); return {}; };
A.adComboStatus = ({ value }) => { AC.statusFilter = value || ''; S.touch('ui'); return {}; };

A.adComboToggleHome = async ({ value }) => {
  const on = value === true || value === 'true';
  const r = await api('admin/combos/settings', { method: 'PUT', body: { showOnHome: on } });
  if (!r.ok) return { msg: msgOf(r) };
  S.ui.comboShowOnHome = on;
  refreshComboHomeFlag();
  return reloadAdmin(on ? 'Đã bật cột "Trọn gói, dọn vào ngay" trên trang chủ.' : 'Đã ẩn cột combo trên trang chủ.');
};

A.adComboThresholds = async ({ roomLowMax, roomMidMax, bathLowMax, bathMidMax }) => {
  const r = await api('admin/combos/settings', {
    method: 'PUT',
    body: {
      roomLowMax: Number(roomLowMax), roomMidMax: Number(roomMidMax),
      bathLowMax: Number(bathLowMax), bathMidMax: Number(bathMidMax),
    },
  });
  return r.ok ? reloadAdmin('Đã lưu ngưỡng xếp mức và tính lại mức combo.') : { msg: msgOf(r) };
};

A.adComboRefreshPrices = async () => {
  AC.busy = true; S.touch('ui');
  const r = await api('admin/combos/refresh-prices', { method: 'POST', body: {} });
  AC.busy = false;
  if (!r.ok) { S.touch('ui'); return { msg: msgOf(r) }; }
  return reloadAdmin(`Đã cập nhật giá: thành công ${r.data.updated}/${r.data.total} bộ (lỗi ${r.data.failed})${r.data.skipped ? ` · còn ${r.data.skipped} bộ chưa kịp làm, bấm lại để làm tiếp` : ''}.`);
};

A.adComboParseUrl = async ({ url }) => {
  if (!url) return { msg: 'Dán đường dẫn sản phẩm trước nhé.' };
  AC.busy = true; S.touch('ui');
  const r = await api('admin/combos/parse-url', { method: 'POST', body: { url } });
  AC.busy = false;
  if (!r.ok) { S.touch('ui'); return { msg: msgOf(r) }; }
  const it = r.data.item;
  AC.draftSet = {
    ...(AC.draftSet || {}),
    name: it.name || '', room: it.room || 'khach', image: it.image || '', images: it.images || [],
    priceVnd: it.priceVnd || '', listPriceVnd: it.listPriceVnd || '',
    sourceUrl: it.sourceUrl || url, description: it.description || '',
    itemsText: (it.items || []).map((x) => [x.name, x.qty || 1, x.size || ''].join(' | ')).join('\n'),
    tierAuto: it.tier || 'tieu_chuan',
  };
  S.touch('ui');
  return { msg: 'Đã lấy thông tin từ link. Kiểm tra rồi bấm Lưu.' };
};

A.adComboEditSet = ({ set }) => {
  AC.draftSet = {
    id: set.id, supplierKey: set.supplierKey, supplierName: set.supplierName,
    name: set.name, room: set.room, image: set.image, images: set.images,
    priceVnd: set.priceVnd || '', listPriceVnd: set.listPriceVnd || '',
    tierOverride: set.tierOverride || '', deliveryDays: set.deliveryDays || 7,
    sourceUrl: set.sourceUrl || '', description: set.description || '', status: set.status || 'live',
    itemsText: (set.items || []).map((x) => [x.name, x.qty || 1, x.size || ''].join(' | ')).join('\n'),
  };
  S.touch('ui');
  return {};
};
A.adComboNewSet = () => { AC.draftSet = {}; S.touch('ui'); return {}; };
A.adComboCancelSet = () => { AC.draftSet = null; S.touch('ui'); return {}; };

A.adComboSaveSet = async (f) => {
  const items = String(f.itemsText || '').split(/\r?\n/).map((line) => {
    const [name, qty, size] = line.split('|').map((x) => (x || '').trim());
    return name ? { name, qty: Number(qty) || 1, size: size || '' } : null;
  }).filter(Boolean);
  const body = {
    id: f.id || undefined,
    supplierKey: f.supplierKey || 'moho', supplierName: f.supplierName || f.supplierKey || 'MOHO',
    room: f.room || 'khach', name: f.name, image: f.image || '',
    priceVnd: Number(f.priceVnd) || null, listPriceVnd: Number(f.listPriceVnd) || null,
    tierOverride: f.tierOverride || null, deliveryDays: Number(f.deliveryDays) || 7,
    sourceUrl: f.sourceUrl || '', description: f.description || '', status: f.status || 'live',
    items,
  };
  const r = await api(f.id ? `admin/combos/sets/${encodeURIComponent(f.id)}` : 'admin/combos/sets', { method: f.id ? 'PUT' : 'POST', body });
  if (!r.ok) return { msg: msgOf(r) };
  AC.draftSet = null;
  return reloadAdmin('Đã lưu bộ theo phòng.');
};

A.adComboReviewSet = async ({ id, approve, reason }) => {
  const ok = approve === true || approve === 'true';
  const r = await api(`admin/combos/sets/${encodeURIComponent(id)}/review`, { method: 'POST', body: { approve: ok, reason: reason || '' } });
  return r.ok ? reloadAdmin(ok ? 'Đã duyệt — bộ combo hiện cho khách.' : 'Đã trả lại và gửi email cho NCC.') : { msg: msgOf(r) };
};

A.adComboBundleSup = ({ value }) => { AC.bundleSup = value || 'moho'; AC.bundlePick = []; S.touch('ui'); return {}; };
A.adComboBundleUnit = ({ value }) => { AC.bundleUnit = value || '1pn'; S.touch('ui'); return {}; };
A.adComboBundleAddSet = ({ setId }) => { if (setId) AC.bundlePick = [...AC.bundlePick, setId]; S.touch('ui'); return {}; };
A.adComboBundleRemSet = ({ idx }) => { AC.bundlePick = AC.bundlePick.filter((_, i) => i !== Number(idx)); S.touch('ui'); return {}; };

A.adComboSaveBundle = async ({ name, unitType, tierOverride, deliveryDays }) => {
  if (!AC.bundlePick.length) return { msg: 'Chọn ít nhất 1 bộ phòng của NCC trước khi lưu.' };
  const r = await api('admin/combos/bundles', {
    method: 'POST',
    body: { name, unitType: unitType || AC.bundleUnit, setIds: AC.bundlePick, tierOverride: tierOverride || null, deliveryDays: Number(deliveryDays) || 7, status: 'live' },
  });
  if (!r.ok) return { msg: msgOf(r) };
  AC.bundlePick = [];
  return reloadAdmin('Đã tạo combo theo căn.');
};

A.adComboReviewBundle = async ({ id, approve, reason }) => {
  const ok = approve === true || approve === 'true';
  const r = await api(`admin/combos/bundles/${encodeURIComponent(id)}/review`, { method: 'POST', body: { approve: ok, reason: reason || '' } });
  return r.ok ? reloadAdmin(ok ? 'Đã duyệt combo căn.' : 'Đã trả lại combo căn.') : { msg: msgOf(r) };
};

A.adComboVScope = ({ value }) => { AC.vScope = value || 'bundle'; S.touch('ui'); return {}; };
A.adComboSaveVoucher = async ({ scope, refId, kind, value, conditions, validDays }) => {
  const r = await api('admin/combos/vouchers', {
    method: 'POST',
    body: { scope, refId, kind, value: Number(value) || 0, conditions: conditions || '', validDays: Number(validDays) || 30 },
  });
  return r.ok ? reloadAdmin('Đã lưu voucher ưu đãi.') : { msg: msgOf(r) };
};

A.adComboSaveRent = async ({ province, unitType, emptyRentVnd, furnishedRentVnd, note }) => {
  const r = await api('admin/combos/rent-reference', {
    method: 'PUT',
    body: { province, unitType, emptyRentVnd: Number(emptyRentVnd) || null, furnishedRentVnd: Number(furnishedRentVnd) || null, note: note || '' },
  });
  return r.ok ? reloadAdmin('Đã lưu giá thuê tham chiếu.') : { msg: msgOf(r) };
};

// ---------- Hiển thị ----------
const ST = { live: ['Đang hiện', 'ok'], pending: ['Chờ duyệt', 'warn'], rejected: ['Trả lại', 'bad'], hidden: ['Đã ẩn', ''], draft: ['Nháp', ''] };

function renderSetsTab(d) {
  const list = AC.statusFilter ? d.allSets.filter((s) => s.status === AC.statusFilter) : d.allSets;
  const pendingN = d.allSets.filter((s) => s.status === 'pending').length;
  const ds = AC.draftSet;
  return `
    <div class="row between">
      <div class="chips">
        ${[['', `Tất cả (${d.allSets.length})`], ['pending', `Chờ duyệt (${pendingN})`], ['live', 'Đang hiện'], ['rejected', 'Trả lại'], ['hidden', 'Đã ẩn']]
          .map(([k, l]) => `<button type="button" class="chip ${AC.statusFilter === k ? 'on' : ''}" data-a="adComboStatus" data-args="${attr({ value: k })}">${l}</button>`).join('')}
      </div>
      ${btn('+ Thêm bộ mới', 'adComboNewSet', {}, 'small primary')}
    </div>

    ${ds ? `<div class="card">
      <div class="row between"><h3>${ds.id ? 'Sửa bộ theo phòng' : 'Thêm bộ theo phòng'}</h3>${btn('Đóng', 'adComboCancelSet', {}, 'tiny ghost')}</div>
      <form data-form="adComboParseUrl" class="row"><input name="url" placeholder="Dán link sản phẩm MOHO / SHOME / website NCC…" value="${esc(ds.sourceUrl || '')}" style="flex:1"><button class="small" ${AC.busy ? 'disabled' : ''}>${AC.busy ? 'Đang lấy…' : 'Tự lấy thông tin'}</button></form>
      <form data-form="adComboSaveSet" class="mini" style="margin-top:10px">
        ${ds.id ? `<input type="hidden" name="id" value="${esc(ds.id)}">` : ''}
        <div class="grid2">
          <label>Tên bộ <input name="name" required value="${esc(ds.name || '')}"></label>
          <label>Phòng <select name="room">${ROOMS.map((r) => `<option value="${r.id}" ${ds.room === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
          <label>Mã NCC <input name="supplierKey" required value="${esc(ds.supplierKey || 'moho')}" placeholder="moho / shome"></label>
          <label>Tên NCC <input name="supplierName" value="${esc(ds.supplierName || 'MOHO')}"></label>
          <label>Giá bán (VNĐ) <input name="priceVnd" type="number" min="0" value="${esc(ds.priceVnd || '')}"></label>
          <label>Giá gốc (VNĐ) <input name="listPriceVnd" type="number" min="0" value="${esc(ds.listPriceVnd || '')}"></label>
          <label>Ghi đè mức tiền <select name="tierOverride"><option value="">Tự tính theo giá</option>${TIERS.map((t) => `<option value="${t.id}" ${ds.tierOverride === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
          <label>Giao hàng (ngày) <input name="deliveryDays" type="number" min="1" max="60" value="${esc(ds.deliveryDays || 7)}"></label>
          <label>Link ảnh <input name="image" value="${esc(ds.image || '')}"></label>
          <label>Trạng thái <select name="status">${Object.entries(ST).map(([k, [l]]) => `<option value="${k}" ${(ds.status || 'live') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <label>Link nguồn sản phẩm <input name="sourceUrl" value="${esc(ds.sourceUrl || '')}"></label>
        <label>Danh sách món (mỗi dòng: Tên món | SL | Kích thước) <textarea name="itemsText" rows="4" placeholder="Sofa 1m8 | 1 | 180x80cm">${esc(ds.itemsText || '')}</textarea></label>
        <div class="row end"><button class="primary">Lưu bộ</button></div>
      </form>
    </div>` : ''}

    <div class="mini" style="margin-top:12px">
      ${list.map((s) => `<div class="card cb-ad-card">
        <img src="${esc(comboThumb(s.image))}" alt="" loading="lazy" decoding="async">
        <div>
          <div class="row between">
            <div><b>${esc(s.name)}</b> <span class="tag ${ST[s.status]?.[1] || ''}">${ST[s.status]?.[0] || s.status}</span></div>
            <div class="row">${btn('Sửa', 'adComboEditSet', { set: s }, 'tiny ghost')}</div>
          </div>
          <p class="fine">${esc(s.supplierName)} · ${esc(s.roomLabel)} · <b>${formatVnd(s.priceVnd)}</b>${s.listPriceVnd ? ` <s>${formatVnd(s.listPriceVnd)}</s>` : ''} · Mức: <b>${esc(s.tierLabel)}</b>${s.tierOverride ? ' (ghi đè)' : ''} · ${s.itemCount} món · Giao ${s.deliveryDays} ngày · Voucher: ${esc(s.voucher?.label || '')}</p>
          ${s.rejectReason ? `<p class="warnline">Lý do trả lại: ${esc(s.rejectReason)}</p>` : ''}
          ${s.status === 'pending' ? `<div class="row" style="margin-top:6px">
            ${btn('✓ Duyệt hiện cho khách', 'adComboReviewSet', { id: s.id, approve: true }, 'small primary')}
            <form data-form="adComboReviewSet" class="row"><input type="hidden" name="id" value="${esc(s.id)}"><input type="hidden" name="approve" value="false"><input name="reason" required placeholder="Lý do trả lại…" style="width:200px"><button class="small danger">Trả lại</button></form>
          </div>` : ''}
        </div>
      </div>`).join('') || '<p class="fine">Không có bộ nào.</p>'}
    </div>`;
}

function renderBundlesTab(d) {
  const supSets = d.allSets.filter((s) => s.supplierKey.toLowerCase() === AC.bundleSup.toLowerCase() && s.room !== 'tam');
  const picked = AC.bundlePick.map((id) => d.allSets.find((s) => s.id === id)).filter(Boolean);
  const sumPrice = picked.reduce((a, s) => a + (Number(s.priceVnd) || 0), 0);
  return `
    <div class="card">
      <h3>Ghép combo theo căn (cùng 1 NCC)</h3>
      <div class="grid2">
        <label>Nhà cung cấp
          <select data-a="adComboBundleSup">${d.suppliers.map((s) => `<option value="${esc(s.key)}" ${AC.bundleSup === s.key ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        </label>
        <label>Loại căn
          <select data-a="adComboBundleUnit">${UNIT_TYPES.map((u) => `<option value="${u.id}" ${AC.bundleUnit === u.id ? 'selected' : ''}>${esc(u.label)}</option>`).join('')}</select>
        </label>
      </div>
      <div style="margin:8px 0"><small class="fine">Bấm để thêm bộ vào combo:</small>
        <div class="chips" style="margin-top:4px">${supSets.map((s) => `<button type="button" class="chip" data-a="adComboBundleAddSet" data-args="${attr({ setId: s.id })}">+ ${esc(s.roomLabel)}: ${esc(s.name.slice(0, 34))} (${formatVnd(s.priceVnd)})</button>`).join('') || '<span class="fine">NCC này chưa có bộ phòng khách/ngủ/ăn.</span>'}</div>
      </div>
      ${picked.length ? `<div class="known" style="margin:8px 0">
        <b>Đã chọn (${picked.length} bộ · Tổng ${formatVnd(sumPrice)}):</b>
        <div class="chips" style="margin-top:6px">${picked.map((s, i) => `<button type="button" class="chip on" data-a="adComboBundleRemSet" data-args="${attr({ idx: i })}">${esc(s.roomLabel)}: ${esc(s.name.slice(0, 28))} ✕</button>`).join('')}</div>
      </div>` : ''}
      <form data-form="adComboSaveBundle" class="row" style="margin-top:8px;flex-wrap:wrap">
        <input type="hidden" name="unitType" value="${esc(AC.bundleUnit)}">
        <input name="name" placeholder="Tên combo (để trống tự đặt)" style="flex:1;min-width:200px">
        <select name="tierOverride"><option value="">Mức tự tính</option>${TIERS.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}</select>
        <input name="deliveryDays" type="number" min="1" max="60" value="7" style="width:90px" aria-label="Ngày giao">
        <button class="primary small">Lưu combo căn</button>
      </form>
    </div>

    <div class="mini" style="margin-top:12px">
      ${d.bundles.map((b) => `<div class="card">
        <div class="row between">
          <div><b>${esc(b.name)}</b> <span class="tag">${esc(b.unitLabel)}</span> <span class="tag">${esc(b.tierLabel)}</span> <span class="tag ${ST[b.status]?.[1] || ''}">${ST[b.status]?.[0] || b.status}</span></div>
          <b>${formatVnd(b.priceVnd)}</b>
        </div>
        <p class="fine">${esc(b.supplierName)} · ${b.sets.map((s) => `${esc(s.roomLabel)}: ${esc(s.name)}`).join(' + ')} · Voucher: ${esc(b.voucher?.label || '')}</p>
        ${b.status === 'pending' ? `<div class="row">${btn('✓ Duyệt combo căn', 'adComboReviewBundle', { id: b.id, approve: true }, 'small primary')}
          <form data-form="adComboReviewBundle" class="row"><input type="hidden" name="id" value="${esc(b.id)}"><input type="hidden" name="approve" value="false"><input name="reason" required placeholder="Lý do trả lại…"><button class="small danger">Trả lại</button></form></div>` : ''}
      </div>`).join('')}
    </div>`;
}

function renderVouchersTab(d) {
  const opts = AC.vScope === 'bundle'
    ? d.bundles.map((b) => [b.id, `${b.unitLabel} · ${b.name}`])
    : AC.vScope === 'set'
      ? d.allSets.map((s) => [s.id, `${s.roomLabel} · ${s.name}`])
      : d.suppliers.map((s) => [s.key, `Toàn hãng ${s.name}`]);
  return `
    ${OPS() ? '<p class="fine">Tạo voucher do admin làm.</p>' : `<div class="card">
      <h3>Đặt voucher ưu đãi thay mặt NCC</h3>
      <form data-form="adComboSaveVoucher" class="mini">
        <div class="grid2">
          <label>Phạm vi áp dụng
            <select name="scope" data-a="adComboVScope">
              <option value="bundle" ${AC.vScope === 'bundle' ? 'selected' : ''}>Theo combo căn</option>
              <option value="set" ${AC.vScope === 'set' ? 'selected' : ''}>Theo bộ từng phòng</option>
              <option value="supplier" ${AC.vScope === 'supplier' ? 'selected' : ''}>Theo cả hãng NCC</option>
            </select>
          </label>
          <label>Đối tượng <select name="refId" required>${opts.map(([id, l]) => `<option value="${esc(id)}">${esc(l)}</option>`).join('')}</select></label>
          <label>Loại ưu đãi <select name="kind"><option value="amount">Giảm số tiền (VNĐ)</option><option value="percent">Giảm phần trăm (%)</option><option value="pending">Chuyên viên báo sau (4h)</option></select></label>
          <label>Giá trị (VNĐ hoặc %) <input name="value" type="number" min="0" placeholder="VD: 1500000 hoặc 5"></label>
          <label>Điều kiện ngắn <input name="conditions" placeholder="Áp dụng đơn đặt cọc trong 30 ngày"></label>
          <label>Hạn dùng (ngày) <input name="validDays" type="number" min="1" max="365" value="30"></label>
        </div>
        <div class="row end"><button class="primary small">Lưu voucher</button></div>
      </form>
    </div>`}
    <table class="tbl" style="margin-top:12px">
      <tr><th>Phạm vi</th><th>Đối tượng</th><th>Ưu đãi</th><th>Điều kiện</th><th>Hạn</th><th>Người đặt</th></tr>
      ${d.vouchers.map((v) => `<tr><td>${esc(v.scope)}</td><td><code>${esc(v.refId)}</code></td><td><b>${esc(v.label)}</b></td><td>${esc(v.conditions || '—')}</td><td>${v.validDays} ngày</td><td>${esc(v.setBy)}</td></tr>`).join('') || '<tr><td colspan="6" class="fine">Chưa đặt voucher nào (đang dùng mặc định "Ưu đãi riêng cho khách Flexfit").</td></tr>'}
    </table>`;
}

function renderSettingsTab(d) {
  const th = d.settings.thresholds;
  return `
    <div class="card">
      <h3>Ngưỡng xếp mức tiền (VNĐ)</h3>
      <form data-form="adComboThresholds" class="mini">
        <div class="grid2">
          <label>Phòng khách/ngủ/ăn — Tiết kiệm dưới <input name="roomLowMax" type="number" value="${th.room.lowMax}"></label>
          <label>Phòng khách/ngủ/ăn — Tiêu chuẩn tối đa <input name="roomMidMax" type="number" value="${th.room.midMax}"></label>
          <label>Nhà tắm (SHOME) — Tiết kiệm dưới <input name="bathLowMax" type="number" value="${th.bath.lowMax}"></label>
          <label>Nhà tắm (SHOME) — Tiêu chuẩn tối đa <input name="bathMidMax" type="number" value="${th.bath.midMax}"></label>
        </div>
        <div class="row end"><button class="primary small">Lưu ngưỡng & tính lại mức</button></div>
      </form>
    </div>

    <div class="card" style="margin-top:12px">
      <h3>Bảng giá thuê tham chiếu (tỉnh × loại căn — dùng cho chế độ Cho thuê)</h3>
      <form data-form="adComboSaveRent" class="mini">
        <div class="grid2">
          <label>Tỉnh/thành <select name="province" required>${LOCATIONS.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>
          <label>Loại căn <select name="unitType">${UNIT_TYPES.map((u) => `<option value="${u.id}">${esc(u.label)}</option>`).join('')}</select></label>
          <label>Giá thuê căn trống / tháng (VNĐ) <input name="emptyRentVnd" type="number" min="0" step="500000" placeholder="VD: 6500000"></label>
          <label>Giá thuê có nội thất / tháng (VNĐ) <input name="furnishedRentVnd" type="number" min="0" step="500000" placeholder="VD: 9500000"></label>
        </div>
        <label>Ghi chú nguồn <input name="note" placeholder="VD: Khảo sát chung cư Q9 tháng 11/2026"></label>
        <div class="row end"><button class="primary small">Lưu giá thuê tham chiếu</button></div>
      </form>
      <table class="tbl" style="margin-top:10px">
        <tr><th>Tỉnh/thành</th><th>Loại căn</th><th>Căn trống</th><th>Có nội thất</th><th>Ghi chú</th></tr>
        ${d.rentReference.map((r) => `<tr><td>${esc(r.province)}</td><td>${esc(r.unitType)}</td><td>${formatVnd(r.emptyRentVnd)}</td><td>${formatVnd(r.furnishedRentVnd)}</td><td><small>${esc(r.note || '')}</small></td></tr>`).join('') || '<tr><td colspan="5" class="fine">Chưa nhập số liệu — khách tự nhập trên giao diện.</td></tr>'}
      </table>
    </div>`;
}

export function renderAdminCombos(d) {
  const on = d.settings?.showOnHome === true;
  return `
    <div class="row between">
      <h1>Combo trọn gói ${d.pendingCount ? `<span class="tag warn">${d.pendingCount} chờ duyệt</span>` : ''}</h1>
      <div class="row">
        <a class="button small ghost" href="#/combo" target="_blank">Xem trang khách ↗</a>
        ${OPS() ? '' : `<button type="button" class="small" data-a="adComboRefreshPrices" ${AC.busy ? 'disabled' : ''}>${AC.busy ? 'Đang cập nhật giá…' : 'Cập nhật giá'}</button>`}
      </div>
    </div>

    ${OPS() ? '' : `<div class="card row between" style="margin-bottom:12px">
      <div>
        <b>Hiện nhánh combo trên trang chủ</b>
        <p class="fine" style="margin:2px 0 0">Khi tắt: chỉ truy cập qua link <code>#/combo</code>. Khi bật: trang chủ hiện cột thứ 3 "Trọn gói, dọn vào ngay".</p>
      </div>
      <label class="check"><input type="checkbox" ${on ? 'checked' : ''} data-a="adComboToggleHome"> ${on ? 'Đang BẬT' : 'Đang TẮT'}</label>
    </div>`}

    <div class="seg tabs" role="tablist">
      ${[['sets', `Bộ theo phòng (${d.allSets.length})`], ['bundles', `Combo theo căn (${d.bundles.length})`], ['vouchers', `Voucher (${d.vouchers.length})`], ...(OPS() ? [] : [['settings', 'Ngưỡng & Giá thuê']])]
        .map(([k, l]) => `<button type="button" role="tab" class="${AC.tab === k ? 'on' : ''}" data-a="adComboTab" data-args="${attr({ tab: k })}">${l}</button>`).join('')}
    </div>

    ${AC.tab === 'sets' ? renderSetsTab(d) : AC.tab === 'bundles' ? renderBundlesTab(d) : AC.tab === 'vouchers' ? renderVouchersTab(d) : OPS() ? renderSetsTab(d) : renderSettingsTab(d)}
  `;
}
