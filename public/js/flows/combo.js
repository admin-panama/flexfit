// Nhánh "Trọn gói, dọn vào ngay" — khách chọn loại căn → mức tiền → xem combo → thử AI → nhận voucher.
import * as S from '../store.js';
import { on as moduleOn, partner } from '../partner.js';
import { A, hasPlan, spaceFile } from '../actions.js';
import { PLANS, plansReady } from '../plans-index.js';
import { bedsOf } from '../plan-lib.js';
import { api, net, loggedIn, ensureSession, msgOf } from '../api.js';
import { sessionLost } from '../gate.js';
import { LOCATIONS } from '../data.js';
import { CONSENT_TEXT, knownPhone, okPhone } from '../contact-form.js';
import { putFile, fileUrl } from '../files.js';
import { esc, attr } from '../ui.js';
import {
  UNIT_TYPES, UNIT_MAP, ROOMS, ROOM_LABEL, TIERS, TIER_LABEL,
  unitFromBedrooms, formatVnd, formatMillions, formatShortDate, calcComboRoi,
  comboThumb, comboStageImg, cleanHouse, composeHouse, scaleBath,
} from '../combo-rules.js?v=20261217-nhapho1';

const CUSTOMER_BRAND = 'Flexfit';
const CUSTOMER_BRAND_LIVING = 'Flexfit';
const tryLogo = partner?.slug === 'flexfit' ? '<img class="cb-tm-brand-logo" src="/assets/brand/flexfit.webp" alt="Flexfit by JEGA Living">' : '';
const partnerCopy = (value) => partner?.slug === 'flexfit'
  ? String(value ?? '').replace(/JEGA\s+Living/gi, 'Flexfit').replace(/JEGA/gi, 'Flexfit')
  : String(value ?? '');

// Bộ phòng trống mẫu đa dạng (phòng khách, phòng ngủ, phòng ăn, WC trống bàn giao) để khách tìm thấy góc gần giống nhà mình
const COMBO_EMPTY_ROOMS = [
  { id: 'khach-go', room: 'khach', roomLabel: 'Phòng khách', name: 'Phòng khách chung cư sàn gỗ', file: '/assets/combo-rooms/khach-san-go.jpg' },
  { id: 'khach-gach', room: 'khach', roomLabel: 'Phòng khách', name: 'Phòng khách căn hộ sàn gạch', file: '/assets/combo-rooms/khach-san-gach.jpg' },
  { id: 'khach-studio', room: 'khach', roomLabel: 'Phòng khách', name: 'Căn hộ Studio trống thoáng sáng', file: '/assets/combo-rooms/khach-studio.jpg' },
  { id: 'ngu-master', room: 'ngu', roomLabel: 'Phòng ngủ', name: 'Phòng ngủ Master sàn gỗ sáng', file: '/assets/combo-rooms/ngu-master.jpg' },
  { id: 'ngu-nho', room: 'ngu', roomLabel: 'Phòng ngủ', name: 'Phòng ngủ nhỏ sàn gạch gọn', file: '/assets/combo-rooms/ngu-nho.jpg' },
  { id: 'an-bep', room: 'an', roomLabel: 'Phòng ăn', name: 'Góc bàn ăn trống liền bếp', file: '/assets/combo-rooms/an-lien-bep.jpg' },
  { id: 'wc-xam', room: 'tam', roomLabel: 'Nhà tắm', name: 'Phòng WC trống gạch xám hiện đại', file: '/assets/combo-rooms/wc-hien-dai.jpg' },
  { id: 'wc-kem', room: 'tam', roomLabel: 'Nhà tắm', name: 'Phòng WC nhỏ gạch kem sáng', file: '/assets/combo-rooms/wc-nho-sang.jpg' },
];

// Icon tia sáng 4 cánh kiểu logo Gemini AI
const AI_SPARK_SVG = `<svg class="cb-ai-ico" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M11 2C11.6 6.8 15.2 10.4 20 11C15.2 11.6 11.6 15.2 11 20C10.4 15.2 6.8 11.6 2 11C6.8 10.4 10.4 6.8 11 2Z"/><path d="M19.5 14.5C19.8 16.5 21 17.7 23 18C21 18.3 19.8 19.5 19.5 21.5C19.2 19.5 18 18.3 16 18C18 17.7 19.2 16.5 19.5 14.5Z" opacity=".82"/></svg>`;

const MODE_KEY = 'jega.combo.mode';
function readStoredMode() {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'live' || v === 'rent' ? v : null;
  } catch { return null; }
}
function writeMode(m) {
  try { localStorage.setItem(MODE_KEY, m); } catch {}
}
// Mặc định ban đầu là "Cho thuê"; nếu khách đã khai "Để ở" ở hồ sơ nhà thì theo "Để ở".
// Khi khách tự bấm nút chuyển Để ở / Cho thuê thì nhớ lựa chọn đó.
function currentMode() {
  if (CB.mode === 'live' || CB.mode === 'rent') return CB.mode;
  const purpose = String(S.F('purpose') || '').toLowerCase();
  if (purpose.includes('để ở') && !purpose.includes('thuê')) return 'live';
  return 'rent';
}

// Đánh số phòng khi combo có nhiều phòng cùng loại (VD 2PN/3PN → "Phòng ngủ 1", "Phòng ngủ 2")
function labelRooms(list = []) {
  const totals = {};
  for (const s of list) { const k = s.room || s.roomLabel || ''; totals[k] = (totals[k] || 0) + 1; }
  const seen = {};
  return list.map((s) => {
    const k = s.room || s.roomLabel || '';
    seen[k] = (seen[k] || 0) + 1;
    const base = s.roomLabel || ROOM_LABEL[s.room] || '';
    return { ...s, displayRoomLabel: totals[k] > 1 && base ? `${base} ${seen[k]}` : base };
  });
}

export const CB = {
  loaded: false, loading: false, err: null,
  bundles: [], sets: [], rentReference: [], settings: { showOnHome: false },
  mode: readStoredMode(),  // null (tự suy: mặc định 'rent', hoặc 'live' nếu hồ sơ ghi Để ở) | 'live' | 'rent'
  unit: null,              // 'studio' | '1pn' | '2pn' | '3pn'
  tier: '',                // '' (tất cả) | 'tiet_kiem' | 'tieu_chuan' | 'thoai_mai'
  view: 'unit',            // 'unit' | 'rooms'
  roomFilter: '',          // '' | 'khach' | 'ngu' | 'an' | 'tam'
  detailId: null, detail: null, detailLoading: false,
  slideIdx: 0,
  addonId: '',
  addonsExpanded: false,
  house: null,             // nhà phố: { bedrooms, living, baths } khách khai trên trang chi tiết
  // Thử combo AI (popup kiểu Thử đồ lẻ tối giản)
  tryIntent: false, pendingTryOpen: false,
  planIntent: false,
  planOpen: false, planComboId: '',
  planImg: null, planPreviewUrl: '', planHomeActive: null, planHomePlans: [], planSamples: [],
  planBusy: false, planPhase: '', planStatus: '',
  planTop: null, planRooms: [], planRoomToken: '', planActiveTab: 'plan', planSaved: false,
  tryOpen: false, tryComboId: '', trySetId: '', trySampleFilter: '',
  tryRoom: null, tryPreviewUrl: '', tryHomeRooms: [],
  tryBusy: false, tryStatus: '', tryResult: null, tryCompare: false, tryComparePos: 50, tryShowBefore: false,
  // Tính lợi nhuận cho thuê
  roi: { province: '', emptyRent: '', furnishedRent: '', vacantMonths: 1, chartTab: 'yearly', touchedEmpty: false, touchedFurn: false },
  // Voucher & B2B
  voucherResult: null,
  voucherResults: [],
};

const dlg = (html) => {
  const d = document.querySelector('#dlg');
  if (!d) return;
  d.innerHTML = `<div class="dlg-in">${html}</div>`;
  if (!d.open) d.showModal();
};

const withoutMohoText = (value) => {
  if (typeof value === 'string') return value.replace(/\bMOHO\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  if (Array.isArray(value)) return value.map(withoutMohoText);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, /url|image|src/i.test(key) ? child : withoutMohoText(child)]));
  return value;
};

export async function loadList(force = false) {
  if (CB.loading || (CB.loaded && !force)) return;
  CB.loading = true; CB.err = null;
  const r = await api('combos');
  CB.loading = false;
  if (r.ok) {
    CB.bundles = r.data.bundles || [];
    CB.sets = r.data.sets || [];
    CB.rentReference = r.data.rentReference || [];
    CB.settings = r.data.settings || { showOnHome: false };
    CB.loaded = true;
  } else {
    // Dự phòng khi chưa có CSDL (chạy tĩnh): đọc collections.json để không trắng trang
    try {
      const raw = await fetch('/collections.json').then((x) => (x.ok ? x.json() : []));
      CB.sets = raw.map((c) => ({
        id: c.id, kind: 'set', supplierKey: String(c.brand || '').toLowerCase(), supplierName: String(c.brand || '').toLowerCase() === 'moho' ? 'Flexfit' : (c.brand || ''),
        room: c.room === 'Phòng khách' ? 'khach' : c.room === 'Phòng ngủ' ? 'ngu' : c.room === 'Phòng ăn' ? 'an' : 'tam',
        roomLabel: c.room, name: withoutMohoText(c.name), image: c.image, images: c.images || [c.image], items: withoutMohoText(c.items || []),
        itemCount: (c.items || []).length || 1, priceVnd: c.priceVnd || null, listPriceVnd: c.listPriceVnd || null,
        priceCheckedAt: c.priceCheckedAt || c.collectedAt, tier: c.tier || 'tieu_chuan', tierLabel: TIER_LABEL[c.tier || 'tieu_chuan'],
        deliveryDays: 7, voucher: { kind: 'pending', label: `Ưu đãi riêng cho khách ${CUSTOMER_BRAND}`, conditions: 'Chuyên viên báo mức ưu đãi trong 4 giờ làm việc', validDays: 30, pending: true },
      }));
      CB.loaded = true;
    } catch { CB.err = msgOf(r); }
  }
  S.touch('ui');
}

export async function loadDetail(id) {
  if (!id) return;
  if (CB.detailId === id && (CB.detail || CB.detailLoading)) return;
  const openTryNow = CB.pendingTryOpen;
  CB.pendingTryOpen = false;
  if (CB.planComboId && CB.planComboId !== id) A.comboPlanClose();
  CB.detailId = id; CB.detailLoading = true; CB.detail = null; CB.slideIdx = 0; CB.addonId = ''; CB.addonsExpanded = false;
  CB.tryOpen = !!openTryNow; CB.tryResult = null; CB.tryStatus = ''; CB.tryShowBefore = false;
  S.touch('ui');
  const r = await api(`combos/${encodeURIComponent(id)}`);
  if (CB.detailId !== id) return;
  CB.detailLoading = false;
  if (r.ok) {
    CB.detail = r.data;
    const item = r.data.item;
    CB.trySetId = item.kind === 'bundle' ? (item.sets?.[0]?.id || '') : item.id;
    prefillRoi(item, r.data.rentReference || CB.rentReference);
    if (CB.tryOpen) {
      loadHomeRoomPhotos();
      S.ui.scrollTo = '#combo-try-box';
      S.ui.scrollAny = true;
    }
  } else {
    CB.err = msgOf(r);
  }
  S.touch('ui');
}

function prefillRoi(item, refs) {
  const prov = CB.roi.province || S.F('location') || '';
  CB.roi.province = prov;
  const unit = item?.unitType || CB.unit;
  // Đổi loại căn → giá thuê tham khảo đổi theo, bỏ số khách đã sửa cho loại căn cũ.
  if (CB.roi.unit !== unit) {
    CB.roi.touchedEmpty = false;
    CB.roi.touchedFurn = false;
    CB.roi.unit = unit;
  }
  const hit = (refs || []).find((x) => x.province === prov && x.unitType === unit);
  const baseline = { studio: [5, 6], '1pn': [6, 7.5], '2pn': [7, 9], '3pn': [10, 13], nhapho: [20, 30] }[unit];
  if (!CB.roi.touchedEmpty) CB.roi.emptyRent = hit?.emptyRentVnd ? String(hit.emptyRentVnd) : baseline ? String(baseline[0] * 1e6) : '';
  if (!CB.roi.touchedFurn) CB.roi.furnishedRent = hit?.furnishedRentVnd ? String(hit.furnishedRentVnd) : baseline ? String(baseline[1] * 1e6) : '';
}

function defaultUnit() {
  if (CB.unit) return CB.unit;
  const fromHome = unitFromBedrooms(S.F('bedrooms'), S.F('homeType'));
  return fromHome || '1pn';
}

// ---------- Hành động ----------
A.comboMode = ({ mode }) => {
  CB.mode = mode === 'rent' ? 'rent' : 'live';
  writeMode(CB.mode);
  S.touch('ui');
  return {};
};
A.comboUnit = ({ unit }) => {
  CB.unit = unit;
  CB.view = 'unit';
  S.touch('ui');
  return {};
};
A.comboTier = ({ tier }) => {
  CB.tier = CB.tier === tier ? '' : tier;
  S.touch('ui');
  return {};
};
A.comboView = ({ view }) => {
  CB.view = view === 'rooms' ? 'rooms' : 'unit';
  S.touch('ui');
  return {};
};
A.comboRoomFilter = ({ room }) => {
  CB.roomFilter = room || '';
  S.touch('ui');
  return {};
};
A.comboSlide = ({ i, delta }) => {
  const imgs = detailGallery();
  if (!imgs.length) return {};
  CB.slideIdx = i != null ? Number(i) : (CB.slideIdx + Number(delta || 0) + imgs.length) % imgs.length;
  S.touch('ui');
  return {};
};
A.comboAddon = ({ id }) => {
  CB.addonId = CB.addonId === id ? '' : id;
  S.touch('ui');
  return {};
};
A.comboAddonsToggle = () => {
  CB.addonsExpanded = !CB.addonsExpanded;
  S.touch('ui');
  return {};
};
A.comboTrySampleFilter = ({ room }) => {
  CB.trySampleFilter = room || '';
  S.touch('ui');
  return {};
};
A.comboRoiField = ({ field, value, unit }) => {
  if (field === 'province') {
    CB.roi.province = value || '';
    CB.roi.touchedEmpty = false;
    CB.roi.touchedFurn = false;
    prefillRoi(CB.detail?.item, CB.detail?.rentReference || CB.rentReference);
  } else if (field === 'emptyRent' || field === 'furnishedRent') {
    const isEmpty = field === 'emptyRent';
    if (value === '' || value == null) {
      CB.roi[field] = '';
    } else {
      const numVal = Number(String(value).replace(',', '.'));
      if (Number.isFinite(numVal) && numVal >= 0) {
        const vnd = unit === 'm' ? Math.round(numVal * 1_000_000) : Math.round(numVal);
        CB.roi[field] = String(vnd);
      }
    }
    if (isEmpty) CB.roi.touchedEmpty = true;
    else CB.roi.touchedFurn = true;
  } else if (field === 'vacantMonths') {
    CB.roi.vacantMonths = Math.max(0, Math.min(6, Number(value) || 0));
  } else if (field === 'chartTab') {
    CB.roi.chartTab = value === 'total3y' ? 'total3y' : 'yearly';
  }
  S.touch('ui');
  return {};
};
A.comboRoiStep = ({ field, delta }) => {
  if (field !== 'emptyRent' && field !== 'furnishedRent') return {};
  const cur = Number(CB.roi[field]) || 0;
  const max = field === 'emptyRent' ? 30_000_000 : 40_000_000;
  const next = Math.max(0, Math.min(max, Math.round((cur + Number(delta || 0)) / 500_000) * 500_000));
  CB.roi[field] = String(next);
  if (field === 'emptyRent') CB.roi.touchedEmpty = true;
  else CB.roi.touchedFurn = true;
  S.touch('ui');
  return {};
};
A.comboTryIntent = ({ on } = {}) => {
  CB.tryIntent = !!on;
  S.touch('ui');
  return {};
};
A.comboOpenTry = ({ id, setId }) => A.comboTryOpen({ comboId: id, setId });

