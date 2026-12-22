// Dữ liệu tham chiếu. Mỗi nguồn ghi rõ trạng thái: SKU thật (có trang nguồn), mẫu minh họa (demo) hoặc giả định.
export const DATA_AS_OF = '10/2026';

// ---------- Các nhu cầu & mốc hành trình ----------
export const FLOWS = [
  { id: 'space', photo: 9052461, group: 'pre', icon: '▦', title: 'Tư vấn mặt bằng', value: 'Gửi mặt bằng, nhận gợi ý', name: 'Mặt bằng' },
  { id: 'style', photo: 4622214, group: 'pre', icon: '◐', title: 'Tôi hợp phong cách nào?', value: 'Chọn vài ảnh, biết gu của mình', name: 'Phong cách' },
  { id: 'render', photo: 19866404, group: 'pre', icon: '◇', title: 'Tạo ảnh 3D nhà tôi', value: 'Xem trước nhà mình', name: 'Ảnh 3D' },
  { id: 'budget', photo: 7509740, group: 'pre', icon: '₫', title: 'Ước tính chi phí', value: 'Cần khoảng bao nhiêu tiền', name: 'Ước tính chi phí' },
  { id: 'experts', photo: 7190868, group: 'pre', icon: '◎', title: 'Liên hệ ngay với Flexfit', value: 'Để nhận tư vấn phù hợp với bạn', name: 'Gửi nhu cầu cho Flexfit' },
  { id: 'estimate3d', photo: 7509740, group: 'post', icon: '₫', title: 'Tính giá sơ bộ từ 3D', value: 'Tải ảnh hoặc PDF 3D, nhận giá sơ bộ', name: 'Tính giá sơ bộ từ 3D' },
  { id: 'tryon', photo: 5486158, group: 'post', icon: '◧', title: 'Tìm sản phẩm và thử đồ', value: 'Xem đồ trong ảnh phòng bạn', name: 'Sản phẩm & thử đồ' },
  { id: 'boq', photo: 9616959, group: 'post', icon: '☰', title: 'Bóc tách và nhận báo giá', value: 'Gửi bản vẽ, nhận báo giá', name: 'Bóc tách & báo giá' },
];

// Cổng vào nhánh "Trọn gói, dọn vào ngay" (group: 'combo') — gộp gọn 1 ô mở thẳng #/combo; tách khỏi FLOWS để giữ nguyên 7 mốc hành trình chính.
export const COMBO_FLOWS = [
  { id: 'combo', img: '/assets/combo-thumbs/collections/moho-1052215152.webp', group: 'combo', title: 'Chọn combo nội thất trọn gói', value: 'Theo căn hoặc từng phòng · Có sẵn giá, thử AI & tính hoàn vốn', name: 'Combo trọn gói' },
];

// Thứ tự hành trình: mặt bằng → phong cách → ảnh 3D → khái toán → người làm → sản phẩm & thử đồ → bóc tách & báo giá.
// Giữ id cũ ('needs' cho phong cách, 'quote' cho báo giá) để dữ liệu đã lưu của khách không mất trạng thái.
export const MILESTONES = [
  { id: 'space', label: 'Tư vấn mặt bằng', flow: 'space', result: 'Đã lưu gợi ý bố trí' },
  { id: 'needs', label: 'Chọn phong cách', flow: 'style', result: 'Đã lưu phong cách' },
  { id: 'render', label: 'Tạo ảnh 3D', flow: 'render', result: 'Đã lưu ảnh 3D' },
  { id: 'budget', label: 'Ước tính chi phí', flow: 'budget', result: 'Đã lưu ước tính' },
  // Mốc danh bạ (directory-data.js; source là trang gốc): xong khi khách đã chọn cách tìm người làm.
  { id: 'experts', label: 'Gửi nhu cầu cho Flexfit', flow: 'experts', directory: true, source: 'https://happynest.vn/chuyen-gia', result: 'Đã gửi nhu cầu cho Flexfit' },
  { id: 'estimate3d', label: 'Tính giá sơ bộ từ 3D', flow: 'estimate3d', result: 'Đã lưu giá sơ bộ từ 3D' },
  { id: 'tryon', label: 'Tìm sản phẩm và thử đồ', flow: 'tryon', result: 'Đã xem sản phẩm' },
  { id: 'quote', label: 'Bóc tách và nhận báo giá', flow: 'boq', result: 'Yêu cầu báo giá đã gửi' },
];

export const NEED_TAGS = [
  'Muốn thêm lưu trữ', 'Cần góc làm việc', 'Nhà có trẻ nhỏ', 'Muốn thoáng hơn', 'Có người lớn tuổi',
  'Có thú cưng', 'Thích nấu ăn, đón khách', 'Cần riêng tư hơn', 'Dễ vệ sinh', 'Cần chỗ đặt bàn thờ',
];

// Khi khách chọn “Muốn thêm lưu trữ” ở Tư vấn mặt bằng: cất gì nhiều (dùng cho gợi ý tủ từng phòng).
export const STORAGE_ITEMS = [{ v: 'clothes', label: 'Quần áo, giày dép' }, { v: 'books', label: 'Sách, hồ sơ' }, { v: 'kitchen', label: 'Đồ bếp' }, { v: 'toys', label: 'Đồ chơi trẻ em' }, { v: 'sport', label: 'Xe, vali, đồ thể thao' }];

// Ảnh minh họa cho từng nhu cầu (Pexels), giúp khách nhận ra tình huống của mình nhanh hơn đọc chữ.
export const NEED_PHOTOS = {
  'Muốn thêm lưu trữ': 7061419, 'Cần góc làm việc': 18293811, 'Nhà có trẻ nhỏ': 13965153, 'Muốn thoáng hơn': 29012619,
  'Có người lớn tuổi': 7489081, 'Có thú cưng': 5942760, 'Thích nấu ăn, đón khách': 4686816, 'Cần riêng tư hơn': 14043671,
  'Dễ vệ sinh': 8566434, 'Cần chỗ đặt bàn thờ': 36873560,
};

// Để ở hay cho thuê quyết định cả bộ nhu cầu phía sau nên hỏi riêng, trước "Bạn cần gì?".
export const PURPOSES = ['Để ở', 'Cho thuê'];
export const RENT_TYPES = ['Dài hạn', 'Ngắn hạn (Airbnb)', 'Cho người nước ngoài thuê'];

export const FACT_LABELS = {
  purpose: 'Mục đích sử dụng', rentType: 'Hình thức cho thuê',
  name: 'Tên ngôi nhà', location: 'Khu vực', address: 'Dự án / địa chỉ', homeType: 'Loại nhà', areaApartment: 'Diện tích căn hộ (m²)',
  areaWork: 'Diện tích cần làm (m²)', floors: 'Số tầng', bedrooms: 'Số phòng ngủ', bathrooms: 'Số phòng tắm', members: 'Số người ở', adults: 'Người lớn', children: 'Trẻ em',
  kids: 'Trẻ nhỏ', elderly: 'Người lớn tuổi', pets: 'Thú cưng', handover: 'Hiện trạng bàn giao', budgetHint: 'Ngân sách dự kiến',
  timeline: 'Khi nào làm', orientation: 'Hướng nhà',
};
export const HOME_TYPES = ['Căn hộ', 'Nhà tầng', 'Nhà phố', 'Biệt thự', 'Shophouse', 'Studio'];
// Khái toán chỉ chia 2 nhánh (duyệt 17/12): Căn hộ (gồm studio) và Nhà tầng (nhà phố, shophouse, biệt thự cũng tính như nhà tầng).
export const BUDGET_HOME_TYPES = ['Căn hộ', 'Nhà tầng'];
export const TIERED_TYPES = ['Nhà tầng', 'Nhà phố', 'Shophouse', 'Biệt thự'];
export const isTiered = (t) => TIERED_TYPES.includes(t);
export const HANDOVER = ['Bàn giao thô', 'Hoàn thiện cơ bản', 'Đã có nội thất cơ bản'];
// Hiện trạng nhà tầng nói theo lời chủ nhà tự xây; engine quy về: thô / như hoàn thiện cơ bản / nhà cũ (thêm cải tạo).
export const HANDOVER_TIERED = ['Mới xây xong phần thô', 'Đang ở, làm mới nội thất', 'Nhà cũ, cần sửa nhiều'];
export const HANDOVER_TO_TIERED = { 'Bàn giao thô': 'Mới xây xong phần thô', 'Hoàn thiện cơ bản': 'Đang ở, làm mới nội thất', 'Đã có nội thất cơ bản': 'Đang ở, làm mới nội thất' };
export const HANDOVER_TO_FLAT = { 'Mới xây xong phần thô': 'Bàn giao thô', 'Đang ở, làm mới nội thất': 'Hoàn thiện cơ bản', 'Nhà cũ, cần sửa nhiều': 'Hoàn thiện cơ bản' };
// 34 tỉnh/thành theo sắp xếp đơn vị hành chính từ 1/7/2025: 6 thành phố trực thuộc TW đứng đầu, rồi 28 tỉnh theo ABC.
// Giữ đúng chữ "TP. Hồ Chí Minh", "Hà Nội"… vì danh bạ chuyên gia và luật ghép miền (lead-access.js) so khớp theo tên này.
export const LOCATIONS = ['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Huế',
  'An Giang', 'Bắc Ninh', 'Cà Mau', 'Cao Bằng', 'Đắk Lắk', 'Điện Biên', 'Đồng Nai', 'Đồng Tháp', 'Gia Lai', 'Hà Tĩnh', 'Hưng Yên', 'Khánh Hòa',
  'Lai Châu', 'Lâm Đồng', 'Lạng Sơn', 'Lào Cai', 'Nghệ An', 'Ninh Bình', 'Phú Thọ', 'Quảng Ngãi', 'Quảng Ninh', 'Quảng Trị', 'Sơn La', 'Tây Ninh',
  'Thái Nguyên', 'Thanh Hóa', 'Tuyên Quang', 'Vĩnh Long'];
export const TIMELINES = ['Trong 1 tháng', '1–3 tháng', '3–6 tháng', 'Chưa quyết định'];

// ---------- Phòng mẫu cho thử sản phẩm (ảnh Pexels, xem assets/rooms/credits.json) ----------
// Vùng tính theo % khung ảnh. Đây là vùng khoanh sẵn bởi JEGA cho demo, không phải nhận diện AI.
export const SAMPLE_ROOMS = [
  { id: 'r-bright', name: 'Phòng khách kính lớn', file: 'assets/rooms/pexels-10161222.jpg', ratio: 2000 / 1295, credit: 'Yura Forrat / Pexels',
    regions: {
      sofa: { label: 'Sofa', polys: [[[34.5, 49], [53, 48], [66, 49], [67, 56], [68.5, 57], [68, 63.5], [31, 63], [31, 55], [34.5, 54]], [[76, 51], [93, 49.5], [100, 50], [100, 82], [92, 78], [76, 70]]] },
      floor: { label: 'Sàn', polys: [[[0, 79], [31, 64], [68, 64], [76, 70], [100, 84], [100, 100], [0, 100]]] },
      wall: { label: 'Tường/cột', polys: [[[13, 7.5], [19.5, 7.5], [19.5, 60], [13, 66]], [[80.5, 7.5], [86.5, 7.5], [86.5, 49], [80.5, 49]]] },
    } },
  { id: 'r-blue', name: 'Phòng sinh hoạt sàn xương cá', file: 'assets/rooms/pexels-7587857.jpg', ratio: 2000 / 1335, credit: 'Max Vakhtbovych / Pexels',
    regions: {
      sofa: { label: 'Sofa', polys: [[[0, 74], [14, 58], [29, 58], [30, 65], [36, 73], [42, 75], [42, 100], [0, 100]]] },
      floor: { label: 'Sàn', polys: [[[34, 66], [49, 62], [66, 63], [100, 76], [100, 100], [42, 100], [42, 76], [36, 72]]] },
      wall: { label: 'Tường trái', polys: [[[0, 0], [15.5, 22], [15.5, 61], [0, 76]]] },
    } },
  { id: 'r-classic', name: 'Phòng khách liền bếp', file: 'assets/rooms/pexels-8135497.jpg', ratio: 2000 / 1335, credit: 'Max Vakhtbovych / Pexels',
    regions: {
      sofa: { label: 'Sofa', polys: [[[77.5, 54], [100, 55], [100, 100], [77.5, 100]]] },
      floor: { label: 'Sàn', polys: [[[24, 100], [38, 65], [62, 65], [77.5, 66], [77.5, 100]]] },
      wall: { label: 'Vách TV', polys: [[[48.2, 26.5], [70, 26.5], [70, 57], [48.2, 57]]] },
    } },
  { id: 'r-calm', name: 'Góc sofa ấm', file: 'assets/rooms/pexels-29383009.jpg', ratio: 2000 / 3000, credit: 'Pavel Morillo / Pexels',
    regions: {
      sofa: { label: 'Sofa', polys: [[[36, 63], [44, 57.5], [60, 56], [80, 56], [100, 58], [100, 99], [78, 95], [50, 85], [36, 74]]] },
      floor: { label: 'Sàn/thảm', polys: [[[0, 79], [36, 75], [50, 86], [78, 96], [100, 100], [0, 100]]] },
      wall: { label: 'Tường', polys: [[[0, 0], [57, 0], [57, 56], [47, 60], [16, 59], [0, 66]]] },
    } },
];

