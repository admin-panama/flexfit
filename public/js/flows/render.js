// Bước 3 — Tạo ảnh 3D: từ mặt bằng + mọi thông tin khách đã kê, tạo 2 ảnh: toàn cảnh nhìn từ trên và 1 ảnh ghép 4 phòng.
// BẮT BUỘC có mặt bằng (tải lên hoặc thư viện): không có thì không gọi AI — ảnh "bịa" không liên quan nhà khách và tốn tiền.
// Server có khóa Gemini/OpenAI → tạo ảnh thật (POST /api/render). Không có → hiện ảnh tham khảo đúng phong cách, gắn nhãn rõ.
// Ảnh chỉ để hình dung: không suy kích thước, khối lượng hay giá từ ảnh.
import * as S from '../store.js';
import { on as moduleOn } from '../partner.js';
import { A, run, spaceFacts, spaceFile, hasPlan } from '../actions.js';
import { planPick, library, viewPlan } from './space.js';
import { needLogin, sessionLost, trialOk, useTrial } from '../gate.js';
import { STYLES, STYLE_EN, STYLE_DETAIL, INSPIRATION, px } from '../data.js';
import { loggedIn, ensureSession } from '../api.js';
import { appliedArea } from '../engines.js';
import { putFile } from '../files.js';
import { esc, btn, attr, img, fileImg, when, tag } from '../ui.js';
import { fbBar } from '../feedback.js';
import { nextStep } from '../cta.js';
import { shareBtn } from '../share.js';
import { launchJob, registerJobResult, saveJobImages, applyJobChange } from '../remote-jobs.js';
import { net } from '../api.js';
import { hashOf } from '../engines.js';

