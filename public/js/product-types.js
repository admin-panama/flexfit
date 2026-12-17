// Bộ từ vựng chung giữa DÒNG BÓC TÁCH và SẢN PHẨM CATALOG: cùng một danh sách loại sản phẩm + cùng một bộ thuộc tính.
// - AI bóc tách (server/boq.mjs, server/boq-detect.mjs) gắn mỗi dòng một `ptype` + `attrs` theo danh sách này.
// - Script scripts/db/catalog-tags.mjs gắn mỗi sản phẩm catalog cùng `type` + `attrs` → server/catalog-match.mjs ghép theo loại + thuộc tính.
// Thêm loại mới: thêm một dòng ở đây rồi chạy lại catalog-tags (chỉ sản phẩm mới/đổi mới tốn lượt AI).
// [id, tên hiển thị, nhóm bóc tách (BOQ_GROUPS) mà loại này hay thuộc về]
export const PRODUCT_TYPES = [
  // Sàn, tường, trần
  ['tile', 'Gạch ốp lát (lát nền, ốp tường)', 'Sàn'],
  ['stone', 'Đá ốp lát tự nhiên / nhân tạo', 'Ốp lát'],
  ['floor_laminate', 'Sàn gỗ công nghiệp', 'Sàn'],
  ['floor_solid', 'Sàn gỗ tự nhiên / engineered', 'Sàn'],
  ['floor_spc', 'Sàn nhựa SPC / vinyl', 'Sàn'],
  ['wall_panel', 'Tấm ốp tường (lam, nano, PVC, than tre)', 'Ốp lát'],
  ['wallpaper', 'Giấy dán tường', 'Hoàn thiện'],
  ['paint', 'Sơn nội / ngoại thất', 'Sơn'],
  ['waterproof', 'Chống thấm & hóa chất xây dựng', 'Cải tạo'],
  ['tile_adhesive', 'Keo dán gạch, keo chà ron', 'Hoàn thiện'],
  ['ceiling', 'Trần thạch cao & tấm trần', 'Trần'],
  ['countertop', 'Mặt đá bếp / mặt bàn', 'Đồ gỗ đóng'],
  // Đồ gỗ đóng tại chỗ
  ['board', 'Ván gỗ công nghiệp, laminate, acrylic (vật liệu tủ)', 'Đồ gỗ đóng'],
  ['kitchen_cabinet', 'Tủ bếp', 'Đồ gỗ đóng'],
  ['wardrobe', 'Tủ áo', 'Đồ gỗ đóng'],
  ['tv_cabinet', 'Kệ / tủ TV', 'Đồ gỗ đóng'],
  ['shoe_cabinet', 'Tủ giày, nội thất sảnh', 'Đồ gỗ đóng'],
  ['shelf', 'Kệ, tủ sách, tủ trang trí', 'Đồ gỗ đóng'],
  ['cabinet_hardware', 'Phụ kiện tủ, bản lề, ray, tay nắm', 'Đồ gỗ đóng'],
  ['kitchen_accessory', 'Phụ kiện tủ bếp (giá bát, kệ gia vị, thùng rác âm)', 'Đồ gỗ đóng'],
  // Nội thất rời
  ['sofa', 'Sofa', 'Đồ rời'],
  ['armchair', 'Ghế thư giãn / armchair / đôn', 'Đồ rời'],
  ['coffee_table', 'Bàn trà, bàn góc, console', 'Đồ rời'],
  ['dining_table', 'Bàn ăn / bộ bàn ăn', 'Đồ rời'],
  ['dining_chair', 'Ghế ăn, ghế bar', 'Đồ rời'],
  ['bed', 'Giường', 'Đồ rời'],
  ['mattress', 'Nệm & phụ kiện giấc ngủ', 'Đồ rời'],
  ['nightstand', 'Tab đầu giường', 'Đồ rời'],
  ['dresser', 'Bàn trang điểm', 'Đồ rời'],
  ['desk', 'Bàn làm việc, bàn học', 'Đồ rời'],
  ['office_chair', 'Ghế làm việc', 'Đồ rời'],
  ['kids_furniture', 'Nội thất trẻ em (giường tầng, bàn học bé)', 'Đồ rời'],
  ['outdoor_furniture', 'Bàn ghế ban công / sân vườn', 'Đồ rời'],
  ['bedding', 'Chăn ga gối & vải', 'Decor'],
  ['curtain', 'Rèm cửa, rèm cuốn, rèm sáo', 'Rèm'],
  ['rug', 'Thảm', 'Decor'],
  ['plant', 'Cây xanh & chậu', 'Decor'],
  ['mirror', 'Gương', 'Decor'],
  ['decor', 'Tranh, đồ trang trí', 'Decor'],
  // Điện, chiếu sáng, an ninh
  ['downlight', 'Đèn âm trần / downlight / spotlight', 'Điện chiếu sáng'],
  ['track_light', 'Đèn ray nam châm / đèn rọi ray', 'Điện chiếu sáng'],
  ['pendant_light', 'Đèn thả, đèn chùm', 'Điện chiếu sáng'],
  ['ceiling_light', 'Đèn ốp trần', 'Điện chiếu sáng'],
  ['wall_light', 'Đèn tường, đèn gương', 'Điện chiếu sáng'],
  ['lamp', 'Đèn bàn, đèn cây', 'Điện chiếu sáng'],
  ['led_strip', 'LED dây, LED hắt', 'Điện chiếu sáng'],
  ['outdoor_light', 'Đèn sân vườn / ngoại thất', 'Điện chiếu sáng'],
  ['switch', 'Công tắc, ổ cắm', 'Điện chiếu sáng'],
  ['smart_home', 'Thiết bị nhà thông minh', 'Điện chiếu sáng'],
  ['camera', 'Camera & an ninh', 'Điện chiếu sáng'],
  ['door_lock', 'Khóa cửa, khóa thông minh', 'Cải tạo'],
  ['aircon', 'Điều hòa, máy lạnh (treo tường, âm trần, giấu trần, VRV)', 'Cải tạo'],
  ['fan', 'Quạt (quạt trần, quạt đứng, quạt treo tường, quạt thông gió)', 'Điện chiếu sáng'],
  // Thiết bị vệ sinh
  ['toilet', 'Bồn cầu', 'Thiết bị vệ sinh'],
  ['basin', 'Lavabo / chậu rửa mặt', 'Thiết bị vệ sinh'],
  ['basin_faucet', 'Vòi lavabo', 'Thiết bị vệ sinh'],
  ['shower', 'Sen tắm, sen cây', 'Thiết bị vệ sinh'],
  ['bathtub', 'Bồn tắm', 'Thiết bị vệ sinh'],
  ['bath_cabinet', 'Tủ lavabo, tủ gương phòng tắm', 'Thiết bị vệ sinh'],
  ['bath_accessory', 'Phụ kiện phòng tắm (vách kính, giá treo, thoát sàn)', 'Thiết bị vệ sinh'],
  ['water_heater', 'Bình / máy nước nóng', 'Thiết bị vệ sinh'],
  ['water_filter', 'Máy lọc nước', 'Thiết bị bếp'],
  // Thiết bị bếp & gia dụng
  ['hob', 'Bếp từ, bếp điện, bếp gas', 'Thiết bị bếp'],
  ['hood', 'Máy hút mùi', 'Thiết bị bếp'],
  ['oven', 'Lò nướng, lò vi sóng, lò hấp', 'Thiết bị bếp'],
  ['dishwasher', 'Máy rửa bát', 'Thiết bị bếp'],
  ['kitchen_sink', 'Chậu rửa bếp', 'Thiết bị bếp'],
  ['kitchen_faucet', 'Vòi rửa bếp', 'Thiết bị bếp'],
  ['fridge', 'Tủ lạnh, tủ đông, tủ rượu', 'Thiết bị bếp'],
  ['washer', 'Máy giặt, máy sấy', 'Thiết bị bếp'],
  ['kitchenware', 'Đồ dùng bàn ăn & bếp', 'Decor'],
  // Cửa, cầu thang
  ['door', 'Cửa gỗ, cửa composite, cửa thép', 'Cải tạo'],
  ['window', 'Cửa nhôm kính, cửa sổ', 'Cải tạo'],
  ['shutter', 'Cửa cuốn, cửa gara', 'Cải tạo'],
  ['stair', 'Cầu thang, lan can, tay vịn', 'Cải tạo'],
  ['other', 'Khác (không thuộc loại nào ở trên)', ''],
];
export const TYPE_IDS = PRODUCT_TYPES.map((t) => t[0]);
export const typeLabel = (id) => PRODUCT_TYPES.find((t) => t[0] === id)?.[1] || '';
export const typesOfGroup = (group) => PRODUCT_TYPES.filter((t) => t[2] === group).map((t) => t[0]);

