// Copilot bản demo: hiểu câu tiếng Việt bằng luật và gọi cùng bộ hành động với nút bấm.
// Khi nối mô hình ngôn ngữ thật, giữ nguyên hợp đồng interpret() -> { actions, reply } để không đổi giao diện.
import { CATALOG, FLOWS, LEVELS, NEED_TAGS, LOCATIONS } from './data.js';
import { partner, on as moduleOn } from './partner.js';

export const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

const COLOR_WORDS = [
  ['vang cat', ['cat']], ['cat', ['cat']], ['kem', ['kem']], ['xanh reu', ['reu']], ['reu', ['reu']], ['navy', ['navy']], ['xanh xam', ['xanh']],
  ['xam am', ['xam']], ['xam', ['xam', 'ghi', 'tro']], ['ghi', ['ghi']], ['nau dat', ['nau']], ['nau', ['nau', 'fe10']], ['oc cho', ['oc']], ['soi', ['615', '4001']],
  ['go sang', ['615', '4001']], ['trang', ['trang', 'kem']], ['be', ['be']], ['sage', ['sage']], ['dat nung', ['terra']], ['travertine', ['be']],
];
const BRAND_WORDS = { jysk: 'JYSK-3650061', egense: 'JYSK-3650061', kenli: 'KENLI-FE10', kes: 'KES-S6-615', 'an cuong': 'AC-SAN-4001-PL', ancuong: 'AC-SAN-4001-PL' };
const REGION_WORDS = [['sofa', 'sofa'], ['ghe', 'sofa'], ['san', 'floor'], ['gach', 'floor'], ['tuong', 'wall'], ['son', 'wall']];

export function findVariant(region, t) {
  for (const [w, sku] of Object.entries(BRAND_WORDS)) if (t.includes(w)) { const p = CATALOG.find((x) => x.sku === sku); if (p.cat === region) return { sku, variant: p.variants[0].id, exact: true }; }
  for (const [w, ids] of COLOR_WORDS) {
    if (!t.includes(w)) continue;
    const pool = CATALOG.filter((p) => p.cat === region);
    // Ưu tiên SKU thật khớp màu; nếu không có mới dùng mẫu minh họa và nói rõ.
    for (const real of [true, false]) for (const p of pool.filter((x) => x.real === real)) {
      const v = p.variants.find((x) => ids.includes(x.id));
      if (v) return { sku: p.sku, variant: v.id, exact: real, word: w };
    }
  }
  return null;
}

// Bản tóm tắt nhu cầu gửi KTS nằm ở bước Tìm người làm, nên các cụm "tóm tắt / định hình nhu cầu" mở experts.
const FLOW_WORDS = [
  ['experts', /dinh hinh|tom tat nhu cau|tong hop nhu cau|ban gui kts|\bkts\b|kien truc su|nha thiet ke|chuyen gia|tim (nguoi lam|nha thau|don vi thi cong)/],
  ['render', /anh 3d|3d|phoi canh|render|hinh dung/],
  ['space', /bo tri|mat bang|cong nang|bac si|layout/],
  ['style', /phong cach|hop voi toi|moodboard|chan dung|so thich/],
  ['budget', /chi phi|ngan sach|du toan|bao nhieu tien|het bao nhieu|uoc tinh/],
  ['tryon', /thu (vat lieu|san pham|noi that)|thu truoc|thay thu|phong mau/],
  ['boq', /boc tach|bao gia|nha cung cap|ncc|doi tac|nha thau/],
];

export function requestsTool(text) {
  const t = norm(text);
  return /(?:^|\b(?:hay|muon|giup toi|giup minh|cho toi|cho minh) )(?:(?:ban|xin) )?(?:mo|chuyen (?:den|sang)|xem|tao|tim|tinh|uoc tinh|them|bat|tat|doi|thu|gui|chon|bat dau|bo tri|boc tach)\b/.test(t) && !/\b(?:la gi|co nen|co tot|uy tin khong|khac nhau the nao)\b/.test(t);
}

