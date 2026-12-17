// Cổng NCC — "Combo của tôi" (#/pro/combos):
// 1. Dán link sản phẩm (1 link/dòng) → tự điền thẻ → kiểm tra phòng, ngày giao, ưu đãi → Gửi duyệt.
// 2. Hoặc "Tự nhập": tải ảnh, nhập tên, giá, danh sách món.
// 3. "Gợi ý combo căn" khi NCC đã có nhiều bộ phòng.
// 4. Ô "Tra mã voucher": nhập mã JG-XXXXXX → xem khách & combo → bấm "Đã dùng".
import * as S from './store.js';
import { A } from './actions.js';
import { api, msgOf } from './api.js';
import { validate, toDataUrl } from './files.js';
import { esc, btn, attr } from './ui.js';
import { UNIT_TYPES, ROOMS, DELIVERY_OPTIONS, formatVnd } from './combo-rules.js';

export const PC = {
  loaded: false, loading: false, data: null, err: null,
  importing: false, drafts: [], manualOpen: false, manualImg: '',
  voucherQuery: '', voucherHit: null, voucherErr: '',
  suggestOpen: false, suggestUnit: '1pn', suggestPick: [],
};

export async function load(force = false) {
  if (PC.loading || (PC.loaded && !force)) return;
  PC.loading = true; PC.err = null;
  const r = await api('pro/combos');
  PC.loading = false;
  if (r.ok) { PC.data = r.data; PC.loaded = true; }
  else PC.err = msgOf(r);
  S.touch('ui');
}

// ---------- Tra mã & đánh dấu Đã dùng ----------
A.proVoucherLookup = async ({ code }) => {
  const c = String(code || '').trim().toUpperCase();
  PC.voucherQuery = c; PC.voucherHit = null; PC.voucherErr = '';
  if (!c) { S.touch('ui'); return { msg: 'Nhập mã voucher cần tra nhé.' }; }
  const r = await api(`pro/vouchers/${encodeURIComponent(c)}`);
  if (r.ok) PC.voucherHit = r.data.voucher;
  else PC.voucherErr = msgOf(r);
  S.touch('ui');
  return {};
};

A.proVoucherRedeem = async ({ code }) => {
  const r = await api(`pro/vouchers/${encodeURIComponent(code)}/redeem`, { method: 'POST', body: {} });
  if (!r.ok) return { msg: msgOf(r) };
  if (PC.voucherHit && PC.voucherHit.code === code) {
    PC.voucherHit.status = 'redeemed';
    PC.voucherHit.redeemedAt = r.data.redeemedAt;
  }
  await load(true);
  return { msg: `Đã đánh dấu mã ${code} là Đã dùng.` };
};

// ---------- Bước 1: Dán nhiều link sản phẩm ----------
A.proComboImport = async ({ urls }) => {
  if (!urls || !String(urls).trim()) return { msg: 'Dán ít nhất 1 đường dẫn sản phẩm combo nhé.' };
  PC.importing = true; S.touch('ui');
  const r = await api('pro/combos/import-urls', { method: 'POST', body: { urls } });
  PC.importing = false;
  if (!r.ok) { S.touch('ui'); return { msg: msgOf(r) }; }
  PC.drafts = (r.data.items || []).map((it, idx) => ({
    key: 'd-' + Date.now() + '-' + idx,
    ...it,
    deliveryDays: it.deliveryDays || 7,
    voucherKind: 'amount',
    voucherValue: '',
    validDays: 30,
  }));
  S.touch('ui');
  return { msg: `Đã đọc ${PC.drafts.filter((x) => x.ok).length}/${PC.drafts.length} đường dẫn.` };
};