// ---------- Catalog ----------
// real:true = SKU có trang nguồn công khai; giá/tồn kho chưa cập nhật => cần NCC xác nhận.
export const CATALOG = [
  { sku: 'KES-S6-615', real: true, cat: 'floor', brand: 'KES', supplier: 'KES Group', name: 'Sàn gỗ Sunkissed — Series 6 Sồi 615', img: 'assets/products/kes-615.jpg', color: '#c7a575', tone: 'Gỗ sáng', size: 'Theo m²', unit: 'm²', price: null, source: 'https://kesgroup.vn/san-pham/san-go-cong-nghiep/sunkissed-3', variants: [{ id: '615', label: 'Sồi 615', color: '#c7a575' }] },
  { sku: 'AC-SAN-4001-PL', real: true, cat: 'floor', brand: 'An Cường', supplier: 'An Cường', name: 'Sàn gỗ Natural Oak SAN AC 4001 PL', img: 'assets/products/ancuong-4001.jpg', color: '#bd9a6d', tone: 'Gỗ trung tính', size: 'Theo m²', unit: 'm²', price: null, source: 'https://ancuong.com/san-go/303000002.html', variants: [{ id: '4001', label: 'Natural Oak', color: '#bd9a6d' }] },
  { sku: 'KENLI-FE10', real: true, cat: 'sofa', brand: 'Kenli', supplier: 'Nội thất Kenli', name: 'Sofa da FE10 (Milano & Design)', img: 'assets/products/kenli-fe10.jpg', color: '#b79676', tone: 'Nâu da bò', size: 'Cần NCC cung cấp', unit: 'bộ', price: null, source: 'https://noithatkenli.vn/nhung-dong-ghe-sofa-cao-cap-tu-thuong-hieu-tam-co-the-gioi/', variants: [{ id: 'fe10', label: 'Da nâu', color: '#a9805c' }] },
  { sku: 'JYSK-3650061', real: true, cat: 'sofa', brand: 'JYSK', supplier: 'JYSK Việt Nam', name: 'Sofa 3 chỗ EGENSE', img: 'assets/products/jysk-egense.jpg', color: '#d0c4af', tone: 'Vàng cát', size: 'R200 × S80 × C80 cm', unit: 'chiếc', price: null, source: 'https://jysk.vn/sofa-3-cho-egense-vai-polyester-vang-cat-r200xs80xc80cm', variants: [{ id: 'cat', label: 'Vải polyester vàng cát', color: '#d0c4af' }] },
  { sku: 'JYSK-3620214', real: true, cat: 'sofa', brand: 'JYSK', supplier: 'JYSK Việt Nam', name: 'Sofa góc phải ANDRUP', img: 'assets/products/jysk-andrup.jpg', color: '#dcd5ca', tone: 'Be', size: 'R221 × S87/152 × C76 cm', unit: 'chiếc', price: null, source: 'https://jysk.vn/sofa-goc-phai-andrup-vai-polyester-be-r221xs87-152xc76cm', variants: [{ id: 'be', label: 'Vải polyester be', color: '#dcd5ca' }] },
  { sku: 'PRIME-08857', real: true, cat: 'floor', brand: 'Prime', supplier: 'Prime · Big House', name: 'Gạch lát nền 80×80 Prime 08857', img: 'assets/products/prime-08857.jpg', color: '#d9c7b3', tone: 'Be vân đá', size: '80×80 cm', unit: 'm²', price: null, source: 'https://primeviet.com/gach-lat-nen-80x80-prime-08857', variants: [{ id: '08857', label: 'Be vân đá', color: '#d9c7b3' }] },
  { sku: 'DONGWHA-AM06', real: true, cat: 'floor', brand: 'Dongwha', supplier: 'Dongwha Việt Nam', name: 'Sàn gỗ Dongwha AM06 Nature Brown Walnut', img: 'assets/products/dongwha-am06.jpg', color: '#595044', tone: 'Gỗ óc chó nâu', size: 'Theo m²', unit: 'm²', price: null, source: 'https://dongwha.com.vn/san-pham/san-go-dongwha-am06/', variants: [{ id: 'am06', label: 'Nature Brown Walnut', color: '#595044' }] },
  { sku: 'DULUX-INSPIRE-2IN1', real: true, cat: 'wall', brand: 'Dulux', supplier: 'AkzoNobel Việt Nam', name: 'Sơn nội thất Dulux Inspire 2in1 bề mặt mờ (pha màu)', img: 'assets/products/dulux-inspire-2in1.png', color: '#e9e2d4', tone: 'Pha theo bảng màu', size: 'Theo m²', unit: 'm²', price: null, source: 'https://www.dulux.vn/vi/san-pham/s%C6%A1n-n%E1%BB%99i-th%E1%BA%A5t-dulux-inspire-2in1-b%E1%BB%81-m%E1%BA%B7t-m%E1%BB%9D',
    variants: [{ id: 'kem', label: 'Trắng kem', color: '#efe7d6' }, { id: 'sage', label: 'Xanh sage', color: '#a7b29a' }, { id: 'terra', label: 'Đất nung', color: '#c27b5a' }, { id: 'xanh', label: 'Xanh xám', color: '#7b8b97' }, { id: 'be', label: 'Be ấm', color: '#d6c2a4' }] },
];
export const CAT_LABEL = { sofa: 'Sofa', floor: 'Sàn', wall: 'Tường' };