export function extractFacts(t) {
  const out = [];
  let m;
  if ((m = t.match(/(\d+(?:[.,]\d+)?)\s*(m2|m²|met vuong|m\b)/))) out.push(['areaApartment', Number(m[1].replace(',', '.')), 'diện tích căn hộ']);
  if ((m = t.match(/(\d+)\s*(nguoi|thanh vien)/))) out.push(['members', Number(m[1]), 'số người ở']);
  if ((m = t.match(/(\d)\s*(phong ngu|pn\b)/))) out.push(['bedrooms', Number(m[1]), 'số phòng ngủ']);
  if ((m = t.match(/(\d)\s*(wc|phong tam|toilet)/))) out.push(['bathrooms', Number(m[1]), 'số phòng tắm']);
  if (/ha noi|hn\b/.test(t)) out.push(['location', 'Hà Nội', 'khu vực']);
  else if (/sai gon|hcm|ho chi minh/.test(t)) out.push(['location', 'TP. Hồ Chí Minh', 'khu vực']);
  else if (/da nang/.test(t)) out.push(['location', 'Đà Nẵng', 'khu vực']);
  else { const l = LOCATIONS.find((x) => new RegExp(`\\b${norm(x).replace(/^tp\. /, '')}\\b`).test(t)); if (l) out.push(['location', l, 'khu vực']); }
  if (/can ho|chung cu/.test(t)) out.push(['homeType', 'Căn hộ', 'loại nhà']);
  else if (/nha pho/.test(t)) out.push(['homeType', 'Nhà phố', 'loại nhà']);
  else if (/nha tang|nha ong|nha \d+ tang/.test(t)) out.push(['homeType', 'Nhà tầng', 'loại nhà']);
  else if (/biet thu/.test(t)) out.push(['homeType', 'Biệt thự', 'loại nhà']);
  if (/ban giao tho|nha tho/.test(t)) out.push(['handover', 'Bàn giao thô', 'hiện trạng bàn giao']);
  else if (/hoan thien co ban/.test(t)) out.push(['handover', 'Hoàn thiện cơ bản', 'hiện trạng bàn giao']);
  if ((m = t.match(/huong (dong nam|dong bac|tay nam|tay bac|dong|tay|nam|bac)/))) {
    const map = { dong: 'Đông', tay: 'Tây', nam: 'Nam', bac: 'Bắc', 'dong nam': 'Đông Nam', 'dong bac': 'Đông Bắc', 'tay nam': 'Tây Nam', 'tay bac': 'Tây Bắc' };
    out.push(['orientation', map[m[1]], 'hướng ban công']);
  }
  if ((m = t.match(/ngan sach[^\d]*(\d+(?:[.,]\d+)?)\s*(trieu|tr|ty)/))) out.push(['budgetHint', `${m[1]} ${m[2] === 'ty' ? 'tỷ' : 'triệu'}`, 'mức đầu tư dự kiến']);
  return out;
}

export function needsIn(t) {
  const map = [[/luu tru|cat do|tu do/, 'Muốn thêm lưu trữ'], [/lam viec|wfh|ban lam viec/, 'Cần góc làm việc'], [/tre nho|con nho|em be|be nho/, 'Nhà có trẻ nhỏ'],
    [/thoang|rong hon|bi chat/, 'Muốn thoáng hơn'], [/ong ba|nguoi gia|lon tuoi/, 'Có người lớn tuổi'], [/meo|cho cung|thu cung/, 'Có thú cưng'], [/rieng tu/, 'Cần riêng tư hơn']];
  return map.filter(([re]) => re.test(t)).map(([, n]) => n).filter((n) => NEED_TAGS.includes(n));
}

const BUDGET_KEYS = {
  'f-kitchen': ['tu bep'], 'f-fridge': ['tu lanh'], 'f-wallpanel': ['vach op'], 'f-vanity': ['lavabo', 'tu guong'], 'f-laundry': ['may giat'], 'f-wardrobe': ['tu ao', 'tu quan ao'], 'f-entry': ['tu giay', 'ke tv'], 'f-sofa': ['sofa'], 'f-dining': ['ban an'], 'f-beds': ['giuong'],
  'f-desk': ['ban lam viec'], 'n-floor': ['san', 'san go'], 'n-paint': ['son'], 'n-ceiling': ['tran', 'thach cao'], 'n-light': ['den', 'chieu sang'], 'n-curtain': ['rem'],
  'n-ac': ['dieu hoa'], 'n-wc': ['thiet bi ve sinh'], 'r-tile-removal': ['duc gach', 'pha do gach'], 'r-wall-removal-110': ['pha tuong', 'pha do tuong'], 'r-partition': ['vach'], 'r-waterproof': ['chong tham'], 'r-electric': ['o cam', 'duong dien'],
};