A.proComboSubmitDraft = async (f) => {
  const d = PC.drafts.find((x) => x.key === f.draftKey) || {};
  const voucher = f.voucherValue && Number(f.voucherValue) > 0
    ? { kind: f.voucherKind || 'amount', value: Number(f.voucherValue), validDays: Number(f.validDays) || 30, conditions: f.voucherCond || '' }
    : null;
  const r = await api('pro/combos/sets', {
    method: 'POST',
    body: {
      name: f.name || d.name, room: f.room || d.room || 'khach',
      priceVnd: Number(f.priceVnd || d.priceVnd), listPriceVnd: Number(f.listPriceVnd || d.listPriceVnd) || null,
      deliveryDays: Number(f.deliveryDays) || 7,
      image: f.image || d.image || '', images: d.images || (f.image ? [f.image] : []),
      items: d.items || [], sourceUrl: d.sourceUrl || '', description: d.description || '',
      voucher,
    },
  });
  if (!r.ok) return { msg: msgOf(r) };
  PC.drafts = PC.drafts.filter((x) => x.key !== f.draftKey);
  await load(true);
  return { msg: 'Đã gửi duyệt bộ combo. Flexfit sẽ duyệt và thông báo cho bạn.' };
};

A.proComboDropDraft = ({ key }) => { PC.drafts = PC.drafts.filter((x) => x.key !== key); S.touch('ui'); return {}; };

// ---------- Tự nhập (khi chưa có link) ----------
A.proComboManualToggle = () => { PC.manualOpen = !PC.manualOpen; S.touch('ui'); return {}; };
A.proComboManualImg = async ({ files }) => {
  const f = files?.[0]; if (!f) return {};
  const err = validate(f); if (err) return { msg: err };
  const data = await toDataUrl(f, 1400, 300_000).catch(() => null);
  if (!data) return { msg: 'Không đọc được ảnh.' };
  const r = await api('pro/media', { method: 'POST', body: { data } });
  if (!r.ok) return { msg: msgOf(r) };
  PC.manualImg = r.data.url;
  S.touch('ui');
  return { msg: 'Đã tải ảnh bộ combo.' };
};
A.proComboManualSubmit = async (f) => {
  const items = String(f.itemsText || '').split(/\r?\n/).map((l) => {
    const [name, qty, size] = l.split('|').map((x) => (x || '').trim());
    return name ? { name, qty: Number(qty) || 1, size: size || '' } : null;
  }).filter(Boolean);
  const voucher = f.voucherValue && Number(f.voucherValue) > 0
    ? { kind: f.voucherKind || 'amount', value: Number(f.voucherValue), validDays: Number(f.validDays) || 30 }
    : null;
  const r = await api('pro/combos/sets', {
    method: 'POST',
    body: {
      name: f.name, room: f.room || 'khach', priceVnd: Number(f.priceVnd), listPriceVnd: Number(f.listPriceVnd) || null,
      deliveryDays: Number(f.deliveryDays) || 7, image: PC.manualImg || f.image || '', items, voucher,
    },
  });
  if (!r.ok) return { msg: msgOf(r) };
  PC.manualOpen = false; PC.manualImg = '';
  await load(true);
  return { msg: 'Đã gửi duyệt bộ combo.' };
};

// ---------- Gợi ý combo căn ----------
A.proComboSuggestToggle = () => { PC.suggestOpen = !PC.suggestOpen; S.touch('ui'); return {}; };
A.proComboSuggestPick = ({ setId }) => {
  const cur = new Set(PC.suggestPick);
  if (cur.has(setId)) cur.delete(setId); else cur.add(setId);
  PC.suggestPick = [...cur]; S.touch('ui'); return {};
};
A.proComboSuggestSubmit = async ({ unitType, name }) => {
  const r = await api('pro/combos/bundles', { method: 'POST', body: { unitType, name, setIds: PC.suggestPick } });
  if (!r.ok) return { msg: msgOf(r) };
  PC.suggestOpen = false; PC.suggestPick = [];
  await load(true);
  return { msg: 'Đã gửi gợi ý combo căn cho Flexfit duyệt.' };
};

const ST = { pending: ['Chờ duyệt', 'warn'], live: ['Đang hiện', 'ok'], rejected: ['Bị trả lại', 'bad'], hidden: ['Đã ẩn', ''] };