function revealRender(h) {
  if (S.home().id !== h.id || !/^#\/?render(?:\?|$)/.test(location.hash)) return;
  S.ui.scrollTo = '.render-output';
  S.ui.scrollAny = true;
}

registerJobResult('render',async(h,job,body)=> {
  const images=await saveJobImages(h,job,body);
  const stale=job.inputVersion !== hashOf(S.depsFor('render',h));
  if(h.results.render.some(r=>r.data.remoteJobId===job.id))return;
  const result=applyJobChange(h,job,'Lưu ảnh 3D',()=>S.saveResult('render',{...job.application,images,docId:images[0].docId,ai:true,model:body.model,logId:body.logId,remoteJobId:job.id,stale},stale?'Ảnh 3D từ đầu vào trước':'Ảnh 3D đã tạo',{home:h}));
  result.basis=job.inputVersion;
  if (!stale) revealRender(h);
  if(stale)job.message='Đầu vào đã đổi. Ảnh giữ theo phiên bản đã chạy.';
  return {stale};
});

// 4 phòng của ảnh ghép do server tự chọn từ chính bản vẽ (phòng có thật, đủ rộng, có đồ rõ) — khách không phải chọn.

// Đầu vào lấy từ các bước trước — khách không phải nhập lại.
export function renderInput(h = S.home()) {
  // Phương án bố trí chỉ dùng khi AI đã đọc chính bản vẽ hiện tại; gợi ý chung (chưa có bản vẽ) không được đưa vào ảnh 3D.
  const ai = h.flows.space?.ai, read = ai && !ai.offline && hasPlan(h) && ai.plan_read?.readable ? ai.plan_read : null;
  const st = S.chosen('style', h)?.data?.portrait, sp = read ? S.chosen('space', h)?.data : null, r = h.flows.render, f = spaceFacts(h);
  const style = st?.primary || h.facts.stylePrimary?.value || '';
  // Bản đồ phòng AI đã đọc từ chính bản vẽ ở bước Mặt bằng (tên, diện tích, tâm phòng) → giúp đặt phòng đúng chỗ.
  const planRooms = read && Array.isArray(read.rooms) ? read.rooms.map(({ name, kind, area_m2, x, y, furniture }) => ({ name, kind, area_m2, x, y, ...(Array.isArray(furniture) ? { furniture } : {}) })) : [];
  const val = (x) => (x == null || x === '' ? '' : Array.isArray(x) ? x.join(', ') : String(x));
  return {
    room: 'Toàn nhà', rooms: [], note: r.note || '', style, styleDesc: STYLES[style]?.desc || '',
    styleEn: STYLE_EN[style] || '',
    styleDetail: STYLE_DETAIL[style] ? [STYLE_DETAIL[style].lines && `lines: ${STYLE_DETAIL[style].lines}`, STYLE_DETAIL[style].decor && `decor: ${STYLE_DETAIL[style].decor}`, STYLE_DETAIL[style].light && `lighting: ${STYLE_DETAIL[style].light}`].filter(Boolean).join('; ') : '',
    colors: st?.colors || STYLES[style]?.colors || [], materials: st?.materials || STYLES[style]?.materials || [],
    layout: sp ? `${sp.optionName}${sp.option_detail?.summary ? ' — ' + sp.option_detail.summary : ''}` : '',
    planRooms,
    layoutChanges: (sp?.option_detail?.changes || []).map((c) => [c.room, c.change].filter(Boolean).join(': ')).filter(Boolean),
    needs: h.facts.needs?.value || [], homeType: val(f.homeType), area: appliedArea(h.facts).value ? String(appliedArea(h.facts).value) : '',
    location: val(f.location), bedrooms: val(f.bedrooms), bathrooms: val(f.bathrooms), members: val(f.members), adults: val(f.adults),
    children: val(f.children ?? f.kids), elderly: val(f.elderly), pets: val(f.pets), orientation: val(f.orientation), purpose: val(f.purpose), budget: val(f.budget),
  };
}

let busy = false;
export const isBusy = () => busy;
A.renderField = ({ field, value }) => { const h = S.home(); h.flows.render[field] = String(value ?? '').slice(0, 300); S.touch(); return {}; };
// Thư viện mặt bằng mở ngay trong bước Ảnh 3D: chọn xong là ở lại đây bấm “Tạo ảnh 3D”, không bị dẫn sang luồng Tư vấn mặt bằng.
A.renderPickLibrary = () => { S.ui.renderLib = !S.ui.renderLib; if (S.ui.renderLib) { S.ui.scrollTo = '.plib'; S.ui.scrollAny = true; } S.touch('ui'); return {}; };
A.renderGenerate = async (_, via) => {
  const h0 = S.home();
  if (h0.flows.space?.mode === 'renovate') return { msg: 'Bạn đang muốn cải tạo mặt bằng — ảnh 3D cần mặt bằng mới đã được khảo sát và vẽ lại.' };
  if (!hasPlan(h0)) return { msg: 'Tải mặt bằng trước nhé.' };
  // Thiếu phong cách: hiện hàng phong cách ngay tại bước này (chọn là chạy), không báo thoáng qua. Kiểm tra TRƯỚC khi đòi đăng nhập.
  if (!renderInput(h0).style && !h0.flows.render.note) { S.ui.renderNeedStyle = true; S.ui.scrollTo = '.render-styles'; S.ui.scrollAny = true; S.touch('ui'); return {}; }
  // Khách mới được 1 lượt AI dùng thử (chung với mặt bằng/thử đồ) — dùng cho ảnh 3D cũng được.
  const trial = trialOk('render');
  if (!trial) { const g = needLogin('render', () => run('renderGenerate', {}, via)); if (g) return g; }
  if (busy) return { msg: 'Ảnh đang được tạo, bạn chờ chút nhé.' };
  const h = S.home(), input = renderInput(h);
  if (!hasPlan(h)) return { msg: 'Tải mặt bằng trước nhé.' };
  busy = true; h.flows.render.started = true; S.ui.renderMsg = null; S.ui.renderNeedStyle = false; S.touch();
  try {
    if (trial) await ensureSession(); // lượt dùng thử gắn với phiên khách
    // Mặt bằng luôn gửi dạng ảnh (PDF đổi trang 1 thành ảnh) để giữ đúng vị trí phòng/cửa. Không đọc được thì dừng, không tạo ảnh bịa.
    const plan = await spaceFile(h.flows.space?.source, { image: true });
    if(net.available) {
      await launchJob('render',{...input,plan},{home:h,application:input,via});
      if(trial && !loggedIn())useTrial('render');
      const job=h.jobs.at(-1);return job?.state==='stale'?{ok:false,msg:job.message}:{msg:'Đã tạo và lưu ảnh 3D.'};
    }
    const res = await fetch('/api/render', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, plan }) });
    const body = await res.json().catch(() => ({}));
    const imgs = body.images?.length ? body.images : body.image ? [{ kind: 'top', image: body.image }] : [];
    if (res.status === 401) { if (trial) useTrial('render'); sessionLost('render', () => run('renderGenerate', {}, via)); }
    if (!res.ok || !imgs.length) throw Object.assign(new Error(body.message || 'Chưa tạo được ảnh.'), { code: body.error || res.status });
    const NAME = { top: 'Ảnh 3D toàn nhà', rooms: 'Ảnh 3D 4 phòng' };
    const docs = [];
    for (const x of imgs) {
      const blob = await (await fetch(x.image)).blob(), id = S.uid('file');
      await putFile(id, blob);
      docs.push({ id, kind: x.kind, name: `${NAME[x.kind] || 'Ảnh 3D'}.png`, type: blob.type || 'image/png', size: blob.size });
    }
    const rooms = Array.isArray(body.rooms) ? body.rooms.filter((x) => typeof x === 'string').slice(0, 4) : [];
    S.mutate('Tạo ảnh 3D', { via, target: input.room, homeId: h.id }, (hh) => {
      for (const d of docs) hh.docs.push({ id: d.id, name: d.name, type: d.type, size: d.size, kind: 'render', at: Date.now() });
      return S.saveResult('render', { docId: docs[0].id, images: docs.map((d) => ({ docId: d.id, kind: d.kind })), ai: true, model: body.model, logId: body.logId || null, ...input, rooms }, `Toàn nhà + ${rooms.length} phòng · ${input.style || 'theo mong muốn'}`, { home: hh });
    });
    if (trial && !loggedIn()) useTrial('render');
    revealRender(h);
    S.track('value', 'render');
    return { msg: 'Đã tạo ảnh.' };
  } catch (e) {
    // Không có model tạo ảnh → lưu bộ ảnh tham khảo đúng phong cách để khách vẫn có cái để xem và phản hồi.
    if (['config', 'auth', 404, 503].includes(e.code) && input.style) {
      S.mutate('Xem ảnh tham khảo phong cách', { via, target: input.room, homeId: h.id }, (hh) => S.saveResult('render', { ai: false, photos: (STYLES[input.style]?.photos || []), ...input }, `${input.room} · ảnh tham khảo ${input.style}`, { home: hh }));
      S.ui.renderMsg = null;
      return {};
    }
    S.ui.renderMsg = e.message;
    return { msg: e.message };
  } finally { busy = false; S.touch(); }
};

