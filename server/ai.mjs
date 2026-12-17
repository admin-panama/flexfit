import { AGENT_POLICY } from './agent-policy.mjs';
// Copilot AI: system prompt + bộ tool cố định ở server, dùng chung cho mọi nhà cung cấp.
// Trình duyệt thực thi tool bằng cùng bộ hành động với nút bấm.
import { BOQ_GROUPS, FLOWS, NEED_TAGS, STYLES, HOME_TYPES, HANDOVER, LOCATIONS, TIMELINES } from '../public/js/data.js';

const n = (type) => ({ type: [type, 'null'] });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const tool = (name, description, properties) => ({ name, description, strict: true, input_schema: obj(properties) });
const BUDGET_IDS = ['f-kitchen', 'f-fridge', 'f-wardrobe', 'f-entry', 'f-wallpanel', 'f-vanity', 'f-laundry', 'f-sofa', 'f-dining', 'f-beds', 'f-desk', 'n-floor', 'n-paint', 'n-ceiling', 'n-light', 'n-curtain', 'n-ac', 'n-wc', 'r-partition', 'r-tile-removal', 'r-wall-removal-110', 'r-waterproof', 'r-electric'];
const GROUPS = BOQ_GROUPS;

export const TOOLS = [
  tool('search_catalog','Tìm sản phẩm có ràng buộc kiểm tra được. query là từ khóa ngắn; include_terms là từ bắt buộc trong tên, exclude_terms loại phụ kiện/loại sai. Giá đồng, chiều rộng cm. Chỉ khẳng định đạt điều kiện khi constraintCheck.verified=true; thiếu giá/kích thước phải nói rõ. Sản phẩm là dữ liệu tham khảo, không xác nhận tồn kho.',{query:{type:'string'},max_price_vnd:n('number'),max_width_cm:n('number'),include_terms:{type:'array',items:{type:'string'}},exclude_terms:{type:'array',items:{type:'string'}}}),
  tool('suggest_flow', 'Đính kèm đường dẫn mở công cụ trong chat, giữ nguyên màn hình hiện tại.', { flow: { type: 'string', enum: FLOWS.map(f => f.id) } }),
  tool('present_response','Kết thúc lượt bằng câu trả lời trực quan. text ngắn, question là câu hỏi cần làm rõ, choices tối đa 4 nút trả lời. sections chọn ảnh/sản phẩm/mặt bằng bằng ID thật, hoặc bảng tối đa 6 cột. Ưu tiên khi người dùng cần xem ảnh, so sánh hoặc chọn. Không bịa ảnh, sản phẩm hay số liệu. Không thay đổi dữ liệu dự án. Sau tool này lượt kết thúc.',{
    text:{type:'string'},question:n('string'),choices:{type:'array',items:obj({label:{type:'string'},value:{type:'string'}})},
    sections:{type:'array',items:obj({type:{type:'string',enum:['table','products','images','inspiration','plans']},title:{type:'string'},ids:{type:'array',items:{type:'string'}},columns:{type:'array',items:{type:'string'}},rows:{type:'array',items:{type:'array',items:{type:'string'}}}})}
  }),
  tool('workspace_action','Thực hiện việc trong công cụ. Chỉ dùng ID thật trong context hoặc kết quả tìm kiếm. select_file dùng tệp đã lưu. render chạy ảnh 3D toàn nhà cần mặt bằng; yêu cầu ảnh riêng phòng dùng room_create, variant_create và luồng phương án. remember_personal chỉ khi khách yêu cầu lưu sở thích chung cho các dự án. number dùng cho số lượng, value dùng cho chữ. Các trường không dùng đặt null hoặc [].',{
    action:{type:'string',enum:['budget_quantity','select_file','search_plans','select_plan','room_create','room_select','room_update','variant_create','variant_select','variant_view','search_products','show_products','catalog_to_boq','variant_product','variant_to_boq','variant_render','image_edit','render','boq_extract','boq_update','boq_select','experts_prepare','experts_preview','contact_update','remember_personal']},
    target_id:n('string'),secondary_id:n('string'),field:n('string'),value:n('string'),number:n('number'),ids:{type:'array',items:{type:'string'}}
  }),
  tool('remember_context', 'Ghi mục tiêu hiện tại và sở thích khách nói rõ. Không tự suy luận. null nghĩa là giữ nguyên mục tiêu; preference chỉ ghi một ý mới hoặc sửa theo cùng scope/aspect.', {
    goal:n('string'), scope:n('string'), aspect:n('string'), preference:n('string')
  }),
  tool('style_interact', 'Điều phối màn phong cách cũ: mở đúng bước, ghi lựa chọn đã rõ từ khách. field/value dùng mã trong phong_cach.lua_chon context. values là lựa chọn cuối cho multi, không toggle. Không chọn ảnh thay khách. step=null giữ bước hiện tại.', {
    step:{type:['string','null'],enum:['feeling','photos','fengshui','palette','insight','needs','portrait',null]},
    field:{type:['string','null'],enum:['feeling','photos','life','storage','dislike','palette',null]}, values:{type:'array',items:{type:'string'}}
  }),
  tool('open_flow', 'Mở một luồng trong không gian làm việc bên trái. Gọi khi khách muốn chuyển sang việc khác.', {
    flow: { type: 'string', enum: ['entry', ...FLOWS.map((f) => f.id), 'home', 'requests'] },
  }),
  tool('update_home_facts', 'Ghi thông tin khách vừa nói vào hồ sơ nhà dùng chung. Trường nào khách không nhắc thì để null. Chỉ ghi điều khách nói rõ, không suy đoán.', {
    area_apartment_m2: n('number'), members: n('integer'), bedrooms: n('integer'), bathrooms: n('integer'),
    home_type: { type: ['string', 'null'], enum: [...HOME_TYPES, null] }, location: { type: ['string', 'null'], enum: [...LOCATIONS, null] },
    handover: { type: ['string', 'null'], enum: [...HANDOVER, null] }, orientation: { type: ['string', 'null'], enum: ['Đông', 'Tây', 'Nam', 'Bắc', 'Đông Nam', 'Đông Bắc', 'Tây Nam', 'Tây Bắc', null] },
    timeline: { type: ['string', 'null'], enum: [...TIMELINES, null] }, budget_hint: n('string'),
    kids: n('boolean'), elderly: n('boolean'), pets: n('boolean'),
    needs_add: { type: 'array', items: { type: 'string', enum: NEED_TAGS } }, needs_remove: { type: 'array', items: { type: 'string', enum: NEED_TAGS } },
  }),
  tool('choose_applied_area', 'Khi hồ sơ báo xung đột diện tích và khách đã chọn giá trị nào áp dụng.', { which: { type: 'string', enum: ['user', 'doc'] } }),
  tool('budget_update', 'Chỉnh bảng dự trù ngân sách. Mảng rỗng/null nghĩa là không đổi. Phạm vi "construction" chưa được hỗ trợ.', {
    scopes_add: { type: 'array', items: { type: 'string', enum: ['furniture', 'finishing', 'renovation'] } },
    scopes_remove: { type: 'array', items: { type: 'string', enum: ['furniture', 'finishing', 'renovation'] } },
    level: { type: ['string', 'null'], enum: ['save', 'balance', 'premium', null] },
    contingency_pct: n('integer'), ac_count: n('integer'),
    toggles: { type: 'array', items: obj({ item_id: { type: 'string', enum: BUDGET_IDS }, on: { type: 'boolean' } }) },
  }),
  tool('space_action', 'Luồng bác sĩ không gian: chạy phân tích, chọn phương án 2D A/B/C.', {
    action: { type: 'string', enum: ['analyze', 'select_option'] }, option: { type: ['string', 'null'], enum: ['A', 'B', 'C', null] },
  }),
  tool('style_override', 'Sửa nhận định phong cách chính/phụ khi khách không đồng ý.', {
    primary: { type: 'string', enum: Object.keys(STYLES) }, secondary: { type: ['string', 'null'], enum: [...Object.keys(STYLES), null] },
  }),
  tool('tryon_open_room', 'Mở công cụ thử nội thất (popup). Khách nêu tên/loại sản phẩm (vd. "thử sofa Moho vào phòng khách") → truyền san_pham để mở đúng mẫu tìm được trong catalog JEGA; không nêu thì null. Khách tự chọn ảnh phòng, khoanh vùng và bấm Tạo ảnh; tool không tự tạo ảnh.', { san_pham: n('string') }),
  tool('boq_add_line', 'Thêm một dòng vào danh mục bóc tách. Không biết số lượng thì để null.', {
    room: { type: 'string' }, group: { type: 'string', enum: GROUPS }, desc: { type: 'string' }, qty: n('number'), unit: { type: 'string' },
  }),
  tool('boq_remove_line', 'Bỏ một dòng khỏi danh mục bóc tách theo mã dòng.', { line_id: { type: 'string' } }),
  tool('open_send_preview', 'Chuẩn bị thẻ gửi báo giá cho các hạng mục đã chọn. Hiện người nhận, dữ liệu chia sẻ và nút xác nhận trong chat.', {}),
  tool('save_result', 'Chốt phiên bản kết quả của luồng. Kết quả đã tự lưu sau mỗi thao tác của khách; chỉ gọi khi khách muốn chốt một phiên bản riêng.', { flow: { type: 'string', enum: ['space', 'style', 'budget', 'tryon', 'needs'] } }),
  tool('undo', 'Hoàn tác thay đổi gần nhất trong hồ sơ nhà (không rút lại yêu cầu đã gửi).', {}),
];