// ---------- Thử combo vào ảnh phòng (AI) ----------
async function loadHomeRoomPhotos() {
  const h = S.home();
  const docs = (h.docs || []).filter((d) => String(d.type || '').startsWith('image/') && !['plan', 'schedule', 'detail'].includes(d.kind)).slice(-8).reverse();
  const out = [];
  for (const d of docs) {
    const url = await fileUrl(d.id).catch(() => null);
    if (url) out.push({ id: d.id, name: d.name, url });
  }
  CB.tryHomeRooms = out;
  S.touch('ui');
}

function tryTargetCombo() {
  if (CB.tryComboId) {
    if (CB.detail?.item?.id === CB.tryComboId) return CB.detail.item;
    const b = CB.bundles.find((x) => x.id === CB.tryComboId);
    if (b) return b;
    const s = CB.sets.find((x) => x.id === CB.tryComboId);
    if (s) return s;
  }
  return CB.detail?.item || null;
}

function tryTargetOptions() {
  const item = tryTargetCombo();
  if (!item) return [];
  const base = item.kind === 'bundle' ? (item.sets || []) : [item];
  const addon = (CB.detail?.item?.id === item.id && CB.addonId)
    ? (CB.detail?.bathAddons || []).find((x) => x.id === CB.addonId)
    : null;
  // Loại trùng setId (VD căn 2PN/3PN dùng cùng 1 bộ phòng ngủ lặp lại), đồng thời đánh số PN 1 / PN 2 nếu có 2 bộ phòng ngủ khác nhau
  const seen = new Set();
  const dedup = [];
  for (const s of [...base, ...(addon ? [addon] : [])]) {
    if (!s?.id || seen.has(s.id)) continue;
    seen.add(s.id);
    dedup.push(s);
  }
  return labelRooms(dedup);
}

A.comboTryOpen = ({ comboId, setId } = {}) => {
  const targetId = comboId || CB.detail?.item?.id || '';
  CB.tryComboId = targetId;
  CB.tryOpen = true;
  CB.tryIntent = false;
  const opts = tryTargetOptions();
  CB.trySetId = (setId && opts.some((x) => x.id === setId)) ? setId : (opts[0]?.id || setId || '');
  CB.tryStatus = '';
  CB.tryResult = null;
  CB.tryCompare = false;
  CB.tryShowBefore = false;
  loadHomeRoomPhotos();
  S.touch('ui');
  return {};
};
A.comboTryClose = () => {
  CB.tryOpen = false;
  CB.tryBusy = false;
  S.touch('ui');
  return {};
};
A.comboTryResetRoom = () => {
  CB.tryRoom = null;
  CB.tryPreviewUrl = '';
  CB.tryResult = null;
  CB.tryStatus = '';
  CB.tryCompare = false;
  CB.tryShowBefore = false;
  S.touch('ui');
  return {};
};
A.comboTrySet = ({ setId }) => {
  if (!setId || CB.trySetId === setId) return {};
  CB.trySetId = setId;
  CB.tryResult = null;
  CB.tryStatus = '';
  CB.tryCompare = false;
  CB.tryShowBefore = false;
  S.touch('ui');
  if (CB.tryRoom && !CB.tryBusy) void A.comboTryRun();
  return {};
};
A.comboTryCompareToggle = () => {
  CB.tryCompare = !CB.tryCompare;
  if (CB.tryCompare) CB.tryShowBefore = false;
  S.touch('ui');
  return {};
};
A.comboTryToVoucher = () => {
  const comboId = CB.tryComboId;
  CB.tryOpen = false;
  if (comboId && CB.detail?.item?.id === comboId) {
    S.touch('ui');
    return A.comboVoucherOpen();
  }
  if (comboId) location.hash = '/combo/' + encodeURIComponent(comboId);
  S.touch('ui');
  return {};
};

async function imageUrlToRoomPayload(url) {
  const resp = await fetch(url);
  const blob = await resp.blob();
  return blobToRoomPayload(blob);
}
async function blobToRoomPayload(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const dataUrl = c.toDataURL('image/jpeg', 0.9);
  return { payload: { mime: 'image/jpeg', data: dataUrl.split(',')[1], w: c.width, h: c.height }, previewUrl: dataUrl };
}

A.comboTryFile = async ({ files }) => {
  const f = files?.[0];
  if (!f) return {};
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 20e6) {
    CB.tryStatus = 'Chọn ảnh JPG, PNG hoặc WebP dưới 20 MB nhé.'; S.touch('ui'); return {};
  }
  try {
    const { payload, previewUrl } = await blobToRoomPayload(f);
    CB.tryRoom = payload; CB.tryPreviewUrl = previewUrl; CB.tryStatus = ''; CB.tryResult = null; CB.tryCompare = false; CB.tryShowBefore = false;
    S.touch('ui');
    return A.comboTryRun();
  } catch {
    CB.tryStatus = 'Không đọc được ảnh này, bạn chọn ảnh khác nhé.';
    S.touch('ui');
    return {};
  }
};
A.comboTryPickPhoto = async ({ url }) => {
  if (!url) return {};
  try {
    const { payload, previewUrl } = await imageUrlToRoomPayload(url);
    CB.tryRoom = payload; CB.tryPreviewUrl = previewUrl; CB.tryStatus = ''; CB.tryResult = null; CB.tryCompare = false; CB.tryShowBefore = false;
    S.touch('ui');
    return A.comboTryRun();
  } catch {
    CB.tryStatus = 'Không nạp được ảnh này.';
    S.touch('ui');
    return {};
  }
};
A.comboTryToggleBefore = () => { CB.tryShowBefore = !CB.tryShowBefore; CB.tryCompare = false; S.touch('ui'); return {}; };

A.comboTryRun = async () => {
  if (CB.tryBusy || !CB.tryRoom || !CB.trySetId) return {};
  CB.tryBusy = true; CB.tryStatus = 'AI đang kiểm tra ảnh phòng và ghép bộ nội thất…'; S.touch('ui');
  try {
    // Tạo phiên khách để hưởng 1 lượt AI dùng thử miễn phí (dùng chung với mặt bằng / 3D / thử đồ)
    if (net.available && !loggedIn()) await ensureSession().catch(() => null);
    const resp = await fetch('/api/collection?src=combo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collection: CB.trySetId, room: CB.tryRoom }),
      signal: AbortSignal.timeout(180_000),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 401) {
      CB.tryBusy = false; CB.tryStatus = ''; S.touch('ui');
      return sessionLost('collection', () => A.comboTryRun());
    }
    if (!resp.ok || !data.image) {
      CB.tryStatus = data.message || 'Chưa tạo được ảnh. Bạn thử lại nhé.';
    } else {
      const setObj = findSetById(CB.trySetId);
      const before = CB.tryPreviewUrl;
      CB.tryResult = { image: data.image, before, setName: setObj?.name || 'Combo nội thất' };
      CB.tryShowBefore = false;
      CB.tryStatus = '';
      // Lưu kết quả vào hồ sơ nhà (results.tryon) giống luồng thử đồ
      try {
        const blob = await (await fetch(data.image)).blob();
        const fileId = S.uid('file');
        await putFile(fileId, blob);
        S.mutate('Thử combo nội thất', { via: 'button', target: CB.tryResult.setName }, (hh) => {
          hh.docs.push({ id: fileId, name: `Thử combo · ${CB.tryResult.setName}.png`, type: blob.type || 'image/png', size: blob.size, kind: 'tryon', at: Date.now() });
          S.saveResult('tryon', { docId: fileId, comboSetId: CB.trySetId, products: setObj ? [{ id: setObj.id, name: setObj.name, supplier: setObj.supplierName, supplierKey: setObj.supplierKey, img: setObj.image }] : [], at: Date.now() },
            `Combo · ${CB.tryResult.setName}`, { home: hh });
        });
        S.track('value', 'combo');
      } catch { /* bỏ qua nếu IndexedDB đầy */ }
    }
  } catch (e) {
    CB.tryStatus = e.name === 'TimeoutError' ? 'Tạo ảnh mất hơi lâu. Bạn bấm thử lại nhé.' : 'Chưa kết nối được AI.';
  } finally {
    CB.tryBusy = false; S.touch('ui');
  }
  return {};
};

// ---------- Nhà phố / nhà tầng: hỏi số phòng để tính đúng số lượng ----------
const isHouse = (item) => item?.unitType === 'nhapho';
function houseOf() {
  return CB.house || cleanHouse({ bedrooms: S.F('bedrooms'), baths: S.F('bathrooms') });
}
// Combo đang xem sau khi áp số phòng (chỉ nhà phố); các loại căn khác giữ nguyên
function viewItem() {
  const item = CB.detail?.item;
  return isHouse(item) ? composeHouse(item, houseOf()) : item;
}
function viewAddon() {
  const addon = CB.addonId ? (CB.detail?.bathAddons || []).find((x) => x.id === CB.addonId) : null;
  return addon && isHouse(CB.detail?.item) ? scaleBath(addon, houseOf().baths) : addon;
}
A.comboHouse = ({ k, v }) => {
  CB.house = cleanHouse({ ...houseOf(), [k]: Number(v) });
  const fact = { bedrooms: 'bedrooms', baths: 'bathrooms' }[k];
  if (fact) S.mutate('Cập nhật số phòng', { target: 'Hồ sơ nhà' }, (hh) => S.setFact(fact, CB.house[k], 'user', {}, hh));
  S.touch('ui');
  return {};
};
function renderHouseAsk() {
  const h = houseOf();
  const row = (k, label, opts) => `<div class="cb-house-row"><span>${label}</span><div class="chips">${opts.map((n) => `<button type="button" class="chip ${h[k] === n ? 'on' : ''}" data-a="comboHouse" data-args="${attr({ k, v: n })}">${n}</button>`).join('')}</div></div>`;
  return `<section class="card cb-house">
    <h2>Nhà bạn có</h2>
    ${row('bedrooms', 'Phòng ngủ', [2, 3, 4, 5, 6])}
    ${row('living', 'Phòng khách / sinh hoạt chung', [1, 2, 3])}
    ${row('baths', 'Phòng tắm', [1, 2, 3, 4, 5])}
  </section>`;
}