// Chọn phong cách ngay trong bước 3D → lưu vào hồ sơ rồi tạo ảnh luôn.
A.renderStyle = ({ style }, via) => {
  if (!STYLES[style]) return {};
  S.mutate('Chọn phong cách', { via, target: style }, (hh) => S.setFact('stylePrimary', style, 'user', { confidence: 1 }, hh));
  S.ui.renderNeedStyle = false;
  // Đã có ảnh 3D → chỉ đổi phong cách, khách bấm “Tạo lại” khi muốn (không tự tốn thêm lượt AI).
  if (S.latest('render')) { S.touch(); return {}; }
  return run('renderGenerate', {}, via);
};
const styleStrip = (cur) => `<div class="render-styles"><b>${cur ? 'Phong cách' : 'Chọn phong cách để dựng 3D'}</b>
  <div class="style-strip">${Object.keys(STYLES).map((k) => { const p = STYLES[k].photos?.[0]; return `<button class="style-pick${k === cur ? ' on' : ''}" aria-pressed="${k === cur}" data-a="renderStyle" data-args="${attr({ style: k })}">${p ? img(photoSrc(p), k) : ''}<span>${esc(k)}</span></button>`; }).join('')}</div>
  ${moduleOn('style') ? '<a class="fine" href="#/style">Chưa biết gu? Làm quiz 1 phút</a>' : ''}</div>`;