// ---------- Mẫu thật gợi ý trong Danh sách bóc tách ----------
// Mỗi loại hạng mục 3 mẫu đang bán, có trang nguồn công khai (mã, ảnh, NCC lấy từ trang đó, 11/2026).
// Giá/tồn kho chưa cập nhật => NCC xác nhận khi báo giá. Sàn gỗ và sofa dùng thêm mẫu thật trong CATALOG.
export const BOQ_PRODUCTS = [
  { kind: 'floor', sku: 'AC-SAN-4003-PL', real: true, brand: 'An Cường', supplier: 'An Cường', name: 'Sàn gỗ SAN AC 4003 PL', img: 'assets/products/an-cuong-ac-san-4003-pl.jpg', unit: 'm²', price: null, source: 'https://ancuong.com/san-go/303000004.html' },
  { kind: 'tile', sku: '20120BANYAN001', real: true, brand: 'Đồng Tâm', supplier: 'Dongtam Group', name: 'Gạch vân gỗ Banyan 20×120', img: 'assets/products/dong-tam-20120banyan001.jpg', unit: 'm²', price: null, source: 'https://dongtam.com.vn/san-pham/gach-men-granite/bst-banyan/' },
  { kind: 'tile', sku: '6060CATANIA002-FP', real: true, brand: 'Đồng Tâm', supplier: 'Dongtam Group', name: 'Gạch porcelain kháng khuẩn Catania 60×60', img: 'assets/products/dong-tam-6060catania002-fp.jpg', unit: 'm²', price: null, source: 'https://dongtam.com.vn/san-pham/bo-suu-tap-gach-porcelain-khang-khuan-catania-2/' },
  { kind: 'tile', sku: '6060MOMENT006', real: true, brand: 'Đồng Tâm', supplier: 'Dongtam Group', name: 'Gạch porcelain Moment 60×60', img: 'assets/products/dong-tam-6060moment006.jpg', unit: 'm²', price: null, source: 'https://dongtam.com.vn/san-pham/bst-moment/' },
  { kind: 'paint', sku: 'E016M', real: true, brand: 'Dulux', supplier: 'AkzoNobel (Dulux)', name: 'EasyClean Chống Bám Bẩn Kháng Virus – Mờ', img: 'assets/products/dulux-e016m.jpg', unit: 'm²', price: null, source: 'https://www.dulux.vn/vi/san-pham/dulux-easyclean-chong-bam-ban-khang-virus-be-mat-mo' },
  { kind: 'paint', sku: 'Ambiance 5in1 Diamond Glow', real: true, brand: 'Dulux', supplier: 'AkzoNobel (Dulux)', name: 'Ambiance 5in1 Diamond Glow – Siêu bóng', img: 'assets/products/dulux-ambiance-5in1-diamond-glow.jpg', unit: 'm²', price: null, source: 'https://www.dulux.vn/vi/san-pham/dulux-ambiance-5in1-diamond-glow-sieu-bong' },
  { kind: 'paint', sku: 'Majestic Đẹp Nguyên Bản', real: true, brand: 'Jotun', supplier: 'Jotun Việt Nam', name: 'Majestic Đẹp Nguyên Bản (Pure Color)', img: 'assets/products/jotun-majestic-dep-nguyen-ban.jpg', unit: 'm²', price: null, source: 'https://www.jotun.com/vn-vi/decorative/products/interior/all-interior-products/majestic-pure-color' },
  { kind: 'ceiling', sku: 'Gyproc Tiêu chuẩn 9mm', real: true, brand: 'Vĩnh Tường-Gyproc', supplier: 'Vĩnh Tường', name: 'Tấm thạch cao tiêu chuẩn 9 mm', img: 'assets/products/vinh-tuong-gyproc-gyproc-tieu-chuan-9mm.jpg', unit: 'm²', price: null, source: 'https://vinhtuong.com/tam-thach-cao-gyproc-tieu-chuan' },
  { kind: 'ceiling', sku: 'Gyproc Siêu chịu ẩm 9mm', real: true, brand: 'Vĩnh Tường-Gyproc', supplier: 'Vĩnh Tường', name: 'Tấm thạch cao siêu chịu ẩm 9 mm', img: 'assets/products/vinh-tuong-gyproc-gyproc-sieu-chiu-am-9mm.jpg', unit: 'm²', price: null, source: 'https://vinhtuong.com/tam-thach-cao-gyproc-chiu-am' },
  { kind: 'ceiling', sku: 'Gyproc Siêu chịu ẩm – chống mốc', real: true, brand: 'Vĩnh Tường-Gyproc', supplier: 'Vĩnh Tường', name: 'Tấm thạch cao siêu chịu ẩm, siêu chống mốc', img: 'assets/products/vinh-tuong-gyproc-gyproc-sieu-chiu-am-chong-moc.jpg', unit: 'm²', price: null, source: 'https://vinhtuong.com/tam-thach-cao-gyproc-chong-moc' },
  { kind: 'kitchen', sku: 'MKNPCCDD05.M15', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Tủ bếp MOHO Kitchen Premium Narvik', img: 'assets/products/moho-mknpccdd05-m15.jpg', unit: 'bộ', price: null, source: 'https://moho.com.vn/products/he-tu-bep-moho-kitchen-premium-narvik' },
  { kind: 'kitchen', sku: 'MOHO Kitchen Standard', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Hệ tủ bếp MOHO Kitchen dòng Standard', img: 'assets/products/moho-moho-kitchen-standard.jpg', unit: 'bộ', price: null, source: 'https://moho.com.vn/products/he-tu-bep-moho-kitchen-dong-standard' },
  { kind: 'kitchen', sku: 'MOHO Kitchen Essential', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Hệ tủ bếp MOHO Kitchen dòng Essential', img: 'assets/products/moho-moho-kitchen-essential.jpg', unit: 'bộ', price: null, source: 'https://moho.com.vn/products/he-tu-bep-moho-kitchen-dong-economy' },
  { kind: 'board', sku: 'ACRYLIC BARC 501', real: true, brand: 'An Cường', supplier: 'An Cường', name: 'Tấm Acrylic BARC 501 (cánh tủ)', img: 'assets/products/an-cuong-acrylic-barc-501.jpg', unit: 'tấm', price: null, source: 'https://ancuong.com/acrylic/303004355.html' },
  { kind: 'board', sku: 'MFC MS LQ264 BS', real: true, brand: 'An Cường', supplier: 'An Cường', name: 'Ván MFC phủ melamine LQ264 (thùng tủ)', img: 'assets/products/an-cuong-mfc-ms-lq264-bs.jpg', unit: 'tấm', price: null, source: 'https://ancuong.com/melamine/303003612.html' },
  { kind: 'board', sku: 'LK 4405 A', real: true, brand: 'An Cường', supplier: 'An Cường', name: 'Tấm Laminate LK 4405 A', img: 'assets/products/an-cuong-lk-4405-a.jpg', unit: 'tấm', price: null, source: 'https://ancuong.com/laminate/303004255.html' },
  { kind: 'sofa', sku: 'MFSNCG403.N20', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Sofa phòng khách KLINE', img: 'assets/products/moho-mfsncg403-n20.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/ghe-sofa-phong-khach-kline' },
  { kind: 'dining', sku: 'MFDTCEO01.B16', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Bàn ăn gỗ 1m6 SERENA', img: 'assets/products/moho-mfdtceo01-b16.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/ban-an-go-1m6-serena-noi-that-moho' },
  { kind: 'dining', sku: 'MFDTCEO08.B16', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Bàn ăn gỗ PLANK veneer sồi', img: 'assets/products/moho-mfdtceo08-b16.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/ban-an-6-cho-go-tu-nhien-plank-veneer-go-soi' },
  { kind: 'dining', sku: 'MFDTCE301.B14', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Bàn ăn gỗ cao su HOBRO 301', img: 'assets/products/moho-mfdtce301-b14.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/ban-an-go-cao-su-tu-nhien-hobro-301-mau-nau-161' },
  { kind: 'bed', sku: 'MFBNCG601.N16', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Giường gỗ LIENA – màu tự nhiên', img: 'assets/products/moho-mfbncg601-n16.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/giuong-go-moho-linea-mau-tu-nhien' },
  { kind: 'bed', sku: 'MFBNCG401.N16', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Giường bọc nệm ASTRO', img: 'assets/products/moho-mfbncg401-n16.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/giuong-boc-nem-astro-1m6-1m8' },
  { kind: 'bed', sku: 'MFFBCF803.G16', real: true, brand: 'MOHO', supplier: 'Nội thất MOHO', name: 'Giường bọc vải BOND', img: 'assets/products/moho-mffbcf803-g16.jpg', unit: 'chiếc', price: null, source: 'https://moho.com.vn/products/giuong-boc-vai-cao-cap-moho-bond' },
  { kind: 'curtain', sku: 'DOL11', real: true, brand: 'Vải Hàn Quốc', supplier: 'Rèm Việt Nhật', name: 'Rèm vải cản sáng Hàn Quốc DOL11', img: 'assets/products/vai-han-quoc-dol11.jpg', unit: 'm²', price: null, source: 'https://remvietnhat.com/san-pham/rem-cua-phong-ngu-han-quoc-can-sang-ma-dol11/' },
  { kind: 'curtain', sku: 'COZY10', real: true, brand: 'Vải Hàn Quốc', supplier: 'Rèm NewDay', name: 'Rèm vải Hàn Quốc COZY10', img: 'assets/products/vai-han-quoc-cozy10.jpg', unit: 'm²', price: null, source: 'https://remcuanewday.vn/rem-vai-han-quoc-ma-cozy10/' },
  { kind: 'curtain', sku: 'Smart-01', real: true, brand: 'Vải Hàn Quốc', supplier: 'Rèm Thuận Khang', name: 'Rèm vải Hàn Quốc Smart-01', img: 'assets/products/vai-han-quoc-smart-01.jpg', unit: 'm²', price: null, source: 'https://remthuankhang.com/san-pham/rem-vai-han-quoc-gia-re-nhat-ma-smart-01/' },
  { kind: 'rug', sku: '5803103', real: true, brand: 'JYSK', supplier: 'JYSK Việt Nam', name: 'Thảm VILLEPLE be 160×230', img: 'assets/products/jysk-5803103.jpg', unit: 'chiếc', price: null, source: 'https://jysk.vn/tham-phong-khach-villeple-polypropylene-be-r160xd230cm' },
  { kind: 'rug', sku: '6517758', real: true, brand: 'JYSK', supplier: 'JYSK Việt Nam', name: 'Thảm FIRBLAD cotton xám nhạt 140×200', img: 'assets/products/jysk-6517758.jpg', unit: 'chiếc', price: null, source: 'https://jysk.vn/tham-phong-khach-firblad-cotton-xam-nhat-r140xd200cm' },
  { kind: 'rug', sku: '6520500', real: true, brand: 'JYSK', supplier: 'JYSK Việt Nam', name: 'Thảm EDELGRAN màu tự nhiên 160×230', img: 'assets/products/jysk-6520500.jpg', unit: 'chiếc', price: null, source: 'https://jysk.vn/tham-phong-khach-edelgran-polyester-mau-tu-nhien-r160xd230cm' },
  { kind: 'light', sku: 'AT04 90/8W', real: true, brand: 'Rạng Đông', supplier: 'Rạng Đông', name: 'Đèn LED âm trần Downlight 8W', img: 'assets/products/rang-dong-at04-90-8w.jpg', unit: 'bộ', price: null, source: 'https://rangdong.com.vn/den-led-am-tran-downlight-8w-pr2985.html' },
  { kind: 'light', sku: 'AT04 90/10W', real: true, brand: 'Rạng Đông', supplier: 'Rạng Đông', name: 'Đèn LED âm trần Downlight 10W, lỗ 90', img: 'assets/products/rang-dong-at04-90-10w.jpg', unit: 'bộ', price: null, source: 'https://rangdong.com.vn/den-led-am-tran-downlight-at04-90-10w-pr2986.html' },
  { kind: 'light', sku: 'AT04 110/10W', real: true, brand: 'Rạng Đông', supplier: 'Rạng Đông', name: 'Đèn LED âm trần Downlight 10W, lỗ 110', img: 'assets/products/rang-dong-at04-110-10w.jpg', unit: 'bộ', price: null, source: 'https://rangdong.com.vn/den-led-am-tran-downlight-at04-110-10w-pr2987.html' },
  { kind: 'toilet', sku: 'MS855DT2', real: true, brand: 'TOTO', supplier: 'TOTO Việt Nam', name: 'Bồn cầu một khối nắp đóng êm', img: 'assets/products/toto-ms855dt2.jpg', unit: 'bộ', price: null, source: 'https://vn.toto.com/ms855dt2/' },
  { kind: 'toilet', sku: 'MS625DT2', real: true, brand: 'TOTO', supplier: 'TOTO Việt Nam', name: 'Bàn cầu 1 khối nắp đóng êm TC393VS', img: 'assets/products/toto-ms625dt2.jpg', unit: 'bộ', price: null, source: 'https://vn.toto.com/ms625dt2/' },
  { kind: 'toilet', sku: 'AC-919VRN', real: true, brand: 'INAX', supplier: 'LIXIL (INAX)', name: 'Bồn cầu một khối AC-919VRN', img: 'assets/products/inax-ac-919vrn.jpg', unit: 'bộ', price: null, source: 'https://www.inax.com.vn/products/toilet/ac-919vrn/' },
  { kind: 'basin', sku: 'AL-294V', real: true, brand: 'INAX', supplier: 'LIXIL (INAX)', name: 'Chậu rửa đặt bàn dáng tròn', img: 'assets/products/inax-al-294v.jpg', unit: 'bộ', price: null, source: 'https://www.inax.com.vn/products/basin/al-294v/' },
  { kind: 'basin', sku: 'AL-2094V', real: true, brand: 'INAX', supplier: 'LIXIL (INAX)', name: 'Chậu rửa âm bàn', img: 'assets/products/inax-al-2094v.jpg', unit: 'bộ', price: null, source: 'https://www.inax.com.vn/vi/products/basin/chau-rua-am-ban-al-2094vec-fc/' },
  { kind: 'basin', sku: 'LT4704G17', real: true, brand: 'TOTO', supplier: 'TOTO Việt Nam', name: 'Lavabo đặt bàn LT4704', img: 'assets/products/toto-lt4704g17.jpg', unit: 'bộ', price: null, source: 'https://vn.toto.com/lt4704/' },
  { kind: 'shower', sku: 'BFV-1405S', real: true, brand: 'INAX', supplier: 'LIXIL (INAX)', name: 'Sen cây nóng lạnh BFV-1405S', img: 'assets/products/inax-bfv-1405s.jpg', unit: 'bộ', price: null, source: 'https://www.inax.com.vn/vi/products/shower/sen-cay-bfv-1405s/' },
  { kind: 'shower', sku: 'BFV-915S', real: true, brand: 'INAX', supplier: 'LIXIL (INAX)', name: 'Sen tắm cây BFV-915S', img: 'assets/products/inax-bfv-915s.jpg', unit: 'bộ', price: null, source: 'https://www.inax.com.vn/vi/products/shower/sen-tam-cay-bfv-915s/' },
  { kind: 'shower', sku: 'TBW08408A', real: true, brand: 'TOTO', supplier: 'TOTO Việt Nam', name: 'Sen cây TBW08408A', img: 'assets/products/toto-tbw08408a.jpg', unit: 'bộ', price: null, source: 'https://vn.toto.com/tbw08408a/' },
  { kind: 'hob', sku: 'PUJ631BB2E', real: true, brand: 'Bosch', supplier: 'KitchenHome (đại lý)', name: 'Bếp từ 3 vùng nấu Serie 4', img: 'assets/products/bosch-puj631bb2e.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/bep-tu-bosch-puj631bb2e' },
  { kind: 'hob', sku: 'HC-I73243B', real: true, brand: 'Hafele', supplier: 'KitchenHome (đại lý)', name: 'Bếp từ Hafele HC-I73243B', img: 'assets/products/hafele-hc-i73243b.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/bep-tu-hafele-hc-i73243b' },
  { kind: 'hob', sku: 'HII 64500 UFT', real: true, brand: 'Beko', supplier: 'KitchenHome (đại lý)', name: 'Bếp từ 4 vùng nấu', img: 'assets/products/beko-hii-64500-uft.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/bep-tu-beko-hii-64500-uft-4-vung-nau' },
  { kind: 'hood', sku: 'HC-H902WB', real: true, brand: 'Hafele', supplier: 'KitchenHome (đại lý)', name: 'Máy hút mùi Hafele HC-H902WB', img: 'assets/products/hafele-hc-h902wb.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/may-hut-mui-hafele-hc-h902wb' },
  { kind: 'hood', sku: 'DWK81AN60', real: true, brand: 'Bosch', supplier: 'KitchenHome (đại lý)', name: 'Máy hút mùi kính vát Serie 6', img: 'assets/products/bosch-dwk81an60.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/may-hut-mui-kinh-vat-bosch-dwk81an60-serie-6' },
  { kind: 'hood', sku: 'GX-H70T81SB', real: true, brand: 'GrandX', supplier: 'KitchenHome (đại lý)', name: 'Máy hút mùi GrandX H70T81SB', img: 'assets/products/grandx-gx-h70t81sb.jpg', unit: 'chiếc', price: null, source: 'https://kitchenhome.vn/san-pham/may-hut-mui-grandx-gx-h70t81sb' },
];
export const PRODUCTS = [...CATALOG, ...BOQ_PRODUCTS];
// Loại hạng mục = nhóm + tên. Xét theo thứ tự, dòng đầu khớp thắng: “Bếp từ + máy hút mùi” → bếp từ;
// “Bàn phụ cạnh sofa”, “Thảm dưới sofa” không phải sofa.
const KIND_RULES = [
  ['tile', ['Sàn'], /gạch|đá/i], ['floor', ['Sàn'], /./], ['tile', ['Ốp lát'], /./], ['paint', ['Sơn'], /./], ['ceiling', ['Trần'], /./],
  ['kitchen', ['Đồ gỗ đóng'], /tủ bếp/i], ['board', ['Đồ gỗ đóng'], /./],
  ['sofa', ['Đồ rời'], /^(ghế\s+)?sofa\b/i], ['dining', ['Đồ rời'], /^bàn ăn/i], ['bed', ['Đồ rời'], /^giường/i],
  ['rug', ['Đồ rời', 'Decor'], /^thảm/i], ['curtain', ['Rèm'], /./],
  ['light', ['Điện chiếu sáng'], /downlight|âm trần/i],
  ['toilet', ['Thiết bị vệ sinh'], /bồn cầu|bàn cầu|toilet/i], ['basin', ['Thiết bị vệ sinh'], /lavabo|chậu rửa/i], ['shower', ['Thiết bị vệ sinh'], /sen/i],
  ['hob', ['Thiết bị bếp'], /bếp từ|bếp điện/i], ['hood', ['Thiết bị bếp'], /hút mùi/i],
];
export const kindOf = (i) => KIND_RULES.find(([, g, re]) => g.includes(i.group) && re.test(String(i.desc || '').trim()))?.[0] || null;
// Mẫu dự phòng (viết sẵn) khi CSDL catalog chưa có hàng dùng được cho loại này hoặc API lỗi.
export const productsFor = (kind) => (kind ? PRODUCTS.filter((p) => p.real && (p.kind || p.cat) === kind).slice(0, 3) : []);
// Khóa mẫu: mẫu viết sẵn = sku; mẫu từ CSDL catalog = "db:<id>", thông tin chụp lại lúc chọn trong item.pickInfo.
export const pickKey = (p) => p.key || p.sku;
export const pickedProduct = (item, key) => PRODUCTS.find((p) => p.sku === key) || item?.pickInfo?.[key] || null;
export const pickLabel = (p) => `${p.brand} ${p.sku || p.name}`;

// Bóc tách chia 4 nhóm lớn; mỗi nhóm gồm các nhóm con (group) mà đối tác đăng ký cung cấp.
export const BOQ_CATS = [
  { id: 'finish', label: 'Sàn, tường, trần', hint: 'Sàn, gạch, sơn, trần', img: 'assets/inspo/pexels-6970049.jpg', groups: ['Sàn', 'Ốp lát', 'Sơn', 'Trần', 'Hoàn thiện'] },
  { id: 'builtin', label: 'Nội thất liền tường', hint: 'Tủ bếp, tủ áo, kệ đóng tại chỗ', img: 'assets/products/moho-moho-kitchen-standard.jpg', groups: ['Đồ gỗ đóng'] },
  { id: 'loose', label: 'Nội thất rời', hint: 'Sofa, giường, bàn ghế, rèm', img: 'assets/products/moho-mfsncg403-n20.jpg', groups: ['Đồ rời', 'Rèm', 'Decor'] },
  { id: 'other', label: 'Khác', hint: 'Đèn, thiết bị vệ sinh, bếp', img: 'assets/products/rang-dong-at04-90-10w.jpg', groups: ['Điện chiếu sáng', 'Thiết bị vệ sinh', 'Thiết bị bếp', 'Cải tạo'] },
];
// Hạng mục tick sẵn khi khách chưa chọn: chỉ Nội thất rời (để khách thấy ô được tick trông thế nào).
export const BOQ_DEFAULT_CATS = ['loose'];
export const boqCats = (b) => (b.cats?.length ? b.cats : BOQ_DEFAULT_CATS);
// Phòng khách chọn ở bước bóc tách (chọn phòng trước rồi tải ảnh của phòng đó). Phòng ngủ / phòng tắm thêm được “… 2, 3”.
export const ROOM_TYPES = [
  { name: 'Phòng khách', img: 'assets/rooms/pexels-10161222.jpg' },
  { name: 'Phòng bếp', img: 'assets/products/moho-mknpccdd05-m15.jpg' },
  { name: 'Phòng khách bếp', img: 'assets/rooms/pexels-8135497.jpg' },
  { name: 'Phòng ngủ', img: 'assets/products/moho-mfbncg601-n16.jpg', multi: true },
  { name: 'Phòng tắm', img: 'assets/inspo/pexels-13722861.jpg', multi: true },
  { name: 'Phòng làm việc', img: 'assets/inspo/pexels-18293811.jpg' },
  { name: 'Toàn nhà', img: 'assets/rooms/pexels-33685862.jpg' },
];
export const roomBase = (name) => ROOM_TYPES.find((t) => name === t.name || (t.multi && name.startsWith(t.name + ' ') && /^\d+$/.test(name.slice(t.name.length + 1))));
export const roomPhoto = (name) => roomBase(name)?.img || 'assets/rooms/pexels-10161222.jpg';
export const BOQ_GROUPS = BOQ_CATS.flatMap((c) => c.groups);
export const catOfGroup = (g) => (BOQ_CATS.find((c) => c.groups.includes(g)) || BOQ_CATS[3]).id;
export const PARTNER_TYPES = { architect: 'Kiến trúc sư / Studio', contractor: 'Nhà thầu thi công', supplier: 'Nhà cung cấp / Thương hiệu' };   // Thương hiệu gộp vào NCC (cùng gói tháng, cùng tab admin)

// ---------- Phong cách ----------
// Ảnh Pexels (giấy phép miễn phí, dùng thương mại được: https://www.pexels.com/license/), lưu sẵn trong assets/inspo
// (nguồn từng ảnh ở assets/inspo/credits.json). Tham số w giữ lại cho chỗ gọi cũ; mọi ảnh lưu một cỡ 800px.
export const px = (id) => `assets/inspo/pexels-${id}.jpg`;
export const STYLES = {
  Japandi: { desc: 'Gỗ sáng, đường nét mộc, ít đồ — yên và ấm như một buổi chiều chậm.', colors: ['#e9e1d3', '#c9b08c', '#7d6a55', '#3f3a34'], materials: ['Gỗ sồi sáng', 'Vải linen', 'Gốm mộc'], photos: ['p-8251251', 'p-5461586', 'p-8251544', 'p-34644538', 'p-6962851'], moodboard: 'assets/styles3d/mb-japandi.jpg' },
  Zen: { desc: 'Sỏi, gỗ, vải lanh, ánh sáng tự nhiên — tĩnh lặng, ít mà đủ.', colors: ['#efe9de', '#d8c4a6', '#a7b29a', '#6f7b5a'], materials: ['Gỗ mộc', 'Vải lanh', 'Sỏi, đá', 'Tre, cây xanh'], photos: ['j-zen-1', 'j-zen-2', 'j-zen-3', 'j-zen-4', 'j-zen-5', 'j-zen-6'], moodboard: 'assets/styles3d/mb-zen.jpg' },
  Scandinavian: { desc: 'Trắng, gỗ nhạt, vải dệt mềm — sáng sủa và dễ sống.', colors: ['#f4f1ea', '#d8cbb4', '#a7b29a', '#5d6b73'], materials: ['Gỗ sáng', 'Len, vải dệt', 'Sơn trắng ấm'], photos: ['j-scandi-1', 'j-scandi-2', 'j-scandi-3', 'j-scandi-4', 'j-scandi-5', 'j-scandi-6'], moodboard: 'assets/styles3d/mb-scandi.jpg' },
  'Tối giản': { desc: 'Ít mà chất: bề mặt trơn, tủ âm, mọi thứ đều có chỗ cất.', colors: ['#f6f5f1', '#dcd8cf', '#9a9893', '#2e2e2c'], materials: ['Bề mặt trơn', 'Tủ âm tường', 'Gỗ mịn'], photos: ['j-minimal-1', 'j-minimal-2', 'j-minimal-3', 'j-minimal-4', 'j-minimal-5', 'j-minimal-6'], moodboard: 'assets/styles3d/mb-minimal.jpg' },
  'Hiện đại': { desc: 'Đường nét gọn, hình khối rõ, kính, thép, gỗ — tiện nghi, hợp căn hộ.', colors: ['#ecebe7', '#a7a39b', '#3c4146', '#c27b5a'], materials: ['Vách gỗ', 'Kính, thép', 'Da/vải trơn'], photos: ['j-modern-1', 'j-modern-2', 'j-modern-3', 'j-modern-4', 'j-modern-5', 'j-modern-6'], moodboard: 'assets/styles3d/mb-modern.jpg' },
  'Đài Loan': { desc: 'Tối giản pha hiện đại: gỗ sáng, xám, kính sóng, góc bo mềm.', colors: ['#efede8', '#c9c2b6', '#8d8a85', '#4a4a48'], materials: ['Gỗ sáng', 'Kính sóng', 'Sơn xám, bê tông', 'Kim loại mảnh'], photos: ['j-taiwan-1', 'j-taiwan-2', 'j-taiwan-3', 'j-taiwan-4', 'j-taiwan-5', 'j-taiwan-6'], moodboard: 'assets/styles3d/mb-taiwan.jpg' },
  'Đương đại': { desc: 'Đường nét sạch, hình khối mềm, kính và kim loại bóng bên đá, gỗ — thời thượng.', colors: ['#f2efea', '#d6cfc4', '#3a3735', '#b5874a'], materials: ['Kính, kim loại bóng', 'Đá, gỗ', 'Tác phẩm nghệ thuật'], photos: ['j-contemp-1', 'j-contemp-2', 'j-contemp-3', 'j-contemp-4', 'j-contemp-5', 'j-contemp-6'], moodboard: 'assets/styles3d/mb-contemp.jpg' },
  'Sang trọng': { desc: 'Vật liệu cao cấp, chi tiết tinh xảo, đồ đặt riêng — xa hoa, đẳng cấp.', colors: ['#efe8dc', '#b89a6a', '#5a4636', '#1f1c1a'], materials: ['Đá cẩm thạch', 'Kim loại vàng, đồng', 'Gỗ quý, da, nhung'], photos: ['j-luxe-1', 'j-luxe-2', 'j-luxe-3', 'j-luxe-4', 'j-luxe-5', 'j-luxe-6'], moodboard: 'assets/styles3d/mb-luxe.jpg' },
  'Sang trọng hiện đại': { desc: 'Nền trung tính hiện đại, điểm sang bằng đá, đồng, gỗ tối — gọn mà sang.', colors: ['#ecebe7', '#a39d95', '#3a3634', '#b07a4f'], materials: ['Đá marble', 'Gỗ tối', 'Kim loại đồng', 'Da, vải trơn'], photos: ['j-mluxe-1', 'j-mluxe-2', 'j-mluxe-3', 'j-mluxe-4', 'j-mluxe-5', 'j-mluxe-6'], moodboard: 'assets/styles3d/mb-mluxe.jpg' },
  'Tân cổ điển': { desc: 'Phào chỉ, đèn chùm, tông kem trắng — sang mà vẫn ấm, hợp nhà phố, biệt thự.', colors: ['#f5f0e8', '#e2d3bc', '#b89a6a', '#4a3b2e'], materials: ['Phào chỉ', 'Gỗ sơn trắng', 'Đèn chùm pha lê'], photos: ['j-neo-1', 'j-neo-2', 'j-neo-3', 'j-neo-4', 'j-neo-5', 'j-neo-6'], moodboard: 'assets/styles3d/mb-neo.jpg' },
  'Tân cổ điển hiện đại': { desc: 'Đối xứng, đường cong mềm, đá vân, điểm vàng đồng — cầu kỳ mà không phô.', colors: ['#f2eee8', '#c9c0b4', '#4a3f38', '#b8945a'], materials: ['Đá marble', 'Kim loại vàng', 'Nhung, da', 'Gương, kính'], photos: ['j-mclassic-1', 'j-mclassic-2', 'j-mclassic-3', 'j-mclassic-4', 'j-mclassic-5', 'j-mclassic-6'], moodboard: 'assets/styles3d/mb-mclassic.jpg' },
  Indochine: { desc: 'Gạch bông, gỗ tối, mây tre — hoài cổ, đậm chất Việt (Đông Dương).', colors: ['#f1e9d8', '#d9a441', '#2f5d50', '#4a2f22'], materials: ['Gạch bông', 'Gỗ tối màu', 'Mây tre đan'], photos: ['j-indochine-1', 'j-indochine-2', 'j-indochine-3', 'p-37546804', 'p-29350088'], moodboard: 'assets/styles3d/mb-indochine.jpg' },
  'Công nghiệp': { desc: 'Gạch thô, bê tông, sắt đen, trần lộ dầm — mạnh mẽ, cá tính.', colors: ['#e8e4de', '#8c5a44', '#3d3d3d', '#1e1e1e'], materials: ['Gạch thô', 'Bê tông', 'Sắt sơn đen', 'Gỗ cũ'], photos: ['j-industrial-1', 'j-industrial-2', 'j-industrial-3', 'j-industrial-4', 'j-industrial-5', 'j-industrial-6'], moodboard: 'assets/styles3d/mb-industrial.jpg' },
  'Mộc mạc': { desc: 'Gỗ thô, đá tự nhiên, vải bố, lò sưởi — ấm áp, gần thiên nhiên.', colors: ['#efe7dc', '#a8876a', '#5b4636', '#2f2a26'], materials: ['Gỗ thô', 'Đá tự nhiên', 'Vải bố, canvas'], photos: ['j-rustic-1', 'j-rustic-2', 'j-rustic-3', 'j-rustic-4', 'j-rustic-5', 'j-rustic-6'], moodboard: 'assets/styles3d/mb-rustic.jpg' },
  'Art Deco': { desc: 'Hình học đối xứng, màu đậm, kim loại bóng, nhung — phô diễn, xa hoa.', colors: ['#f1ebe0', '#1f3a4d', '#0f5e4f', '#c9a14a'], materials: ['Nhung', 'Kim loại vàng, chrome', 'Đá, kính, gương'], photos: ['j-artdeco-1', 'j-artdeco-2', 'j-artdeco-3', 'j-artdeco-4', 'j-artdeco-5', 'j-artdeco-6'], moodboard: 'assets/styles3d/mb-artdeco.jpg' },
  Retro: { desc: 'Màu tươi tương phản, đồ thập niên 60–70, họa tiết khối — hoài cổ mà trẻ.', colors: ['#f2e307', '#d97c2b', '#d93d3d', '#35dff2'], materials: ['Gỗ teak', 'Men, nhựa màu', 'Giấy dán họa tiết'], photos: ['j-retro-1', 'j-retro-2', 'j-retro-3', 'j-retro-4', 'j-retro-5', 'j-retro-6'], moodboard: 'assets/styles3d/mb-retro.jpg' },
  Vintage: { desc: 'Đồ cũ có tuổi, màu pastel dịu, họa tiết hoa nhỏ — dấu ấn thời gian.', colors: ['#f2d0e0', '#7f8c64', '#d98555', '#bf6341'], materials: ['Gỗ sơn cũ', 'Vải hoa', 'Đồ cổ, đồng'], photos: ['j-vintage-1', 'j-vintage-2', 'j-vintage-3', 'j-vintage-4', 'j-vintage-5', 'j-vintage-6'], moodboard: 'assets/styles3d/mb-vintage.jpg' },
  'Nhiệt đới': { desc: 'Mây tre, gỗ tự nhiên, cây xanh — mát và gần thiên nhiên.', colors: ['#eef0e6', '#a7b29a', '#6f7b5a', '#b88a5a'], materials: ['Mây tre', 'Gỗ tự nhiên', 'Cây xanh'], photos: ['p-30349784', 'p-12158913', 'p-32225876', 'p-8680682'], moodboard: 'assets/styles3d/mb-tropical.jpg' },
};
// Chi tiết từng phong cách theo 4 trục của bộ nghiên cứu (đường nét · chất liệu · màu · decor) + ánh sáng, gợi ý 3 phòng kèm ảnh 3D.
// Tên + mô tả tiếng Anh gửi model tạo ảnh 3D: tên tiếng Việt (“Đài Loan”, “Mộc mạc”…) dễ bị model hiểu sai.
// Thêm phong cách mới vào STYLES thì thêm 1 dòng ở đây (test main-flow kiểm tra đủ).
export const STYLE_EN = {
  Japandi: 'Japandi — Japanese-Scandinavian fusion: light oak, low clean-lined furniture, linen, handmade ceramics, warm muted neutrals, very little decor',
  Zen: 'Japanese Zen — natural wood, linen, river stones, paper/slat screens, low furniture, sage and sand tones, calm and sparse',
  Scandinavian: 'Scandinavian — white walls, pale wood, soft woven textiles, simple functional furniture, bright airy daylight',
  'Tối giản': 'Minimalist — flat handle-less surfaces, built-in storage, monochrome warm whites and greys, almost no decor',
  'Hiện đại': 'Modern — clean straight lines, clear geometric volumes, wood veneer panels, glass and black steel, practical apartment living',
  'Đài Loan': 'Taiwanese modern minimalist — light wood, warm greys, fluted/reeded glass, rounded corners and arches, cove ceiling lighting, soft accent colours',
  'Đương đại': 'Contemporary — clean lines with soft curved forms, polished metal and glass beside stone and wood, neutral palette with one bold accent',
  'Sang trọng': 'Luxury — marble, polished brass, velvet and leather, bespoke joinery, chandelier, rich deep tones, refined detailing',
  'Sang trọng hiện đại': 'Modern luxury — neutral grey/black/beige base, large-slab marble, bronze or brass accents, dark wood, sleek low furniture, statement lighting',
  'Tân cổ điển': 'Neoclassical — wall and ceiling mouldings, wainscot panels, crystal chandelier, cream and white palette with gold details, classic tufted furniture',
  'Tân cổ điển hiện đại': 'Modern classic — symmetry, soft curves, simplified mouldings, veined marble, leather, gold metal accents, brown/beige/grey-blue palette',
  Indochine: 'Indochine (French-colonial Vietnamese) — patterned encaustic cement tiles, dark lacquered wood, rattan and bamboo, mustard and jade-green accents, ceiling fan',
  'Công nghiệp': 'Industrial — exposed brick, raw concrete, black steel, exposed ceiling beams and ducts, leather and reclaimed wood, Edison bulbs',
  'Mộc mạc': 'Rustic — rough-hewn timber, natural stone, jute and canvas, fireplace, warm earthy browns, handcrafted furniture',
  'Art Deco': 'Art Deco — bold symmetrical geometry, deep navy/emerald with polished gold, velvet, lacquer, fluted details, glamorous statement lighting',
  Retro: 'Retro 1960s–70s — mid-century teak furniture, saturated contrasting colours (mustard, orange, red, teal), bold graphic patterns',
  Vintage: 'Vintage — aged and painted antique furniture, soft pastel colours, small floral prints, lace and patina, collected nostalgic decor',
  'Nhiệt đới': 'Tropical — rattan and bamboo, natural wood, lush indoor plants, leaf prints, airy cool greens and sand tones',
};
export const STYLE_DETAIL = {
 "Japandi": {
  "lines": "Đường thẳng mộc, góc bo nhẹ, đồ thấp",
  "decor": "Gốm mộc, cành khô, ít mà chọn kỹ",
  "light": "Nắng tự nhiên, đèn vàng ấm gián tiếp",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa thấp vải linen, bàn trà gỗ sồi, thảm cói.",
    "photo": "p-8251544"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn gỗ nguyên tấm, đèn thả giấy/gốm.",
    "photo": null
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường bệt gỗ sáng, rèm vải thô, đèn ngủ ánh vàng.",
    "photo": "p-6962851"
   }
  ]
 },
 "Zen": {
  "lines": "Đường ngang tĩnh, nét dọc nghiêm, đường tròn hài hòa",
  "decor": "Sỏi, cành khô, gốm, tinh dầu — rất ít đồ",
  "light": "Ưu tiên ánh sáng tự nhiên, tránh đèn chói trực tiếp",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa sát sàn tông be, vách trơn, một chậu cây lớn.",
    "photo": "j-zen-2"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn gỗ mộc cạnh cửa sổ hoặc giếng trời.",
    "photo": "j-zen-1"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường thấp, tường vữa trơn, chỉ 2 đèn ngủ thả.",
    "photo": "j-zen-3"
   }
  ]
 },
 "Scandinavian": {
  "lines": "Hiện đại, phóng khoáng, nhẹ nhàng",
  "decor": "Cây xanh, mây tre, len, tranh đen trắng",
  "light": "Tận dụng tối đa cửa sổ, rèm mỏng, đèn thả chụp trắng",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa xám sáng, thảm len, kệ gỗ treo tường.",
    "photo": "j-scandi-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Tủ bếp trắng, gạch thẻ, kệ gỗ mở.",
    "photo": "j-scandi-2"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Ga trắng xám, tab gỗ, đèn kẹp tường.",
    "photo": "j-scandi-3"
   }
  ]
 },
 "Tối giản": {
  "lines": "Khối đơn giản, bỏ chi tiết thừa, vừa đủ",
  "decor": "Rất ít, 1 điểm nhấn",
  "light": "Tự nhiên tối đa, đèn hắt gián tiếp, không đèn chùm",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa trơn một màu, tủ âm kịch trần, tường trống.",
    "photo": "j-minimal-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Tủ bếp phẳng không tay nắm, mặt đá liền.",
    "photo": "j-minimal-5"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường thấp, tủ áo âm tường, đèn hắt trần.",
    "photo": "j-minimal-2"
   }
  ]
 },
 "Hiện đại": {
  "lines": "Hình khối rõ, đường thẳng, không phù điêu",
  "decor": "Tranh trừu tượng, đồ decor kim loại/kính",
  "light": "Đèn âm trần + đèn thả điểm nhấn, cửa kính lớn",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa module xám, vách gỗ hoặc đá vân, kệ tivi thấp.",
    "photo": "j-modern-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn mặt đá, ghế bọc da, đèn thả thẳng hàng.",
    "photo": "j-modern-5"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường bọc nỉ, tủ áo cánh kính khung nhôm.",
    "photo": null
   }
  ]
 },
 "Đài Loan": {
  "lines": "Đường thẳng dài hoặc bo cong mềm",
  "decor": "Ít, nhấn màu nhẹ ở decor",
  "light": "Ánh sáng tự nhiên, đèn hắt viền trần bo",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Trần bo cong, sofa xám, tủ gỗ sáng âm tường.",
    "photo": "j-taiwan-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn kính, vách gỗ, kính sóng ngăn bếp.",
    "photo": "j-taiwan-4"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Tủ áo gỗ sáng kịch trần, đèn hắt mềm.",
    "photo": null
   }
  ]
 },
 "Đương đại": {
  "lines": "Sạch, gọn, dáng sinh học (cong mềm)",
  "decor": "Tác phẩm nghệ thuật, điêu khắc, kim loại bóng",
  "light": "Đèn nghệ thuật làm điểm nhấn, ánh sáng đa lớp",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa cong, bàn trà khối đá/gỗ, một tác phẩm nghệ thuật lớn.",
    "photo": "j-contemp-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn đá, đèn cầu kim loại.",
    "photo": "j-contemp-2"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường bọc cao, tranh lớn, tông trầm.",
    "photo": "j-contemp-4"
   }
  ]
 },
 "Sang trọng": {
  "lines": "Cân đối, chi tiết tinh xảo",
  "decor": "Đồ đặt riêng, pha lê, hoa tươi",
  "light": "Đèn chùm lớn + hắt viền ấm, nhiều tầng sáng",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Ghế bành nhung, lò sưởi/vách đá, đèn chùm.",
    "photo": "j-luxe-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bếp đảo đá cẩm thạch, tủ gỗ cao cấp.",
    "photo": "j-luxe-4"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường bọc cao kịch trần, rèm 2 lớp dày, đèn bàn đồng.",
    "photo": "j-luxe-2"
   }
  ]
 },
 "Sang trọng hiện đại": {
  "lines": "Đường thẳng sạch, hầu như không chi tiết cong",
  "decor": "1 món nghệ thuật hoặc 1 ghế điểm nhấn là đủ",
  "light": "Đèn hắt viền, đèn thả kim loại, ánh vàng ấm",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa xám lớn, vách đá đen hoặc gỗ tối, kệ đèn hắt.",
    "photo": "j-mluxe-2"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn đá, tủ rượu kính sáng đèn.",
    "photo": "j-mluxe-6"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường da, tab đồng, gỗ tối.",
    "photo": null
   }
  ]
 },
 "Tân cổ điển": {
  "lines": "Lược bớt chi tiết cổ điển, hoa văn hiện đại hóa",
  "decor": "Tranh nghệ thuật, tượng, gương khung",
  "light": "Đèn chùm pha lê + đèn tường, nhiều ánh sáng",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Phào chỉ tường, sofa kem, gương lớn, đèn chùm.",
    "photo": "j-neo-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn ghế bọc nhung, đèn chùm giữa bàn.",
    "photo": "j-neo-3"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường bọc nỉ chần, gương vòm.",
    "photo": "j-neo-2"
   }
  ]
 },
 "Tân cổ điển hiện đại": {
  "lines": "Đối xứng, đường cong mềm mại",
  "decor": "Gương, kính, kim loại bo góc; 1 món màu nhấn",
  "light": "Đèn chùm hiện đại + hắt viền phào",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Phào chỉ tiết chế, sofa nhung xanh rêu, bàn trà đá.",
    "photo": "j-mclassic-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn dài, đèn pha lê hiện đại.",
    "photo": "j-mclassic-4"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường da vàng kem, tab đồng.",
    "photo": "j-mclassic-3"
   }
  ]
 },
 "Indochine": {
  "lines": "Họa tiết kỷ hà, Đông Sơn, linh vật",
  "decor": "Tranh sơn mài, phù điêu, gốm",
  "light": "Đèn lồng, ánh vàng, quạt trần",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Ghế gỗ tối mặt mây, gạch bông, quạt trần.",
    "photo": null
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn gỗ tối, đèn lồng, tủ chén cửa lưới.",
    "photo": "j-indochine-2"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường cột gỗ tối, màn voan, sàn gạch bông.",
    "photo": "j-indochine-1"
   }
  ]
 },
 "Công nghiệp": {
  "lines": "Phô kết cấu, khối gọn, nét mạnh",
  "decor": "Đồ kim loại, xe, biển cũ",
  "light": "Đèn thả chao kim loại, bóng sợi đốt, cửa sổ thép lớn",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Tường gạch trần, sofa da hoặc nỉ xám, bàn gỗ thô.",
    "photo": "j-industrial-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bếp đảo bê tông/gỗ, kệ sắt mở, đèn chao đen.",
    "photo": null
   },
   {
    "room": "Phòng ngủ",
    "tip": "Trần lộ dầm, đầu giường gỗ cũ, đèn ống thả.",
    "photo": null
   }
  ]
 },
 "Mộc mạc": {
  "lines": "Pha trộn, thô ráp, thủ công",
  "decor": "Gỗ, đá, đồ thủ công, sừng, lông thú",
  "light": "Lò sưởi, đèn gỗ, ánh vàng ấm",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Lò sưởi đá, sofa vải bố, bàn gỗ nguyên khối.",
    "photo": "j-rustic-3"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bếp gỗ thô, dầm trần gỗ, ghế gỗ.",
    "photo": "j-rustic-1"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Vách đá/gỗ, chăn len dày, đèn ngủ gỗ.",
    "photo": "j-rustic-5"
   }
  ]
 },
 "Art Deco": {
  "lines": "Hình học, đối xứng, họa tiết cách điệu",
  "decor": "Đồ decor màu, cá tính, gương khung vàng",
  "light": "Đèn chùm hình học, đèn tường kim loại",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa nhung xanh, bàn trà gương vàng, thảm hình học.",
    "photo": "j-artdeco-2"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Sàn đen trắng, bàn ăn gỗ bóng.",
    "photo": null
   },
   {
    "room": "Phòng ngủ",
    "tip": "Đầu giường bọc nhung chần, tab gương.",
    "photo": null
   }
  ]
 },
 "Retro": {
  "lines": "Khối mid-century, chân côn, bo tròn",
  "decor": "Đồ màu tươi, đồng hồ, poster, đèn neon",
  "light": "Đèn thả chụp màu, đèn sàn chân cong",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa cam/đỏ, tủ gỗ teak chân côn, tranh màu.",
    "photo": "j-retro-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Tủ lạnh, tủ bếp màu tươi, gạch ô màu.",
    "photo": "j-retro-2"
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giấy dán họa tiết, đèn ngủ chụp màu.",
    "photo": null
   }
  ]
 },
 "Vintage": {
  "lines": "Mềm mại, đường cong cổ, họa tiết hoa",
  "decor": "Đồ cũ có tuổi, khung ảnh, bình phong",
  "light": "Đèn bàn chụp vải, ánh vàng dịu",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Sofa trắng, gương tròn, màu pastel.",
    "photo": "j-vintage-1"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Tủ chén sơn cũ, ghế gỗ sơn.",
    "photo": null
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường gỗ, giá treo cổ, vải hoa nhỏ.",
    "photo": "j-vintage-4"
   }
  ]
 },
 "Nhiệt đới": {
  "lines": "Mềm, tự nhiên, nhiều đường cong lá",
  "decor": "Cây lá lớn, mây tre, họa tiết lá",
  "light": "Nắng tự nhiên, rèm mây/tre lọc sáng",
  "rooms": [
   {
    "room": "Phòng khách",
    "tip": "Ghế mây, sofa vải lanh, chậu monstera lớn.",
    "photo": "p-12158913"
   },
   {
    "room": "Bếp & ăn",
    "tip": "Bàn ăn gỗ, ghế mây, đèn mây tre.",
    "photo": null
   },
   {
    "room": "Phòng ngủ",
    "tip": "Giường gỗ, rèm lanh, đèn mây.",
    "photo": null
   }
  ]
 }
};
// Ảnh cảm hứng (không phải công trình JEGA). Ảnh Pexels cũ giữ lại (pick=false) để câu trả lời đã lưu vẫn tính điểm. pick: hiện ở câu “chọn ảnh”, xếp xen kẽ phong cách; các ảnh còn lại để giới thiệu phong cách.
const IN = (id, caption, styles, pick = false) => ({ id: 'p-' + id, file: px(id, 600), caption, styles, pick });
// Ảnh 3D/moodboard từ bộ nghiên cứu phong cách nội bộ (“2. Phong cách nội thất 3D”), làm nét bằng AI (Real-ESRGAN), 1600px + bản 640px (-sm) trong assets/styles3d.
const J3 = (name, caption, styles, pick = false) => ({ id: 'j-' + name, file: `assets/styles3d/${name}.jpg`, caption, styles, pick });
// Chín ảnh công trình thật Flexfit do khách hàng cung cấp; riêng cho câu chọn ảnh.
export const FLEXFIT_PROJECTS = [
  { id: 'ff-project-modern', file: 'assets/flexfit-style-projects/modern.webp', caption: 'Hiện đại', styles: { 'Hiện đại': 2, 'Đương đại': 1 } },
  { id: 'ff-project-modern-luxury', file: 'assets/flexfit-style-projects/modern-luxury.webp', caption: 'Sang trọng hiện đại', styles: { 'Sang trọng hiện đại': 2, 'Sang trọng': 1 } },
  { id: 'ff-project-modern-classic', file: 'assets/flexfit-style-projects/modern-classic.webp', caption: 'Tân cổ điển hiện đại', styles: { 'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1 } },
  { id: 'ff-project-minimalism', file: 'assets/flexfit-style-projects/minimalism.webp', caption: 'Tối giản', styles: { 'Tối giản': 2, 'Zen': 1 } },
  { id: 'ff-project-mid-century', file: 'assets/flexfit-style-projects/mid-century-modern.webp', caption: 'Mid-Century Modern', styles: { Retro: 2, Vintage: 1 } },
  { id: 'ff-project-scandinavian', file: 'assets/flexfit-style-projects/scandinavian.webp', caption: 'Scandinavian', styles: { Scandinavian: 2, 'Tối giản': 1 } },
  { id: 'ff-project-wabi-sabi', file: 'assets/flexfit-style-projects/wabi-sabi.webp', caption: 'Wabi-sabi', styles: { Zen: 2, Japandi: 1, 'Mộc mạc': 1 } },
  { id: 'ff-project-japandi', file: 'assets/flexfit-style-projects/japandi.webp', caption: 'Japandi', styles: { Japandi: 2, Zen: 1 } },
  { id: 'ff-project-farmhouse', file: 'assets/flexfit-style-projects/farmhouse.webp', caption: 'Farmhouse', styles: { 'Mộc mạc': 2, Scandinavian: 1 } },
];
const projectProfiles = {
  'Mid-Century Modern': {
    desc: 'Đồ gỗ chân vát, sofa thấp, đường nét hình học và điểm nhấn cam đất.',
    colors: ['#ede0ca', '#814c30', '#b64e28', '#565d38'],
    materials: ['Gỗ óc chó', 'Da nâu', 'Đồng thau'],
  },
  'Wabi-sabi': {
    desc: 'Hình khối hữu cơ bất đối xứng, bề mặt mộc tự nhiên, ánh sáng dịu.',
    colors: ['#eee8da', '#cdbcaa', '#96816e', '#65594d'],
    materials: ['Vữa khoáng', 'Gỗ thô', 'Vải lanh', 'Gốm mộc'],
  },
  Farmhouse: {
    desc: 'Không gian đồng quê ấm áp, dầm gỗ lộ, tủ cánh khung và màu kem.',
    colors: ['#f6f0e5', '#c4a685', '#82634a', '#788273'],
    materials: ['Gỗ sồi', 'Vải cotton', 'Sắt sơn đen'],
  },
};


export const flexfitName = name => ({ 'Mộc mạc': 'Farmhouse', Zen: 'Wabi-sabi', Retro: 'Mid-Century Modern' })[name] || name;
const roomGuides = {
  Farmhouse: ['Dầm gỗ lộ và tường màu kem', 'Gốm men và giỏ mây', 'Ánh sáng vàng ấm', 'Kết hợp sofa vải kem với bàn trà gỗ sồi.', 'Chọn tủ cánh khung, mặt bàn gỗ và đèn thả sắt đen.', 'Dùng đầu giường gỗ và chăn cotton màu ngà.'],
  'Wabi-sabi': ['Khối mềm, bất đối xứng', 'Gốm thô và cành khô', 'Ánh sáng tán xạ', 'Đặt bàn trà gỗ nguyên tấm bên sofa thấp.', 'Dùng tủ gỗ mờ và mặt đá nhám màu cát.', 'Phối tường vữa khoáng với rèm lanh nhẹ.'],
  'Mid-Century Modern': ['Chân vát và hình khối hình học', 'Tranh trừu tượng và đồng thau', 'Đèn cầu ánh sáng ấm', 'Chọn sofa thấp, bàn chân vát và tranh cam đất.', 'Phối tủ gỗ óc chó với ghế tựa cong và đèn cầu.', 'Đặt hai tủ đầu giường chân thon cạnh giường gỗ.'],
};
for (const { id, caption } of FLEXFIT_PROJECTS) {
  if (!projectProfiles[caption]) continue;
  STYLES[caption] = { ...projectProfiles[caption], photos: [id] };
  const [lines, decor, light, ...tips] = roomGuides[caption];
  STYLE_DETAIL[caption] = { lines, decor, light, rooms: ['Phòng khách', 'Bếp & ăn', 'Phòng ngủ'].map((room, i) => ({ room, tip: tips[i] })) };
}
export const INSPIRATION = [
  ...FLEXFIT_PROJECTS.map((p) => ({ ...p, pick: false })),
  J3('zen-1', 'Bàn ăn gỗ, đèn thả gốm', {'Zen': 2, 'Japandi': 1}, true),
  J3('mclassic-1', 'Phào chỉ, sofa xanh rêu', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}, true),
  J3('industrial-1', 'Tường gạch, sofa xám', {'Công nghiệp': 2, 'Mộc mạc': 1}, true),
  J3('scandi-1', 'Phòng trắng, sàn gỗ nhạt', {'Scandinavian': 2, 'Tối giản': 1}, true),
  J3('luxe-1', 'Ghế nhung, lò sưởi kính', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}, true),
  J3('indochine-1', 'Giường cột, gạch bông', {'Indochine': 3, 'Vintage': 1}, true),
  J3('taiwan-1', 'Gỗ sáng, tủ âm, thoáng', {'Đài Loan': 2, 'Tối giản': 1}, true),
  J3('retro-1', 'Sofa cam, tường vàng', {'Retro': 2, 'Vintage': 1}, true),
  J3('minimal-1', 'Tường trơn, rất ít đồ', {'Tối giản': 2, 'Zen': 1}, true),
  J3('neo-1', 'Gương lớn, sofa kem', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}, true),
  J3('rustic-1', 'Bếp gỗ, dầm trần, thảm đỏ', {'Mộc mạc': 2, 'Công nghiệp': 1}, true),
  J3('contemp-1', 'Sofa xanh lục, thảm kẻ', {'Đương đại': 2, 'Sang trọng hiện đại': 1}, true),
  J3('mluxe-1', 'Phòng khách sáng, đèn chùm đồng', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}, true),
  J3('artdeco-1', 'Tranh quạt, sofa vàng', {'Art Deco': 2, 'Sang trọng': 1}, true),
  J3('modern-1', 'Vách đá vân, sofa xám', {'Hiện đại': 2, 'Đương đại': 1}, true),
  J3('vintage-1', 'Sofa trắng, xanh pastel', {'Vintage': 2, 'Retro': 1}, true),
  J3('zen-2', 'Sofa thấp, nắng dịu', {'Zen': 2, 'Japandi': 1}, true),
  J3('mclassic-2', 'Sofa nhung xanh, kệ vòm', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}, true),
  J3('industrial-2', 'Vách sắt gỉ, kệ tivi đen', {'Công nghiệp': 2, 'Mộc mạc': 1}, true),
  J3('scandi-2', 'Bếp trắng, kệ gỗ', {'Scandinavian': 2, 'Tối giản': 1}, true),
  J3('luxe-2', 'Phòng ngủ be, bọc cao', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}, true),
  J3('indochine-2', 'Đèn lồng đỏ, ghế nhung', {'Indochine': 2, 'Vintage': 1}, true),
  J3('taiwan-2', 'Trần bo cong, sofa xám', {'Đài Loan': 2, 'Tối giản': 1}, true),
  J3('retro-2', 'Bếp xanh ngọc, tủ lạnh cổ', {'Retro': 2, 'Vintage': 1}, true),
  J3('minimal-2', 'Phòng ngủ xám, gọn', {'Tối giản': 2, 'Zen': 1}, true),
  J3('neo-2', 'Phòng ngủ, gương vòm', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}, true),
  J3('rustic-2', 'Bếp gỗ thô, trần gỗ', {'Mộc mạc': 2, 'Công nghiệp': 1}, true),
  J3('contemp-2', 'Bàn ăn đá, đèn cầu vàng', {'Đương đại': 2, 'Sang trọng hiện đại': 1}, true),
  J3('mluxe-2', 'Sofa xám lớn, thảm lông', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}, true),
  J3('artdeco-2', 'Sofa nhung, đèn sao', {'Art Deco': 2, 'Sang trọng': 1}, true),
  J3('modern-2', 'Thảm tròn, tranh lớn, kệ gỗ', {'Hiện đại': 2, 'Đương đại': 1}, true),
  J3('vintage-2', 'Ghế nhung, bình phong', {'Vintage': 2, 'Retro': 1}, true),
  J3('zen-3', 'Đầu giường mây, vách gỗ nan', {'Zen': 2, 'Japandi': 1}),
  J3('zen-4', 'Ghế khối mềm, lò sưởi đá', {'Zen': 2, 'Japandi': 1}),
  J3('zen-5', 'Bàn ăn gỗ cạnh giếng trời', {'Zen': 2, 'Japandi': 1}),
  J3('zen-6', 'Phòng ngủ tường vữa, ít đồ', {'Zen': 2, 'Japandi': 1}),
  J3('mclassic-3', 'Đầu giường bọc da vàng kem', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}),
  J3('mclassic-4', 'Bàn ăn dài, đèn pha lê', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}),
  J3('mclassic-5', 'Ghế cam, ghế xanh trên nền trắng', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}),
  J3('mclassic-6', 'Sofa xám, đèn cầu đồng', {'Tân cổ điển hiện đại': 2, 'Sang trọng hiện đại': 1}),
  J3('industrial-3', 'Cửa sổ thép lớn, sàn gỗ cũ', {'Công nghiệp': 2, 'Mộc mạc': 1}),
  J3('industrial-4', 'Gạch trần, đèn thả, sofa da', {'Công nghiệp': 2, 'Mộc mạc': 1}),
  J3('industrial-5', 'Loft trần trắng, dầm thép', {'Công nghiệp': 2, 'Mộc mạc': 1}),
  J3('industrial-6', 'Tường gạch, cửa kính khung đen', {'Công nghiệp': 2, 'Mộc mạc': 1}),
  J3('scandi-3', 'Phòng ngủ trắng xám, đèn kẹp', {'Scandinavian': 2, 'Tối giản': 1}),
  J3('scandi-4', 'Sofa trắng, thảm lông, cây xanh', {'Scandinavian': 2, 'Tối giản': 1}),
  J3('scandi-5', 'Bàn ăn trắng, kệ gỗ, mây tre', {'Scandinavian': 2, 'Tối giản': 1}),
  J3('scandi-6', 'Sofa trắng, nắng tràn cửa sổ', {'Scandinavian': 2, 'Tối giản': 1}),
  J3('luxe-3', 'Thông tầng, cầu thang kính', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}),
  J3('luxe-4', 'Bếp đảo đá vân trắng', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}),
  J3('luxe-5', 'Trần cao, đèn chùm pha lê', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}),
  J3('luxe-6', 'Lò sưởi đá, sofa nâu, đèn treo', {'Sang trọng': 2, 'Sang trọng hiện đại': 1}),
  J3('indochine-3', 'Cửa gỗ cong, gạch bông', {'Indochine': 2, 'Vintage': 1}),
  J3('taiwan-3', 'Bê tông, sofa trắng, bàn dài', {'Đài Loan': 2, 'Tối giản': 1}),
  J3('taiwan-4', 'Bàn ăn kính, vách gỗ', {'Đài Loan': 2, 'Tối giản': 1}),
  J3('taiwan-5', 'Kệ khung hồng, sofa đỏ', {'Đài Loan': 2, 'Tối giản': 1}),
  J3('taiwan-6', 'Góc làm việc trắng, rèm voan', {'Đài Loan': 2, 'Tối giản': 1}),
  J3('retro-3', 'Đèn neon, bàn ăn gỗ, thảm kẻ', {'Retro': 2, 'Vintage': 1}),
  J3('retro-4', 'Bếp trắng, tủ lạnh cam', {'Retro': 2, 'Vintage': 1}),
  J3('retro-5', 'Ghế xanh, tranh vòm nhiều màu', {'Retro': 2, 'Vintage': 1}),
  J3('retro-6', 'Sofa đỏ, kệ treo nhiều màu', {'Retro': 2, 'Vintage': 1}),
  J3('minimal-3', 'Không gian mở, cột tròn, rèm trắng', {'Tối giản': 2, 'Zen': 1}),
  J3('minimal-4', 'Vách đá trắng, ghế cong', {'Tối giản': 2, 'Zen': 1}),
  J3('minimal-5', 'Bếp trắng, tủ trơn tay nắm ẩn', {'Tối giản': 2, 'Zen': 1}),
  J3('minimal-6', 'Ghế đỏ đô trên nền trắng', {'Tối giản': 2, 'Zen': 1}),
  J3('neo-3', 'Bàn ăn ghế nhung, đèn chùm', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}),
  J3('neo-4', 'Phòng ăn phào chỉ, gương', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}),
  J3('neo-5', 'Bàn ăn trắng, rèm cổ điển', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}),
  J3('neo-6', 'Phòng khách đèn chùm, rèm dày', {'Tân cổ điển': 2, 'Tân cổ điển hiện đại': 1}),
  J3('rustic-3', 'Lò sưởi đá, cửa sổ nhìn rừng', {'Mộc mạc': 2, 'Công nghiệp': 1}),
  J3('rustic-4', 'Tường đá, củi xếp, sàn gỗ', {'Mộc mạc': 2, 'Công nghiệp': 1}),
  J3('rustic-5', 'Phòng ngủ gỗ, vách đá', {'Mộc mạc': 2, 'Công nghiệp': 1}),
  J3('rustic-6', 'Trần gỗ dốc, ghế lông thú', {'Mộc mạc': 2, 'Công nghiệp': 1}),
  J3('contemp-3', 'Sofa cong kem, bàn gỗ khối', {'Đương đại': 2, 'Sang trọng hiện đại': 1}),
  J3('contemp-4', 'Phòng ngủ tối, tranh hoa', {'Đương đại': 2, 'Sang trọng hiện đại': 1}),
  J3('contemp-5', 'Ghế băng xanh, gương tròn đồng', {'Đương đại': 2, 'Sang trọng hiện đại': 1}),
  J3('contemp-6', 'Sofa cong, đèn vòng tròn', {'Đương đại': 2, 'Sang trọng hiện đại': 1}),
  J3('mluxe-3', 'Phòng khách sáng, tủ rượu kính', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}),
  J3('mluxe-4', 'Vách đá đen, kệ gỗ, ghế đơn', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}),
  J3('mluxe-5', 'Sofa xám, đèn vàng đồng', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}),
  J3('mluxe-6', 'Phòng ăn đá, tủ kính sáng đèn', {'Sang trọng hiện đại': 2, 'Hiện đại': 1}),
  J3('artdeco-3', 'Kệ vàng, đèn sao, nền đen', {'Art Deco': 2, 'Sang trọng': 1}),
  J3('artdeco-4', 'Sàn đen trắng, gỗ bóng', {'Art Deco': 2, 'Sang trọng': 1}),
  J3('artdeco-5', 'Sofa cong trắng, đèn đồng', {'Art Deco': 2, 'Sang trọng': 1}),
  J3('artdeco-6', 'Phòng khách trắng, thảm đỏ', {'Art Deco': 2, 'Sang trọng': 1}),
  J3('modern-3', 'Phòng khách mở, kệ sách gỗ', {'Hiện đại': 2, 'Đương đại': 1}),
  J3('modern-4', 'Sofa xám, cửa kính lớn', {'Hiện đại': 2, 'Đương đại': 1}),
  J3('modern-5', 'Bàn ăn tối màu, đèn thả', {'Hiện đại': 2, 'Đương đại': 1}),
  J3('modern-6', 'Kệ tivi đen, sofa lớn', {'Hiện đại': 2, 'Đương đại': 1}),
  J3('vintage-3', 'Bàn trang điểm cổ, gương', {'Vintage': 2, 'Retro': 1}),
  J3('vintage-4', 'Giường gỗ, giá treo cổ', {'Vintage': 2, 'Retro': 1}),
  J3('vintage-5', 'Phòng tắm trắng, ghế cổ', {'Vintage': 2, 'Retro': 1}),
  J3('vintage-6', 'Bàn gỗ cũ, cửa vòm', {'Vintage': 2, 'Retro': 1}),
  J3('feel-fresh', 'Căn hộ trắng, sáng, gọn', { 'Tối giản': 2, 'Hiện đại': 1 }),
  IN(8251251, 'Gỗ mộc, nghệ thuật tối giản', { Japandi: 2, 'Tối giản': 1 }, true),
  IN(37546804, 'Gạch bông, gỗ tối, cửa kính', { Indochine: 3 }),
  IN(33452539, 'Căn hộ ấm, vách gỗ lam', { 'Hiện đại': 2, Japandi: 1 }),
  IN(8135497, 'Đèn chùm, nhung, gương', { 'Tân cổ điển': 2, 'Sang trọng': 1 }),
  IN(19866414, 'Phòng ăn sáng, sàn gỗ nhạt', { Scandinavian: 2, 'Tối giản': 1 }),
  IN(30349784, 'Mây tre, lá xanh, màu tươi', { 'Nhiệt đới': 2 }, true),
  IN(16849891, 'Đá bóng, sofa trắng, hoa lan', { 'Sang trọng': 2, 'Hiện đại': 1 }),
  IN(32485385, 'Phòng khách trơn, cây xanh', { 'Tối giản': 2, Japandi: 1 }),
  IN(29350088, 'Ghế gỗ mặt mây, rèm vàng', { Indochine: 2, Japandi: 1 }),
  IN(7168069, 'Bàn ăn cổ điển, đèn chùm', { 'Tân cổ điển': 2 }),
  IN(5461586, 'Sàn gỗ nâng kiểu Nhật', { Japandi: 2, 'Tối giản': 1 }, true),
  IN(6585598, 'Sofa lớn, đèn thả, tông trung tính', { 'Hiện đại': 2 }),
  IN(12158913, 'Lá monstera, ghế bành', { 'Nhiệt đới': 2, Scandinavian: 1 }, true),
  IN(3705536, 'Phòng ngủ trắng, điểm gỗ mộc', { Scandinavian: 2, Japandi: 1 }),
  IN(33529500, 'Đèn chùm, đá, trần cao', { 'Sang trọng': 2, 'Hiện đại': 1 }),
  IN(9396399, 'Ghế mây, cửa vòm', { Indochine: 2, 'Nhiệt đới': 1 }),
  IN(6070190, 'Ít đồ, bề mặt trơn, nắng nhẹ', { 'Tối giản': 2, Japandi: 1 }),
  IN(19836836, 'Phòng ngủ kem, phào chỉ', { 'Tân cổ điển': 2, Scandinavian: 1 }),
  IN(36887747, 'Căn hộ sáng, sofa kem', { 'Hiện đại': 2, 'Sang trọng': 1 }),
  IN(8251544, 'Phòng khách ánh vàng dịu', { Japandi: 2, Scandinavian: 1 }),
  IN(6920454, 'Vách đá vân, căn hộ sáng', { 'Sang trọng': 2, 'Hiện đại': 1 }),
  IN(8680682, 'Ghế mây giữa cây xanh', { 'Nhiệt đới': 2, Indochine: 1 }),
  IN(19866404, 'Phòng khách thoáng, nội thất gọn', { Scandinavian: 2 }),
  IN(12277197, 'Bàn ăn gỗ sáng, tường trắng', { 'Tối giản': 2, Scandinavian: 1 }),
  IN(6962851, 'Phòng ngủ tông trung tính, gỗ mộc', { Japandi: 2 }),
  IN(34644538, 'Gỗ ấm, ánh đèn dịu', { Japandi: 2 }),
  IN(19966782, 'Lò sưởi, cây xanh, gỗ sáng', { Scandinavian: 2 }),
  IN(19239905, 'Sáng, tranh trừu tượng, đồ trơn', { 'Hiện đại': 2 }),
  IN(8089172, 'Không gian mở, bếp liền khách', { 'Hiện đại': 2, 'Tối giản': 1 }),
  IN(33537442, 'Tường gạch, cửa sổ lớn', { 'Hiện đại': 2 }),
  IN(6615908, 'Tông be trầm, gọn gàng', { 'Tối giản': 2 }),
  IN(28853343, 'Phòng ngủ đường nét sạch', { 'Tối giản': 2 }),
  IN(34688219, 'Sáng, rộng, nội thất mềm', { 'Sang trọng': 2 }),
  IN(7174113, 'Rèm dày, sofa êm, ấm cúng', { 'Sang trọng': 2 }),
  IN(20418771, 'Màu đậm, chi tiết cổ điển', { 'Tân cổ điển': 2, 'Sang trọng': 1 }),
  IN(36777544, 'Phào chỉ trắng, kệ âm tường', { 'Tân cổ điển': 2 }),
  IN(33012598, 'Gạch bông, nắng chiều', { Indochine: 2 }),
  IN(32225876, 'Nhiều cây, ánh nắng ấm', { 'Nhiệt đới': 2 }),
  // Ảnh cũ: giữ để câu trả lời đã lưu trước đây vẫn tính điểm, không hiện ở câu hỏi.
  { id: 'r-calm', file: 'assets/rooms/pexels-29383009.jpg', caption: 'Ấm, mềm, ánh sáng dịu', styles: { Japandi: 2, Scandinavian: 2, 'Tối giản': 1 } },
  { id: 'r-bright', file: 'assets/rooms/pexels-10161222.jpg', caption: 'Sáng, mở ra cây xanh', styles: { 'Hiện đại': 2, 'Nhiệt đới': 2, 'Tối giản': 1 } },
  { id: 'r-blue', file: 'assets/rooms/pexels-7587857.jpg', caption: 'Tường màu, sàn gỗ ấm', styles: { 'Hiện đại': 2, Japandi: 1 } },
  { id: 'r-classic', file: 'assets/rooms/pexels-8135497.jpg', caption: 'Đèn chùm, nhung, gương', styles: { 'Sang trọng': 3 } },
  { id: 'r-luxe', file: 'assets/rooms/pexels-33685862.jpg', caption: 'Gỗ khối, đá, nghệ thuật', styles: { 'Sang trọng': 2, 'Hiện đại': 1, 'Nhiệt đới': 1 } },
];
// 7 màn của luồng phong cách (chat/agent dùng chung tên bước). Chỉ hỏi gu thẩm mỹ;
// nhu cầu sinh hoạt (số người, trẻ nhỏ, lưu trữ…) hỏi ở bước Nhu cầu của Tư vấn mặt bằng.
export const STYLE_STEPS = ['feeling', 'photos', 'palette', 'portrait'];
export const STYLE_QUESTIONS = [
  { id: 'feeling', kind: 'cards', q: 'Mở cửa về nhà, bạn muốn cảm thấy thế nào?', why: '',
    options: [
      { v: 'modern', label: 'Tiện nghi, chủ động', file: 'assets/feelings/feel-modern.webp', styles: { 'Hiện đại': 3, 'Tối giản': 1 } },
      { v: 'modern-luxury', label: 'Tự thưởng, tận hưởng', file: 'assets/feelings/feel-modern-luxury.webp', styles: { 'Sang trọng hiện đại': 3, 'Hiện đại': 1 } },
      { v: 'modern-classic', label: 'Tự hào, trang trọng', file: 'assets/feelings/feel-modern-classic.webp', styles: { 'Tân cổ điển hiện đại': 3, 'Sang trọng hiện đại': 1 } },
      { v: 'minimalism', label: 'Thoáng đãng, nhẹ nhõm', file: 'assets/feelings/feel-minimalism.webp', styles: { 'Tối giản': 3, 'Hiện đại': 1 } },
      { v: 'mid-century', label: 'Phóng khoáng, cá tính', file: 'assets/feelings/feel-mid-century.webp', styles: { 'Retro': 3, 'Scandinavian': 1 } },
      { v: 'scandinavian', label: 'Vui tươi, tràn năng lượng', file: 'assets/feelings/feel-scandinavian.webp', styles: { 'Scandinavian': 3, 'Tối giản': 1 } },
      { v: 'wabi-sabi', label: 'Mộc mạc, an yên', file: 'assets/feelings/feel-wabi-sabi.webp', styles: { 'Zen': 3, 'Japandi': 1 } },
      { v: 'japandi', label: 'Êm ái, được vỗ về', file: 'assets/feelings/feel-japandi.webp', styles: { 'Japandi': 3, 'Zen': 1 } },
      { v: 'farmhouse', label: 'Ấm áp, quây quần', file: 'assets/feelings/feel-farmhouse.webp', styles: { 'Mộc mạc': 3, 'Scandinavian': 1 } },
    ] },
  { id: 'photos', kind: 'photos', q: 'Bạn thích những ảnh nào?', why: '' },
  { id: 'palette', kind: 'palette', q: 'Bạn thích bảng màu nào?', why: '' },
  { id: 'dislike', kind: 'multi', q: 'Bạn KHÔNG thích…', why: '',
    options: [{ v: 'dark', label: 'Màu tối, nặng nề' }, { v: 'clutter', label: 'Nhiều chi tiết, rối mắt' }, { v: 'cold', label: 'Lạnh lẽo, thiếu ấm' }, { v: 'shiny', label: 'Bóng loáng, phô trương' }] },
  { id: 'fengshui', kind: 'fengshui', q: 'Ngày sinh gia chủ', why: '' },
];
export const PALETTES = [
  { v: 'modern-1', project: 'ff-project-modern', label: 'Trắng kem & gỗ nâu', file: 'assets/palettes/pal-modern-1.webp', colors: ['#f1ebe2', '#d7c2a9', '#956e4d', '#5b4334'], styles: { 'Hiện đại': 2 } },
  { v: 'modern-2', project: 'ff-project-modern', label: 'Ghi sáng, gỗ sồi & đen', file: 'assets/palettes/pal-modern-2.webp', colors: ['#ece7df', '#bbb1a7', '#c9a77f', '#292521'], styles: { 'Hiện đại': 2 } },
  { v: 'modern-luxury-1', project: 'ff-project-modern-luxury', label: 'Nâu trầm & đất nung', file: 'assets/palettes/pal-modern-luxury-1.webp', colors: ['#e5d4c1', '#a68f7d', '#a16649', '#3d3631'], styles: { 'Sang trọng hiện đại': 2 } },
  { v: 'modern-luxury-2', project: 'ff-project-modern-luxury', label: 'Xám khói & ánh đồng', file: 'assets/palettes/pal-modern-luxury-2.webp', colors: ['#cfc4bb', '#8a7d78', '#b06f58', '#2a2729'], styles: { 'Sang trọng hiện đại': 2 } },
  { v: 'modern-classic-1', project: 'ff-project-modern-classic', label: 'Trắng, ghi & xanh navy', file: 'assets/palettes/pal-modern-classic-1.webp', colors: ['#f0eee9', '#b9b7b4', '#3f6b7c', '#24344a'], styles: { 'Tân cổ điển hiện đại': 2 } },
  { v: 'modern-classic-2', project: 'ff-project-modern-classic', label: 'Trắng ngà & vàng ánh kim', file: 'assets/palettes/pal-modern-classic-2.webp', colors: ['#f1ece3', '#d5baa8', '#d0a868', '#372319'], styles: { 'Tân cổ điển hiện đại': 2 } },
  { v: 'minimalism-1', project: 'ff-project-minimalism', label: 'Xám đá & đen', file: 'assets/palettes/pal-minimalism-1.webp', colors: ['#ece6e0', '#a39b93', '#605952', '#252422'], styles: { 'Tối giản': 2 } },
  { v: 'minimalism-2', project: 'ff-project-minimalism', label: 'Trắng & xám nhạt', file: 'assets/palettes/pal-minimalism-2.webp', colors: ['#f5f3f0', '#d8d5d2', '#a9a7a6', '#413f3d'], styles: { 'Tối giản': 2 } },
  { v: 'mid-century-1', project: 'ff-project-mid-century', label: 'Kem, xanh ô liu & nâu gỗ', file: 'assets/palettes/pal-mid-century-1.webp', colors: ['#ede2d2', '#8a8a45', '#654126', '#322b23'], styles: { 'Retro': 2 } },
  { v: 'mid-century-2', project: 'ff-project-mid-century', label: 'Nâu da, cam đỏ & xanh lục', file: 'assets/palettes/pal-mid-century-2.webp', colors: ['#d9c7ac', '#c2411f', '#8a4a2b', '#2f5a35'], styles: { 'Retro': 2 } },
  { v: 'scandinavian-1', project: 'ff-project-scandinavian', label: 'Trắng, xanh bơ & hồng san hô', file: 'assets/palettes/pal-scandinavian-1.webp', colors: ['#f7f3ec', '#b9bd5c', '#e08f7c', '#805635'], styles: { 'Scandinavian': 2 } },
  { v: 'scandinavian-2', project: 'ff-project-scandinavian', label: 'Trắng, xanh lá nhạt & cam đào', file: 'assets/palettes/pal-scandinavian-2.webp', colors: ['#f3eee6', '#a9b08c', '#e5b98f', '#6b4a35'], styles: { 'Scandinavian': 2 } },
  { v: 'wabi-sabi-1', project: 'ff-project-wabi-sabi', label: 'Màu cát, vàng mật ong & đen', file: 'assets/palettes/pal-wabi-sabi-1.webp', colors: ['#e8e0d6', '#cbb69b', '#c08f55', '#332f2a'], styles: { 'Zen': 2 } },
  { v: 'wabi-sabi-2', project: 'ff-project-wabi-sabi', label: 'Kem vàng & nâu đất', file: 'assets/palettes/pal-wabi-sabi-2.webp', colors: ['#eadccf', '#ccb498', '#a87a55', '#7a5a42'], styles: { 'Zen': 2 } },
  { v: 'japandi-1', project: 'ff-project-japandi', label: 'Be sữa & nâu caramel', file: 'assets/palettes/pal-japandi-1.webp', colors: ['#efe6db', '#cebaa1', '#b5774a', '#714e33'], styles: { 'Japandi': 2 } },
  { v: 'japandi-2', project: 'ff-project-japandi', label: 'Trắng sữa, hồng phấn & gỗ sáng', file: 'assets/palettes/pal-japandi-2.webp', colors: ['#f3ece3', '#e3c3ae', '#be9771', '#6b5348'], styles: { 'Japandi': 2 } },
  { v: 'farmhouse-1', project: 'ff-project-farmhouse', label: 'Trắng kem & xanh lá dịu', file: 'assets/palettes/pal-farmhouse-1.webp', colors: ['#f4f1ea', '#ddcfbd', '#7f9a70', '#8f7355'], styles: { 'Mộc mạc': 2 } },
  { v: 'farmhouse-2', project: 'ff-project-farmhouse', label: 'Kem, gỗ sồi & xanh bạc hà', file: 'assets/palettes/pal-farmhouse-2.webp', colors: ['#f0e6d6', '#c9965f', '#6f9a8d', '#785030'], styles: { 'Mộc mạc': 2 } },
];
export const palettesFor = photos => PALETTES.filter(p => Array.isArray(photos) && photos.includes(p.project));