// ctx: { route, hasRoom, needs }
export function interpret(text, ctx) {
  const t = norm(text);
  const acts = [];
  const add = (a, args = {}) => acts.push({ a, args });
  let reply = '';

  if (/^(hoan tac|undo|quay lai)\b|hoan tac/.test(t)) return { actions: [{ a: 'undo' }] };
  if (/da (thay )?doi gi|thay doi gan day|lich su thay doi/.test(t)) return { actions: [], special: 'changes' };
  if (/chua biet bat dau|bat dau tu dau/.test(t)) return partner?.slug === 'flexfit'
    ? { actions: [], reply: 'Chọn một nhu cầu bên dưới để bắt đầu nhé.' }
    : { actions: [], suggestedRoute: 'start', reply: 'Trả lời 3 câu, mình gợi ý nên bắt đầu từ đâu.' };
  if (/vi sao|tai sao|giai thich|dua tren gi/.test(t)) return { actions: [], special: 'explain' };
  if (/buoc tiep theo|nen lam gi|lam gi tiep/.test(t)) {
    if (!ctx.next) return { actions: [], suggestedRoute: 'start', reply: 'Trả lời 3 câu, mình gợi ý nên bắt đầu từ đâu.' };
    return { actions: [], suggestedRoute: ctx.next.flow, reply: `Bước tiếp theo: “${ctx.next.label}”.` };
  }

  // Chuyển luồng trước, rồi hiểu phần còn lại trong bối cảnh luồng mới.
  const f = FLOW_WORDS.find(([id, re]) => re.test(t) && moduleOn(id));   // module đang tắt → không chuyển tới (rơi xuống trả lời bình thường)
  if (f && f[0] !== ctx.route && !requestsTool(text)) {
    return { actions: [], suggestedRoute: f[0], reply: fallback(f[0]) };
  }
  if (f && f[0] !== ctx.route && !/^(doi|thay)\b/.test(t)) { add('openFlow', { flow: f[0] }); ctx = { ...ctx, route: f[0] }; }
  // Đang ở bước ảnh 3D và khách bảo tạo ảnh → tạo luôn, không hỏi lại.
  if (ctx.route === 'render' && /tao (anh|lai)|render|ve (giup|cho)/.test(t)) add('renderGenerate', {});
  // Mở công cụ thử đồ bằng lời (cần đăng nhập).
  if (/(mo|dung) (cong cu )?thu do|thu do vao|thu (do|noi that) (vao|trong) (phong|anh)/.test(t)) add('tryOpenTool');

  // Thử sản phẩm: "Đổi sofa sang màu kem, giữ nguyên sàn và tường"
  const changeVerb = /(doi|thay|thu)\b/.test(t);
  const region = REGION_WORDS.find(([w]) => new RegExp(`\\b${w}\\b`).test(t.replace(/giu nguyen.*$/, '')))?.[1];
  // Thay đồ/màu trên ảnh làm trong công cụ thử đồ (chưa có cầu nối tự động) → mở công cụ để khách tự chọn.
  if (changeVerb && region && (ctx.route === 'tryon' || /sang|thanh|mau/.test(t))) {
    if (ctx.route !== 'tryon') add('go', { route: 'tryon' });
    add('tryOpenTool');
    return { actions: acts, reply: 'Mình mở công cụ thử đồ — bạn tải ảnh phòng rồi chọn sản phẩm, màu ngay trong đó nhé.' };
  }

  // Ngân sách
  if (ctx.route === 'budget') {
    if (/xay (dung|nha|tho)|ket cau|mong/.test(t)) return { actions: [{ a: 'budgetScope', args: { scope: 'construction' } }] };
    const lv = /\blite\b|tiet kiem|re hon|giam chi phi/.test(t) ? 'save' : /\bpremium\b|cao cap|dau tu (cao|hon)|sang hon/.test(t) ? 'premium' : /\bstandard\b|can bang|vua phai/.test(t) ? 'balance' : null;
    if (lv) add('budgetLevel', { level: lv });
    let m;
    if ((m = t.match(/du phong\s*(\d+)/))) add('budgetContingency', { pct: Math.min(30, Number(m[1])) });
    if ((m = t.match(/(\d+)\s*(may )?dieu hoa|dieu hoa\D*(\d+)/))) add('budgetQty', { id: 'n-ac', value: Number(m[1] || m[3]) });
    const off = /\b(tat|bo|khong (lam|can)|loai)\b/.test(t), onv = /\b(bat|them|tinh ca|co lam)\b/.test(t);
    if (off || onv) for (const [id, keys] of Object.entries(BUDGET_KEYS)) {
      if (keys.some((k) => new RegExp(`\\b${k}\\b`).test(t))) add('budgetToggle', { id, on: !off });
    }
    for (const [w, sc] of [['noi that', 'furniture'], ['hoan thien', 'finishing'], ['cai tao', 'renovation']])
      if (t.includes(w) && !(ctx.scopes || []).includes(sc) && !off) add('budgetScope', { scope: sc });
    // Mở luồng và chọn phạm vi trước, rồi mới chỉnh khối lượng/mức để câu trả lời có tổng đúng.
    const rank = (x) => (x.a === 'openFlow' ? 0 : x.a === 'budgetScope' ? 1 : 2);
    acts.sort((a, b) => rank(a) - rank(b));
  }

  // Bác sĩ không gian
  if (ctx.route === 'space') {
    const m = t.match(/phuong an\s*([abc])\b/);
    if (m) add('spaceOption', { id: m[1].toUpperCase() });
    if (/phan tich|xem goi y|danh gia/.test(t)) add('spaceAnalyze');
  }

  // Bóc tách
  if (ctx.route === 'boq' || /boc tach|bao gia/.test(t)) {
    let m;
    if ((m = t.match(/them (dong|hang muc)\s+(.+)/))) add('boqAdd', { desc: text.split(/th[eê]m (d[oò]ng|h[aạ]ng m[uụ]c)\s+/i).pop().trim() });
    if (/xuat|tai bang|csv/.test(t)) add('boqExport');
    if (/gui (yeu cau|bao gia)|nhan bao gia|xin bao gia/.test(t)) { add('requireLogin', { kind: 'quote' }); add('boqStep', { step: 'send' }); reply = 'Bạn chọn NCC ở từng dòng. Flexfit chỉ gửi khi bạn bấm xác nhận.'; }
    if (/doc ban ve|boc tach (giup|di|ngay|luon)/.test(t)) add('boqGenerate');
  }

  // Lưu theo luồng đang mở
  if (/\bluu\b/.test(t)) {
    const map = { space: 'spaceSave', style: 'styleSave',budget: 'budgetSave', tryon: 'trySave' };
    if (map[ctx.route]) add(map[ctx.route]);
  }

  // Thông tin nhà & nhu cầu
  for (const [key, value, label] of extractFacts(t)) add('setFact', { key, value, label });
  const ns = needsIn(t);
  if (ns.length) add('setFact', { key: 'needs', value: [...new Set([...(ctx.needs || []), ...ns])], label: 'nhu cầu' });

  if (!acts.length && !reply) reply = fallback(ctx.route);
  return { actions: acts, reply };
}