// Bộ thuộc tính chung (khóa cố định, giá trị chữ ngắn tiếng Việt). `size` chuẩn hóa về cm khi ghép (sizeKeys).
export const ATTR_KEYS = ['size', 'material', 'material2', 'color', 'surface', 'pattern', 'shape', 'style', 'feature'];
export const ATTR_HINT = {
  size: 'kích thước/quy cách, vd "60x60", "1m8x2m", "R2400"',
  material: 'chất liệu CHÍNH, vd "porcelain", "MDF chống ẩm", "vải nỉ", "inox 304", "gỗ sồi"',
  material2: 'vật liệu PHỤ đi kèm (chân, khung, mặt, đệm, tay nắm), vd "chân sắt sơn đen", "mặt đá trắng", "đệm vải xanh", "mây đan"',
  color: 'màu, vd "xám nhạt", "trắng", "óc chó"',
  surface: 'bề mặt, vd "mờ", "bóng", "nhám chống trơn", "acrylic bóng"',
  pattern: 'vân/họa tiết, vd "vân đá marble", "vân gỗ sồi", "trơn"',
  shape: 'hình dáng/cấu hình, vd "tròn", "chữ nhật", "chữ L", "văng 3 chỗ", "5 cánh", "vòm"',
  style: 'phong cách thiết kế, vd "hiện đại", "Japandi", "Indochine", "tân cổ điển"',
  feature: 'công năng/đặc điểm, vd "lát nền", "chống ẩm", "âm tủ", "inverter"',
};