// Retain previous colors for portraits saved before project-specific palettes.
export const savedPalette = value => PALETTES.find(p => p.v === value) || previousPalettes.find(p => p.v === value);
const previousPalettes = [
  { v: 'warm', el: ['Thổ', 'Mộc'], label: 'Gỗ ấm & kem', photo: 35373121, colors: ['#efe7d6', '#d6c2a4', '#b08a62', '#5b4636'], styles: { Japandi: 2, Zen: 1, Scandinavian: 1 } },
  { v: 'mono', el: ['Kim'], label: 'Trắng & ghi', file: 'assets/styles3d/mb-mclassic-sw.jpg', photo: 6970049, colors: ['#f6f5f1', '#d6d4ce', '#9a9893', '#3a3b3c'], styles: { 'Tân cổ điển hiện đại': 2, 'Tối giản': 1, 'Hiện đại': 1 } },
  { v: 'cream', el: ['Thổ', 'Kim'], label: 'Kem & trắng ngà', file: 'assets/styles3d/mb-mluxe-cream-sw.jpg', photo: 19836836, colors: ['#f7f2ea', '#eadfcd', '#cdb894', '#8a7354'], styles: { 'Sang trọng hiện đại': 2, 'Tân cổ điển': 1 } },
  { v: 'indo', el: ['Mộc', 'Thổ'], label: 'Gạch bông & xanh rêu', photo: 10793658, colors: ['#f1e9d8', '#d9a441', '#2f5d50', '#4a2f22'], styles: { Indochine: 2, Vintage: 1 } },
  { v: 'green', el: ['Mộc'], label: 'Xanh lá & đất', photo: 9566052, colors: ['#eef0e6', '#a7b29a', '#6f7b5a', '#b88a5a'], styles: { 'Nhiệt đới': 2, Zen: 1 } },
  { v: 'deep', el: ['Thổ', 'Kim'], label: 'Nâu trầm & vàng đồng', file: 'assets/styles3d/mb-mluxe-sw.jpg', photo: 13722861, colors: ['#f2ede4', '#c5a579', '#6b4a30', '#2a2622'], styles: { 'Sang trọng hiện đại': 2, 'Sang trọng': 1 } },
  { v: 'cool', el: ['Thủy', 'Kim'], label: 'Xanh xám & trắng', file: 'assets/styles3d/mb-mluxe-navy-sw.jpg', photo: 8082242, colors: ['#f4f5f4', '#c8d0d4', '#7b8b97', '#2f3d55'], styles: { 'Sang trọng hiện đại': 2, 'Hiện đại': 1 } },
  // Bổ sung 11/2026: phủ đủ 5 mệnh (Hỏa trước đây không có bảng nào hợp) và các tông khách hay hỏi (greige, đất nung, công nghiệp, xanh ngọc).
  { v: 'greige', el: ['Thổ', 'Kim'], label: 'Be xám & gỗ trầm', photo: 6615908, colors: ['#ece8e1', '#c9c2b6', '#8a7f72', '#5a4434'], styles: { 'Đài Loan': 2, 'Tối giản': 1, Japandi: 1 } },
  { v: 'champagne', el: ['Kim', 'Thổ'], label: 'Ghi ấm & vàng champagne', photo: 28853343, colors: ['#f2efea', '#d8d2c8', '#c9b48a', '#8d8a85'], styles: { 'Đương đại': 2, 'Sang trọng': 1 } },
  { v: 'terra', el: ['Hỏa', 'Thổ'], label: 'Đất nung & cam đào', photo: 30349784, colors: ['#f3e3d3', '#e2a07a', '#b5562f', '#3f6b4f'], styles: { 'Mộc mạc': 2, Retro: 1, 'Nhiệt đới': 1 } },
  { v: 'wine', el: ['Hỏa', 'Thổ'], label: 'Đỏ rượu & gỗ đậm', file: 'assets/styles3d/mb-mclassic-wine-sw.jpg', photo: 20418771, colors: ['#efe6da', '#a8352f', '#6b2a22', '#3a2b22'], styles: { 'Tân cổ điển hiện đại': 2, 'Art Deco': 1 } },
  { v: 'pop', el: ['Kim', 'Hỏa'], label: 'Trắng & điểm cam tươi', photo: 19239905, colors: ['#f7f6f2', '#e9dcc3', '#e07b3c', '#2f6db5'], styles: { Retro: 2, 'Đương đại': 1 } },
  { v: 'teal', el: ['Thủy', 'Mộc'], label: 'Kem & xanh ngọc', file: 'assets/styles3d/mb-mclassic-teal-sw.jpg', photo: 34688219, colors: ['#f6f3ec', '#e6dcc6', '#5f8f8b', '#2e5450'], styles: { 'Tân cổ điển hiện đại': 2, 'Art Deco': 1 } },
  { v: 'industrial', el: ['Thủy', 'Kim'], label: 'Đen & gạch thô', photo: 33537442, colors: ['#e8e4de', '#8c5a44', '#3d3d3d', '#1e1e1e'], styles: { 'Công nghiệp': 3 } },
  { v: 'moss', el: ['Mộc', 'Thổ'], label: 'Xanh rêu & mây tre', photo: 32225876, colors: ['#ece8dc', '#a3a86f', '#5e6b3a', '#3b3a33'], styles: { 'Mộc mạc': 1, 'Nhiệt đới': 1, Zen: 1 } },
];

