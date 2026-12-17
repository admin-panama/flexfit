// Lộ trình một yêu cầu với TỪNG đơn vị nhận (dùng chung khách · đối tác · server).
// Đã gửi → Đã nhận thông tin (đối tác mở liên hệ) → Đã liên hệ (gọi/nhắn khách) → Đang tư vấn / Đã báo giá → Ký hợp đồng | Không tiếp tục.
// Tách khỏi trạng thái SLA (pending/responded/expired/declined): SLA quyết định slot, stage cho khách và đối tác thấy tiến độ.
export const STAGES = ['sent', 'seen', 'contacted', 'consulting', 'won'];
export const END = ['won', 'lost'];
// Đối tác tự chuyển được các bước này (sent/seen do hệ thống ghi).
export const PRO_SET = ['contacted', 'consulting', 'won', 'lost'];

const LABEL = {
  sent: 'Đã gửi', seen: 'Đã nhận thông tin', contacted: 'Đã liên hệ',
  consulting: { lead: 'Đang tư vấn', consult: 'Đang tư vấn', quote: 'Đã báo giá' },
  won: { lead: 'Ký hợp đồng', consult: 'Ký hợp đồng', quote: 'Chốt đơn' },
  lost: { pro: 'Thất bại', customer: 'Không tiếp tục' },
};
export function stageLabel(stage, kind = 'lead', side = 'customer') {
  const l = LABEL[stage];
  if (!l) return '';
  if (typeof l === 'string') return l;
  return l[kind] || l[side] || l.lead || l.customer;
}

// Thứ tự để chỉ cho đi tới (trừ "lost" đóng được ở bất kỳ bước nào trước khi ký).
export const rank = (s) => (s === 'lost' ? 99 : Math.max(0, STAGES.indexOf(s)));
export const canMove = (from, to) => PRO_SET.includes(to) && !END.includes(from || 'sent') && (to === 'lost' || rank(to) > rank(from || 'sent'));

// Trạng thái SLA đóng slot (khách bỏ / quá hạn / hủy) → hiển thị như một điểm kết thúc riêng.
const CLOSED = { declined: 'Đã bỏ', expired: 'Quá hạn', withdrawn: 'Đã hủy' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); };

// Thanh lịch trình: r = { stage, stageLog: {stage: iso}, status }. kind: lead|consult|quote. side: customer|pro.
export function stageTrack(r, kind = 'lead', side = 'customer') {
  const stage = r?.stage || 'sent', log = r?.stageLog || {};
  const closed = CLOSED[r?.status] && !END.includes(stage) ? CLOSED[r.status] : null;
  const lost = stage === 'lost';
  const at = rank(lost ? (Object.keys(log).filter((k) => k !== 'lost').sort((a, b) => rank(b) - rank(a))[0] || 'sent') : stage);
  const steps = STAGES.map((s, i) => {
    const done = i < at || (i === at && (lost || !!closed || s === 'won'));
    const cur = i === at && !lost && !closed;
    const t = log[s] && (done || cur) ? `<time>${esc(short(log[s]))}</time>` : '';
    return `<li class="st ${done ? 'done' : cur ? 'cur' : ''}${s === 'won' && stage === 'won' ? ' won' : ''}"><i></i><span>${esc(stageLabel(s, kind, side))}</span>${t}</li>`;
  });
  if (lost || closed) {
    // Kết thúc sớm: thay bước cuối bằng điểm đóng (đỏ/xám), giữ các bước đã qua.
    steps[STAGES.length - 1] = `<li class="st end ${lost ? 'lost' : 'off'}"><i></i><span>${esc(lost ? stageLabel('lost', kind, side) : closed)}</span>${lost && log.lost ? `<time>${esc(short(log.lost))}</time>` : ''}</li>`;
  }
  return `<ol class="stages" aria-label="Tiến độ">${steps.join('')}</ol>`;
}
