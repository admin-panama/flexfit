// Bản tóm tắt nhu cầu gửi kiến trúc sư / nhà thầu: gom kết quả "Hiểu nhu cầu" (gia đình, nhu cầu, phong cách) và "Hiểu không gian"
// (mặt bằng, phương án). Không phải một bước riêng trong hành trình — chỉ dùng ở bước Tìm người làm (tải về, gửi kèm khi kết nối).
import * as S from '../store.js';
import { A } from '../actions.js';
import { FACT_LABELS } from '../data.js';
import { appliedArea } from '../engines.js';
import { roomSelected, variantStale } from '../project-model.js';
import { getBlob } from '../files.js';
import { download, esc, attr, fileImg, hydrateFiles } from '../ui.js';

const yes = (v) => (v === true ? 'Có' : v === false ? 'Không' : null);

export function compose(h = S.home()) {
  const f = (k) => h.facts[k]?.value ?? null;
  const area = appliedArea(h.facts).value;
  const style = S.chosen('style', h), space = S.chosen('space', h), budget = S.chosen('budget', h);
  const p = style?.data?.portrait || null, sp = space?.data || null;
  const home = [
    ['homeType', f('homeType')], ['location', f('location')], ['areaApartment', area && `${area} m²`], ['bedrooms', f('bedrooms')], ['bathrooms', f('bathrooms')],
    ['members', f('members') && `${f('members')} người`], ['kids', yes(f('kids'))], ['elderly', yes(f('elderly'))], ['pets', yes(f('pets'))],
    ['handover', f('handover')], ['orientation', f('orientation')], ['budgetHint', f('budgetHint')], ['timeline', f('timeline')],
  ].filter(([, v]) => v != null && v !== '').map(([k, v]) => [FACT_LABELS[k], v]);
  const needs = [...new Set([...(f('needs') || []), ...(p?.priorities || [])])];
  const opt = sp?.option_detail || null;
  const missing = [];
  if (!area) missing.push({ label: 'Diện tích căn hộ', flow: 'home' });
  if (!f('members')) missing.push({ label: 'Số người ở', flow: 'style' });
  if (!needs.length) missing.push({ label: 'Nhu cầu ưu tiên', flow: 'style' });
  if (!style) missing.push({ label: 'Phong cách', flow: 'style' });
  // Đã tải/chọn mặt bằng (dù chưa phân tích) là đã khai — file gửi kèm KTS, không nhắc lại.
  if (!space && !(h.flows.space.source && h.flows.space.source.type !== 'manual')) missing.push({ label: 'Bố trí nhà', flow: 'space' });
  return { name: f('name') || 'Nhà tôi', home, needs, note: h.flows.space.note || '', p, style, space, sp, opt, budget, missing, rooms: h.rooms.map(r=>({room:r,variant:roomSelected(h,r)})), references:h.references, photoNotes:h.flows.style.answers.photoNotes||{} };
}

// Có gì để tóm tắt chưa (đã chọn phong cách, xem bố trí hoặc chọn nhu cầu).
export const hasContent = (c) => !!(c.style || c.space || c.needs.length || c.rooms.some(r=>r.variant) || c.references.length);

export function briefText(c) {
  const L = [`TÓM TẮT NHU CẦU — ${c.name}`, `Lập ngày ${new Date().toLocaleDateString('vi-VN')} trên Flexfit`, '', 'NHÀ & GIA ĐÌNH', ...c.home.map(([k, v]) => `- ${k}: ${v}`)];
  L.push('', 'NHU CẦU ƯU TIÊN', ...(c.needs.length ? c.needs.map((n) => `- ${n}`) : ['- Chưa chọn']));
  if (c.note) L.push(`- Gia đình kể thêm: ${c.note}`);
  if (c.p) L.push('', 'PHONG CÁCH', `- Chính: ${c.p.primary}${c.p.secondary ? ` · phụ: ${c.p.secondary}` : ''}`, `- Màu: ${c.p.colors.join(', ')}`, `- Vật liệu: ${c.p.materials.join(', ')}`, ...c.p.rooms.map((r) => `- ${r.room}: ${r.tip}`));
  if (c.sp) {
    L.push('', `MẶT BẰNG & BỐ TRÍ (${c.sp.ai ? 'AI phân tích mặt bằng thật' : 'gợi ý cơ bản'})`);
    if (c.sp.source?.name) L.push(`- Mặt bằng: ${c.sp.source.name}`);
    if (c.sp.summary) L.push(`- Nhận định: ${c.sp.summary}`);
    L.push(`- Phương án chọn: ${c.sp.option} · ${c.sp.optionName}${c.opt?.idea ? ` — ${c.opt.idea}` : ''}`);
    (c.opt?.changes || []).forEach((x) => L.push(`  • ${x.room}: ${x.change}`));
    L.push('- Điểm cần chú ý:', ...(c.sp.issues || []).filter((i) => !i.nodata).slice(0, 6).map((i) => `  • ${i.title}${i.room ? ` (${i.room})` : ''}: ${i.detail}`));
  }
  if (c.budget) L.push('', 'NGÂN SÁCH SƠ BỘ', `- ${c.budget.label} (ước tính, chưa phải báo giá)`);
  if (c.missing.length) L.push('', 'CÒN THIẾU', ...c.missing.map((m) => `- ${m.label}`));
  for (const {room:r,variant:v} of c.rooms) {
    // Chỉ in mục đã khai (không để “undefined” hay dòng trống trong bản gửi KTS).
    L.push('', 'PHÒNG: '+r.name, ...[['Ưu tiên', r.needs], ['Giữ', r.keep], ['Tránh', r.avoid], ['Phương án đã chọn', v?.label]].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`));
    if(v) L.push(...v.products.map(p=>'- '+p.sku+' '+(p.variantLabel||'')+' · '+(p.qty??'Chưa rõ số lượng')));
  }
  for (const [id,note] of Object.entries(c.photoNotes)) L.push('', 'ẢNH PHONG CÁCH: '+id, ...[['Thích', note.like], ['Không thích', note.dislike]].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`));
  for (const ref of c.references) L.push('', 'ẢNH THAM KHẢO', ...[['Thích', ref.like], ['Không thích', ref.dislike]].filter(([, x]) => x).map(([k, x]) => `${k}: ${x}`));
  L.push('', 'CÂU HỎI CHO FLEXFIT', '- Những kích thước và ràng buộc kỹ thuật nào cần đo/xác minh?', '- Phương án nào đáp ứng ưu tiên và ngân sách?', '- Những hạng mục nào chưa nằm trong dự toán?');
  return L.join('\n');
}