function fallback(route) {
  const tips = {
    space: 'Thử nói: “nhà có 2 con nhỏ” hoặc “xem phương án B”.',
    style: 'Bạn cứ chọn ảnh trong phần tìm gu, hoặc kể: “nhà 4 người, hay nấu ăn”.',
    budget: 'Thử nói: “dòng Lite”, “dòng Standard” hoặc “tắt rèm”.',
    tryon: 'Bấm “Thử vào không gian” ở sản phẩm muốn thử, hoặc nhắn “thử sofa … vào phòng khách”.',
    boq: 'Thử nói: “thêm dòng đèn ngủ” hoặc “xuất bảng”.',
  };
  return tips[route] || 'Mình giúp được: xem bố trí, chọn phong cách, ước tính chi phí, thử đồ, lấy báo giá. Bạn cần gì?';
}

// Gợi ý nhanh theo bối cảnh: trang đang mở, đã trò chuyện chưa, nhà đã có thông tin gì và hành trình đến đâu.
// Mỗi câu phải là câu interpret() hiểu được, để bấm chip luôn ra hành động chứ không rơi vào câu trả lời chung.
// ctx: { route, chatted, facts, flows, status: { milestoneId: status } }
const STARTERS = [
  ['space', 'Xem bố trí nhà tôi'],
  ['needs', 'Tôi hợp phong cách nào?'],
  ['render', 'Tạo ảnh 3D nhà tôi'],
  ['budget', 'Làm nhà hết bao nhiêu?'],
  ['experts', 'Tìm kiến trúc sư'],
];
const finished = (st) => ['done', 'confirmed', 'skipped'].includes(st);

