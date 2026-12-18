// Luồng Tính giá sơ bộ từ bản vẽ 3D (ảnh phối cảnh hoặc PDF) — tham chiếu trực tiếp bảng đơn giá Flexfit bên Dự toán ngân sách.
import * as S from '../store.js';
import { SCOPES, LEVELS, px } from '../data.js';
import { ESTIMATE3D_CATALOG, catalogByKey, computeEstimate3D } from '../estimate3d-rates.js';
import { esc, btn, attr, money, approx, img, fileImg, icon } from '../ui.js';
import { A, addFiles } from '../actions.js';
import { getBlob, toDataUrl } from '../files.js';
import { pdfMeta, pdfToImages } from '../pdf-image.js';
import { nextStep } from '../cta.js';
import { ensureSession } from '../api.js';
import { needLogin, trialOk, useTrial, sessionLost } from '../gate.js';

const MAX_FILES = 15;
const RAW_PDF_MAX_BYTES = 3 * 1024 * 1024; // PDF ≤ 3 MB gửi thẳng 1 file gốc lên AI; > 3 MB tự tách trang nén ảnh & chia lô.
const MAX_PDF_PAGES = 100;
const MAX_BATCH_FILES = 8;
const MAX_BATCH_B64 = 3_100_000;
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const ROOM_PRESETS = ['Phòng khách', 'Bếp & ăn', 'Phòng ngủ chính', 'Phòng ngủ 2', 'Phòng tắm', 'Sảnh vào', 'Toàn nhà'];
// Ảnh thu nhỏ trang 1 PDF chỉ giữ trên RAM (không ghi vào localStorage).
const pdfThumbs = new Map();

const E3D_SCOPES = ['furniture', 'finishing', 'renovation'];
const stateOf = (h = S.home()) => {
  const st = (h.flows.estimate3d ||= {
    step: 'upload', level: 'balance', scopes: ['furniture', 'finishing'], docIds: [], items: [], note: '', summary: '', detectedStyle: '', estimatedArea: null, warnings: [], analyzedAt: null,
  });
  st.scopes ||= ['furniture', 'finishing'];
  return st;
};