// Văn bản gửi kèm khi kết nối chuyên gia; null khi khách chưa làm bước nào.
export function briefFor(h = S.home()) { const c = compose(h); return hasContent(c) ? briefText(c) : null; }

A.briefDownload = () => {
  const t = briefFor();
  if (!t) return { msg: 'Chưa có gì để tóm tắt — bạn chọn phong cách hoặc xem bố trí nhà trước nhé.' };
  download('tom-tat-nhu-cau.txt', t, 'text/plain;charset=utf-8');
  return { msg: 'Đã tải về — gửi cho kiến trúc sư nhé.' };
};

export function render(h=S.home()) {
 const c=compose(h);
 return `<div class="page project-page"><h1>Brief gửi kiến trúc sư</h1><p>Dùng phương án bạn đã chọn. Bản nháp mới không tự thay thế lựa chọn này.</p>
 <div class="row"><button data-a="briefDownload">Tải bản text</button><button data-a="briefHtml">Tải brief có ảnh</button><button class="primary" data-a="ctaPro" data-args="${attr({ type: 'architect', from: 'brief' })}">Gửi bản tóm tắt cho Flexfit →</button><a href="#/rooms">Chỉnh phương án phòng</a></div>
 <section><h2>Phiên bản dùng để trao đổi</h2>${[['style','Phong cách'],['space','Bố trí'],['budget','Ngân sách']].map(([kind,label])=>`<label>${label}<select data-a="resultChoose" data-args="${attr({kind})}"><option value="">${h.results[kind].length?'Mặc định bản mới nhất':'Chưa có kết quả'}</option>${h.results[kind].map(v=>`<option value="${v.id}" ${h.selectedResults[kind]===v.id?'selected':''}>${esc(v.label)} · bản ${v.n}</option>`).join('')}</select></label>`).join('')}</section>
 <div id="brief-content"><pre class="brief-text">${esc(briefText(c))}</pre>
 ${c.rooms.map(({room:r,variant:v})=>`<section><h2>${esc(r.name)} · ${esc(v?.label||'Chưa chọn phương án')}</h2>${v&&variantStale(h,v)?'<p>Đầu vào đã đổi sau khi tạo phương án; cần trao đổi lại với Flexfit.</p>':''}${v?.imageDocId?fileImg(v.imageDocId,r.name,'brief-image'):''}${v?.imageProductMismatch?'<p>Ảnh chưa cập nhật theo danh sách sản phẩm mới.</p>':''}</section>`).join('')}
 ${c.references.map(ref=>`<figure>${fileImg(ref.docId,'Tham khảo','brief-image')}<figcaption>Thích: ${esc(ref.like)} · Không thích: ${esc(ref.dislike)}</figcaption></figure>`).join('')}
 <p>Phối cảnh để trao đổi ý tưởng, chưa phải hồ sơ thi công. Đơn giá là tham khảo.</p></div></div>`;
}
A.briefHtml=async()=>{
 const h=structuredClone(S.home()), c=compose(h);
 const dataUrl=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});
 const images=[];
 for(const {room:r,variant:v} of c.rooms){if(!v?.imageDocId)continue;const blob=await getBlob(v.imageDocId);if(blob)images.push(`<h2>${esc(r.name)} · ${esc(v.label)}</h2><img src="${await dataUrl(blob)}"><p>${variantStale(h,v)?'Đầu vào đã thay đổi; cần xác minh lại.':''}${v.imageProductMismatch?' Ảnh chưa cập nhật theo danh sách sản phẩm.':''}</p>`);}
 for(const ref of c.references){const blob=await getBlob(ref.docId);if(blob?.type.startsWith('image/'))images.push(`<img src="${await dataUrl(blob)}"><p>Thích: ${esc(ref.like)} · Không thích: ${esc(ref.dislike)}</p>`);}
 const html=`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Tóm tắt nhu cầu · Flexfit</title><style>body{font:16px system-ui;max-width:900px;margin:32px auto;padding:20px;line-height:1.6}pre{white-space:pre-wrap;font:inherit}img{max-width:100%;max-height:650px;object-fit:contain}h2{break-after:avoid}@media print{img{max-height:500px}}</style><a href="https://living.flexfit.vn/" aria-label="Flexfit Living"><img src="https://living.flexfit.vn/assets/brand/logo-ngang-mau.svg" alt="Flexfit Living" style="width:180px;max-width:100%;height:auto"></a><h1>${esc(c.name)}</h1><pre>${esc(briefText(c))}</pre>${images.join('')}<p>Ảnh mang tính minh họa. Cần kiểm tra thực tế trước khi thi công.</p></html>`;
 download('tom-tat-flexfit-co-anh.html',html,'text/html');return {msg:'Đã tải brief độc lập có ảnh. Có thể mở và in thành PDF để gửi Flexfit.'};
};
