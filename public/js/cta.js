// Cuối mỗi bước: một lời mời rõ ràng tới người làm (KTS, nhà thầu, nhà cung cấp) + một bước miễn phí kế tiếp.
// Người làm là chỗ JEGA có doanh thu (đơn vị trả credit mở lead), nên luôn là nút chính; bước AI tiếp theo là lựa chọn phụ.
import * as S from './store.js';
import { esc, attr, img } from './ui.js';
import { px } from './data.js';
import * as Mod from './partner.js';

const PRO = {
  architect: { photo: 9616959, ask: 'Nhận tư vấn miễn phí' },
  contractor: { photo: 7190868, ask: 'Nhận tư vấn miễn phí' },
  supplier: { photo: 5486158, ask: 'Nhận báo giá' },
};

// from → người làm phù hợp nhất ở bước đó + bước miễn phí kế tiếp.
const NEXT = {
  // Giữ nguyên mặt bằng → bước miễn phí là ảnh 3D (cần phong cách trước). Cải tạo → chỉ người làm, không có bước AI.
  space: (h) => {
    const keep = h.flows.space.mode === 'keep', styled = S.chosen('style', h) || h.facts.stylePrimary?.value;
    return { pro: 'architect', title: 'Gửi mặt bằng cho Flexfit tư vấn', free: keep ? (styled ? ['render', 'Xem 3D nhà tôi theo phương án này'] : ['style', 'Chọn phong cách để xem 3D']) : ['style', 'Chọn phong cách'] };
  },
  spaceRenovate: () => ({ pro: 'architect', title: 'Nhờ Flexfit khảo sát và tư vấn cải tạo', alt: ['contractor', 'trao đổi với Flexfit về cải tạo'] }),
  style: (h) => {
    const p = S.chosen('style', h)?.data?.portrait?.primary || h.facts.stylePrimary?.value;
    return { pro: 'architect', title: p ? `Nhờ Flexfit thiết kế theo phong cách ${p}` : 'Gửi cho Flexfit để nhận tư vấn', free: ['render', 'Xem nhà tôi theo gu này'] };
  },
  renderNoPlan: () => ({ pro: 'architect', title: 'Nhờ Flexfit đo và vẽ mặt bằng', free: ['budget', 'Ước tính chi phí'] }),
  render: () => ({ pro: 'architect', title: 'Nhờ Flexfit tư vấn thiết kế', free: ['budget', 'Ước tính chi phí'] }),
  budget: () => ({ pro: 'contractor', title: 'Nhận báo giá từ Flexfit', free: ['tryon', 'Chọn đồ, vật liệu'] }),
  estimate3d: () => ({ pro: 'contractor', title: 'Nhận báo giá chi tiết từ Flexfit', free: ['tryon', 'Chọn đồ, vật liệu'] }),
  experts: () => ({ pro: 'supplier', title: 'Nhận báo giá vật liệu, đồ nội thất', free: ['boq', 'Gửi bản vẽ để bóc tách'] }),
  boq: () => ({ pro: 'contractor', title: 'Liên hệ Flexfit để thi công', free: ['tryon', 'Chọn thêm đồ'] }),
};

// Bước đang đứng của mỗi điểm gọi (không gợi ý quay lại chính nó).
const HERE = { space: 'space', spaceRenovate: 'space', style: 'style', renderNoPlan: 'render', render: 'render', budget: 'budget', estimate3d: 'estimate3d', experts: 'experts', boq: 'boq' };
// Nhãn khi bước kế tiếp gốc đang tắt và phải thay bằng module khác.
const FREE_LABEL = { space: 'Tư vấn mặt bằng', style: 'Chọn phong cách', render: 'Xem 3D nhà tôi', budget: 'Ước tính chi phí', estimate3d: 'Tính giá sơ bộ từ 3D', experts: 'Gửi nhu cầu cho Flexfit', tryon: 'Chọn đồ, vật liệu', boq: 'Gửi bản vẽ để bóc tách', combo: 'Xem combo nội thất trọn gói' };
const SUPPLIER_TITLE = 'Nhận báo giá vật liệu, đồ nội thất';