function syncSaved(h, st, { auto = true } = {}) {
  if (!st.items?.length) return null;
  const r = computeEstimate3D(st.items, st.level);
  const label = `Giá sơ bộ từ 3D · ${LEVELS[r.level].label} · ${approx(r.total)}`;
  return S.saveResult('estimate3d', {
    level: r.level, total: r.total, levels: r.levels, activeCount: r.activeCount,
    summary: st.summary, detectedStyle: st.detectedStyle, items: r.items,
  }, label, { auto, home: h });
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function docToPayloads(doc, onProgress) {
  const blob = await getBlob(doc.id);
  if (!blob) return { payloads: [], note: '' };
  if (doc.type === 'application/pdf' || /\.pdf$/i.test(doc.name || '')) {
    if (blob.size <= RAW_PDF_MAX_BYTES) {
      const buf = await blob.arrayBuffer();
      return { payloads: [{ name: doc.name, mime: 'application/pdf', data: bytesToBase64(new Uint8Array(buf)) }], note: '' };
    }
    const res = await pdfToImages(blob, MAX_PDF_PAGES, 1360, onProgress);
    const payloads = [];
    for (const imgFile of res.files) {
      const dataUrl = await toDataUrl(imgFile, 1360, 340_000);
      if (dataUrl) payloads.push({ name: imgFile.name, mime: 'image/jpeg', data: dataUrl.split(',')[1] });
    }
    const note = res.truncated ? `PDF “${doc.name}” có ${res.totalPages} trang — đã đọc ${res.files.length} trang đầu.` : '';
    return { payloads, note };
  }
  const dataUrl = await toDataUrl(blob, 1500, 420_000);
  if (!dataUrl) return { payloads: [], note: '' };
  return { payloads: [{ name: doc.name, mime: 'image/jpeg', data: dataUrl.split(',')[1] }], note: '' };
}

function splitBatches(payloads) {
  const batches = [];
  let cur = [], curSize = 0;
  for (const p of payloads) {
    const sz = p.data.length;
    if (cur.length && (cur.length >= MAX_BATCH_FILES || curSize + sz > MAX_BATCH_B64)) {
      batches.push(cur);
      cur = [];
      curSize = 0;
    }
    cur.push(p);
    curSize += sz;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

const normKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function mergeBatchItems(allItems) {
  const byKey = new Map();
  for (const it of allItems) {
    const k = `${normKey(it.room)}|${it.rateKey}|${normKey(it.name)}`;
    const prev = byKey.get(k);
    if (!prev) byKey.set(k, { ...it });
    else {
      if ((it.qty || 0) > (prev.qty || 0)) prev.qty = it.qty;
      if ((it.confidence || 0) > (prev.confidence || 0)) prev.confidence = it.confidence;
      if (it.spec && !prev.spec) prev.spec = it.spec;
    }
  }
  return [...byKey.values()].map((it, idx) => ({ ...it, id: `e3d-${idx + 1}` }));
}

A.e3dUpload = async ({ files }) => {
  const list = Array.from(files || []);
  if (!list.length) return {};
  const h = S.home(), st = stateOf(h);
  const remain = Math.max(0, MAX_FILES - (st.docIds?.length || 0));
  if (!remain) return { msg: `Tối đa ${MAX_FILES} tệp cho mỗi lần tính.` };
  const picked = list.slice(0, remain);
  const { ok, errs } = await addFiles(picked, 'perspective', { maxMb: 0 }, h);
  if (ok.length) {
    st.pdfPages ||= {};
    for (let i = 0; i < ok.length; i++) {
      const d = ok[i], raw = picked[i];
      if (raw && (raw.type === 'application/pdf' || /\.pdf$/i.test(raw.name || ''))) {
        try {
          const meta = await pdfMeta(raw, 480);
          st.pdfPages[d.id] = meta.pages;
          if (meta.thumb) pdfThumbs.set(d.id, meta.thumb);
        } catch {}
      }
    }
    S.mutate('Tải bản vẽ 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
      st.docIds = [...(st.docIds || []), ...ok.map((d) => d.id)].slice(0, MAX_FILES);
      st.error = '';
    });
  }
  const extra = list.length > remain ? `Chỉ nhận tối đa ${MAX_FILES} tệp.` : '';
  const msg = [...errs, extra].filter(Boolean).join(' ');
  return { msg: msg || (ok.length ? `Đã thêm ${ok.length} tệp 3D.` : '') };
};

A.e3dRemove = ({ id }) => {
  const st = stateOf();
  S.mutate('Bỏ tệp 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.docIds = (st.docIds || []).filter((x) => x !== id);
  });
  return {};
};

A.e3dClear = () => {
  const st = stateOf();
  S.mutate('Xóa danh sách tệp 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.docIds = [];
    st.error = '';
  });
  return {};
};

A.e3dScope = ({ scope }) => {
  if (!E3D_SCOPES.includes(scope)) return {};
  const st = stateOf();
  S.mutate(`${st.scopes.includes(scope) ? 'Bỏ' : 'Chọn'} hạng mục ${SCOPES[scope].label}`, { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.scopes = st.scopes.includes(scope) ? st.scopes.filter((s) => s !== scope) : [...st.scopes, scope];
  });
  return {};
};

A.e3dNote = ({ value }) => {
  const st = stateOf();
  st.note = String(value || '').slice(0, 400);
  S.persist();
  return {};
};

A.e3dStep = ({ step }) => {
  const st = stateOf();
  st.step = step === 'result' && st.items?.length ? 'result' : 'upload';
  st.error = '';
  S.touch();
  return {};
};