// Khách bấm “Để sau” ở hộp đăng nhập khi tạo ảnh 3D: không để im lặng — hiện ngay bộ ảnh tham khảo đúng phong cách,
// kèm một dòng mời đăng nhập để dựng ảnh 3D thật của nhà mình.
A.renderPreview = () => {
  const h = S.home(), input = renderInput(h);
  if (!input.style) return { msg: 'Chọn phong cách trước nhé.' };
  if (S.latest('render', h)) { S.touch(); return {}; }
  S.mutate('Xem ảnh tham khảo phong cách', { target: input.room, homeId: h.id }, (hh) => S.saveResult('render', { ai: false, preview: true, photos: (STYLES[input.style]?.photos || []), ...input }, `${input.room} · ảnh tham khảo ${input.style}`, { home: hh }));
  return {};
};

const photoSrc = (id) => INSPIRATION.find((x) => x.id === id)?.file || (id.startsWith('r-') ? 'assets/rooms/pexels-29383009.jpg' : px(id.slice(2)));

export function render(h) {
  const r = h.flows.render, input = renderInput(h), v = S.latest('render', h), stale = v && S.isStale('render', h);
  // Ảnh 3D chỉ dựng trên mặt bằng giữ nguyên; muốn cải tạo thì mặt bằng mới phải do KTS vẽ trước.
  if (h.flows.space?.mode === 'renovate') return `<div class="card why-pro"><b>Bạn đang muốn cải tạo mặt bằng</b>
    <p>Ảnh 3D chỉ dựng được trên mặt bằng giữ nguyên. Nếu cải tạo, bạn cần khảo sát và vẽ lại mặt bằng trước.</p>
    <div class="row">${btn('Dùng mặt bằng hiện tại', 'spaceMode', { mode: 'keep' }, 'ghost')}</div></div>
    ${nextStep('spaceRenovate', h)}`;
  if (!hasPlan(h)) return needPlan(h, input);
  const src = h.flows.space.source;
  // Giống bước Nhu cầu của Tư vấn mặt bằng: mặt bằng đã chọn ở trên, chọn phong cách ở dưới.
  return `
  <div class="card plan-thumb">${viewPlan(src)}<div class="row between"><small class="fine">${esc(src.name || 'Mặt bằng')}</small>${btn(S.ui.renderLib ? 'Thôi' : 'Đổi', 'renderPickLibrary', {}, 'tiny ghost')}</div>
    ${S.ui.renderLib ? `<div class="row">${planPick('ghost', 'Tải mặt bằng khác')}</div>` : ''}</div>
  ${S.ui.renderLib ? library() : ''}
  <div class="card">
    ${styleStrip(input.style)}
    <input id="render-note" aria-label="Mong muốn thêm" value="${esc(r.note || '')}" maxlength="300" placeholder="Muốn thêm gì? VD: sofa màu kem" data-a="renderField" data-args="${attr({ field: 'note' })}">
    <div class="actions-bar">${btn(busy ? '◌ Đang tạo…' : v?.data?.ai ? 'Tạo lại' : 'Tạo ảnh 3D', 'renderGenerate', {}, 'primary')}
      <small class="fine render-need-line">Mặt bằng ✓ · Phong cách ${input.style ? '✓' : '—'}</small>
      ${S.ui.renderMsg ? `<small class="fine">${esc(S.ui.renderMsg)}</small>` : ''}</div>
  </div>
  ${v ? result(h, v, stale) : ''}`;
}