// ---------- Đơn giá tham chiếu cho dự toán sơ bộ ----------
// Giả định demo của JEGA (triệu đồng), CHƯA phải báo giá. Cần thay bằng bảng giá có nguồn khi tích hợp.
// Giá thị trường đồ rời (triệu đồng/đơn vị): P25 và trung vị từ giá niêm yết công khai trên jysk.vn, 2026-11-11 (scripts/rates). n = số sản phẩm mẫu.
// Chỉ phủ đồ rời có sẵn; đồ đóng theo kích thước và phần thi công vẫn là đơn giá giả định bên dưới. Mức "Đầu tư cao hơn" = trung vị × hệ số mức (JYSK không phủ hàng cao cấp).
export const RATE_MARKET = {"f-sofa":{"p25":9.5,"median":13.2,"n":103},"f-dining":{"p25":8.3,"median":11.5,"n":77},"f-beds":{"p25":11.8,"median":17.4,"n":87},"f-desk":{"p25":5.4,"median":7,"n":46},"f-entry":{"p25":13.1,"median":13.8,"n":22},"f-wardrobe":{"p25":4.8,"median":6.2,"n":51}};
export const RATE_REF = {
  // BENCO Q3/2026 + 8% VAT, triệu đồng/m² đã gồm VAT. Sơn lấy trung điểm từng dòng vật liệu
  // (Maxilite, dòng thường, cao cấp). Nhà thô cộng bả và 1 lót + 2 phủ.
  'n-paint': { save: 0.0432, balance: 0.054, premium: 0.0648 },
  'n-paint-raw': { save: 0.1107, balance: 0.1269, premium: 0.155 },
  // Trần chìm chưa sơn bả (+8% VAT): Eko tối thiểu, Eko trung điểm, Basi tối đa.
  'n-ceiling': { save: 0.2052, balance: 0.2484, premium: 0.3078 },
  // Phá dỡ gồm nhân công và máy (+8% VAT): tối thiểu, trung điểm, tối đa.
  'r-tile-removal': { save: 0.0648, balance: 0.0972, premium: 0.1296 },
  'r-wall-removal-110': { save: 0.081, balance: 0.1215, premium: 0.162 },
  // Đồ gỗ đóng Flexfit 2026 (trích từ 3 bảng giá PDF Lite / Standard / Premium đã gồm VAT).
  'f-kitchen': { save: 10.0, balance: 14.5, premium: 20.2 },
  'f-kitchen-top': { save: 3.0, balance: 3.6, premium: 4.7 },
  'f-fridge': { save: 4.9, balance: 5.8, premium: 7.0 },
  'f-wardrobe': { save: 4.4, balance: 4.7, premium: 6.7 },
  'f-entry': { save: 22.3, balance: 24.2, premium: 34.1 },
  'f-wallpanel': { save: 1.5, balance: 1.6, premium: 1.9 },
  'f-vanity': { save: 3.5, balance: 6.6, premium: 9.7 },
  'f-laundry': { save: 4.6, balance: 8.4, premium: 8.7 },
  'f-beds': { save: 10.1, balance: 10.9, premium: 14.3 },
};
export const RATE_SOURCE = { name: 'Giá tham chiếu Flexfit', asOf: '12/2026', note: 'Giá ước tính tham khảo, chưa phải báo giá chính thức.' };
export const LEVELS = { save: { label: 'Lite', k: 0.72, photo: 12277197, hint: 'MDF Dongwha E1, phụ kiện phổ thông' }, balance: { label: 'Standard', k: 1, photo: 19866404, hint: 'Plywood E0 / MDF KES, phụ kiện Hafele' }, premium: { label: 'Premium', k: 1.6, photo: 33529500, hint: 'Plywood E0, Laminate An Cường, Blum' } };
export const SCOPES = {
  furniture: { label: 'Nội thất', desc: 'Đồ gỗ đóng và đồ rời', supported: true },
  finishing: { label: 'Hoàn thiện', desc: 'Sàn, sơn, trần, chiếu sáng, rèm', supported: true },
  renovation: { label: 'Cải tạo nhẹ', desc: 'Sửa vách, chống thấm, thay thiết bị', supported: true },
  construction: { label: 'Xây dựng', desc: 'Xây thô, móng', supported: false },
};