A.e3dAnalyze = async () => {
  const h = S.home(), st = stateOf(h);
  const docs = (st.docIds || []).map((id) => h.docs.find((d) => d.id === id)).filter(Boolean);
  if (!docs.length) return { msg: 'Bạn hãy tải ít nhất 1 ảnh 3D hoặc PDF trước nhé.' };
  if (!st.scopes?.length) return { msg: 'Bạn hãy chọn ít nhất 1 hạng mục muốn tính nhé.' };
  const trial = trialOk('estimate3d');
  if (!trial) {
    const blocked = needLogin('estimate3d', () => A.e3dAnalyze());
    if (blocked) return blocked;
  } else {
    await ensureSession();
  }
  S.ui.e3dBusy = true;
  S.ui.e3dProgress = 'Đang chuẩn bị bản vẽ 3D…';
  st.error = '';
  S.touch();
  try {
    const payloads = [];
    const extraWarnings = [];
    for (const d of docs) {
      const { payloads: ps, note } = await docToPayloads(d, (i, total) => {
        if (i === 1 || i % 4 === 0 || i === total) {
          S.ui.e3dProgress = `Đang chuẩn bị bản vẽ 3D (trang ${i}/${total})…`;
          S.touch();
        }
      });
      payloads.push(...ps);
      if (note) extraWarnings.push(note);
    }
    if (!payloads.length) throw new Error('Không đọc được tệp 3D đã tải. Bạn hãy thử tải lại nhé.');
    const batches = splitBatches(payloads);
    const allItems = [], summaries = [], styles = [], warnings = [...extraWarnings];
    let estimatedArea = null;
    for (let bi = 0; bi < batches.length; bi++) {
      S.ui.e3dProgress = batches.length > 1
        ? `Đang đọc bản vẽ 3D và bóc tách hạng mục (phần ${bi + 1}/${batches.length})…`
        : 'Đang đọc bản vẽ 3D và bóc tách hạng mục…';
      S.touch();
      const res = await fetch('/api/estimate3d/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: batches[bi],
          scopes: st.scopes,
          note: st.note || '',
          area: h.facts.areaApartment?.value || h.facts.areaWork?.value || null,
          homeType: h.facts.homeType?.value || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data?.error === 'login_required') {
        S.ui.e3dBusy = false;
        S.ui.e3dProgress = '';
        S.touch();
        return (await sessionLost('estimate3d', () => A.e3dAnalyze())) || {};
      }
      if (!res.ok) throw new Error(data?.message || `Chưa phân tích được bản vẽ 3D (${res.status}).`);
      if (Array.isArray(data.items)) allItems.push(...data.items);
      if (data.summary) summaries.push(data.summary);
      if (data.detectedStyle) styles.push(data.detectedStyle);
      if (data.estimatedArea && !estimatedArea) estimatedArea = data.estimatedArea;
      if (Array.isArray(data.warnings)) warnings.push(...data.warnings);
    }
    if (trial) useTrial('estimate3d');
    const merged = batches.length > 1 ? mergeBatchItems(allItems) : allItems;
    if (!merged.length) {
      throw new Error('Chưa nhận diện được hạng mục nội thất rõ ràng từ bản vẽ này. Bạn hãy thử ảnh phối cảnh rõ hơn nhé.');
    }
    const rooms = [...new Set(merged.map((i) => i.room))];
    const unifiedSummary = batches.length > 1
      ? `Đã đọc toàn bộ ${payloads.length} trang/ảnh 3D, bóc tách ${merged.length} hạng mục cho ${rooms.length} không gian (${rooms.slice(0, 6).join(', ')}${rooms.length > 6 ? '…' : ''}).`
      : (summaries[0] || `Đã nhận diện ${merged.length} hạng mục từ bản vẽ 3D.`);
    const cleanWarnings = [...new Set(warnings)]
      .filter((w) => batches.length <= 1 || !/mới chỉ hiển thị|chưa có ảnh 3D chi tiết/i.test(w))
      .slice(0, 4);
    S.mutate('Tính giá sơ bộ từ 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
      st.items = merged;
      st.summary = unifiedSummary;
      st.detectedStyle = styles[0] || '';
      st.estimatedArea = estimatedArea;
      st.warnings = cleanWarnings;
      st.analyzedAt = Date.now();
      st.step = 'result';
      st.error = '';
      syncSaved(h, st, { auto: true });
    });
    S.track('value', 'estimate3d', { home: h.id, count: merged.length });
    S.ui.scrollTo = '#e3d-result';
    return { msg: `Đã bóc tách ${merged.length} hạng mục từ bản vẽ 3D.` };
  } catch (e) {
    st.error = e?.message || 'Có lỗi khi phân tích bản vẽ 3D. Bạn thử lại nhé.';
    return { msg: st.error };
  } finally {
    S.ui.e3dBusy = false;
    S.ui.e3dProgress = '';
    S.touch();
  }
};

A.e3dLevel = ({ level }) => {
  if (!LEVELS[level]) return {};
  const h = S.home(), st = stateOf(h);
  S.mutate(`Đổi dòng vật liệu sang ${LEVELS[level].label}`, { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.level = level;
    syncSaved(h, st, { auto: true });
  });
  return {};
};

