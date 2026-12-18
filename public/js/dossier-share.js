// Tạo bản chụp HTML + ảnh nén cho link chia sẻ tổng thể Hồ sơ nhà:
// gồm 4 phần: Mặt bằng, Phong cách (Style), Ảnh 3D sơ bộ, và Dự toán ngân sách.
import * as S from './store.js';
import { spaceResult } from './actions.js';
import { FACT_LABELS, STYLES, INSPIRATION, SCOPES, LEVELS, px } from './data.js';
import { appliedArea, budgetCompute, stylePortrait } from './engines.js';
import { getBlob, toDataUrl } from './files.js';
import { esc, approx } from './ui.js';
import { renderStyleFields } from './render-styles.js';

const RATIO = { 4: [60, 25, 10, 5], 5: [50, 25, 12, 8, 5], 3: [60, 30, 10] };
const swatch = (colors = []) => {
  if (!colors.length) return '';
  const r = RATIO[colors.length];
  return `<span class="sw">${colors.map((c, i) => `<i style="background:${esc(c)}${r ? `;flex:${r[i]} 1 0` : ''}"></i>`).join('')}</span>`;
};
const photoById = (id) => INSPIRATION.find((x) => x.id === id);
const photoSrc = (id) => photoById(id)?.file || (String(id).startsWith('r-') ? 'assets/rooms/pexels-29383009.jpg' : px(String(id).slice(2)));
const yes = (v) => (v === true ? 'Có' : v === false ? 'Không' : null);
const sumItems = (items, k) => {
  const c = items.filter((i) => i.on && !i.nodata);
  return c.length ? c.reduce((s, i) => s + i[k], 0) : null;
};

function homeFactsRows(h) {
  const f = (k) => h.facts?.[k]?.value ?? null;
  const area = appliedArea(h.facts || {}).value;
  return [
    ['homeType', f('homeType')],
    ['location', f('location')],
    ['areaApartment', area ? `${area} m²` : null],
    ['bedrooms', f('bedrooms') != null ? `${f('bedrooms')} phòng ngủ` : null],
    ['bathrooms', f('bathrooms') != null ? `${f('bathrooms')} WC` : null],
    ['members', f('members') ? `${f('members')} người` : null],
    ['kids', yes(f('kids'))],
    ['elderly', yes(f('elderly'))],
    ['pets', yes(f('pets'))],
    ['handover', f('handover')],
    ['orientation', f('orientation')],
    ['budgetHint', f('budgetHint')],
    ['timeline', f('timeline')],
  ].filter(([, v]) => v != null && v !== '').map(([k, v]) => [FACT_LABELS[k] || k, String(v)]);
}

function estimate3dSummary(e3d) {
  if (!e3d || !Array.isArray(e3d.items) || !e3d.items.length) return null;
  const active = e3d.items.filter((it) => it.enabled !== false);
  if (!active.length) return null;
  const lv = e3d.level || 'balance';
  const rows = active.map((it) => {
    const rate = it.rates?.[lv] ?? it.rateK ?? 0;
    const qty = Number(it.qty) || 0;
    return { name: it.name, room: it.room || '', qty, unit: it.unit || '', total: qty * rate };
  });
  const total = rows.reduce((s, x) => s + x.total, 0);
  return { level: lv, total, rows };
}