export function nextStep(from, h = S.home()) {
  const n = NEXT[from]?.(h);
  if (!n) return '';
  const nextLabel = Mod.partner?.slug === 'flexfit' ? 'Gợi ý' : 'Bước tiếp theo';
  const here = HERE[from] || from;
  // Thẻ chính (thu lead): KTS/nhà thầu cần module "Gửi nhu cầu cho Flexfit"; tắt → đổi sang nhà cung cấp (hộp liên hệ NCC luôn có — vẫn ra lead).
  const proType = n.pro !== 'supplier' && !Mod.on('experts') ? 'supplier' : n.pro;
  const pro = PRO[proType], e = h.flows.experts;
  const ask = Mod.partner?.slug === 'flexfit' && proType !== 'supplier' ? 'Nhận tư vấn từ Flexfit' : pro.ask;
  const sent = proType !== 'supplier' && e.confirmed; // KTS và nhà thầu chung một nhóm
  const flexfitStyle = from === 'style' && Mod.partner?.slug === 'flexfit' && proType !== 'supplier';
  const title = flexfitStyle ? 'Gửi cho Flexfit để nhận tư vấn' : sent ? 'Liên hệ Flexfit để được hỗ trợ' : proType !== n.pro ? SUPPLIER_TITLE : n.title;
  // Nhà cung cấp: mở hộp liên hệ NCC có sẵn; KTS/nhà thầu: mở bước Tìm người làm đúng loại.
  const go = proType === 'supplier'
    ? `data-ui="partners" data-q="${attr({ type: 'supplier', title: 'Liên hệ nhà cung cấp' })}"`
    : `data-a="ctaPro" data-args="${attr({ type: proType, from })}"`;
  // Thẻ phụ: bước kế tiếp theo hành trình. Bước gốc đang tắt → module thay thế (modules.js FALLBACK), không trùng bước đang đứng
  // và không trùng thẻ chính (thẻ chính đã mở Tìm người làm thì thẻ phụ không mở lại). Không còn gì → chỉ một thẻ.
  let nx = null;
  if (n.alt && Mod.on('experts')) nx = { a: `data-a="ctaPro" data-args="${attr({ type: n.alt[0], from })}"`, label: n.alt[1], photo: px(PRO[n.alt[0]].photo) };
  else {
    const want = n.free?.[0] || 'experts';
    const to = Mod.next(want, [here, ...(proType === 'supplier' ? [] : ['experts'])]);
    if (to) nx = { a: `data-a="openFlow" data-args="${attr({ flow: to })}"`, label: to === want && n.free ? n.free[1] : FREE_LABEL[to], photo: FREE_PHOTO[to] };
  }
  // Hai thẻ song song: 60% thu lead (người làm), 40% bước kế tiếp theo hành trình. Cùng chiều cao để không lệch nhau.
  return `<section class="next-cta${nx ? '' : ' solo'}" aria-label="${nextLabel}">
    <button class="nc-pro" ${go}>${img(px(pro.photo), '')}<span class="nc-t"><b>${esc(title)}</b>${sent || flexfitStyle ? '' : `<small>${esc(ask)}</small>`}</span><span class="nc-go" aria-hidden="true">→</span></button>
    ${nx ? `<button class="nc-free" ${nx.a}>${nx.photo ? img(nx.photo, '') : ''}<span class="nc-t"><small>${nextLabel}</small><b>${esc(cap(nx.label))}</b></span><span class="nc-go" aria-hidden="true">→</span></button>` : ''}
  </section>`;
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// Ảnh cho thẻ bước kế tiếp (đúng chủ đề bước đó).
const FREE_PHOTO = { style: 'assets/welcome/style.jpg', space: 'assets/welcome/plan.jpg', budget: 'assets/welcome/budget.jpg', estimate3d: 'assets/welcome/budget.jpg', tryon: 'assets/welcome/tryon.jpg', render: px(36887747), boq: px(5486158),
  experts: px(7190868), combo: 'assets/combo-thumbs/collections/moho-1052215152.webp' };