A.e3dToggle = ({ id, value }) => {
  const h = S.home(), st = stateOf(h);
  const item = (st.items || []).find((i) => i.id === id);
  if (!item) return {};
  S.mutate(`${value ? 'Bật' : 'Tắt'} hạng mục ${item.name}`, { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    item.on = !!value;
    syncSaved(h, st, { auto: true });
  });
  return {};
};

A.e3dQty = ({ id, value }) => {
  const h = S.home(), st = stateOf(h);
  const item = (st.items || []).find((i) => i.id === id);
  if (!item) return {};
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return {};
  S.mutate(`Đổi khối lượng ${item.name}`, { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    item.qty = Math.round(n * 10) / 10;
    item.qtyBasis = 'Khách tự điều chỉnh';
    syncSaved(h, st, { auto: true });
  });
  return {};
};

A.e3dRemoveItem = ({ id }) => {
  const h = S.home(), st = stateOf(h);
  S.mutate('Xóa hạng mục 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.items = (st.items || []).filter((i) => i.id !== id);
    if (!st.items.length) st.step = 'upload';
    else syncSaved(h, st, { auto: true });
  });
  return {};
};

A.e3dAddItem = ({ room, rateKey, qty, name }) => {
  const cat = catalogByKey(rateKey);
  if (!cat) return { msg: 'Chưa chọn loại hạng mục.' };
  const h = S.home(), st = stateOf(h);
  const q = Number(qty);
  const cleanQty = Number.isFinite(q) && q > 0 ? Math.round(q * 10) / 10 : cat.defaultQty;
  S.mutate(`Thêm hạng mục ${name || cat.label}`, { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    st.items = [...(st.items || []), {
      id: S.uid('e3d'),
      room: String(room || '').trim().slice(0, 40) || 'Phòng khách',
      rateKey: cat.key,
      name: String(name || '').trim().slice(0, 80) || cat.label,
      spec: '',
      unit: cat.unit,
      qty: cleanQty,
      qtyBasis: 'Khách tự thêm',
      confidence: 1,
      on: true,
    }];
    syncSaved(h, st, { auto: true });
  });
  return { msg: `Đã thêm “${name || cat.label}”.` };
};

A.e3dSave = () => {
  const h = S.home(), st = stateOf(h);
  if (!st.items?.length) return { msg: 'Chưa có bảng giá để lưu.' };
  let total = 0;
  S.mutate('Lưu giá sơ bộ từ 3D', { via: 'button', target: 'Tính giá sơ bộ từ 3D' }, () => {
    const v = syncSaved(h, st, { auto: false });
    total = v?.data?.total || 0;
    if (total > 0) S.setFact('budgetHint', approx(total), 'user', { note: `Từ bảng tính giá sơ bộ 3D (${LEVELS[st.level].label})` }, h);
  });
  S.track('save', 'estimate3d', { home: h.id });
  return { msg: `Đã lưu bảng giá sơ bộ ${approx(total)} vào Hồ sơ nhà.` };
};