export function renderProCombos() {
  if (!PC.loaded && !PC.loading) load();
  if (PC.loading && !PC.data) return '<p class="fine">Đang tải Combo của tôi…</p>';
  if (PC.err) return `<p class="notice">${esc(PC.err)}</p>`;
  const d = PC.data || { sets: [], bundles: [], recentVouchers: [] };
  const vh = PC.voucherHit;

  return `
    <div class="row between"><h1>Combo của tôi</h1>${btn('Tải lại', 'proReload', {}, 'small ghost')}</div>

    <section class="card">
      <h3>Tra mã voucher</h3>
      <form data-form="proVoucherLookup" class="row">
        <input name="code" value="${esc(PC.voucherQuery)}" placeholder="Nhập mã VD: JG-AB12CD" required style="max-width:260px">
        <button class="primary small">Tra mã</button>
      </form>
      ${PC.voucherErr ? `<p class="warnline" style="margin-top:8px">${esc(PC.voucherErr)}</p>` : ''}
      ${vh ? `<div class="known" style="margin-top:10px">
        <div class="row between">
          <b>${esc(vh.code)} · ${esc(vh.snapshot?.label || 'Ưu đãi Flexfit')}</b>
          <span class="tag ${vh.status === 'valid' ? 'ok' : vh.status === 'redeemed' ? '' : 'bad'}">${vh.status === 'valid' ? 'Còn hiệu lực' : vh.status === 'redeemed' ? 'Đã dùng' : 'Hết hạn'}</span>
        </div>
        <p style="margin:4px 0">Khách: <b>${esc(vh.customerName)}</b>${vh.customerPhone ? ` · ${esc(vh.customerPhone)}` : ''}${vh.province ? ` · ${esc(vh.province)}` : ''}</p>
        <p class="fine" style="margin:2px 0">Combo: <b>${esc(vh.comboName)}</b> · Nhận ngày ${new Date(vh.issuedAt).toLocaleDateString('vi-VN')} · Hạn ${new Date(vh.expiresAt).toLocaleDateString('vi-VN')}</p>
        ${vh.status === 'valid' ? `<div class="row" style="margin-top:6px">${btn('✓ Đánh dấu Đã dùng', 'proVoucherRedeem', { code: vh.code }, 'small primary')}${vh.requestId ? `<a class="button small ghost" href="#/pro/leads/${esc(vh.requestId)}?from=req">Xem lead</a>` : ''}</div>` : ''}
      </div>` : ''}
    </section>

    <section class="card cb-ncc-import" style="margin-top:12px">
      <div class="row between">
        <h3>Đăng combo mới (xong trong 2 phút)</h3>
        <button type="button" class="small ghost" data-a="proComboManualToggle">${PC.manualOpen ? 'Đóng tự nhập' : 'Tự nhập (không có link)'}</button>
      </div>
      <form data-form="proComboImport" class="mini">
        <label>Bước 1: Dán link sản phẩm combo trên web của bạn (mỗi dòng 1 link)
          <textarea name="urls" rows="3" placeholder="https://webcuaban.vn/products/combo-phong-khach-..."></textarea>
        </label>
        <div class="row"><button class="primary small" ${PC.importing ? 'disabled' : ''}>${PC.importing ? 'Đang lấy thông tin…' : 'Lấy thông tin tự động'}</button></div>
      </form>

      ${PC.drafts.length ? `<div class="mini">
        <h4>Bước 2–3: Kiểm tra thông tin và bấm Gửi duyệt</h4>
        ${PC.drafts.map((dr) => !dr.ok ? `<div class="notice">${esc(dr.sourceUrl)}: ${esc(dr.error)} ${btn('Bỏ', 'proComboDropDraft', { key: dr.key }, 'tiny ghost')}</div>`
          : `<form data-form="proComboSubmitDraft" class="cb-ncc-draft">
              <input type="hidden" name="draftKey" value="${esc(dr.key)}">
              <div class="cb-ad-card">
                ${dr.image ? `<img src="${esc(dr.image)}" alt="">` : '<div style="width:92px;height:70px;background:var(--surface-soft);border-radius:8px"></div>'}
                <div class="grid2">
                  <label>Tên bộ <input name="name" required value="${esc(dr.name || '')}"></label>
                  <label>Phòng <select name="room">${ROOMS.map((r) => `<option value="${r.id}" ${dr.room === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></label>
                  <label>Giá bán (VNĐ) <input name="priceVnd" type="number" required value="${esc(dr.priceVnd || '')}"></label>
                  <label>Thời gian giao <select name="deliveryDays">${DELIVERY_OPTIONS.map((n) => `<option value="${n}" ${dr.deliveryDays === n ? 'selected' : ''}>${n} ngày</option>`).join('')}</select></label>
                  <label>Ưu đãi khách Flexfit
                    <div class="row"><select name="voucherKind" style="width:110px"><option value="amount">Giảm đ</option><option value="percent">Giảm %</option></select>
                    <input name="voucherValue" type="number" min="0" placeholder="VD: 500000 hoặc 5"></div>
                  </label>
                  <label>Hạn voucher (ngày) <input name="validDays" type="number" min="1" max="365" value="30"></label>
                </div>
              </div>
              <div class="row end">${btn('Bỏ', 'proComboDropDraft', { key: dr.key }, 'tiny ghost')}<button class="primary small">Gửi duyệt</button></div>
            </form>`).join('')}
      </div>` : ''}

      ${PC.manualOpen ? `<form data-form="proComboManualSubmit" class="cb-ncc-draft">
        <h4>Tự nhập bộ combo</h4>
        <div class="grid2">
          <label>Tên bộ <input name="name" required placeholder="VD: Combo Phòng Khách Bắc Âu"></label>
          <label>Phòng <select name="room">${ROOMS.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join('')}</select></label>
          <label>Giá bán (VNĐ) <input name="priceVnd" type="number" required placeholder="12500000"></label>
          <label>Giá gốc (VNĐ) <input name="listPriceVnd" type="number" placeholder="Không bắt buộc"></label>
          <label>Thời gian giao <select name="deliveryDays">${DELIVERY_OPTIONS.map((n) => `<option value="${n}" ${n === 7 ? 'selected' : ''}>${n} ngày</option>`).join('')}</select></label>
          <label>Ưu đãi khách Flexfit <div class="row"><select name="voucherKind" style="width:105px"><option value="amount">Giảm đ</option><option value="percent">Giảm %</option></select><input name="voucherValue" type="number" min="0" placeholder="VD: 500000"></div></label>
        </div>
        <div class="row">
          <label class="button small">Tải ảnh đại diện<input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="proComboManualImg"></label>
          ${PC.manualImg ? `<img src="${esc(PC.manualImg)}" alt="" style="height:44px;border-radius:6px">` : ''}
        </div>
        <label>Danh sách món (mỗi dòng: Tên món | SL | Kích thước) <textarea name="itemsText" rows="3" placeholder="Sofa 1m8 | 1 | 180x80cm"></textarea></label>
        <div class="row end"><button class="primary small">Gửi duyệt</button></div>
      </form>` : ''}
    </section>

    <section class="card" style="margin-top:12px">
      <div class="row between">
        <h3>Bộ combo đã đăng (${d.sets.length})</h3>
        ${d.sets.length >= 2 ? btn(PC.suggestOpen ? 'Đóng gợi ý' : 'Gợi ý combo căn', 'proComboSuggestToggle', {}, 'small ghost') : ''}
      </div>
      ${PC.suggestOpen ? `<form data-form="proComboSuggestSubmit" class="cb-ncc-draft" style="margin:8px 0">
        <div class="grid2">
          <label>Loại căn <select name="unitType">${UNIT_TYPES.map((u) => `<option value="${u.id}">${esc(u.label)}</option>`).join('')}</select></label>
          <label>Tên combo gợi ý <input name="name" placeholder="Để trống tự đặt"></label>
        </div>
        <div class="chips">${d.sets.map((s) => `<button type="button" class="chip ${PC.suggestPick.includes(s.id) ? 'on' : ''}" data-a="proComboSuggestPick" data-args="${attr({ setId: s.id })}">${esc(s.roomLabel)}: ${esc(s.name.slice(0, 30))}</button>`).join('')}</div>
        <div class="row end"><button class="primary small">Gửi gợi ý combo căn</button></div>
      </form>` : ''}
      ${d.sets.map((s) => `<div class="vrow between">
        <div><b>${esc(s.name)}</b> <small class="fine">${esc(s.roomLabel)} · ${formatVnd(s.priceVnd)} · Giao ${s.deliveryDays} ngày</small>
          ${s.rejectReason ? `<div class="warnline">Lý do trả lại: ${esc(s.rejectReason)}</div>` : ''}</div>
        <span class="tag ${ST[s.status]?.[1] || ''}">${ST[s.status]?.[0] || s.status}</span>
      </div>`).join('') || '<p class="fine">Bạn chưa đăng bộ combo nào.</p>'}
    </section>
  `;
}
