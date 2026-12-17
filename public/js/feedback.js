// Phản hồi nhẹ của khách trên từng kết quả (👍/👎 + lý do một chạm, không bắt gõ chữ).
// Ghi vào h.feedback để làm giàu hồ sơ lead gửi đối tác. Mỗi kết quả chỉ hỏi một lần; đã trả lời thì thu thành một dòng cảm ơn.
import * as S from './store.js';
import { A } from './actions.js';
import { esc, attr } from './ui.js';

// Lý do gợi ý khi khách chưa ưng — chọn một chạm, có thể bỏ qua.
const REASONS = {
  space: ['Chưa hợp sinh hoạt nhà tôi', 'Muốn giữ bố trí cũ', 'Khó hình dung'],
  style: ['Chưa đúng gu', 'Màu chưa hợp', 'Muốn ấm hơn'],
  render: ['Sai tường/cửa', 'Sai đồ', 'Không hợp gu'],
  budget: ['Cao hơn dự kiến', 'Thấp hơn dự kiến', 'Chưa đúng hạng mục'],
  experts: ['Xa khu vực', 'Ngoài tầm ngân sách', 'Không hợp phong cách'],
  products: ['Chưa đúng mẫu tìm', 'Giá chưa hợp', 'Muốn xem thêm'],
  boq: ['Thiếu hạng mục', 'Số lượng chưa đúng', 'Sai vật liệu'],
};
const KIND_LABEL = { space: 'Bố trí', style: 'Phong cách', render: 'Ảnh 3D', budget: 'Ước tính chi phí', experts: 'Tư vấn Flexfit', products: 'Sản phẩm', boq: 'Bóc tách' };

const keyOf = (kind, ref) => `${kind}:${ref || 'main'}`;
export const vote = (kind, ref, h = S.home()) => h.feedback?.[keyOf(kind, ref)] || null;

// Ghi phản hồi. Không vào lịch sử hoàn tác — đây là tín hiệu, không phải thay đổi dữ liệu nhà.
A.feedback = ({ kind, ref, v, reason, label }) => {
  const h = S.home(), k = keyOf(kind, ref);
  h.feedback ||= {};
  const prev = h.feedback[k];
  if (reason && prev) prev.reason = reason;
  else if (prev && prev.v === v && !reason) delete h.feedback[k]; // bấm lại để bỏ chọn
  else h.feedback[k] = { kind, ref: ref || 'main', v, label: label || prev?.label || '', reason: null, at: Date.now() };
  S.track('feedback', kind, { v, ref });
  // Ảnh 3D: gửi 👍/👎 về bản dựng đã lưu trên máy chủ để team xem lại (JL-15). Không chờ, lỗi mạng thì thôi.
  if (kind === 'render') {
    const res = h.results.render?.find((x) => x.id === ref), f = h.feedback[k];
    if (res?.data?.logId) fetch(`/api/v1/renders/${res.data.logId}/feedback`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: f?.v || 0, reason: f?.reason || null }) }).catch(() => {});
  }
  S.touch();
  return {};
};

// Thanh phản hồi gọn: một câu hỏi ngắn + 2 nút. Sau 👎 hiện tối đa 3 lý do một chạm; sau đó chỉ còn dòng cảm ơn.
export function fbBar(kind, ref = 'main', { q = 'Hữu ích?', label = '' } = {}) {
  const f = vote(kind, ref);
  const b = (v, ico, aria) => `<button class="fb-btn ${f?.v === v ? 'on' : ''}" data-a="feedback" data-args="${attr({ kind, ref, v, label })}" aria-label="${aria}" aria-pressed="${f?.v === v}" title="${aria}">${ico}</button>`;
  if (f && (f.v > 0 || f.reason)) return `<span class="fb done" role="status">${f.v > 0 ? '♥ Cảm ơn bạn' : 'Cảm ơn bạn'} ${b(f.v, '↺', 'Đổi phản hồi')}</span>`;
  const reasons = f?.v < 0 ? `<span class="fb-why">${(REASONS[kind] || []).map((r) => `<button class="fb-chip" data-a="feedback" data-args="${attr({ kind, ref, v: -1, reason: r })}">${esc(r)}</button>`).join('')}</span>` : '';
  return `<span class="fb"><span class="fb-q">${esc(q)}</span>${b(1, '👍', 'Hữu ích')}${b(-1, '👎', 'Chưa hợp')}${reasons}</span>`;
}

// Tóm tắt tín hiệu cho hồ sơ lead: đối tác đọc được khách đã thích/chưa thích gì, kèm điểm "độ chín" của lead.
export function fbSummary(h = S.home()) {
  const list = Object.values(h.feedback || {}).sort((a, b) => a.at - b.at);
  const likes = list.filter((x) => x.v > 0), dislikes = list.filter((x) => x.v < 0);
  const lines = list.map((x) => `${x.v > 0 ? '👍' : '👎'} ${KIND_LABEL[x.kind] || x.kind}${x.label ? ` · ${x.label}` : ''}${x.reason ? ` — ${x.reason}` : ''}`);
  const kinds = new Set(list.map((x) => x.kind));
  return { list, likes: likes.length, dislikes: dislikes.length, lines, engagement: kinds.size, quality: kinds.size >= 4 ? 'Cao' : kinds.size >= 2 ? 'Trung bình' : list.length ? 'Thấp' : 'Chưa có' };
}