// Gợi ý nhanh dưới khung chat: bỏ gợi ý dẫn vào module đang tắt (nhận theo cùng bộ từ khóa chuyển luồng FLOW_WORDS).
export function quickFor(ctx) {
  return quickAll(ctx).filter((x) => { const f = FLOW_WORDS.find(([, re]) => re.test(norm(x))); return !f || moduleOn(f[0]); });
}
function quickAll(ctx) {
  const { route, facts = {}, flows = {}, status = {} } = ctx;
  const has = (k) => facts[k] != null;
  const needs = facts.needs || [];
  const progressed = Object.values(status).some((s) => s !== 'todo');
  const open = STARTERS.filter(([id]) => !finished(status[id])).map(([, x]) => x);
  const pick = (...xs) => xs.flat().filter(Boolean).slice(0, 4);

  switch (route) {
    case 'start': return ['Bố trí nhà tôi có hợp lý không?', 'Làm nhà cần bao nhiêu tiền?', 'Tôi không biết mình thích phong cách gì', 'Tôi cần chuyên gia tư vấn'];
    case 'home': case 'requests': return pick('Bước tiếp theo nên làm gì?', 'Đã thay đổi gì?', open);
    case 'experts': return pick(!finished(status.needs) && 'Tôi hợp phong cách nào?', !finished(status.budget) && 'Tôi cần ước tính ngân sách trước', !finished(status.space) && 'Tôi cần tư vấn mặt bằng trước');
    case 'render': return pick(!finished(status.needs) && 'Tôi hợp phong cách nào?', 'Tạo ảnh 3D', 'Tôi cần ước tính ngân sách');
    case 'materials': return ['Thử vật liệu trong phòng tôi', 'Lấy báo giá vật liệu', 'Tìm phong cách hợp với tôi'];
    case 'space': {
      const sp = flows.space || {};
      if (status.space === 'done') return ['Vì sao?', 'Tôi hợp phong cách nào?', 'Tạo ảnh 3D nhà tôi'];
      return pick(!needs.includes('Nhà có trẻ nhỏ') && !has('kids') && 'Nhà có 2 con nhỏ', !has('orientation') && 'Ban công hướng Tây',
        sp.step === 'result' ? ['Xem phương án B', 'Vì sao?', 'Lưu'] : sp.step !== 'source' && 'Phân tích');
    }
    case 'style': return pick(!has('members') && 'Nhà 4 người, hay nấu ăn', !needs.includes('Cần góc làm việc') && 'Tôi làm việc tại nhà',
      status.needs === 'done' ? ['Tạo ảnh 3D nhà tôi', 'Tôi cần ước tính ngân sách'] : 'Lưu');
    case 'budget': {
      const b = flows.budget || {};
      if (!b.scopes?.length) return ['Tính phần nội thất', 'Tính cả hoàn thiện', 'Tính cả cải tạo'];
      if (status.budget === 'done') return ['Vì sao?', 'Tôi cần tìm kiến trúc sư', 'Lấy báo giá'];
      return pick(b.level === 'save' ? 'Dòng Standard' : 'Dòng Lite', 'Vì sao?', 'Lưu');
    }
    case 'tryon': return ['Mở công cụ thử đồ', 'Lấy báo giá vật liệu', 'Tìm phong cách hợp với tôi'];
    case 'boq': return ['Thêm dòng đèn ngủ', 'Gửi yêu cầu', 'Xuất bảng'];
    default:
      // Màn vào: khách mới thì gợi ý điểm bắt đầu; khách quay lại thì gợi ý bước tiếp và các việc chưa làm.
      if (!progressed && !ctx.chatted) return [...(partner?.slug === 'flexfit' ? [] : ['Tôi chưa biết bắt đầu từ đâu']), ...open.slice(0, 3)];
      return pick('Bước tiếp theo nên làm gì?', open);
  }
}
export { FLOWS, LEVELS };