// Danh sách loại cho prompt AI: mỗi dòng "id: tên".
export const typesPrompt = (ids = TYPE_IDS) => PRODUCT_TYPES.filter((t) => ids.includes(t[0])).map(([id, l]) => `${id}: ${l}`).join('\n');

// Kích thước “60×60”, “600x600mm”, “60 x 60 cm”, “1m8 x 2m” → khóa “60x60” / “180x200” (cm).
export function sizeKeys(s) {
  const t = String(s || '').toLowerCase().replace(/(\d)m(\d)(?!\d)/g, (_, a, b) => `${a}${b}0cm`).replace(/,/g, '.');
  return [...new Set([...t.matchAll(/(\d{1,4}(?:\.\d)?)\s*(mm|cm|m)?\s*[x×*]\s*(\d{1,4}(?:\.\d)?)\s*(mm|cm|m)?/g)].map(([, a, ua, b, ub]) => {
    // Không ghi đơn vị: có số > 300 → cả cặp là mm (600x600, 300x600); số < 5 → mét; còn lại cm.
    const guess = Math.max(+a, +b) > 300 ? 'mm' : Math.max(+a, +b) < 5 ? 'm' : 'cm';
    const cm = (v, u) => { v = +v; u ||= guess; return Math.round(u === 'mm' ? v / 10 : u === 'm' ? v * 100 : v); };
    return `${cm(a, ua || ub)}x${cm(b, ub || ua)}`;
  }))];
}

// Hồ sơ sản phẩm của một dòng do AI trả (ptype + attrs + must + terms) → bản sạch; dùng cả ở server lẫn trình duyệt.
const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export function productProfile(i) {
  const attrs = {};
  for (const k of ATTR_KEYS) { const v = txt(i?.attrs?.[k], 60); if (v) attrs[k] = v; }
  return {
    ptype: TYPE_IDS.includes(i?.ptype) ? i.ptype : null, attrs,
    must: [...new Set(Array.isArray(i?.must) ? i.must : [])].filter((k) => attrs[k]).slice(0, 2),
    terms: (Array.isArray(i?.terms) ? i.terms : []).slice(0, 4).map((t) => txt(t, 40)).filter(Boolean),
  };
}