A.e3dExport = () => {
  const h = S.home(), st = stateOf(h);
  if (!st.items?.length) return { msg: 'Chưa có dữ liệu để tải.' };
  const r = computeEstimate3D(st.items, st.level);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Phòng', 'Nhóm', 'Hạng mục', 'Quy cách / ghi chú', 'Khối lượng', 'Đơn vị', `Đơn giá ${LEVELS[r.level].label} (triệu)`, 'Thành tiền sơ bộ (triệu)', 'Trạng thái'],
    ...r.items.map((i) => [i.room, i.group, i.name, i.spec || i.qtyBasis, i.qty, i.unit, i.rateK, i.on ? i.mid : 0, i.on ? 'Tính' : 'Đã tắt']),
    [],
    ['Tổng giá sơ bộ', '', '', `Dòng ${LEVELS[r.level].label} · tham khảo`, '', '', '', r.total, ''],
  ];
  const csv = '\uFEFF' + rows.map((row) => row.map(q).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `flexfit-gia-so-bo-3d-${LEVELS[r.level].label.toLowerCase()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { msg: 'Đã tải bảng giá sơ bộ (Excel / CSV).' };
};

export function render(h) {
  const st = stateOf(h);
  const busy = !!S.ui.e3dBusy;
  const docs = (st.docIds || []).map((id) => h.docs.find((d) => d.id === id)).filter(Boolean);
  if (st.step === 'result' && st.items?.length && !busy) {
    return renderResult(h, st, docs);
  }
  return renderUpload(h, st, docs, busy);
}

function renderUpload(h, st, docs, busy) {
  const hasPrev = (st.items?.length || 0) > 0;
  return `
  <div class="card e3d-upload-card">
    <div class="e3d-head">
      <div>
        <h3>Tải ảnh phối cảnh 3D hoặc PDF thiết kế</h3>
        <p class="fine">Hệ thống đọc trực tiếp file PDF hoặc ảnh phối cảnh 3D, bóc tách hạng mục nội thất và áp đơn giá tham chiếu Flexfit (Lite / Standard / Premium).</p>
      </div>
      ${hasPrev && !busy ? btn('Xem lại bảng giá →', 'e3dStep', { step: 'result' }, 'ghost small') : ''}
    </div>
    <label class="e3d-drop ${busy ? 'is-busy' : ''}" data-e3d-drop>
      <span class="e3d-drop-ic" aria-hidden="true">${icon('camera')}</span>
      <strong>${docs.length ? 'Thêm ảnh 3D hoặc PDF khác' : 'Chọn ảnh 3D hoặc file PDF từ máy'}</strong>
      <small>Hỗ trợ JPG, PNG, WEBP hoặc PDF (không giới hạn dung lượng) · Có thể kéo thả vào đây</small>
      <input type="file" hidden multiple accept="${ACCEPT}" data-a="e3dUpload" ${busy ? 'disabled' : ''}>
    </label>
    ${docs.length ? `
      <div class="e3d-files-head">
        <span>Đã chọn <b>${docs.length}</b> tệp 3D</span>
        ${busy ? '' : btn('Xóa hết', 'e3dClear', {}, 'ghost tiny')}
      </div>
      <div class="e3d-thumbs">
        ${docs.map((d) => {
          const isImg = d.type?.startsWith('image');
          const thumb = !isImg ? pdfThumbs.get(d.id) : null;
          const pages = !isImg ? st.pdfPages?.[d.id] : null;
          return `<figure class="e3d-thumb">
            ${isImg ? fileImg(d.id, d.name) : thumb ? `<img src="${thumb}" alt="${esc(d.name)}">` : `<span class="e3d-pdf-badge">PDF</span>`}
            ${!isImg ? `<span class="e3d-pdf-tag">PDF${pages ? ` · ${pages} trang` : ''}</span>` : ''}
            <figcaption title="${esc(d.name)}">${esc(d.name)}</figcaption>
            ${busy ? '' : `<button type="button" class="e3d-rm" data-a="e3dRemove" data-args="${attr({ id: d.id })}" aria-label="Bỏ ${esc(d.name)}">✕</button>`}
          </figure>`;
        }).join('')}
      </div>` : ''}
    <div class="e3d-scopes-wrap">
      <span class="e3d-field-label">Hạng mục muốn tính</span>
      <div class="scopes e3d-scopes">
        ${E3D_SCOPES.map((k) => {
          const s = SCOPES[k], on = (st.scopes || []).includes(k);
          return `<button type="button" class="scope ${on ? 'on' : ''}" data-a="e3dScope" data-args="${attr({ scope: k })}" ${busy ? 'disabled' : ''}>
            <b>${on ? '✓ ' : ''}${esc(s.label)}</b><small>${esc(s.desc)}</small>
          </button>`;
        }).join('')}
      </div>
    </div>
    <div class="e3d-extra">
      <label>Ghi chú thêm (không bắt buộc)
        <input type="text" value="${esc(st.note || '')}" placeholder="VD: Chỉ tính đồ gỗ đóng, bỏ qua rèm và điều hòa..." data-a="e3dNote" data-live ${busy ? 'disabled' : ''}>
      </label>
    </div>
    ${st.error ? `<p class="warnline e3d-err" role="alert">${esc(st.error)}</p>` : ''}
    ${busy ? `
      <div class="e3d-loading" role="status" aria-live="polite">
        <span class="e3d-spin" aria-hidden="true"></span>
        <div>
          <b>${esc(S.ui.e3dProgress || 'Đang đọc bản vẽ 3D và bóc tách hạng mục…')}</b>
          <small>Thường mất 10–25 giây tùy số lượng ảnh.</small>
        </div>
      </div>` : `
      <div class="e3d-cta-row">
        <button class="primary e3d-go" data-a="e3dAnalyze" ${docs.length && st.scopes?.length ? '' : 'disabled'}>Phân tích 3D &amp; tính giá sơ bộ →</button>
      </div>`}
  </div>
  <div class="card e3d-tips">
    <h4>Mẹo để giá sơ bộ sát thực tế hơn</h4>
    <ul class="fine">
      <li>Tải đủ các góc chính của từng phòng (phòng khách, bếp, phòng ngủ…) — AI tự gộp các góc trùng để không tính hai lần.</li>
      <li>Nếu có file PDF hồ sơ thiết kế kèm kích thước, tải thẳng PDF để AI đọc số đo chính xác hơn.</li>
      <li>Sau khi có bảng giá, bạn có thể tắt bớt hạng mục hoặc chỉnh lại khối lượng và đổi giữa 3 dòng <b>Lite / Standard / Premium</b>.</li>
    </ul>
  </div>`;
}

function renderResult(h, st, docs) {
  const r = computeEstimate3D(st.items, st.level);
  const byRoom = new Map();
  for (const it of r.items) {
    if (!byRoom.has(it.room)) byRoom.set(it.room, []);
    byRoom.get(it.room).push(it);
  }
  const roomSum = (list) => list.filter((i) => i.on).reduce((s, i) => s + i.mid, 0);
  const diff = (d) => `${d >= 0 ? '+' : '−'}${money(Math.abs(d))}`;

  return `
  <div class="card total e3d-total" id="e3d-result">
    <div class="tot-main">
      <small>Tổng giá sơ bộ từ 3D</small>
      <b>${approx(r.total)}</b>
      <span>Dòng ${LEVELS[r.level].label} · ${r.activeCount}/${r.items.length} hạng mục${st.detectedStyle ? ` · ${esc(st.detectedStyle)}` : ''}</span>
      ${st.summary ? `<p class="e3d-summary">${esc(st.summary)}</p>` : ''}
      <span class="fine">Giá ước tính sơ bộ theo đơn giá tham chiếu Flexfit, chưa phải báo giá chính thức.</span>
    </div>
    <div class="levels">
      ${Object.entries(LEVELS).map(([k, l]) => `<div class="lvl-wrap">
        <button class="lvl ${r.level === k ? 'on' : ''}" data-a="e3dLevel" data-args="${attr({ level: k })}">
          ${img(px(l.photo, 400), '')}
          <small>${l.label} · ${esc(l.hint)}</small>
          <b>${approx(r.levels[k].mid)}</b>
          ${k !== r.level ? `<em>${diff(r.levels[k].mid - r.total)}</em>` : '<em>Đang xem</em>'}
        </button>
      </div>`).join('')}
    </div>
    ${st.warnings?.length ? `<ul class="e3d-warns fine">${st.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
  </div>

  ${docs.length ? `<details class="card e3d-src-docs"><summary><b>Bản vẽ 3D đã tải (${docs.length})</b> ${btn('Đổi / thêm ảnh 3D', 'e3dStep', { step: 'upload' }, 'ghost tiny')}</summary>
    <div class="e3d-thumbs compact">${docs.map((d) => {
      const isImg = d.type?.startsWith('image'), thumb = !isImg ? pdfThumbs.get(d.id) : null, pages = !isImg ? st.pdfPages?.[d.id] : null;
      return `<figure class="e3d-thumb">${isImg ? fileImg(d.id, d.name) : thumb ? `<img src="${thumb}" alt="${esc(d.name)}">` : '<span class="e3d-pdf-badge">PDF</span>'}${!isImg ? `<span class="e3d-pdf-tag">PDF${pages ? ` · ${pages}tr` : ''}</span>` : ''}<figcaption>${esc(d.name)}</figcaption></figure>`;
    }).join('')}</div>
  </details>` : ''}

  <div class="card">
    <div class="e3d-detail-head">
      <div><h3>Chi tiết bóc tách theo phòng</h3><p class="fine">Tắt mục bạn không làm, sửa khối lượng trực tiếp hoặc bấm mũi tên để xem đơn giá.</p></div>
    </div>
    ${[...byRoom.entries()].map(([room, items]) => `
      <h4>${esc(room)} <small>${approx(roomSum(items))}</small></h4>
      <div class="tblwrap"><table class="tbl budget e3d-tbl"><tbody>
        ${items.map((i) => `<tr class="${i.on ? '' : 'off'}">
          <td><label class="switch"><input type="checkbox" id="e3t-${esc(i.id)}" data-a="e3dToggle" data-args="${attr({ id: i.id })}" ${i.on ? 'checked' : ''} aria-label="Tính ${esc(i.name)}"><i></i></label></td>
          <td>
            <b>${esc(i.name)}</b>
            ${i.spec ? `<small class="e3d-spec">${esc(i.spec)}</small>` : ''}
            <small class="bmeta">
              <input class="qty" id="e3q-${esc(i.id)}" type="number" min="0" step="0.1" value="${i.qty}" data-a="e3dQty" data-args="${attr({ id: i.id })}" aria-label="Khối lượng ${esc(i.name)}">
              <span>${esc(i.unit)}</span>
            </small>
            <details class="bdetail">
              <summary aria-label="Xem đơn giá ${esc(i.name)}">Đơn giá &amp; cơ sở tính</summary>
              <small class="bdetail-body">${i.qty.toLocaleString('vi-VN')} ${esc(i.unit)} × ${i.rateK.toLocaleString('vi-VN')} tr (${esc(i.refLabel)})${i.qtyBasis ? ` · ${esc(i.qtyBasis)}` : ''}</small>
            </details>
          </td>
          <td class="e3d-price-col">
            <span>${approx(i.mid)}</span>
            <button type="button" class="e3d-del" data-a="e3dRemoveItem" data-args="${attr({ id: i.id })}" aria-label="Xóa ${esc(i.name)}" title="Xóa dòng này">✕</button>
          </td>
        </tr>`).join('')}
      </tbody></table></div>
    `).join('')}

    <details class="e3d-add-box">
      <summary>+ Thêm hạng mục còn thiếu</summary>
      <form data-form="e3dAddItem" class="e3d-add-form">
        <label>Phòng
          <select name="room">${[...new Set([...byRoom.keys(), ...ROOM_PRESETS])].map((rm) => `<option value="${esc(rm)}">${esc(rm)}</option>`).join('')}</select>
        </label>
        <label>Hạng mục tham chiếu
          <select name="rateKey" required>
            ${ESTIMATE3D_CATALOG.map((c) => `<option value="${esc(c.key)}">${esc(c.label)} (${esc(c.unit)})</option>`).join('')}
          </select>
        </label>
        <label>Khối lượng
          <input name="qty" type="number" min="0.1" step="0.1" placeholder="Mặc định">
        </label>
        <label>Tên hiển thị (tuỳ chọn)
          <input name="name" type="text" maxlength="80" placeholder="Để trống lấy tên chuẩn">
        </label>
        <button type="submit" class="primary small">Thêm vào bảng</button>
      </form>
    </details>
  </div>

  <details class="card howcalc"><summary>Đã gồm / chưa gồm những gì?</summary>
    <p class="fine"><b>Đã gồm:</b> Các hạng mục nội thất và hoàn thiện đang bật trong bảng trên (vật tư + công lắp đặt), tính theo cơ sở đơn giá <b>${esc(r.source.name)}</b> (cập nhật ${esc(r.source.asOf)}).</p>
    <p class="fine"><b>Chưa gồm:</b></p>
    <ul class="fine">${r.excluded.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="fine">${esc(r.source.note)} Cần khảo sát đo đạc thực tế để ra báo giá thi công chính xác.</p>
  </details>

  <div class="actions-bar">
    ${btn('Tải thêm / đổi ảnh 3D', 'e3dStep', { step: 'upload' }, 'ghost')}
    ${btn('Lưu vào hồ sơ', 'e3dSave', {}, 'ghost')}
    ${btn('Tải bảng Excel', 'e3dExport')}
  </div>

  ${nextStep('estimate3d', h)}`;
}

export function mount(ws) {
  const drop = ws.querySelector('[data-e3d-drop]');
  if (!drop || drop._e3dBound) return;
  drop._e3dBound = true;
  const setOver = (on) => drop.classList.toggle('is-over', on);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); setOver(true); });
  drop.addEventListener('dragleave', () => setOver(false));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer?.files?.length) A.e3dUpload({ files: e.dataTransfer.files });
  });
}