export async function buildDossierSnapshot(h = S.home()) {
  const images = [];
  const embedDoc = async (docId) => {
    if (!docId || images.length >= 7) return null;
    try {
      const blob = await getBlob(docId);
      if (!blob || (blob.type && !blob.type.startsWith('image/'))) return null;
      const url = await toDataUrl(blob, 1400, 560_000);
      if (!url) return null;
      const idx = images.length;
      images.push(url);
      return `__SHARE_IMG_${idx}__`;
    } catch {
      return null;
    }
  };

  // 1. Thu thập dữ liệu 4 phần
  const spFlow = h.flows?.space || {};
  const src = spFlow.source;
  const hasPlanFile = !!(src && src.type !== 'manual');
  const spSaved = S.chosen('space', h) || S.latest('space', h);
  const hasSpace = hasPlanFile || !!spSaved || !!spFlow.analyzedAt;

  const stFlow = h.flows?.style || {};
  const stSaved = S.chosen('style', h) || S.latest('style', h);
  const portrait = stSaved?.data?.portrait || stylePortrait(stFlow.answers || {}, h.facts || {}, stFlow.overrides || {});
  const stylePrimary = portrait?.primary || h.facts?.stylePrimary?.value || '';
  const hasStyle = !!stylePrimary;

  const renderSaved = S.chosen('render', h) || S.latest('render', h);
  const renderData = renderSaved?.data || null;
  const hasRender = !!renderData;

  const bFlow = h.flows?.budget || { scopes: [], level: 'balance', toggles: {}, qty: {} };
  const br = budgetCompute(h.facts || {}, bFlow);
  const bSaved = S.chosen('budget', h) || S.latest('budget', h);
  const e3dSum = !br.ready ? estimate3dSummary(h.flows?.estimate3d) : null;
  const hasBudget = !!(br.ready || bSaved || e3dSum);

  const count = [hasSpace, hasStyle, hasRender, hasBudget].filter(Boolean).length;
  if (!count) return { empty: true };

  // Nén ảnh 3D trước để og:image ưu tiên ảnh 3D (đẹp hơn khi dán lên Zalo/Facebook), sau đó đến ảnh mặt bằng upload.
  const renderSlots = [];
  if (renderData?.ai) {
    const imgs = renderData.images?.length ? renderData.images : renderData.docId ? [{ docId: renderData.docId, kind: 'top' }] : [];
    for (const x of imgs) {
      const slot = await embedDoc(x.docId);
      if (slot) renderSlots.push({ slot, kind: x.kind });
    }
  }
  let planSlot = null;
  if (src?.type === 'upload' && !src.isPdf && src.docId) {
    planSlot = await embedDoc(src.docId);
  }

  // 2. Render từng khối HTML
  const homeName = h.facts?.name?.value || 'Nhà tôi';
  const factRows = homeFactsRows(h);
  const needs = h.facts?.needs?.value || [];

  const statusPills = [
    ['Mặt bằng', hasSpace],
    ['Phong cách', hasStyle],
    ['Ảnh 3D sơ bộ', hasRender],
    ['Dự toán ngân sách', hasBudget],
  ].map(([label, ok]) => `<span class="dossier-pill ${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${esc(label)}</span>`).join('');

  const overviewHtml = `<div class="card dossier-hero">
    <div class="eyebrow">Tổng thể hồ sơ nhà</div>
    <h2>${esc(homeName)}</h2>
    <div class="dossier-pills">${statusPills}</div>
    ${factRows.length ? `<dl class="dossier-facts">${factRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    ${needs.length ? `<div class="dossier-needs"><small>Nhu cầu ưu tiên</small><div class="chips">${needs.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></div>` : ''}
  </div>`;

  let secNo = 0;
  // --- Phần 1: Mặt bằng ---
  let spaceHtml = '';
  if (hasSpace) {
    const r = spaceResult(h);
    const optId = spSaved?.data?.option || spFlow.option;
    const opt = (r.options || []).find((o) => o.id === optId) || r.options?.[0] || null;
    let planVisual = '';
    if (src?.type === 'library' && src.file) {
      planVisual = `<figure class="dossier-fig"><img class="dossier-img" src="${esc(src.file)}" alt="${esc(src.name || 'Mặt bằng')}"><figcaption>${esc(src.name || 'Mặt bằng mẫu')}</figcaption></figure>`;
    } else if (planSlot) {
      planVisual = `<figure class="dossier-fig"><img class="dossier-img" src="${planSlot}" alt="${esc(src.name || 'Mặt bằng')}"><figcaption>${esc(src.name || 'Mặt bằng tải lên')}</figcaption></figure>`;
    } else if (src?.type === 'upload' && src.isPdf) {
      planVisual = `<p class="fine">Tệp mặt bằng PDF: <b>${esc(src.name || 'Mặt bằng.pdf')}</b></p>`;
    }
    const issues = (r.issues || []).filter((i) => !i.nodata).slice(0, 5);
    const hasAnalysis = !!(spSaved || spFlow.analyzedAt || spFlow.ai);
    spaceHtml = `<section class="card dossier-sec">
      <div class="row between"><h3>${++secNo}. Mặt bằng</h3>${hasAnalysis ? `<span class="tag ${r.ai ? 'ok' : ''}">${r.ai ? 'Phân tích AI' : 'Gợi ý bố trí'}</span>` : ''}</div>
      ${planVisual}
      ${hasAnalysis && r.summary ? `<p>${esc(r.summary)}</p>` : ''}
      ${hasAnalysis && opt ? `<div class="dossier-sub">
        <b>Phương án ${esc(opt.id)} · ${esc(opt.name)}</b>
        ${opt.idea ? `<p>${esc(opt.idea)}</p>` : ''}
        ${opt.changes?.length ? `<ol class="changes">${opt.changes.map((c) => `<li><b>${esc(c.room)}:</b> ${esc(c.change)}</li>`).join('')}</ol>` : ''}
        ${opt.pros?.length ? `<ul class="pros">${opt.pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      </div>` : ''}
      ${hasAnalysis && issues.length ? `<div class="dossier-sub"><b>Điểm cần chú ý</b><ol class="issues">${issues.map((i, n) => `<li class="p${i.pri}"><span class="num">${n + 1}</span><div><b>${esc(i.title)}</b>${i.room ? `<small>${esc(i.room)}</small>` : ''}<p>${esc(i.detail)}</p></div></li>`).join('')}</ol></div>` : ''}
    </section>`;
  }

  // --- Phần 2: Phong cách (Style) ---
  let styleHtml = '';
  if (hasStyle) {
    const sf = renderStyleFields(stylePrimary, portrait);
    const stInfo = STYLES[stylePrimary] || {};
    const desc = stInfo.desc || sf.styleDesc || '';
    const colors = portrait?.colors?.length ? portrait.colors : sf.colors;
    const materials = portrait?.materials?.length ? portrait.materials : sf.materials;
    const board = [];
    if (portrait?.moodboard) board.push({ file: portrait.moodboard, caption: `Moodboard ${stylePrimary}` });
    for (const pid of (stInfo.photos || []).slice(0, board.length ? 2 : 3)) {
      const ph = photoById(pid);
      if (ph?.file) board.push({ file: ph.file, caption: ph.caption || stylePrimary });
    }
    styleHtml = `<section class="card dossier-sec">
      <h3>${++secNo}. Phong cách (Style)</h3>
      <div class="dossier-style-head">
        <h2>${esc(stylePrimary)}${portrait?.secondary ? ` <span>+ ${esc(portrait.secondary)}</span>` : ''}</h2>
        ${desc ? `<p class="lead">${esc(desc)}</p>` : ''}
      </div>
      ${board.length ? `<div class="dossier-grid">${board.map((b) => `<figure class="dossier-fig"><img class="dossier-img" src="${esc(b.file)}" alt="${esc(b.caption)}"></figure>`).join('')}</div>` : ''}
      <div class="hero-meta">
        ${colors?.length ? `<div><small>Màu chủ đạo</small>${swatch(colors)}</div>` : ''}
        ${materials?.length ? `<div><small>Vật liệu</small><div class="chips">${materials.map((m) => `<span class="chip">${esc(m)}</span>`).join('')}</div></div>` : ''}
      </div>
      ${portrait?.fengshui ? `<p class="fine"><b>Phong thủy:</b> Mệnh <b>${esc(portrait.fengshui.element)}</b> · hợp ${esc(portrait.fengshui.goodNames)}</p>` : ''}
      ${portrait?.rooms?.length ? `<div class="dossier-sub"><b>Gợi ý từng phòng</b><ul class="dossier-rooms">${portrait.rooms.map((r) => `<li><b>${esc(r.room)}:</b> ${esc(r.tip)}</li>`).join('')}</ul></div>` : ''}
    </section>`;
  }

  // --- Phần 3: Ảnh 3D sơ bộ ---
  let renderHtml = '';
  if (hasRender) {
    let body = '';
    if (renderData.ai && renderSlots.length) {
      body = `<div class="dossier-grid">${renderSlots.map((x) => `<figure class="dossier-fig"><img class="dossier-img" src="${x.slot}" alt="${esc(x.kind === 'rooms' ? 'Ảnh 3D 4 phòng' : 'Ảnh 3D toàn nhà')}"><figcaption>${esc(x.kind === 'rooms' ? `Ảnh 3D ${(renderData.rooms || []).join(', ') || '4 phòng'}` : 'Ảnh 3D toàn nhà')}</figcaption></figure>`).join('')}</div>`;
    } else if (renderData.photos?.length) {
      body = `<p class="fine">Ảnh tham khảo phong cách ${esc(renderData.style || stylePrimary)}</p><div class="dossier-grid">${renderData.photos.slice(0, 4).map((p) => `<figure class="dossier-fig"><img class="dossier-img" src="${esc(photoSrc(p))}" alt="${esc(renderData.style || 'Tham khảo')}"></figure>`).join('')}</div>`;
    }
    if (body) {
      renderHtml = `<section class="card dossier-sec">
        <div class="row between"><h3>${++secNo}. Ảnh 3D sơ bộ</h3>${renderData.style ? `<span class="tag">${esc(renderData.style)}</span>` : ''}</div>
        ${body}
        <p class="fine">Ảnh ý tưởng minh họa — vị trí cửa và đồ nội thất có thể khác bản vẽ thực tế.</p>
      </section>`;
    }
  }

  // --- Phần 4: Dự toán ngân sách ---
  let budgetHtml = '';
  if (br.ready) {
    const t = br.totals;
    const lv = bFlow.level || 'balance';
    const groups = {};
    br.items.filter((i) => i.inScope && i.on).forEach((i) => ((groups[i.scope] ||= []).push(i)));
    budgetHtml = `<section class="card dossier-sec">
      <h3>${++secNo}. Dự toán ngân sách</h3>
      <div class="dossier-budget-top">
        <div><small>Tổng ước tính</small><b>${approx(t.total.mid)}</b><span>Dòng ${esc(LEVELS[lv]?.label || lv)} · ${br.area.value} m²</span></div>
        <div class="dossier-tiers">${Object.entries(LEVELS).map(([k, l]) => `<div class="dossier-tier ${k === lv ? 'on' : ''}"><small>${esc(l.label)}${k === lv ? ' · Đang chọn' : ''}</small><b>${approx(br.levels[k].mid)}</b></div>`).join('')}</div>
      </div>
      ${Object.entries(groups).map(([sc, items]) => `<h4>${esc(SCOPES[sc]?.label || sc)} <small>${approx(sumItems(items, 'mid'))}</small></h4>
        <div class="dossier-tblwrap"><table class="dossier-tbl"><tbody>
        ${items.map((i) => `<tr><td><b>${esc(i.name)}</b></td><td>${i.nodata ? '<small>Chưa nhập số</small>' : approx(i.mid)}</td></tr>`).join('')}
        </tbody></table></div>`).join('')}
      <p class="fine">Ước tính tham khảo, chưa phải báo giá chính thức.</p>
    </section>`;
  } else if (e3dSum) {
    budgetHtml = `<section class="card dossier-sec">
      <h3>${++secNo}. Dự toán ngân sách (từ bản vẽ 3D)</h3>
      <div class="dossier-budget-top">
        <div><small>Tổng ước tính</small><b>${approx(e3dSum.total)}</b><span>Dòng ${esc(LEVELS[e3dSum.level]?.label || e3dSum.level)}</span></div>
      </div>
      <div class="dossier-tblwrap"><table class="dossier-tbl"><tbody>
        ${e3dSum.rows.map((i) => `<tr><td><b>${esc(i.name)}</b></td><td>${approx(i.total)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="fine">Ước tính tham khảo từ ảnh 3D, chưa phải báo giá chính thức.</p>
    </section>`;
  } else if (bSaved) {
    budgetHtml = `<section class="card dossier-sec">
      <h3>${++secNo}. Dự toán ngân sách</h3>
      <p><b>${esc(bSaved.label)}</b></p>
      <p class="fine">Ước tính tham khảo, chưa phải báo giá chính thức.</p>
    </section>`;
  }

  const parts = [
    hasSpace && 'Mặt bằng',
    hasStyle && `Phong cách ${stylePrimary}`,
    hasRender && 'Ảnh 3D',
    hasBudget && (br.ready ? `Dự toán ${approx(br.totals.total.mid)}` : e3dSum ? `Dự toán ${approx(e3dSum.total)}` : 'Dự toán ngân sách'),
  ].filter(Boolean);

  const html = `<div class="dossier">${overviewHtml}${spaceHtml}${styleHtml}${renderHtml}${budgetHtml}</div>`;
  return {
    empty: false,
    title: `Hồ sơ nhà: ${homeName}`,
    description: parts.join(' · '),
    html,
    images,
  };
}