// ---------- Nhận voucher & B2B ----------
A.comboVoucherOpen = () => {
  const item = viewItem();
  if (!item) return {};
  const acc = S.db.account || {};
  const phone = knownPhone();
  const name = acc.name || net.me?.name || '';
  const email = acc.email || net.me?.email || '';
  const referralCode = acc.referralCode || net.me?.referralCode || '';
  const loc = S.F('location') || CB.roi.province || '';
  const adr = String(S.F('address') || '').trim();
  if (phone && loc && adr) return A.comboVoucherSubmit({
    comboId: item.id, addonSetId: CB.addonId, phone, province: loc, address: adr, name, email, referralCode, consent: true
  });
  const addon = viewAddon();
  const totalVnd = (Number(item.priceVnd) || 0) + (Number(addon?.priceVnd) || 0);
  const splitNcc = !!(addon && String(addon.supplierKey || '').toLowerCase() !== String(item.supplierKey || '').toLowerCase());

  dlg(`<div class="cb-dlg">
    <h2>Nhận ngay voucher ưu đãi</h2>
    <div class="cb-dlg-summary">
      <b>${esc(item.name)}</b>
      <small>${esc(item.supplierName)} · ${formatVnd(totalVnd)}${addon ? ` (đã cộng ${esc(addon.name)} · ${esc(addon.supplierName)})` : ''}</small>
      <span class="cb-vpill">${esc(partnerCopy(item.voucher?.label || `Ưu đãi riêng cho khách ${CUSTOMER_BRAND}`))}</span>
      ${splitNcc ? `<small class="cb-split-note">Bạn chọn kèm Nhà tắm từ <b>${esc(addon.supplierName)}</b> — ${CUSTOMER_BRAND} sẽ cấp 2 mã voucher riêng và chuyển đúng phần sản phẩm tới từng nhà cung cấp (${esc(item.supplierName)} &amp; ${esc(addon.supplierName)}).</small>` : ''}
    </div>
    <form data-form="comboVoucherSubmit" class="lead-consent">
      <input type="hidden" name="comboId" value="${esc(item.id)}">
      <input type="hidden" name="addonSetId" value="${esc(CB.addonId || '')}">
      <div class="contact-fields">
        ${phone ? `<input type="hidden" name="phone" value="${esc(phone)}">` : `<label>Số điện thoại <b class="req">*</b>
          <input name="phone" type="tel" inputmode="tel" required value="${esc(phone)}" placeholder="VD: 0912 345 678" data-msg="Bạn nhập số điện thoại nhận mã voucher nhé.">
        </label>`}
        ${loc ? `<input type="hidden" name="province" value="${esc(loc)}"><div class="cb-known"><span>Tỉnh/thành:</span> <b>${esc(loc)}</b></div>`
          : `<label>Tỉnh/thành <b class="req">*</b><select name="province" required data-msg="Bạn chọn tỉnh/thành nhé."><option value="">Chọn tỉnh/thành</option>${LOCATIONS.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`}
        ${adr ? `<input type="hidden" name="address" value="${esc(adr)}"><div class="cb-known"><span>Dự án / địa chỉ:</span> <b>${esc(adr)}</b></div>`
          : `<label>Tên dự án / địa chỉ <b class="req">*</b><input name="address" required maxlength="200" placeholder="VD: Vinhomes Smart City" data-msg="Bạn nhập tên dự án hoặc địa chỉ nhé."></label>`}
        ${name ? `<input type="hidden" name="name" value="${esc(name)}">` : `<label>Tên của bạn <input name="name" maxlength="80" placeholder="Anh/chị …"></label>`}
        ${email ? `<input type="hidden" name="email" value="${esc(email)}">` : `<label>Email (nhận bản sao mã) <input name="email" type="email" placeholder="Không bắt buộc"></label>`}
        <label>Mã giới thiệu <input name="referralCode" maxlength="64" autocomplete="off" value="${esc(referralCode)}" placeholder="Không bắt buộc (nếu có mã voucher)"></label>
      </div>
      <label class="check"><input type="checkbox" name="consent" required data-msg="Bạn tick ô đồng ý để nhận mã nhé."> ${esc(CONSENT_TEXT)}</label>
      <div class="row end"><button type="button" class="ghost" data-ui="close">Để sau</button><button class="primary">Nhận mã voucher ngay</button></div>
    </form>
  </div>`);
  return {};
};

A.comboVoucherSubmit = async ({ comboId, addonSetId, phone, province, address, name, email, referralCode, consent }) => {
  if (!consent) return { msg: 'Bạn tick ô đồng ý để nhận mã nhé.' };
  if (!okPhone(phone)) return { msg: 'Số điện thoại chưa đúng định dạng.' };
  // Lưu thông tin vào hồ sơ để lần sau không phải hỏi lại (không ghi đè SĐT/email đã xác thực của tài khoản).
  if (phone && !(net.me && !net.me.guest && net.me.phoneVerified)) S.db.account.phone = String(phone).trim();
  if (name) S.db.account.name = String(name).trim();
  if (email && !(net.me && !net.me.guest && net.me.email)) S.db.account.email = String(email).trim();
  if (String(referralCode || '').trim()) S.db.account.referralCode = String(referralCode).trim().slice(0, 64);
  S.mutate('Cập nhật địa chỉ', { target: 'Hồ sơ nhà' }, (hh) => {
    if (province && LOCATIONS.includes(province)) S.setFact('location', province, 'user', {}, hh);
    if (address) S.setFact('address', String(address).trim().slice(0, 200), 'user', {}, hh);
  });
  if (net.available && !net.me) await ensureSession().catch(() => null);
  const r = await api('combos/voucher', {
    method: 'POST',
    body: {
      comboId, addonSetId: addonSetId || null, phone, province, address, name: name || null, email: email || null, referralCode: String(referralCode || '').trim().slice(0, 64) || null,
      mode: currentMode(), homeKey: S.home().id, house: isHouse(CB.detail?.item) ? houseOf() : null, homeName: S.F('name') || null, consent: true, consentText: CONSENT_TEXT,
    },
  });
  if (!r.ok) return { msg: msgOf(r) };
  const list = Array.isArray(r.data.vouchers) && r.data.vouchers.length ? r.data.vouchers : [r.data.voucher];
  CB.voucherResult = r.data.voucher;
  CB.voucherResults = list;
  S.track('send', 'combo');
  showVoucherModal(list, r.data.duplicate);
  const codes = list.map((x) => x.code).join(' & ');
  return { msg: r.data.duplicate ? 'Bạn đã nhận mã cho combo này trước đó — dùng lại mã này nhé.' : `Đã cấp mã voucher ${codes}.` };
};

function showVoucherModal(listOrOne, isDup = false) {
  const list = Array.isArray(listOrOne) ? listOrOne : [listOrOne];
  const multi = list.length > 1;
  const head = list[0];
  const cards = list.map((v) => {
    const exp = v.expiresAt ? new Date(v.expiresAt).toLocaleDateString('vi-VN') : '';
    return `<div class="cb-vcode-box">
      <small>MÃ VOUCHER · ${esc(v.supplierName || 'NHÀ CUNG CẤP')}</small>
      <strong class="cb-vcode">${esc(v.code)}</strong>
      <small>${esc(v.comboName)}</small>
      <div class="cb-vsub-meta">${esc(partnerCopy(v.label || `Ưu đãi riêng cho khách ${CUSTOMER_BRAND}`))}${exp ? ` · Hạn dùng ${esc(exp)}` : ''}</div>
      <div class="row cb-vacts">
        ${v.masked ? '<small>Mã đã gửi qua SMS tới số điện thoại này.</small>' : `<button type="button" class="small primary" data-a="comboCopyCode" data-keep="1" data-args="${attr({ code: v.code })}">Sao chép ${esc(v.code)}</button>`}
      </div>
    </div>`;
  }).join('');

  dlg(`<div class="cb-voucher-screen">
    <div class="cb-vhead">
      <span class="tag ok">${isDup ? 'Mã voucher đã cấp trước đó' : multi ? `Đã cấp ${list.length} mã voucher riêng` : 'Nhận voucher thành công'}</span>
      <h2>${multi ? 'Mỗi nhà cung cấp đã nhận đúng phần của mình' : esc(partnerCopy(head.label || `Ưu đãi riêng cho khách ${CUSTOMER_BRAND}`))}</h2>
      ${list.some((v) => v.pending) ? '<p class="fine">Chuyên viên báo mức ưu đãi trong 4 giờ làm việc.</p>' : ''}
    </div>
    ${cards}
    ${!multi ? `<dl class="cb-vmeta">
      <div><dt>Combo</dt><dd>${esc(head.comboName)}</dd></div>
      <div><dt>Nhà cung cấp</dt><dd>${esc(head.supplierName || CUSTOMER_BRAND)}</dd></div>
      <div><dt>Điều kiện</dt><dd>${esc(partnerCopy(head.conditions || `Áp dụng khi đặt mua combo qua ${CUSTOMER_BRAND_LIVING}`))}</dd></div>
      ${head.expiresAt ? `<div><dt>Hạn dùng</dt><dd>${esc(new Date(head.expiresAt).toLocaleDateString('vi-VN'))}</dd></div>` : ''}
    </dl>` : `<p class="fine" style="text-align:center">Đưa mã tương ứng cho từng nhà cung cấp khi đặt mua để nhận ưu đãi.</p>`}
    <div class="row cb-vacts">
      <button type="button" class="ghost" data-a="comboSaveVoucherImg" data-keep="1">Lưu ảnh voucher</button>
      <button type="button" class="ghost" data-ui="close">Đóng</button>
    </div>
  </div>`);
}

A.comboCopyCode = async ({ code }) => {
  try { await navigator.clipboard.writeText(code); return { msg: `Đã sao chép mã ${code}.` }; }
  catch { return { msg: `Mã của bạn: ${code}` }; }
};

A.comboSaveVoucherImg = () => {
  const list = CB.voucherResults?.length ? CB.voucherResults : (CB.voucherResult ? [CB.voucherResult] : []);
  if (!list.length) return {};
  const c = document.createElement('canvas');
  c.width = 900; c.height = list.length > 1 ? 760 : 520;
  const g = c.getContext('2d');
  g.fillStyle = '#fffdf9'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ce244c'; g.fillRect(0, 0, c.width, 90);
  g.fillStyle = '#ffffff'; g.font = 'bold 28px sans-serif'; g.fillText(`${CUSTOMER_BRAND_LIVING.toUpperCase()} · VOUCHER ƯU ĐÃI COMBO`, 40, 56);
  let y = 120;
  for (const v of list) {
    g.strokeStyle = '#ce244c'; g.lineWidth = 3; g.setLineDash([10, 8]);
    g.strokeRect(40, y, 820, 150); g.setLineDash([]);
    g.fillStyle = '#ce244c'; g.font = 'bold 58px monospace'; g.textAlign = 'center'; g.fillText(v.code, 450, y + 78);
    g.fillStyle = '#242a28'; g.font = 'bold 22px sans-serif'; g.fillText(`${v.supplierName || ''} · ${partnerCopy(v.label || `Ưu đãi riêng cho khách ${CUSTOMER_BRAND}`)}`, 450, y + 122);
    g.textAlign = 'left'; g.font = '19px sans-serif';
    g.fillText(`Combo: ${String(v.comboName || '').slice(0, 62)}`, 40, y + 190);
    const exp = v.expiresAt ? new Date(v.expiresAt).toLocaleDateString('vi-VN') : '';
    g.fillText(`Điều kiện: ${partnerCopy(v.conditions || '').slice(0, 52)}${exp ? ` · Hạn ${exp}` : ''}`, 40, y + 224);
    y += 290;
  }
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `voucher-${list.map((x) => x.code).join('-')}.png`;
  a.click();
  return { msg: 'Đã lưu ảnh voucher.' };
};

A.comboB2bOpen = () => {
  const phone = knownPhone();
  const loc = S.F('location') || '';
  const referralCode = S.db.account?.referralCode || net.me?.referralCode || '';
  dlg(`<div class="cb-dlg">
    <h2>Tư vấn combo số lượng lớn</h2>
    <p class="fine">Chuyên viên ${CUSTOMER_BRAND} liên hệ trực tiếp trong 4 giờ làm việc.</p>
    <form data-form="comboB2bSubmit" class="lead-consent">
      <div class="contact-fields">
        ${phone ? `<input type="hidden" name="phone" value="${esc(phone)}">` : `<label>Số điện thoại <b class="req">*</b><input name="phone" type="tel" inputmode="tel" required value="${esc(phone)}" placeholder="0912 345 678"></label>`}
        <label>Số lượng căn <b class="req">*</b><input name="units" type="number" min="2" max="5000" required placeholder="VD: 10"></label>
        <label>Tỉnh/thành <b class="req">*</b><select name="province" required><option value="">Chọn tỉnh/thành</option>${LOCATIONS.map((o) => `<option ${o === loc ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
        <label>Mã giới thiệu <input name="referralCode" maxlength="64" autocomplete="off" value="${esc(referralCode)}" placeholder="Không bắt buộc (nếu có mã voucher)"></label>
      </div>
      <div class="row end"><button type="button" class="ghost" data-ui="close">Đóng</button><button class="primary">Gửi chuyên viên</button></div>
    </form>
  </div>`);
  return {};
};

A.comboB2bSubmit = async ({ phone, units, province, referralCode }) => {
  const ref = String(referralCode || '').trim().slice(0, 64) || null;
  if (ref) { S.db.account.referralCode = ref; S.persist(); }
  if (net.available && !net.me) await ensureSession().catch(() => null);
  const r = await api('combos/b2b', { method: 'POST', body: { phone, units: Number(units), province, referralCode: ref } });
  if (!r.ok) return { msg: msgOf(r) };
  return { msg: `Đã gửi. Chuyên viên ${CUSTOMER_BRAND} sẽ gọi lại cho bạn trong 4 giờ làm việc.` };
};

// ---------- Tiện ích hiển thị ----------
function findSetById(id) {
  return CB.detail?.item?.sets?.find((s) => s.id === id)
    || CB.detail?.bathAddons?.find((s) => s.id === id)
    || (CB.detail?.item?.id === id ? CB.detail.item : null)
    || CB.sets.find((s) => s.id === id);
}

function detailGallery() {
  const item = CB.detail?.item;
  if (!item) return [];
  const list = item.kind === 'bundle'
    ? labelRooms(item.images || []).map((im) => ({ ...im, roomLabel: im.displayRoomLabel || im.roomLabel }))
    : (item.images || [item.image]).filter(Boolean).map((src) => ({ src, roomLabel: item.roomLabel, setId: item.id, setName: item.name }));
  if (CB.addonId) {
    const ad = (CB.detail?.bathAddons || []).find((x) => x.id === CB.addonId);
    if (ad?.image) list.push({ src: ad.image, roomLabel: 'Nhà tắm (cộng thêm)', setId: ad.id, setName: ad.name });
  }
  return list;
}

// ---------- Phân tích đầu tư chuyên sâu cho CHÍNH combo đang xem (Phương án B) ----------
function fmtTrSigned(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const m = Math.round((v / 1e6) * 10) / 10;
  const s = Math.abs(m) >= 100 ? String(Math.round(m)) : String(m).replace('.', ',');
  return `${m > 0 ? '+' : m < 0 ? '−' : ''}${s.replace('-', '')}tr`;
}
function fmtTr(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  const m = Math.round((v / 1e6) * 10) / 10;
  const s = Math.abs(m) >= 100 ? String(Math.round(m)) : String(m).replace('.', ',');
  return `${s}tr`;
}

// Biểu đồ vùng dòng tiền 36 tháng cho chính combo đang xem: đỏ (thu hồi vốn) → xanh lục (sinh lời thuần) + mốc hòa vốn & Năm 1-2-3
function roiSingleAreaSvg(roi) {
  if (!roi.cost || roi.extraPerMonth <= 0) return '';
  const W = 640, H = 250, pad = { l: 54, r: 22, t: 30, b: 34 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const minY = Math.min(-roi.cost * 1.15, 0);
  const maxY = Math.max(roi.cost * 0.6, roi.profit3y * 1.18, 10_000_000);
  const spanY = Math.max(1_000_000, maxY - minY);
  const sx = (m) => pad.l + (m / 36) * pw;
  const sy = (v) => pad.t + ph - ((v - minY) / spanY) * ph;
  const y0 = sy(0);
  const be = roi.breakEvenExact;
  const beClamped = be != null ? Math.min(36, Math.max(0, be)) : 36;
  const xBe = sx(beClamped);

  const x0 = sx(0), yStart = sy(-roi.cost);
  const xEnd = sx(36), yEnd = sy(roi.profit3y);

  // Vùng đỏ (giai đoạn hoàn vốn từ tháng 0 → hòa vốn)
  const negPoly = `${x0.toFixed(1)},${y0.toFixed(1)} ${x0.toFixed(1)},${yStart.toFixed(1)} ${xBe.toFixed(1)},${(be != null && be <= 36 ? y0 : yEnd).toFixed(1)} ${xBe.toFixed(1)},${y0.toFixed(1)}`;
  // Vùng xanh (giai đoạn sinh lời ròng từ hòa vốn → tháng 36)
  const posPoly = be != null && be < 36
    ? `${xBe.toFixed(1)},${y0.toFixed(1)} ${xEnd.toFixed(1)},${yEnd.toFixed(1)} ${xEnd.toFixed(1)},${y0.toFixed(1)}`
    : '';

  const milestones = [
    { m: 12, label: 'Năm 1', val: roi.profit1y },
    { m: 24, label: 'Năm 2', val: roi.profit2y },
    { m: 36, label: 'Năm 3', val: roi.profit3y },
  ];
  const milestoneDots = milestones.map((ms) => {
    const cx = sx(ms.m), cy = sy(ms.val);
    const positive = ms.val >= 0;
    const lblY = positive ? Math.max(pad.t - 8, cy - 11) : Math.min(H - pad.b - 6, cy + 16);
    const anchor = ms.m === 36 ? 'end' : 'middle';
    const tx = ms.m === 36 ? cx - 2 : cx;
    return `<line x1="${cx.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${positive ? '#286447' : '#ce244c'}" stroke-dasharray="2 3" opacity="0.35"/>
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${positive ? '#286447' : '#ce244c'}" stroke="#fff" stroke-width="2"/>
      <text x="${tx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${anchor}" font-size="11.5" font-weight="700" fill="${positive ? '#1d5439' : '#9d2142'}">${fmtTrSigned(ms.val)}</text>`;
  }).join('');

  const bePin = be != null && be <= 36 ? `
    <line x1="${xBe.toFixed(1)}" y1="${pad.t}" x2="${xBe.toFixed(1)}" y2="${H - pad.b}" stroke="#ce244c" stroke-dasharray="3 3" stroke-width="1.2" opacity="0.7"/>
    <circle cx="${xBe.toFixed(1)}" cy="${y0.toFixed(1)}" r="6" fill="#ce244c" stroke="#fff" stroke-width="2.5"/>
    <g transform="translate(${Math.min(W - pad.r - 58, Math.max(pad.l + 56, xBe)).toFixed(1)}, ${(y0 + 18).toFixed(1)})">
      <rect x="-52" y="-11" width="104" height="20" rx="10" fill="#ce244c"/>
      <text x="0" y="3" text-anchor="middle" font-size="10.5" font-weight="700" fill="#fff">Hòa vốn · th ${roi.paybackMonths}</text>
    </g>` : '';

  const xTicks = [0, 6, 12, 18, 24, 30, 36].map((m) =>
    `<text x="${sx(m).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#66716b">${m === 0 ? 'Vốn' : m % 12 === 0 ? `Năm ${m / 12}` : `${m}th`}</text>`
  ).join('');
  const yTicks = [-roi.cost, 0, Math.max(roi.profit3y, 0)].map((v) =>
    `<text x="${pad.l - 8}" y="${(sy(v) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#66716b">${fmtTrSigned(v)}</text>`
  ).join('');

  return `<div class="cb-chart-wrap">
    <div class="row between cb-chart-head">
      <b>Hành trình dòng tiền 36 tháng của combo này</b>
      <small class="fine">Đỏ: thu hồi vốn · Xanh: sinh lời thuần</small>
    </div>
    <svg viewBox="0 0 ${W} ${H}" class="cb-chart" role="img" aria-label="Biểu đồ dòng tiền tích lũy 36 tháng của combo đang xem">
      <defs>
        <linearGradient id="cbPosGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#286447" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#286447" stop-opacity="0.04"/>
        </linearGradient>
        <linearGradient id="cbNegGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ce244c" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#ce244c" stop-opacity="0.24"/>
        </linearGradient>
      </defs>
      <polygon points="${negPoly}" fill="url(#cbNegGrad)"/>
      ${posPoly ? `<polygon points="${posPoly}" fill="url(#cbPosGrad)"/>` : ''}
      <line x1="${pad.l}" y1="${y0.toFixed(1)}" x2="${W - pad.r}" y2="${y0.toFixed(1)}" stroke="#66716b" stroke-dasharray="4 3" stroke-width="1.1"/>
      <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${H - pad.b}" stroke="#e1e5e2" stroke-width="1"/>
      <line x1="${x0.toFixed(1)}" y1="${yStart.toFixed(1)}" x2="${xBe.toFixed(1)}" y2="${(be != null && be <= 36 ? y0 : yEnd).toFixed(1)}" stroke="#ce244c" stroke-width="2.8" stroke-linecap="round"/>
      ${be != null && be < 36 ? `<line x1="${xBe.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${xEnd.toFixed(1)}" y2="${yEnd.toFixed(1)}" stroke="#286447" stroke-width="3" stroke-linecap="round"/>` : ''}
      ${milestoneDots}${bePin}${xTicks}${yTicks}
    </svg>
  </div>`;
}

// So sánh tổng thu ròng 3 năm: Để căn trống vs Sắm chính combo này (đã trừ vốn nội thất)
function roiWealthCompareHtml(roi) {
  const maxVal = Math.max(1, roi.totalEmpty3y, roi.totalFurnishedNet3y);
  const wEmpty = Math.round((Math.max(0, roi.totalEmpty3y) / maxVal) * 100);
  const wBase = Math.round((Math.min(roi.totalFurnishedNet3y, roi.totalEmpty3y) / maxVal) * 100);
  const wGain = roi.profit3y > 0 ? Math.max(4, Math.round((roi.profit3y / maxVal) * 100)) : 0;
  return `<div class="cb-wealth-card">
    <div class="row between cb-pb-head">
      <b>Tổng tiền thực bỏ túi sau 3 năm (ước tính)</b>
      <small class="fine">Đã trừ ${formatMillions(roi.cost)} tiền combo</small>
    </div>
    <div class="cb-tot3y">
      <div class="cb-tot3y-row">
        <div class="row between cb-tot3y-lbl">
          <span><b>Để căn trống</b> <small class="fine">· ${formatMillions(roi.emptyRent)}/th</small></span>
          <b>${fmtTr(roi.totalEmpty3y)}</b>
        </div>
        <div class="cb-tot3y-track"><div class="cb-tot3y-base" style="width:${wEmpty}%"></div></div>
      </div>
      <div class="cb-tot3y-row best">
        <div class="row between cb-tot3y-lbl">
          <span><b>Sắm combo này</b> <small class="fine">· ${formatMillions(roi.furnishedRent)}/th − vốn đồ</small></span>
          <span><b>${fmtTr(roi.totalFurnishedNet3y)}</b> <small class="${roi.profit3y >= 0 ? 'ok-txt' : 'warn-txt'}">(${fmtTrSigned(roi.profit3y)})</small></span>
        </div>
        <div class="cb-tot3y-track">
          <div class="cb-tot3y-base" style="width:${Math.min(100, wBase)}%"></div>
          ${wGain ? `<div class="cb-tot3y-gain" style="width:${Math.min(100 - wBase, wGain)}%;background:var(--ok)"></div>` : ''}
        </div>
      </div>
    </div>
  </div>`;
}

// Ma trận kịch bản độ nhạy 3×3: giúp nhà đầu tư kiểm tra độ an toàn trước khi xuống tiền
function roiSensitivityHtml(roi) {
  if (!roi.matrix?.length) return '';
  const wc = roi.worstCell;
  return `<div class="cb-sens-card">
    <div class="row between cb-pb-head">
      <b>Kiểm tra độ an toàn · 9 kịch bản thực tế</b>
      <small class="fine">Nếu giá thuê hoặc độ trống lệch dự kiến</small>
    </div>
    <div class="cb-sens-wrap">
      <table class="cb-sens-tbl">
        <thead>
          <tr>
            <th>Tăng giá thuê</th>
            ${roi.vacCols.map((v) => `<th>Trống ${v} th/năm</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${roi.matrix.map((row) => `<tr>
            <th><b>${esc(row.label)}</b><small>+${formatMillions(row.extra)}/th</small></th>
            ${row.cells.map((c) => `<td class="cb-sc ${c.grade} ${c.isCurrent ? 'cur' : ''}">
              <strong>${c.paybackMonths ? `${c.paybackMonths} th` : '—'}</strong>
              <small>${c.profit3y != null ? fmtTrSigned(c.profit3y) : '—'}</small>
            </td>`).join('')}
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${wc && wc.paybackMonths ? `<p class="cb-sens-note">Ngay cả ở kịch bản <b>thận trọng nhất</b> (+${formatMillions(roi.matrix[0].extra)}/th, trống ${wc.vacant} tháng/năm), bạn vẫn hoàn vốn trong <b>${wc.paybackMonths} tháng</b> và lãi ròng <b>${fmtTrSigned(wc.profit3y)}</b> sau 3 năm (ước tính).</p>` : ''}
  </div>`;
}

function renderRoiBlock(item, addon = null) {
  if (currentMode() !== 'rent') return '';
  const totalCost = (Number(item.priceVnd) || 0) + (Number(addon?.priceVnd) || 0);
  const prov = CB.roi.province || S.F('location') || '';
  const refs = CB.detail?.rentReference || CB.rentReference || [];
  const hasRef = refs.some((x) => x.province === prov && x.unitType === item.unitType && (x.emptyRentVnd || x.furnishedRentVnd));
  const emptyVal = Number(CB.roi.emptyRent) || 0;
  const furnVal = Number(CB.roi.furnishedRent) || 0;
  const emptyM = CB.roi.emptyRent === '' ? '' : String(Math.round((emptyVal / 1e6) * 10) / 10);
  const furnM = CB.roi.furnishedRent === '' ? '' : String(Math.round((furnVal / 1e6) * 10) / 10);
  const roi = calcComboRoi({ cost: totalCost, emptyRent: emptyVal, furnishedRent: furnVal, vacantMonths: CB.roi.vacantMonths });
  const rentWarn = emptyVal > 0 && furnVal > 0 && furnVal <= emptyVal;

  return `<section class="card cb-roi">
    <div class="row between cb-roi-title">
      <div>
        <h3>Bài toán đầu tư cho combo này</h3>
        <small class="fine">Vốn nội thất: <b>${formatVnd(totalCost)}</b>${addon ? ' (đã cộng Nhà tắm)' : ''}</small>
      </div>
      <span class="tag">${esc(item.unitLabel || item.roomLabel || 'Căn hộ')} · ước tính</span>
    </div>

    <div class="cb-roi-inputs">
      <div class="cb-roi-field">
        ${hasRef ? '' : '<small>Mốc tham khảo Ocean Park 1, Hà Nội. Bạn có thể sửa theo căn thực tế.</small>'}<label for="roi-prov">Tỉnh/thành</label>
        <select id="roi-prov" data-a="comboRoiField" data-args="${attr({ field: 'province' })}">
          <option value="">Chọn tỉnh/thành</option>
          ${LOCATIONS.map((o) => `<option ${o === prov ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        </select>
      </div>

      <div class="cb-roi-field">
        <div class="row between cb-roi-flbl">
          <label for="roi-vac-0">Trống phòng mỗi năm</label>
          <b class="cb-roi-val">${CB.roi.vacantMonths} tháng/năm</b>
        </div>
        <div class="cb-vac-pills" role="group" aria-label="Số tháng trống phòng mỗi năm">
          ${[0, 1, 2, 3, 4].map((m) => `<button id="roi-vac-${m}" type="button" class="chip ${CB.roi.vacantMonths === m ? 'on' : ''}" data-a="comboRoiField" data-args="${attr({ field: 'vacantMonths', value: m })}">${m} th</button>`).join('')}
        </div>
      </div>

      <div class="cb-roi-field">
        <div class="row between cb-roi-flbl">
          <label for="roi-empty-m">Thuê căn trống / tháng ${hasRef ? '<small class="est-lbl">ước tính</small>' : ''}</label>
          <b class="cb-roi-val">${emptyVal > 0 ? formatMillions(emptyVal) : 'Chưa nhập'}</b>
        </div>
        <div class="cb-stepper">
          <button id="roi-empty-dec" type="button" class="cb-step-btn" aria-label="Giảm 0,5 triệu" data-a="comboRoiStep" data-args="${attr({ field: 'emptyRent', delta: -500000 })}">−</button>
          <div class="cb-num-wrap">
            <input id="roi-empty-m" type="number" min="0" max="30" step="0.5" inputmode="decimal" placeholder="VD: 8" value="${esc(emptyM)}" data-a="comboRoiField" data-live data-args="${attr({ field: 'emptyRent', unit: 'm' })}">
            <span>triệu</span>
          </div>
          <button id="roi-empty-inc" type="button" class="cb-step-btn" aria-label="Tăng 0,5 triệu" data-a="comboRoiStep" data-args="${attr({ field: 'emptyRent', delta: 500000 })}">+</button>
        </div>
        <input id="roi-empty-range" type="range" min="0" max="30000000" step="500000" value="${Math.min(30000000, emptyVal)}" data-a="comboRoiField" data-live data-args="${attr({ field: 'emptyRent' })}" aria-label="Thanh trượt giá thuê trống">
        <div class="row between cb-scale"><span>0tr</span><span>15tr</span><span>30tr</span></div>
      </div>

      <div class="cb-roi-field">
        <div class="row between cb-roi-flbl">
          <label for="roi-furn-m">Thuê có nội thất / tháng ${hasRef ? '<small class="est-lbl">ước tính</small>' : ''}</label>
          <b class="cb-roi-val">${furnVal > 0 ? formatMillions(furnVal) : 'Chưa nhập'}${roi.extraPerMonth > 0 ? ` <small class="ok-txt">(+${formatMillions(roi.extraPerMonth)})</small>` : ''}</b>
        </div>
        <div class="cb-stepper">
          <button id="roi-furn-dec" type="button" class="cb-step-btn" aria-label="Giảm 0,5 triệu" data-a="comboRoiStep" data-args="${attr({ field: 'furnishedRent', delta: -500000 })}">−</button>
          <div class="cb-num-wrap">
            <input id="roi-furn-m" type="number" min="0" max="40" step="0.5" inputmode="decimal" placeholder="VD: 12" value="${esc(furnM)}" data-a="comboRoiField" data-live data-args="${attr({ field: 'furnishedRent', unit: 'm' })}">
            <span>triệu</span>
          </div>
          <button id="roi-furn-inc" type="button" class="cb-step-btn" aria-label="Tăng 0,5 triệu" data-a="comboRoiStep" data-args="${attr({ field: 'furnishedRent', delta: 500000 })}">+</button>
        </div>
        <input id="roi-furn-range" type="range" min="0" max="40000000" step="500000" value="${Math.min(40000000, furnVal)}" data-a="comboRoiField" data-live data-args="${attr({ field: 'furnishedRent' })}" aria-label="Thanh trượt giá thuê có nội thất">
        <div class="row between cb-scale"><span>0tr</span><span>20tr</span><span>40tr</span></div>
      </div>
    </div>

    ${roi.extraPerMonth > 0 && roi.cost > 0 ? `
      <div class="cb-verdict ${roi.paybackMonths <= 12 ? 'ok' : ''}">
        <div class="cb-verdict-top">
          <span class="tag ${roi.paybackMonths <= 12 ? 'ok' : ''}">${roi.paybackMonths <= 9 ? 'Hoàn vốn rất nhanh' : roi.paybackMonths <= 14 ? 'Hiệu quả đầu tư tốt' : 'Hòa vốn dài hạn'}</span>
          <small class="fine">Ước tính cho ${esc(item.name)}</small>
        </div>
        <h4>Hoàn vốn trong <em>${roi.paybackMonths} tháng</em> · Lãi ròng <em>${fmtTrSigned(roi.profit3y)}</em> sau 3 năm</h4>
        <p>Với vốn combo <b>${formatMillions(roi.cost)}</b>, chỉ cần cho thuê nhỉnh hơn căn trống <b>+${formatMillions(roi.needExtraFor12m)}/tháng</b> là hoàn vốn trong 12 tháng${roi.safetyMarginPct != null && roi.safetyMarginPct >= 0 ? ` — mức bạn nhập (<b>+${formatMillions(roi.extraPerMonth)}/th</b>) vượt ngưỡng an toàn tới <b class="ok-txt">+${roi.safetyMarginPct}%</b>` : ''}.</p>
      </div>

      <div class="cb-kpi4">
        <div class="cb-kpi">
          <small>Hoàn vốn</small>
          <strong>${roi.paybackMonths} tháng</strong>
          <span>${roi.profitMonths36} tháng thu lời thuần</span>
        </div>
        <div class="cb-kpi hi">
          <small>Tỷ suất vốn đồ</small>
          <strong>${roi.annualRoiPct}%/năm</strong>
          <span>+${formatMillions(roi.annualExtraNet)}/năm thực nhận</span>
        </div>
        <div class="cb-kpi">
          <small>Hệ số sinh lời 3 năm</small>
          <strong>${roi.multiple3y != null ? String(roi.multiple3y).replace('.', ',') + '× vốn' : '—'}</strong>
          <span>Lãi ròng ${fmtTrSigned(roi.profit3y)}</span>
        </div>
        <div class="cb-kpi">
          <small>Ngưỡng hòa vốn 1 năm</small>
          <strong>+${formatMillions(roi.needExtraFor12m)}/th</strong>
          <span>18 tháng: +${formatMillions(roi.needExtraFor18m)}/th</span>
        </div>
      </div>

      ${roiSingleAreaSvg(roi)}
      ${roiWealthCompareHtml(roi)}
      ${roiSensitivityHtml(roi)}
    ` : rentWarn
      ? '<p class="notice">Giá thuê có nội thất đang thấp hơn hoặc bằng căn trống — bạn điều chỉnh giá thuê có nội thất cao hơn để xem bài toán hoàn vốn nhé.</p>'
      : `<div class="cb-breakeven-hint">
          <b>Mốc tham khảo nhanh cho combo này (${formatMillions(roi.cost)}):</b>
          <p>Chỉ cần cho thuê cao hơn căn trống khoảng <b>+${formatMillions(roi.needExtraFor12m)}/tháng</b> là hoàn vốn trong đúng 12 tháng (hoặc <b>+${formatMillions(roi.needExtraFor18m)}/tháng</b> để hoàn vốn trong 18 tháng). Nhập giá thuê ước tính ở trên để xem biểu đồ dòng tiền &amp; 9 kịch bản đầu tư.</p>
        </div>`}
  </section>`;
}

// ---------- Màn hình chính #/combo ----------
function renderListPage() {
  const unit = defaultUnit();
  const isRent = currentMode() === 'rent';
  // Nhà phố: giá trên thẻ theo số phòng khách đã khai (mặc định 4 PN)
  const unitBundles = CB.bundles.filter((b) => b.unitType === unit).map((b) => (isHouse(b) ? composeHouse(b, houseOf()) : b));
  const minByTier = (t) => {
    const prices = unitBundles.filter((b) => b.tier === t && b.priceVnd).map((b) => b.priceVnd);
    return prices.length ? Math.min(...prices) : null;
  };
  const shownBundles = unitBundles.filter((b) => !CB.tier || b.tier === CB.tier);
  const shownSets = CB.sets.filter((s) => !CB.roomFilter || s.room === CB.roomFilter);

  const cardHtml = (c) => `<a class="cb-card" href="#/combo/${encodeURIComponent(c.id)}">
    <span class="cb-card-img">
      <img src="${esc(comboThumb(c.image))}" alt="${esc(c.name)}" loading="lazy" decoding="async">
      <span class="cb-badge">${esc(c.voucher?.pending ? 'Có voucher' : partnerCopy(c.voucher?.label || 'Có voucher'))}</span>
    </span>
    <span class="cb-card-body">
      <small class="cb-sup">${esc(c.supplierName)}${c.roomLabel ? ' · ' + esc(c.roomLabel) : ' · ' + esc(c.tierLabel)}</small>
      <b>${esc(c.name)}</b>
      <span class="cb-price">
        <strong>${formatVnd(c.priceVnd)}</strong>
        ${c.listPriceVnd ? `<s>${formatVnd(c.listPriceVnd)}</s>` : ''}
      </span>
      <span class="cb-meta">${c.itemCount} món · Giao ${c.deliveryDays} ngày</span>
    </span>
  </a>`;

  return `<div class="cb-page">
    <div class="cb-head">
      <div class="cb-toprow">
        <a class="back-home" href="#/">← Trang chính</a>
        <div class="cb-mode-pill" role="tablist" aria-label="Mục đích sử dụng">
          <button type="button" role="tab" class="${!isRent ? 'on' : ''}" aria-selected="${!isRent}" data-a="comboMode" data-args="${attr({ mode: 'live' })}">Để ở</button>
          <button type="button" role="tab" class="${isRent ? 'on' : ''}" aria-selected="${isRent}" data-a="comboMode" data-args="${attr({ mode: 'rent' })}">Cho thuê</button>
        </div>
      </div>
      <h1>Trọn gói, dọn vào ngay</h1>
      <p class="cb-sub">${isRent ? 'Sắm đồ rời đồng bộ, tối ưu chi phí cho thuê.' : 'Căn hộ, nhà phố — đồ rời sẵn có, giao nhanh.'}</p>
    </div>

    ${CB.tryIntent ? `<div class="cb-try-intent card">
      <div><b>Thử combo vào ảnh phòng của bạn bằng AI</b><p class="fine">Chọn một combo bên dưới rồi bấm <b>“Thử vào phòng tôi (AI)”</b> để ghép trực tiếp đồ vào ảnh phòng thật hoặc phòng mẫu.</p></div>
      <button type="button" class="tiny ghost" data-a="comboTryIntent" data-args="${attr({ on: false })}">Đóng</button>
    </div>` : ''}

    ${CB.loading && !CB.loaded ? '<p class="fine">Đang tải combo…</p>' : ''}
    ${CB.err ? `<p class="notice">${esc(CB.err)}</p>` : ''}

    <div class="cb-view-bar">
      <button type="button" class="chip ${CB.view === 'unit' ? 'on' : ''}" data-a="comboView" data-args="${attr({ view: 'unit' })}">Combo theo căn</button>
      <button type="button" class="chip ${CB.view === 'rooms' ? 'on' : ''}" data-a="comboView" data-args="${attr({ view: 'rooms' })}">Xem theo phòng (${CB.sets.length})</button>
    </div>

    ${CB.view === 'unit' ? `
      <section class="cb-sec">
        <h2>${isRent ? 'Cho thuê loại nào?' : 'Bạn ở nhà nào?'}</h2>
        <div class="cb-unit-grid">
          ${UNIT_TYPES.map((u) => `<button type="button" class="cb-unit-tile ${unit === u.id ? 'on' : ''}" data-a="comboUnit" data-args="${attr({ unit: u.id })}">
            <img src="${esc(comboThumb(u.photo))}" alt="${esc(u.label)}" loading="lazy" decoding="async">
            <span><b>${esc(u.label)}</b></span>
          </button>`).join('')}
        </div>
      </section>

      <section class="cb-sec">
        <h2>Ngân sách?</h2>
        <div class="cb-tier-grid">
          ${TIERS.map((t) => {
            const minP = minByTier(t.id);
            return `<button type="button" class="cb-tier-tile ${CB.tier === t.id ? 'on' : ''}" data-a="comboTier" data-args="${attr({ tier: t.id })}">
              <b>${esc(t.label)}</b>
              <small>${minP ? `từ ${formatMillions(minP)}` : 'Xem combo'}</small>
            </button>`;
          }).join('')}
        </div>
      </section>

      <section class="cb-sec">
        <div class="row between"><h2>Combo ${esc(UNIT_MAP[unit]?.label || '')}</h2><small class="fine">${shownBundles.length} combo</small></div>
        <div class="cb-grid">
          ${shownBundles.map(cardHtml).join('') || '<p class="fine">Chưa có combo phù hợp mức này — bạn thử chọn mức khác hoặc xem theo phòng.</p>'}
        </div>
      </section>
    ` : `
      <section class="cb-sec">
        <h2>Chọn theo từng phòng</h2>
        <div class="chips cb-room-chips">
          <button type="button" class="chip ${!CB.roomFilter ? 'on' : ''}" data-a="comboRoomFilter" data-args="${attr({ room: '' })}">Tất cả (${CB.sets.length})</button>
          ${ROOMS.map((r) => {
            const n = CB.sets.filter((s) => s.room === r.id).length;
            return `<button type="button" class="chip ${CB.roomFilter === r.id ? 'on' : ''}" data-a="comboRoomFilter" data-args="${attr({ room: r.id })}">${esc(r.label)} (${n})</button>`;
          }).join('')}
        </div>
        <div class="cb-grid">${shownSets.map(cardHtml).join('') || '<p class="fine">Chưa có bộ nào trong phòng này.</p>'}</div>
      </section>
    `}

    <p class="cb-b2b-line"><button type="button" class="linkish" data-a="comboB2bOpen">Cần số lượng lớn? Chuyên viên tư vấn trực tiếp</button></p>
  </div>`;
}

// ---------- Màn hình chi tiết #/combo/<id> ----------
function renderDetailPage(id) {
  if (CB.detailLoading || CB.detailId !== id) return `<div class="cb-page"><a class="back-home" href="#/combo">← Tất cả combo</a><p class="fine">Đang tải chi tiết combo…</p></div>`;
  const d = CB.detail;
  if (!d?.item) return `<div class="cb-page"><a class="back-home" href="#/combo">← Tất cả combo</a><p class="notice">${esc(CB.err || 'Không tìm thấy combo này.')}</p></div>`;

  const isRent = currentMode() === 'rent';
  const item = viewItem();
  const addon = viewAddon();
  const totalVnd = (Number(item.priceVnd) || 0) + (Number(addon?.priceVnd) || 0);
  const listTotalVnd = (Number(item.listPriceVnd || item.priceVnd) || 0) + (Number(addon?.listPriceVnd || addon?.priceVnd) || 0);
  const imgs = detailGallery();
  const slide = imgs[CB.slideIdx] || imgs[0] || { src: item.image, roomLabel: item.roomLabel || '' };
  const roomsList = labelRooms(item.kind === 'bundle' ? (item.sets || []) : [item]);
  const checkedLabel = formatShortDate(item.priceCheckedAt);

  const allAddons = d.bathAddons || [];
  const shownAddons = CB.addonsExpanded ? allAddons : allAddons.slice(0, 4);

  return `<div class="cb-page cb-detail">
    <div class="cb-toprow">
      <a class="back-home" href="#/combo">← Tất cả combo</a>
      <div class="cb-mode-pill" role="tablist" aria-label="Mục đích sử dụng">
        <button type="button" role="tab" class="${!isRent ? 'on' : ''}" aria-selected="${!isRent}" data-a="comboMode" data-args="${attr({ mode: 'live' })}">Để ở</button>
        <button type="button" role="tab" class="${isRent ? 'on' : ''}" aria-selected="${isRent}" data-a="comboMode" data-args="${attr({ mode: 'rent' })}">Cho thuê</button>
      </div>
    </div>

    <div class="cb-gallery">
      <div class="cb-stage">
        <img src="${esc(comboStageImg(slide.src))}" alt="${esc(item.name)}" decoding="async">
        ${slide.roomLabel ? `<span class="cb-stage-lbl">${esc(slide.roomLabel)}</span>` : ''}
        <button type="button" class="cb-img-try" data-a="comboTryOpen" data-args="${attr({ comboId: item.id, setId: slide.setId || item.id })}">
          ${AI_SPARK_SVG}
          <span>Thử vào phòng tôi</span>
        </button>
        ${imgs.length > 1 ? `<button type="button" class="cb-nav prev" aria-label="Ảnh trước" data-a="comboSlide" data-args="${attr({ delta: -1 })}">‹</button>
          <button type="button" class="cb-nav next" aria-label="Ảnh sau" data-a="comboSlide" data-args="${attr({ delta: 1 })}">›</button>` : ''}
      </div>
      ${imgs.length > 1 ? `<div class="cb-thumbs">${imgs.map((im, i) => `<button type="button" class="${i === CB.slideIdx ? 'on' : ''}" data-a="comboSlide" data-args="${attr({ i })}"><img src="${esc(comboThumb(im.src))}" alt="${esc(im.roomLabel || '')}" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}
    </div>

    <div class="cb-info card">
      <div class="cb-tags"><span class="tag">${esc(item.supplierName)}</span><span class="tag">${esc(item.tierLabel)}</span><span class="tag ok">${esc(partnerCopy(item.voucher?.label || 'Có voucher'))}</span></div>
      <h1>${esc(item.name)}</h1>
      <div class="cb-big-price">
        <strong>${formatVnd(totalVnd)}</strong>
        ${listTotalVnd > totalVnd ? `<s>${formatVnd(listTotalVnd)}</s>` : ''}
      </div>
      <p class="fine">${checkedLabel ? `Giá tham khảo ngày ${checkedLabel} · ` : ''}Giao trong ${item.deliveryDays} ngày · Đồ rời có sẵn</p>
    </div>

    <section class="card cb-plan-banner">
      <div class="cb-plan-banner-text">
        <span class="tag">Phối cảnh 3D bằng AI</span>
        <h2>Thử combo này trong căn nhà của bạn</h2>
        <p class="fine">${hasPlan(S.home())
          ? `Mặt bằng: <b>${esc(S.home().flows.space?.source?.name || 'nhà bạn')}</b>. Gồm ảnh 3D toàn căn và từng phòng.`
          : 'Tải mặt bằng lên để xem ảnh 3D toàn căn và từng phòng.'}</p>
      </div>
      <div class="cb-plan-banner-acts">
        <button type="button" class="primary cb-plan-open-btn" data-a="comboPlanOpen" data-args="${attr({ comboId: item.id, useHomePlan: hasPlan(S.home()) })}">
          ${AI_SPARK_SVG}
          <span>Thử trong nhà tôi</span>
        </button>
        ${hasPlan(S.home()) ? `<button type="button" class="ghost small" data-a="comboPlanOpen" data-args="${attr({ comboId: item.id, useHomePlan: false })}">Đổi mặt bằng</button>` : ''}
      </div>
    </section>
    ${isHouse(item) ? renderHouseAsk() : ''}

    <section class="card cb-rooms-list">
      <h2>Danh sách đồ trong combo (${item.itemCount + (addon?.itemCount || 0)} món)</h2>
      ${roomsList.map((s) => `<div class="cb-room-block">
        <div class="row between"><b>${esc(s.displayRoomLabel || s.roomLabel)} · ${esc(s.name)}</b><span>${formatVnd(s.priceVnd)}</span></div>
        <ul class="cb-items">${(s.items || []).map((it) => `<li><span>${esc(it.name)} <b>×${it.qty || 1}</b></span>${it.size ? `<small>${esc(it.size)}</small>` : ''}</li>`).join('') || '<li><span>Trọn bộ theo ảnh mẫu</span></li>'}</ul>
      </div>`).join('')}
      ${addon ? `<div class="cb-room-block addon">
        <div class="row between"><b>+ Nhà tắm (${esc(addon.supplierName)}) · ${esc(addon.name)}</b><span>${formatVnd(addon.priceVnd)}</span></div>
        <ul class="cb-items">${(addon.items || []).map((it) => `<li><span>${esc(it.name)} <b>×${it.qty || 1}</b></span></li>`).join('')}</ul>
      </div>` : ''}
    </section>

    ${allAddons.length ? `<section class="card cb-addons">
      <div class="row between cb-addon-head">
        <h3>+ Nhà tắm <small class="fine">(tùy chọn cộng thêm)</small></h3>
        <div class="row">
          ${CB.addonId ? `<button type="button" class="tiny ghost" data-a="comboAddon" data-args="${attr({ id: CB.addonId })}">Bỏ chọn</button>` : ''}
          ${allAddons.length > 4 ? `<button type="button" class="tiny ghost cb-addon-more" data-a="comboAddonsToggle">${CB.addonsExpanded ? 'Thu gọn' : `Xem thêm (${allAddons.length - 4})`}</button>` : ''}
        </div>
      </div>
      <div class="cb-addon-strip ${CB.addonsExpanded ? 'expanded' : 'collapsed'}">${shownAddons.map((a) => `<button type="button" class="cb-addon-card ${CB.addonId === a.id ? 'on' : ''}" data-a="comboAddon" data-args="${attr({ id: a.id })}">
        <img src="${esc(comboThumb(a.image))}" alt="${esc(a.name)}" loading="lazy" decoding="async">
        <b>${esc(a.name)}</b><small>+${formatVnd(isHouse(item) ? (Number(a.priceVnd) || 0) * houseOf().baths : a.priceVnd)}${isHouse(item) && houseOf().baths > 1 ? ` (×${houseOf().baths})` : ''}</small>
      </button>`).join('')}</div>
    </section>` : ''}

    ${renderRoiBlock(item, addon)}

    ${moduleOn('experts') ? '<p class="cb-kts-line"><a class="cb-sub-cta" href="#/experts">Muốn thiết kế riêng? Liên hệ Flexfit →</a></p>' : ''}

    <div class="cb-sticky-cta">
      <div class="cb-sticky-price">
        <strong>${formatVnd(totalVnd)}</strong>
        <small>${esc(item.voucher?.pending ? 'Có voucher ưu đãi' : partnerCopy(item.voucher?.label || 'Có voucher'))}</small>
      </div>
      <button type="button" class="primary cb-main-cta" data-a="comboVoucherOpen"><span class="cb-cta-full">Nhận ngay voucher ưu đãi của combo này</span><span class="cb-cta-short">Nhận voucher ngay</span></button>
    </div>
  </div>`;
}

// ---------- Popup Thử combo vào phòng (giống Thử đồ lẻ nhưng 1 bước tối giản) ----------
let planRunSeq = 0;

function planTargetCombo() {
  if (CB.planComboId) {
    if (CB.detail?.item?.id === CB.planComboId) return CB.detail.item;
    const b = CB.bundles.find((x) => x.id === CB.planComboId);
    if (b) return b;
    const s = CB.sets.find((x) => x.id === CB.planComboId);
    if (s) return s;
  }
  return CB.detail?.item || null;
}

function planTargetSets() {
  const item = planTargetCombo();
  if (!item) return [];
  const base = item.kind === 'bundle' ? (item.sets || []) : [item];
  const addon = (CB.detail?.item?.id === item.id && CB.addonId)
    ? (CB.detail?.bathAddons || []).find((x) => x.id === CB.addonId)
    : null;
  return labelRooms([...base, ...(addon ? [addon] : [])]);
}

async function loadHomePlanPhotos() {
  const h = S.home();
  const src = hasPlan(h) ? h.flows.space?.source : null;
  if (src) {
    let url = '';
    if (src.type === 'library' && src.file) url = '/' + String(src.file).replace(/^\/+/, '');
    else if (src.docId) { try { url = await fileUrl(src.docId); } catch {} }
    CB.planHomeActive = { name: src.name || 'Mặt bằng nhà bạn', url, isPdf: !!src.isPdf, src };
  } else {
    CB.planHomeActive = null;
  }
  const docs = (h?.docs || []).filter((d) => /^image\//.test(d.type || '') && (d.kind === 'plan' || /mặt bằng|plan|layout/i.test(d.name || '')));
  const out = [];
  for (const d of docs.slice(-6).reverse()) {
    if (src?.docId && d.id === src.docId) continue;
    try {
      const url = await fileUrl(d.id);
      if (url) out.push({ id: d.id, name: d.name || 'Mặt bằng của bạn', url });
    } catch {}
  }
  CB.planHomePlans = out;
  S.touch('ui');
}

// Lưu ngược mặt bằng 2D vào Hồ sơ nhà nếu hồ sơ chưa có mặt bằng (để sang Tư vấn mặt bằng / Tạo ảnh 3D không phải tải lại)
async function syncPlanToHome(blob, name, sample = null) {
  const h = S.home();
  if (hasPlan(h)) return;
  try {
    if (sample?.id) {
      const libPlan = PLANS.find((p) => p.id === sample.id);
      if (libPlan) {
        S.mutate('Chọn mặt bằng từ Combo 3D', { via: 'combo', target: libPlan.name }, (hh) => {
          hh.flows.space.source = { type: 'library', planId: libPlan.id, file: libPlan.file, name: `${libPlan.project} · ${libPlan.name}` };
          const b = bedsOf(libPlan);
          if (b != null && S.F('bedrooms', hh) == null) S.setFact('bedrooms', b, 'doc', {}, hh);
          if (libPlan.area && S.F('areaApartment', hh) == null) S.setFact('areaApartment', libPlan.area, 'doc', {}, hh);
        });
        return;
      }
    }
    if (!blob) return;
    const docId = S.uid('file');
    await putFile(docId, blob);
    S.mutate('Lưu mặt bằng 2D vào hồ sơ nhà', { via: 'combo', target: name || 'Mặt bằng 2D' }, (hh) => {
      hh.docs.push({ id: docId, name: name || 'Mặt bằng 2D.jpg', type: blob.type || 'image/jpeg', size: blob.size || 0, kind: 'plan', at: Date.now() });
      hh.flows.space.source = { type: 'upload', docId, name: name || 'Mặt bằng 2D' };
    });
  } catch { /* bỏ qua nếu bộ nhớ đầy */ }
}

// Lưu trọn bộ ảnh 3D (Top-view + từng phòng) vào Hồ sơ nhà & Thư viện kết quả (S.saveResult('render', ...))
async function saveComboPlanResultToHome(combo) {
  if (!CB.planTop?.image || CB.planSaved) return;
  try {
    const h = S.home();
    const docs = [];
    const topBlob = await (await fetch(CB.planTop.image)).blob();
    const topId = S.uid('file');
    await putFile(topId, topBlob);
    docs.push({ id: topId, kind: 'top', label: '3D Top-view toàn căn', name: `3D Top-view · ${combo?.name || 'Combo'}.png`, type: topBlob.type || 'image/png', size: topBlob.size });
    const doneRooms = CB.planRooms.filter((r) => r.status === 'done' && r.image);
    for (const r of doneRooms) {
      const b = await (await fetch(r.image)).blob();
      const id = S.uid('file');
      await putFile(id, b);
      docs.push({ id, kind: 'room', label: r.name, name: `3D ${r.name} · ${combo?.name || 'Combo'}.png`, type: b.type || 'image/png', size: b.size });
    }
    S.mutate('Lưu bộ ảnh 3D theo combo', { via: 'combo', target: combo?.name || 'Combo 3D', homeId: h.id }, (hh) => {
      for (const d of docs) hh.docs.push({ id: d.id, name: d.name, type: d.type, size: d.size, kind: 'render', at: Date.now() });
      S.saveResult(
        'render',
        {
          docId: docs[0].id,
          images: docs.map((d) => ({ docId: d.id, kind: d.kind, label: d.label })),
          rooms: doneRooms.map((r) => r.name),
          room: 'Toàn nhà',
          style: combo?.name || 'Combo nội thất',
          comboId: combo?.id || null,
          comboName: combo?.name || '',
          ai: true,
        },
        `Combo 3D · ${combo?.name || 'Toàn căn'} (Top-view + ${doneRooms.length} phòng)`,
        { home: hh },
      );
    });
    CB.planSaved = true;
  } catch { /* bỏ qua nếu IndexedDB đầy */ }
}

async function loadSamplePlansForCombo(combo) {
  try { await plansReady; } catch {}
  const wantBeds = { studio: 0, '1pn': 1, '2pn': 2, '3pn': 3 }[combo?.unitType];
  const list = Array.isArray(PLANS) ? PLANS.filter((p) => p?.file) : [];
  const matched = wantBeds != null ? list.filter((p) => p.bedrooms === wantBeds) : [];
  const pool = matched.length >= 4 ? matched : list;
  // Chọn tối đa 6 mẫu đa dạng dự án để khách bấm thử 1 chạm
  const picked = [];
  const seenProj = new Set();
  for (const p of pool) {
    if (picked.length >= 6) break;
    if (seenProj.has(p.project) && pool.length > 6) continue;
    seenProj.add(p.project);
    picked.push(p);
  }
  for (const p of pool) {
    if (picked.length >= 6) break;
    if (!picked.includes(p)) picked.push(p);
  }
  CB.planSamples = picked.map((p) => ({
    id: p.id,
    name: p.name || p.project || 'Mặt bằng mẫu',
    project: p.project || '',
    beds: p.bedrooms,
    area: p.area,
    url: '/' + String(p.file).replace(/^\/+/, ''),
  }));
  S.touch('ui');
}

A.comboPlanOpen = async ({ comboId, useHomePlan = false } = {}) => {
  const targetId = comboId || CB.detail?.item?.id || '';
  if (CB.planComboId !== targetId) A.comboPlanReset();
  CB.planComboId = targetId;
  CB.planOpen = true;
  CB.planStatus = '';
  const combo = planTargetCombo();
  await loadHomePlanPhotos();
  loadSamplePlansForCombo(combo);
  S.touch('ui');
  if ((useHomePlan || CB.planIntent) && hasPlan(S.home())) {
    CB.planIntent = false;
    return A.comboPlanUseHome();
  }
  return {};
};

A.comboPlanUseHome = async () => {
  const h = S.home();
  if (!hasPlan(h)) { CB.planStatus = 'Hồ sơ nhà chưa có mặt bằng 2D.'; S.touch('ui'); return {}; }
  CB.planStatus = 'Đang đọc mặt bằng từ hồ sơ nhà bạn…';
  S.touch('ui');
  try {
    const file = await spaceFile(h.flows.space.source, { image: true });
    if (!file?.data) throw new Error('Không đọc được mặt bằng');
    const previewUrl = `data:${file.mime};base64,${file.data}`;
    CB.planImg = { mime: file.mime, data: file.data, w: file.w || 0, h: file.h || 0 };
    CB.planPreviewUrl = previewUrl;
    CB.planTop = null;
    CB.planRooms = [];
    CB.planRoomToken = '';
    CB.planSaved = false;
    CB.planStatus = '';
    CB.planActiveTab = 'plan';
    S.touch('ui');
    return A.comboPlanRun();
  } catch (e) {
    CB.planStatus = e?.message || 'Chưa đọc được mặt bằng từ hồ sơ nhà.';
    S.touch('ui');
    return {};
  }
};

A.comboPlanClose = () => {
  planRunSeq += 1;
  CB.planOpen = false;
  CB.planBusy = false;
  CB.planPhase = '';
  S.touch('ui');
  return {};
};

A.comboPlanReset = () => {
  planRunSeq += 1;
  CB.planImg = null;
  CB.planPreviewUrl = '';
  CB.planBusy = false;
  CB.planPhase = '';
  CB.planStatus = '';
  CB.planTop = null;
  CB.planRooms = [];
  CB.planRoomToken = '';
  CB.planActiveTab = 'plan';
  S.touch('ui');
  return {};
};

A.comboPlanTab = ({ tab }) => {
  if (!tab) return {};
  CB.planActiveTab = tab;
  S.touch('ui');
  return {};
};

A.comboPlanStep = ({ delta = 1 } = {}) => {
  const tabs = ['plan', 'top', ...CB.planRooms.map((r) => r.id)];
  if (tabs.length < 2) return {};
  const idx = tabs.indexOf(CB.planActiveTab);
  const next = idx < 0 ? 0 : (idx + delta + tabs.length) % tabs.length;
  CB.planActiveTab = tabs[next];
  S.touch('ui');
  return {};
};

A.comboPlanToVoucher = () => {
  const comboId = CB.planComboId;
  CB.planOpen = false;
  if (comboId && CB.detail?.item?.id === comboId) {
    S.touch('ui');
    return A.comboVoucherOpen();
  }
  if (comboId) location.hash = '/combo/' + encodeURIComponent(comboId);
  S.touch('ui');
  return {};
};

A.comboPlanFile = async ({ files }) => {
  const f = files?.[0];
  if (!f) return {};
  if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 20e6) {
    CB.planStatus = 'Chọn ảnh mặt bằng JPG, PNG hoặc WebP dưới 20 MB nhé.'; S.touch('ui'); return {};
  }
  try {
    const { payload, previewUrl } = await blobToRoomPayload(f);
    CB.planImg = payload;
    CB.planPreviewUrl = previewUrl;
    CB.planTop = null;
    CB.planRooms = [];
    CB.planRoomToken = '';
    CB.planSaved = false;
    CB.planStatus = '';
    CB.planActiveTab = 'plan';
    S.touch('ui');
    void syncPlanToHome(f, f.name);
    return A.comboPlanRun();
  } catch {
    CB.planStatus = 'Không đọc được ảnh mặt bằng này, bạn chọn ảnh khác nhé.';
    S.touch('ui');
    return {};
  }
};

A.comboPlanPickSample = async ({ url, sampleId } = {}) => {
  if (!url) return {};
  try {
    const { payload, previewUrl } = await imageUrlToRoomPayload(url);
    CB.planImg = payload;
    CB.planPreviewUrl = previewUrl;
    CB.planTop = null;
    CB.planRooms = [];
    CB.planRoomToken = '';
    CB.planSaved = false;
    CB.planStatus = '';
    CB.planActiveTab = 'plan';
    S.touch('ui');
    if (sampleId) void syncPlanToHome(null, '', { id: sampleId });
    return A.comboPlanRun();
  } catch {
    CB.planStatus = 'Không nạp được ảnh mặt bằng mẫu.';
    S.touch('ui');
    return {};
  }
};

async function runSingleComboPlanRoom(room, runId) {
  if (!CB.planTop?.data || !room) return;
  room.status = 'running';
  room.error = '';
  S.touch('ui');
  try {
    const resp = await fetch('/api/render?mode=combo-plan-room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        top: CB.planTop.send || { mime: CB.planTop.mime, data: CB.planTop.data },
        room: {
          id: room.id, name: room.name, roomTypes: room.roomTypes, box: room.box,
          shape: room.shape, door: room.door, windows: room.windows,
          furniture: room.furniture, stand: room.stand, ahead: room.ahead, left: room.left, right: room.right,
          setIds: room.setIds,
        },
        roomToken: CB.planRoomToken || undefined,
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (runId !== planRunSeq) return;
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.image) {
      room.status = 'error';
      room.error = data.message || 'Chưa tạo được ảnh 3D phòng này.';
    } else {
      room.status = 'done';
      room.image = data.image;
      room.error = '';
    }
  } catch (e) {
    if (runId !== planRunSeq) return;
    room.status = 'error';
    room.error = e.name === 'TimeoutError' ? 'Tạo ảnh lâu quá, bạn bấm thử lại phòng này nhé.' : 'Chưa kết nối được AI.';
  }
  S.touch('ui');
}

A.comboPlanRetryRoom = async ({ roomId }) => {
  const room = CB.planRooms.find((r) => r.id === roomId);
  if (!room || room.status === 'running' || !CB.planTop?.data) return {};
  const runId = planRunSeq;
  await runSingleComboPlanRoom(room, runId);
  return {};
};

A.comboPlanRun = async () => {
  if (CB.planBusy || !CB.planImg) return {};
  const combo = planTargetCombo();
  const sets = planTargetSets();
  if (!sets.length) {
    CB.planStatus = 'Không tìm thấy bộ nội thất trong combo này.'; S.touch('ui'); return {};
  }
  const runId = ++planRunSeq;
  CB.planBusy = true;
  CB.planSaved = false;
  CB.planPhase = 'top';
  CB.planStatus = 'Bước 1/2: AI đang dựng ảnh 3D Top-view từ mặt bằng 2D và combo của bạn…';
  CB.planTop = null;
  CB.planRooms = [];
  CB.planRoomToken = '';
  CB.planActiveTab = 'top';
  S.touch('ui');

  try {
    if (net.available && !loggedIn()) await ensureSession().catch(() => null);
    const resp = await fetch('/api/render?mode=combo-plan-top', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plan: CB.planImg,
        bundleId: combo?.kind === 'bundle' ? combo.id : undefined,
        setIds: sets.map((x) => x.id),
      }),
      signal: AbortSignal.timeout(130_000),
    });
    if (runId !== planRunSeq) return {};
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 401) {
      CB.planBusy = false; CB.planPhase = ''; CB.planStatus = ''; S.touch('ui');
      return sessionLost('render', () => A.comboPlanRun());
    }
    if (!resp.ok || !data.top?.image) {
      CB.planBusy = false;
      CB.planPhase = '';
      CB.planStatus = data.message || 'Chưa dựng được ảnh 3D tổng thể. Bạn thử lại nhé.';
      S.touch('ui');
      return {};
    }

    const base64 = String(data.top.image).split(',')[1] || '';
    CB.planTop = { image: data.top.image, mime: data.top.mime || 'image/png', data: base64 };
    // Bản nén (≤1600px JPEG) để gửi lại cho bước từng phòng — ảnh gốc 2K có thể vượt trần 4,5 MB của Vercel.
    try {
      const { payload } = await blobToRoomPayload(await (await fetch(data.top.image)).blob());
      CB.planTop.send = { mime: payload.mime, data: payload.data };
    } catch { /* gửi ảnh gốc */ }
    CB.planRoomToken = data.roomToken || '';
    CB.planRooms = (Array.isArray(data.rooms) ? data.rooms : []).map((r, i) => ({
      ...r,
      id: r.id || `room-${i + 1}`,
      status: 'pending',
      image: null,
      error: '',
    }));
    CB.planPhase = 'rooms';
    CB.planStatus = CB.planRooms.length
      ? `Bước 2/2: Đã xong 3D Top-view! Đang dựng ảnh 3D cho ${CB.planRooms.length} phòng…`
      : '';
    CB.planActiveTab = 'top';
    S.touch('ui');

    // Chạy song song tối đa 2 phòng một lúc để nhanh mà không quá tải API
    const queue = [...CB.planRooms];
    const worker = async () => {
      while (queue.length && runId === planRunSeq) {
        const next = queue.shift();
        if (next) await runSingleComboPlanRoom(next, runId);
      }
    };
    await Promise.all([worker(), worker()]);
    if (runId !== planRunSeq) return {};

    const doneCount = CB.planRooms.filter((r) => r.status === 'done').length;
    CB.planPhase = 'done';
    CB.planStatus = doneCount
      ? `Hoàn tất: 1 ảnh 3D Top-view + ${doneCount}/${CB.planRooms.length} ảnh 3D từng phòng (đã lưu vào Hồ sơ nhà).`
      : 'Đã xong ảnh 3D Top-view. Bạn có thể bấm thử lại từng phòng bên trái.';
    void saveComboPlanResultToHome(combo);
    S.track('value', 'combo_plan_3d');
  } catch (e) {
    if (runId !== planRunSeq) return {};
    CB.planStatus = e.name === 'TimeoutError' ? 'Tạo ảnh mất hơi lâu. Bạn bấm thử lại nhé.' : 'Chưa kết nối được AI.';
  } finally {
    if (runId === planRunSeq) {
      CB.planBusy = false;
      S.touch('ui');
    }
  }
  return {};
};
// ---------- Popup Ốp combo lên mặt bằng 2D → 3D Top-view + 3D từng phòng ----------
function renderPlanModal() {
  if (!CB.planOpen) return '';
  const combo = planTargetCombo();
  const sets = planTargetSets();
  // Gộp ảnh đại diện các bộ duy nhất để khách thấy rõ input combo
  const uniqueSets = [];
  const seen = new Set();
  for (const s of sets) {
    if (!s?.id || seen.has(s.id)) continue;
    seen.add(s.id);
    uniqueSets.push(s);
  }
  const hasPlan = !!CB.planPreviewUrl;

  if (!hasPlan) {
    return `<div class="cb-try-modal cb-plan-modal" role="dialog" aria-modal="true" aria-label="Thử combo trong căn nhà của bạn">
      <button type="button" class="cb-tm-close" aria-label="Đóng" data-a="comboPlanClose">×</button>
      <div class="cb-tm-home">
        <div class="cb-tm-brand">
          <b>Flexfit</b>
          <span>Thử combo trong căn nhà của bạn</span>
        </div>
        <div class="cb-tm-cols">
          <div class="cb-tm-left">
            <h1>Tải mặt bằng 2D của <em>bạn</em></h1>
            <p class="cb-pm-lead">Xem <b>${esc(combo?.name || 'combo đã chọn')}</b> trong nhà bạn: ảnh 3D toàn căn và từng phòng.</p>
            ${uniqueSets.length ? `<div class="cb-pm-combo-strip">
              ${uniqueSets.map((s) => `<div class="cb-pm-set-chip">
                <img src="${esc(comboThumb(s.image))}" alt="${esc(s.name)}" decoding="async">
                <span><b>${esc(s.displayRoomLabel || s.roomLabel || '')}</b><small>${esc(s.name)}</small></span>
              </div>`).join('')}
            </div>` : ''}
            ${CB.planHomeActive ? `<div class="cb-pm-home-active">
              ${CB.planHomeActive.url && !CB.planHomeActive.isPdf ? `<img src="${esc(CB.planHomeActive.url)}" alt="${esc(CB.planHomeActive.name)}">` : ''}
              <div>
                <small>Mặt bằng đang lưu trong hồ sơ nhà bạn</small>
                <b>${esc(CB.planHomeActive.name)}</b>
              </div>
              <button type="button" class="primary small" data-a="comboPlanUseHome">Dùng mặt bằng này</button>
            </div>` : ''}
            <label class="cb-tm-drop" id="cb-pm-dropzone">
              <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <rect x="6" y="8" width="36" height="32" rx="3"/>
                <path d="M6 22h18v18M24 22h18M24 8v14"/>
              </svg>
              <strong>Chọn hoặc kéo thả ảnh mặt bằng 2D</strong>
              <small>Tự động dựng 3D Top-view và ảnh 3D cho từng phòng · JPG, PNG, WebP</small>
              <input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="comboPlanFile">
            </label>
            ${CB.planStatus ? `<p class="cb-tm-err">${esc(CB.planStatus)}</p>` : ''}
            ${CB.planHomePlans.length ? `<div class="cb-tm-home-pics">
              <small>Mặt bằng đã lưu trong hồ sơ nhà bạn</small>
              <div class="cb-tm-mini-grid">
                ${CB.planHomePlans.map((p) => `<button type="button" data-a="comboPlanPickSample" data-args="${attr({ url: p.url })}"><img src="${esc(p.url)}" alt="${esc(p.name)}"><span>${esc(p.name)}</span></button>`).join('')}
              </div>
            </div>` : ''}
          </div>
          <div class="cb-tm-right">
            <h2>Hoặc thử với mặt bằng 2D mẫu</h2>
            <div class="cb-tm-rooms cb-pm-samples">
              ${CB.planSamples.map((p) => `<button type="button" data-a="comboPlanPickSample" data-args="${attr({ url: p.url, sampleId: p.id })}">
                <img src="${esc(p.url)}" alt="${esc(p.name)}" loading="lazy" decoding="async">
                <span>${esc(p.project || p.name)}</span>
                <small>${esc(p.name)}${p.area ? ` · ${p.area} m²` : ''}</small>
              </button>`).join('') || '<p class="fine">Đang tải thư viện mặt bằng mẫu…</p>'}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  // Màn hình kết quả: Sidebar danh sách view (2D gốc, 3D Top-view, 3D từng phòng) + Stage chính
  const activeTab = CB.planActiveTab || 'top';
  const activeRoom = CB.planRooms.find((r) => r.id === activeTab) || null;
  const activeSet = activeTab.startsWith('set:')
    ? uniqueSets.find((s) => s.id === activeTab.slice(4)) || null
    : null;
  const mainTabs = ['plan', 'top', ...CB.planRooms.map((r) => r.id)];
  const mainIdx = mainTabs.indexOf(activeTab);
  const viewCounter = mainIdx >= 0 ? `${mainIdx + 1}/${mainTabs.length} · ` : '';

  let stageImg = CB.planPreviewUrl;
  let stageLabel = `${viewCounter}Mặt bằng 2D gốc`;
  let stageWorking = false;
  let stageWorkingMsg = '';
  let stageError = '';
  let downloadName = 'jega-mat-bang-2d.jpg';
  let canDownload = true;

  if (activeSet) {
    stageImg = comboStageImg(activeSet.image);
    stageLabel = `Ảnh mẫu combo · ${activeSet.displayRoomLabel || activeSet.roomLabel || ''} · ${activeSet.name}`;
    downloadName = `jega-combo-${activeSet.id}.jpg`;
    canDownload = false;
  } else if (activeTab === 'top') {
    stageLabel = `${viewCounter}3D Top-view toàn căn`;
    downloadName = 'flexfit-combo-3d-topview.png';
    if (CB.planTop?.image) {
      stageImg = CB.planTop.image;
    } else if (CB.planPhase === 'top' && CB.planBusy) {
      stageImg = CB.planPreviewUrl;
      stageWorking = true;
      stageWorkingMsg = 'AI đang dựng ảnh 3D Top-view từ mặt bằng 2D và bộ combo…';
    } else if (CB.planStatus) {
      stageError = CB.planStatus;
      canDownload = false;
    }
  } else if (activeRoom) {
    stageLabel = `${viewCounter}3D · ${activeRoom.name}`;
    downloadName = `flexfit-combo-3d-${activeRoom.id}.png`;
    if (activeRoom.image) {
      stageImg = activeRoom.image;
    } else if (activeRoom.status === 'running' || activeRoom.status === 'pending') {
      stageImg = CB.planTop?.image || CB.planPreviewUrl;
      stageWorking = true;
      stageWorkingMsg = activeRoom.status === 'running'
        ? `AI đang dựng góc nhìn 3D cho ${activeRoom.name}…`
        : `${activeRoom.name} đang chờ tới lượt dựng 3D…`;
    } else if (activeRoom.status === 'error') {
      stageImg = CB.planTop?.image || CB.planPreviewUrl;
      stageError = activeRoom.error || `Chưa tạo được ảnh 3D cho ${activeRoom.name}.`;
      canDownload = false;
    }
  }

  const badgeOf = (status) => status === 'done' ? '<em class="ok">Xong</em>'
    : status === 'running' ? '<em class="run">Đang dựng…</em>'
    : status === 'error' ? '<em class="err">Lỗi</em>'
    : '<em>Chờ</em>';
  const showFootbar = !stageWorking && !stageError && !activeSet && CB.planBusy && CB.planStatus;

  return `<div class="cb-try-modal cb-plan-modal" role="dialog" aria-modal="true" aria-label="Kết quả 3D từ mặt bằng 2D">
    <button type="button" class="cb-tm-close" aria-label="Đóng" data-a="comboPlanClose">×</button>
    <div class="cb-tm-editor">
      <aside class="cb-tm-sidebar">
        <header>
          <b>3D từ mặt bằng 2D</b>
          <small>${esc(combo?.name || 'Combo nội thất')}</small>
        </header>
        <div class="cb-tm-side-body">
          <div class="cb-pm-views">
            <small>Các góc nhìn (${1 + (CB.planTop ? 1 : 0) + CB.planRooms.filter((r) => r.status === 'done').length} ảnh)</small>
            <div class="cb-pm-view-list">
              <button type="button" class="cb-pm-view-btn ${activeTab === 'plan' ? 'on' : ''}" data-a="comboPlanTab" data-args="${attr({ tab: 'plan' })}">
                <img src="${esc(CB.planPreviewUrl)}" alt="Mặt bằng 2D gốc">
                <span><b>Mặt bằng 2D gốc</b><small>Đầu vào</small></span>
              </button>
              <button type="button" class="cb-pm-view-btn ${activeTab === 'top' ? 'on' : ''}" data-a="comboPlanTab" data-args="${attr({ tab: 'top' })}">
                <img src="${esc(CB.planTop?.image || CB.planPreviewUrl)}" alt="3D Top-view" class="${CB.planTop?.image ? '' : 'is-pending'}">
                <span><b>3D Top-view tổng thể</b>${CB.planTop?.image ? '<em class="ok">Xong</em>' : CB.planBusy ? '<em class="run">Đang dựng…</em>' : '<em class="err">Chưa có</em>'}</span>
              </button>
              ${CB.planRooms.map((r) => `<button type="button" class="cb-pm-view-btn ${activeTab === r.id ? 'on' : ''}" data-a="comboPlanTab" data-args="${attr({ tab: r.id })}">
                <img src="${esc(r.image || CB.planTop?.image || CB.planPreviewUrl)}" alt="${esc(r.name)}" class="${r.image ? '' : 'is-pending'}">
                <span><b>${esc(r.name)}</b>${badgeOf(r.status)}</span>
              </button>`).join('')}
            </div>
          </div>

          ${uniqueSets.length ? `<div class="cb-tm-other-rooms cb-pm-sets-block">
            <small>Combo đang thử <span class="cb-pm-hint">(bấm để xem ảnh)</span></small>
            <div class="cb-pm-mini-sets">
              ${uniqueSets.map((s) => `<button type="button" class="cb-pm-mini-set ${activeTab === `set:${s.id}` ? 'on' : ''}" data-a="comboPlanTab" data-args="${attr({ tab: `set:${s.id}` })}">
                <img src="${esc(comboThumb(s.image))}" alt="${esc(s.name)}" loading="lazy" decoding="async">
                <span><b>${esc(s.displayRoomLabel || s.roomLabel || '')}</b><small>${esc(s.name)}</small></span>
              </button>`).join('')}
            </div>
          </div>` : ''}
        </div>
        <footer>
          <button type="button" class="primary cb-tm-voucher-btn" data-a="comboPlanToVoucher">Nhận voucher combo này</button>
        </footer>
      </aside>

      <main class="cb-tm-canvas cb-pm-canvas">
        <div class="cb-tm-toolbar cb-pm-toolbar">
          <button type="button" data-a="comboPlanReset" ${CB.planBusy ? 'disabled' : ''}>← Đổi mặt bằng</button>
          <label class="cb-tm-tb-upload">Tải mặt bằng khác<input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="comboPlanFile"></label>
          ${activeRoom && CB.planTop?.data ? `<button type="button" data-a="comboPlanRetryRoom" data-args="${attr({ roomId: activeRoom.id })}" ${activeRoom.status === 'running' ? 'disabled' : ''}>Dựng lại phòng này</button>` : ''}
          ${!activeRoom && !activeSet ? `<button type="button" data-a="comboPlanRun" ${CB.planBusy ? 'disabled' : ''}>Dựng lại toàn bộ</button>` : ''}
          ${stageImg && !stageWorking && canDownload ? `<a class="cb-tm-dl" href="${esc(stageImg)}" download="${esc(downloadName)}">Tải ảnh này</a>` : ''}
        </div>

        <div class="cb-tm-stage cb-pm-stage ${showFootbar ? 'has-foot' : ''}">
          <span class="cb-pm-stage-pill">${esc(stageLabel)}</span>
          <img class="cb-tm-img-main" src="${esc(stageImg)}" alt="${esc(stageLabel)}">
          ${mainTabs.length > 1 && !activeSet ? `
            <button type="button" class="cb-pm-arrow prev" aria-label="Ảnh trước" data-a="comboPlanStep" data-args="${attr({ delta: -1 })}">‹</button>
            <button type="button" class="cb-pm-arrow next" aria-label="Ảnh sau" data-a="comboPlanStep" data-args="${attr({ delta: 1 })}">›</button>
          ` : ''}
        </div>

        ${stageWorking ? `<div class="cb-tm-working"><span></span><b>${esc(stageWorkingMsg)}</b><small>Thường mất khoảng 25–45 giây mỗi ảnh</small></div>` : ''}
        ${!stageWorking && stageError ? `<div class="cb-tm-status">${esc(stageError)}</div>` : ''}
        ${showFootbar ? `<div class="cb-pm-footbar">${esc(CB.planStatus)}</div>` : ''}
      </main>
    </div>
  </div>`;
}
function renderTryModal() {
  if (!CB.tryOpen) return '';
  const combo = tryTargetCombo();
  const options = tryTargetOptions();
  const activeSet = options.find((s) => s.id === CB.trySetId) || findSetById(CB.trySetId) || options[0] || combo;
  const hasRoom = !!CB.tryPreviewUrl;
  const cmpPos = CB.tryComparePos ?? 50;

  if (!hasRoom) {
    return `<div class="cb-try-modal" role="dialog" aria-modal="true" aria-label="Thử combo vào phòng của bạn">
      <button type="button" class="cb-tm-close" aria-label="Đóng" data-a="comboTryClose">×</button>
      <div class="cb-tm-home">
        <div class="cb-tm-brand">
          ${tryLogo || `<b>${CUSTOMER_BRAND_LIVING}</b>`}
          <span>Thử combo vào phòng</span>
        </div>
        <div class="cb-tm-cols">
          <div class="cb-tm-left">
            <h1>Tải ảnh phòng của <em>bạn</em></h1>
            ${activeSet ? `<div class="cb-tm-chosen">
              <img src="${esc(comboThumb(activeSet.image))}" alt="${esc(activeSet.name)}" decoding="async">
              <div>
                <small>${esc(activeSet.displayRoomLabel || activeSet.roomLabel || combo?.unitLabel || 'Combo')} · ${esc(activeSet.supplierName || combo?.supplierName || '')}</small>
                <b>${esc(activeSet.name)}</b>
                ${activeSet.priceVnd ? `<strong>${formatVnd(activeSet.priceVnd)}</strong>` : ''}
              </div>
            </div>` : ''}
            ${options.length > 1 ? `<div class="cb-tm-room-chips">
              ${options.map((s) => `<button type="button" class="chip ${CB.trySetId === s.id ? 'on' : ''}" data-a="comboTrySet" data-args="${attr({ setId: s.id })}">${esc(s.displayRoomLabel || s.roomLabel)}</button>`).join('')}
            </div>` : ''}
            <label class="cb-tm-drop" id="cb-tm-dropzone">
              <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <rect x="6" y="10" width="36" height="28" rx="4"/>
                <circle cx="17" cy="20" r="3"/>
                <path d="M6 32l10-10 8 8 6-6 12 10"/>
              </svg>
              <strong>Chọn hoặc kéo thả ảnh phòng của bạn</strong>
              <small>Tải lên là AI ghép thẳng bộ nội thất vào phòng ngay · JPG, PNG, WebP</small>
              <input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="comboTryFile">
            </label>
            ${CB.tryStatus ? `<p class="cb-tm-err">${esc(CB.tryStatus)}</p>` : ''}
            ${CB.tryHomeRooms.length ? `<div class="cb-tm-home-pics">
              <small>Ảnh đã lưu trong hồ sơ nhà bạn</small>
              <div class="cb-tm-mini-grid">
                ${CB.tryHomeRooms.map((p) => `<button type="button" data-a="comboTryPickPhoto" data-args="${attr({ url: p.url })}"><img src="${esc(p.url)}" alt="${esc(p.name)}"><span>${esc(p.name)}</span></button>`).join('')}
              </div>
            </div>` : ''}
          </div>
          <div class="cb-tm-right">
            <h2>Hoặc chọn phòng trống mẫu</h2>
            <div class="cb-tm-filters">
              <button type="button" class="chip ${!CB.trySampleFilter ? 'on' : ''}" data-a="comboTrySampleFilter" data-args="${attr({ room: '' })}">Tất cả (${COMBO_EMPTY_ROOMS.length})</button>
              ${ROOMS.map((rm) => {
                const cnt = COMBO_EMPTY_ROOMS.filter((x) => x.room === rm.id).length;
                if (!cnt) return '';
                return `<button type="button" class="chip ${CB.trySampleFilter === rm.id ? 'on' : ''}" data-a="comboTrySampleFilter" data-args="${attr({ room: rm.id })}">${esc(rm.label)} (${cnt})</button>`;
              }).join('')}
            </div>
            <div class="cb-tm-rooms">
              ${COMBO_EMPTY_ROOMS
                .filter((r) => !CB.trySampleFilter || r.room === CB.trySampleFilter)
                .sort((a, b) => (b.room === activeSet?.room ? 1 : 0) - (a.room === activeSet?.room ? 1 : 0))
                .map((r) => `<button type="button" data-a="comboTryPickPhoto" data-args="${attr({ url: r.file })}">
                <img src="${esc(comboThumb(r.file))}" alt="${esc(r.name)}" loading="lazy" decoding="async">
                <span>${esc(r.name)}</span>
                <small>${esc(r.roomLabel)}</small>
              </button>`).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  const res = CB.tryResult;
  const mainImg = res ? (CB.tryShowBefore ? res.before : res.image) : CB.tryPreviewUrl;
  return `<div class="cb-try-modal" role="dialog" aria-modal="true" aria-label="Kết quả thử combo vào phòng">
    <button type="button" class="cb-tm-close" aria-label="Đóng" data-a="comboTryClose">×</button>
    <div class="cb-tm-editor">
      <aside class="cb-tm-sidebar">
        <header>
          <b>Thử combo vào phòng</b>
          ${tryLogo || `<small>${esc(activeSet?.supplierName || combo?.supplierName || CUSTOMER_BRAND)}</small>`}
        </header>
        <div class="cb-tm-side-body">
          ${activeSet ? `<div class="cb-tm-set-card">
            <img src="${esc(comboThumb(activeSet.image))}" alt="${esc(activeSet.name)}" decoding="async">
            <small>${esc(activeSet.displayRoomLabel || activeSet.roomLabel || '')}</small>
            <h3>${esc(activeSet.name)}</h3>
            ${activeSet.priceVnd ? `<strong>${formatVnd(activeSet.priceVnd)}</strong>` : ''}
            ${activeSet.items?.length ? `<ul class="cb-tm-items">${activeSet.items.map((it) => `<li>${esc(it.name)} <span>×${it.qty || 1}</span></li>`).join('')}</ul>` : ''}
          </div>` : ''}
          ${options.length > 1 ? `<div class="cb-tm-other-rooms">
            <small>Đổi phòng khác trong combo này</small>
            <div class="cb-tm-room-list">
              ${options.map((s) => `<button type="button" class="${CB.trySetId === s.id ? 'on' : ''}" data-a="comboTrySet" data-args="${attr({ setId: s.id })}" ${CB.tryBusy ? 'disabled' : ''}>
                <img src="${esc(comboThumb(s.image))}" alt="${esc(s.displayRoomLabel || s.roomLabel)}" loading="lazy" decoding="async">
                <span><b>${esc(s.displayRoomLabel || s.roomLabel)}</b><small>${esc(s.name)}</small></span>
              </button>`).join('')}
            </div>
          </div>` : ''}
        </div>
        <footer>
          <button type="button" class="primary cb-tm-voucher-btn" data-a="comboTryToVoucher">Nhận voucher combo này</button>
        </footer>
      </aside>

      <main class="cb-tm-canvas">
        <div class="cb-tm-toolbar">
          <button type="button" data-a="comboTryResetRoom" ${CB.tryBusy ? 'disabled' : ''}>← Đổi ảnh phòng</button>
          <label class="cb-tm-tb-upload">Tải ảnh khác<input type="file" hidden accept="image/jpeg,image/png,image/webp" data-a="comboTryFile"></label>
          ${res ? `<button type="button" class="${CB.tryCompare ? 'on' : ''}" data-a="comboTryCompareToggle">So sánh trước / sau</button>
            <button type="button" class="${CB.tryShowBefore ? 'on' : ''}" data-a="comboTryToggleBefore">${CB.tryShowBefore ? 'Xem ảnh AI' : 'Xem ảnh gốc'}</button>
            <a class="cb-tm-dl" href="${esc(res.image)}" download="flexfit-combo-try.png">Tải ảnh</a>` : ''}
          <button type="button" data-a="comboTryRun" ${CB.tryBusy ? 'disabled' : ''}>Thử lại</button>
        </div>

        <div class="cb-tm-stage ${CB.tryCompare && res ? 'compare-mode' : ''}" style="--cb-cmp:${cmpPos}%">
          ${CB.tryCompare && res ? `
            <img class="cb-tm-img-after" src="${esc(res.image)}" alt="Kết quả sau khi ghép combo">
            <img class="cb-tm-img-before" src="${esc(res.before)}" alt="Ảnh phòng gốc">
            <input id="cb-tm-compare" class="cb-tm-compare-range" type="range" min="0" max="100" value="${cmpPos}" aria-label="Kéo để so sánh ảnh trước và sau">
          ` : `<img class="cb-tm-img-main" src="${esc(mainImg)}" alt="Ảnh phòng thử combo">`}
        </div>

        ${CB.tryBusy ? `<div class="cb-tm-working"><span></span><b>AI đang ghép bộ nội thất vào phòng của bạn…</b><small>Thường mất khoảng 15–30 giây</small></div>` : ''}
        ${!CB.tryBusy && CB.tryStatus ? `<div class="cb-tm-status">${esc(CB.tryStatus)}</div>` : ''}
      </main>
    </div>
  </div>`;
}

let modalListenersBound = false;
function bindModalListeners() {
  if (modalListenersBound || typeof document === 'undefined') return;
  modalListenersBound = true;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && CB.planOpen) A.comboPlanClose();
    if (e.key === 'Escape' && CB.tryOpen) A.comboTryClose();
  });
  document.addEventListener('input', (e) => {
    if (e.target?.id !== 'cb-tm-compare') return;
    const pos = Number(e.target.value) || 50;
    CB.tryComparePos = pos;
    const stage = e.target.closest('.cb-tm-stage');
    if (stage) stage.style.setProperty('--cb-cmp', `${pos}%`);
  });
  document.addEventListener('dragover', (e) => {
    const dz = e.target?.closest?.('#cb-tm-dropzone, #cb-pm-dropzone');
    if (!dz) return;
    e.preventDefault();
    dz.classList.add('dragging');
  });
  document.addEventListener('dragleave', (e) => {
    const dz = e.target?.closest?.('#cb-tm-dropzone, #cb-pm-dropzone');
    if (dz) dz.classList.remove('dragging');
  });
  document.addEventListener('drop', (e) => {
    const dz = e.target?.closest?.('#cb-tm-dropzone, #cb-pm-dropzone');
    if (!dz) return;
    e.preventDefault();
    dz.classList.remove('dragging');
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) void (dz.id === 'cb-pm-dropzone' ? A.comboPlanFile : A.comboTryFile)({ files });
  });
}

export function render(r = 'combo') {
  bindModalListeners();
  const parts = String(r || 'combo').split('/');
  const id = parts[1] ? decodeURIComponent(parts[1]) : null;
  if (!CB.loaded && !CB.loading) loadList();
  if (id) {
    if (CB.detailId !== id) loadDetail(id);
    return renderDetailPage(id) + renderTryModal() + renderPlanModal();
  }
  return renderListPage() + renderTryModal() + renderPlanModal();
}

export function mount(ws, r = 'combo') {
  bindModalListeners();
  if (!CB.loaded && !CB.loading) loadList();
  const id = String(r || '').split('/')[1];
  if (id && CB.detailId !== decodeURIComponent(id)) loadDetail(decodeURIComponent(id));
}