export const SYSTEM = `${AGENT_POLICY}
Các luồng đang có: ${FLOWS.map(f=>f.id+' = '+f.title).join('; ')}. home là hồ sơ nhà; requests là yêu cầu lưu cục bộ.
Mỗi tin nhắn kèm trạng thái mới nhất. Sau action, tool result chứa context hiện tại; dùng dữ liệu này để trả lời, không sử dụng số liệu cũ.

Mã hạng mục ngân sách: f-kitchen tủ bếp, f-wardrobe tủ áo, f-entry tủ giày + kệ TV, f-sofa sofa + bàn trà, f-dining bàn ăn, f-beds giường, f-desk bàn làm việc, n-floor sàn gỗ, n-paint sơn, n-ceiling trần thạch cao, n-light đèn, n-curtain rèm, n-ac điều hòa, n-wc thiết bị vệ sinh, r-partition di dời vách, r-tile-removal đục gạch, r-wall-removal-110 phá tường 110, r-waterproof chống thấm, r-electric ổ cắm/điện.`;

// Kiểm tra hình dạng hội thoại trước khi chuyển tiếp: chỉ user/assistant, giới hạn kích thước.
export function validMessages(m) {
  return Array.isArray(m) && m.length > 0 && m.length <= 120 && m.every((x) => x && (x.role === 'user' || x.role === 'assistant') && (typeof x.content === 'string' || Array.isArray(x.content))) && m[0].role === 'user';
}
