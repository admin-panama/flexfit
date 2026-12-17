// Cổng bật/tắt module + trang đối tác white-label (living.jega.asia/<slug>). PHẢI là import đầu tiên của app.js: chạy trước mọi module khác để
//  1) mọi lời gọi /api cùng tên miền tự kèm ?p=<slug> → server lọc đối thủ cùng ngành, chặn tính năng tắt, ghi nguồn khách;
//  2) bỏ module đang tắt khỏi FLOWS / MILESTONES trước khi trang chính, hồ sơ nhà, trợ lý đọc danh sách.
// Một module hiện khi: trang chính bật (admin JEGA, /api/v1/site/modules) VÀ đối tác (nếu đang ở trang đối tác) không tắt.
// Công tắc trang chính lưu tạm ở máy (localStorage) để mở trang không phải chờ mạng; lần đầu chưa có thì chờ tối đa 0,8 giây,
// quá hạn / lỗi → coi như bật hết (không bao giờ ẩn nhầm vì lỗi mạng). Admin đổi công tắc giữa phiên → danh sách tự dựng lại.
// Danh sách module và đường thay thế khi tắt: public/js/modules.js.
import { FLOWS, MILESTONES } from './data.js';
import { featureOn } from './partner-rules.js';
import { MODULE_IDS, moduleOf, normalizeSite, siteDefaults, resolveFlow } from './modules.js';

const read = () => { try { const el = typeof document !== 'undefined' && document.getElementById('partner-config'); return el ? JSON.parse(el.textContent) : null; } catch { return null; } };
export const partner = read();

const CACHE_KEY = 'jega.modules';
const HAS_WIN = typeof window !== 'undefined' && typeof window.fetch === 'function';
let site = siteDefaults(), cached = false;
try { const c = JSON.parse(globalThis.localStorage?.getItem(CACHE_KEY) || 'null'); if (c && typeof c === 'object') { site = normalizeSite(c); cached = true; } } catch { /* hỏng → mặc định */ }

// Module đang hiện (trang chủ, nút dẫn, trợ lý được gợi ý). id lạ (home, entry, materials…) luôn true.
export const on = (key) => (!MODULE_IDS.includes(key) || site[key] !== false) && featureOn(partner, key);
// Module bị CHẶN hẳn (link cũ, trợ lý gợi ý nhầm → đổi hướng). Module "soft" (combo) tắt ở trang chính chỉ ẩn, link vẫn mở.
export const off = (id) => {
  if (id === 'materials') id = 'tryon';
  if (!MODULE_IDS.includes(id)) return false;
  if (!featureOn(partner, id)) return true;
  return site[id] === false && !moduleOf(id)?.soft;
};
// Module thay thế khi id đang tắt (bước kế tiếp hợp lý, ưu tiên module ra lead) — null nếu không còn gì.
export const next = (id, exclude = []) => resolveFlow(id === 'materials' ? 'tryon' : id, on, exclude);
// Trợ lý AI tắt (trang chính hoặc đối tác): không hiện khung trò chuyện, nút mở chat, tab “Trò chuyện”; bỏ màn chào → vào thẳng công cụ.
// Tính một lần lúc mở trang (đổi giữa phiên có hiệu lực từ lần tải sau).
export let noChat = !on('chat');

// Chạy trong iframe trên web đối tác (A2): gắn ?f=1 để server cấp cookie phân vùng (trình duyệt chặn cookie bên thứ ba thường).
export const framed = typeof window !== 'undefined' && (() => { try { return window.self !== window.top; } catch { return true; } })();

// Dựng lại FLOWS / MILESTONES từ bản gốc theo công tắc hiện tại (sửa tại chỗ: mọi module đã import vẫn giữ đúng mảng).
const ALL = { flows: FLOWS.slice(), milestones: MILESTONES.slice() };
function apply() {
  FLOWS.splice(0, FLOWS.length, ...ALL.flows.filter((f) => on(f.id)));
  MILESTONES.splice(0, MILESTONES.length, ...ALL.milestones.filter((m) => on(m.flow || m.id)));
}
apply();

const listeners = new Set();
// Đăng ký vẽ lại khi admin đổi công tắc giữa phiên.
export const onModulesChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
// Đọc công tắc trang chính từ server. Trả về true nếu có thay đổi (đã dựng lại danh sách và báo listeners).
export async function refreshModules() {
  if (!HAS_WIN) return false;
  try {
    const r = await fetch('/api/v1/site/modules', { headers: { Accept: 'application/json' } });
    if (!r.ok) return false;
    const fresh = normalizeSite((await r.json())?.modules);
    try { globalThis.localStorage?.setItem(CACHE_KEY, JSON.stringify(fresh)); } catch { /* đầy bộ nhớ → bỏ qua */ }
    const changed = MODULE_IDS.some((id) => fresh[id] !== site[id]);
    site = fresh;
    if (changed) { apply(); for (const fn of listeners) { try { fn(); } catch (e) { console.error('[modules]', e); } } }
    return changed;
  } catch { return false; }
}

if (HAS_WIN) {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    try {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : null;
      if (raw != null) {
        const u = new URL(raw, location.href);
        if (u.origin === location.origin && u.pathname.startsWith('/api/')) {
          // Trợ lý chat AI bị tắt: báo "chưa có AI" để trợ lý chạy chế độ cơ bản (không gọi AI, không tốn phí).
          if (u.pathname === '/api/copilot/status' && noChat) return Promise.resolve(new Response(JSON.stringify({ ai: false }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
          if (partner) {
            if (!u.searchParams.has('p')) u.searchParams.set('p', partner.slug);
            if (framed) u.searchParams.set('f', '1');
            input = u.href;
          }
        }
      }
    } catch { /* URL lạ → gửi nguyên */ }
    return nativeFetch(input, init);
  };
  if (partner) {
    document.documentElement.dataset.partner = partner.slug;
    // Trong khung: luôn có lối mở trang đầy đủ ở tab mới (khi trình duyệt vẫn chặn đăng nhập trong khung, vd. Safari chế độ chặt).
    if (framed) {
      const add = () => { const a = document.createElement('a'); a.className = 'frame-open'; a.href = '/' + partner.slug; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Mở toàn màn hình ↗'; document.body.append(a); document.documentElement.dataset.framed = '1'; };
      document.body ? add() : document.addEventListener('DOMContentLoaded', add);
    }
  }
  // Có bản lưu trên máy → mở trang ngay, cập nhật ngầm. Lần đầu → chờ server tối đa 0,8 giây (quá hạn: bật hết, cập nhật khi về).
  const pending = refreshModules();
  if (!cached) await Promise.race([pending, new Promise((r) => setTimeout(r, 800))]);
  noChat = !on('chat');
  if (noChat) document.documentElement.dataset.nochat = '1';
}