// Chưa có mặt bằng: không cho tạo 3D. Có 2 lối: tải/chọn mặt bằng, hoặc nhờ KTS (CTA chính). Kèm ảnh tham khảo phong cách (miễn phí).
function needPlan(h, input) {
  const photos = input.style ? (STYLES[input.style]?.photos || []).slice(0, 4) : [];
  return `<div class="card render-need" data-pick>
    <h3>Cần mặt bằng để dựng 3D</h3>
    <div class="row">${planPick()}${btn(S.ui.renderLib ? 'Ẩn mặt bằng có sẵn' : 'Chọn mặt bằng có sẵn', 'renderPickLibrary', {}, 'ghost')}</div>
  </div>
  ${S.ui.renderLib ? library() : ''}
  ${photos.length ? `<div class="card"><p class="fine">Ảnh tham khảo ${esc(input.style)}</p><div class="render-grid">${photos.map((p) => `<figure><button type="button" class="render-view zoomable">${img(photoSrc(p), input.style)}</button></figure>`).join('')}</div></div>` : ''}
  ${nextStep('renderNoPlan', h)}`;
}

function result(h, v, stale) {
  const d = v.data, list = h.results.render;
  const imgs = d.images?.length ? d.images : [{ docId: d.docId, kind: 'top' }];
  const body = d.ai
    ? `${imgs.map((x) => `<figure class="render-img"><button type="button" class="render-view zoomable">${fileImg(x.docId, x.kind === 'rooms' ? `Ảnh 3D ${(d.rooms || []).join(', ')}` : 'Ảnh 3D toàn nhà')}</button></figure>`).join('')}<p class="fine">${tag('estimate', 'Ảnh ý tưởng')} Vị trí cửa và đồ có thể khác bản vẽ.</p>`
    : `${d.preview && !loggedIn() ? `<p class="render-login">Đây là ảnh tham khảo. Đăng nhập để Flexfit dựng ảnh 3D của chính nhà bạn.</p>` : ''}<p class="fine">Ảnh tham khảo phong cách ${esc(d.style)}</p><div class="render-grid">${(d.photos || []).map((p) => `<figure><button type="button" class="render-view zoomable">${img(photoSrc(p), d.style)}</button></figure>`).join('')}</div>`;
  return `<div class="card${d.ai ? ' render-output' : ''}">
    ${d.ai ? '<h3>Ảnh 3D nhà bạn</h3>' : ''}
    ${body}
    <div class="row between">${fbBar('render', v.id, { q: 'Đúng ý?', label: `${d.room} · ${d.style || ''}` })}<span class="row">${d.ai ? btn('Gửi kèm cho Flexfit', 'renderUseRef', { id: v.id }, 'ghost small') : ''}${shareBtn('render', { title: `Ảnh 3D nhà tôi${d.style ? ' · ' + d.style : ''}`, sub: (d.rooms || []).join(', ') })}</span></div>
  </div>
  ${nextStep('render', h)}
  ${list.length > 1 ? `<details class="card versions"><summary><b>Ảnh đã tạo (${list.length})</b></summary>${list.slice().reverse().map((x) => `<div class="vrow"><b>v${x.n}</b> ${esc(x.label)} <small>${when(x.at)}</small></div>`).join('')}</details>` : ''}`;
}

A.renderUseRef = ({ id }) => {
  const h = S.home(), v = h.results.render.find((x) => x.id === id);
  if (!v?.data.docId) return {};
  const ids = (v.data.images?.length ? v.data.images.map((x) => x.docId) : [v.data.docId]).filter((d) => !h.references.some((r) => r.docId === d));
  if (!ids.length) return { msg: 'Đã có rồi.' };
  S.mutate('Thêm ảnh 3D vào ảnh tham khảo', { target: v.data.room }, (hh) => ids.forEach((docId) => hh.references.push({ id: S.uid('ref'), docId, roomId: null, like: `Ảnh 3D ${v.data.room} · ${v.data.style}`, dislike: '' })));
  return { msg: 'Đã thêm.' };
};
