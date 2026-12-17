// Luật chấm “đủ điều kiện up?” cho bảng catalog material_reference_products.
// Dữ liệu cào từ web các hãng nên lẫn bài blog, dự án mẫu, trang danh mục và cả trang spam.
// judge(dòng) → null nếu đủ điều kiện hiển thị, ngược lại trả lý do (lưu vào cột ly_do_khong_up để người duyệt xem lại).
// Chạy lại toàn bảng: npm run db:catalog-eligibility (scripts/db/catalog-eligibility.mjs). Dòng đã duyệt tay (duyet_tay) không bị ghi đè.
const norm = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

// Nguồn toàn trang rác (spam cờ bạc giả danh giấy dán tường).
const SPAM_SOURCES = new Set(['tin tam']);
// Nguồn chỉ có tin tức/logo/dữ liệu lỗi chưa đạt chuẩn hiển thị (rà 01/12/2026).
const HIDE_SOURCES = new Set(['xhome', 'hai long', 'imou', 'austdoor']);
// Tiêu đề kiểu bài viết / hỏi đáp / thông báo. Tránh chặn "cách âm", "cách nhiệt", "cách điện", "cách nước".
const ARTICLE = /\?|\b(bi quyet|bi mat|luu y|sai lam|cach chon|cach (?!am\b|nhiet\b|dien\b|nuoc\b)|y tuong|meo |loi khuyen|thong bao|blog|team building|tai sao|vi sao|la gi|nen mua|o dau|kinh nghiem|huong dan|top \d|an tuong|san pham moi|ra mat|xu huong|phan biet|so sanh|uu diem|nhuoc diem|hieu dung|khien|giup |dieu can|mua o|bao gia|bang gia|khuyen mai|tuyen dung|su kien|chuong trinh|cam nang|tu van|thiet ke noi that|mau thiet ke|cong trinh|du an|khai truong|chuc mung ngay|thuc hu |bat mi |quy dinh |review cac loai|tong hop mau|tong hop kich thuoc|loai nao tot|co dang de mua)\b/;
const NUM_ARTICLE = /^\d+\+? (cach|meo|y tuong|mau|loi khuyen|bi mat|buoc|dieu|ly do|goi y|xu huong|sai lam)\b/;
const GAMBLING = /\b(ban ca|doi thuong|xn88|no hu|ca cuoc|casino|nha cai|game bai|tai xiu)\b/;
// Câu văn (có hư từ) chứ không phải tên hàng: tách tiếng Việt CÓ DẤU (tránh "cửa" trùng "của", "đế" trùng "để", "thế" trùng "the") và tiếng Anh.
const SENTENCE_VI = / (của|cho|với|cùng|để|nhà bạn|ngôi nhà|các kiểu|các mẫu|như thế nào|làm thế nào|làm sao|của bạn|của chúng tôi) /;
const SENTENCE_EN = / (the|your|to|with|for|and|of) /;
const HAS_VN_ACCENT = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
// Trang không phải hàng (tuyển dụng, liên hệ, thử nghiệm, gallery, video, dự án…) — tên tiếng Anh.
const NON_PRODUCT_EN = /^(test(\s*\d+)?|our blog|blog|news|contact|about us|careers?|products?|gallery|videos?|projects?|featured projects?|help center|sales system|handle solution|subscription listing|accountant|junior accountant|glass products?|aluminum doors?|aluminum wall|aluminum windows?|automatic doors?|upvc doors?|rolling doors?)$|\b(executive|manager|engineer|recruit|careers|supervisor|team leader|technician|buying guide|extended warranty|top employer|celebrates tennis)\b/;
// Trang giới thiệu / dịch vụ / khuyến mãi / tài liệu / công nghệ / rác nội bộ — chặn BẤT KỂ có số hay độ dài.
const BRAND_PAGE_STRICT = /\b(nha phan phoi.*so 1|alc corp|ho tro ky thuat|chung chi chat luong|kho chua anh|khong duoc xoa|san pham trung bay|san pham noi bat|tat ca san pham|san pham ban chay|san pham phu tro|lich phat song|lich su thuong hieu|co cau to chuc|gia tri cot loi|tam nhin su menh|nang luc san xuat|mo hinh phan phoi|chuoi cung ung|canh bao tem nhan|chong hang gia|nhan biet san pham|danh gia cua khach hang|video thuc te|du toan thiet ke|thiet ke mau cua|hoat dong cua |nam mot chang duong|ky niem \d+ nam|giai dau tennis|giai bong da|cuoc thi |mung sinh nhat|black friday|cyber monday|back to school|end of season sale|uu dai len den|uu dai \d+|giam \d+\s*-\s*\d+%|tu hao chat viet|tap chi |ung dung .* connect|he thong ban hang|phuong phap thi cong|trai nghiem xoay nan|que thu thai|nhan vien ky thuat|nhan vien ki thuat|xu ly su co|noi de mua|chuyen gia khong khi|dau an tien phong|thuong hieu tien phong|tieu chuan quoc te|gia tri ben lau|giai phap lap dat|giai phap dien nang|giai phap ban cong|giai phap quan ly)\b|^(san pham|catalogue|catalog|hdsd|gia cong |nha phan phoi |dai ly |diem ban |bo san pham$|bo suu tap:|trung tam mua sam |toa cao oc |san bay |cong nghe )\b|\s-\s*cong nghe\b/;
// Trang giới thiệu / tin tức / đại lý / catalogue của chính hãng (vd. Flexfit “Về chúng tôi”, “Trở thành Đại lý”, “Quy trình làm việc”).
// Lọt luật “danh mục chung” vì dài 4–8 chữ. Chỉ áp khi tên không có số (tên hàng thật thường có mã/kích thước).
const BRAND_PAGE = /\b(ve chung toi|gioi thieu|lien he|dai ly|quy trinh|san pham dich vu|dich vu|cam hung|chinh sach|bao hanh|doi tac|tin tuc|tin moi|thu vien|showroom|he thong cua hang|tuyen dung|trang chu|faq|cau hoi thuong gap|dieu khoan|catalogue|catalog|tai lieu|dang nhap|dang ky)\b/;
// Slug URL dự án/bài viết/công nghệ của Flexfit, Xhome, Austdoor, BossDoor… (…-aw167, …-di901, …-n122, …-cn18, …-tech1, …-dpj22).
const PROJECT_SLUG = /-(aw|di|n|cn|tech|dpj|pjen|vd)\d+(-\d+)?$/i;
// Không phải đồ làm nhà / sai thị trường (rà 26/11, 30/11 & 01/12/2026): thiết bị y tế Philips, trang nước ngoài, bản EN trùng,
// trang danh mục/giới thiệu/dịch vụ/khuyến mãi/tin tức/tìm kiếm.
const OFF_URL = [
  [/^https?:\/\/[^/]+\/?$/i, 'Trang chủ hãng'],
  [/philips\.com\.vn\/healthcare\//, 'Thiết bị y tế (không phải đồ nhà)'],
  [/\/\/[^/]*\.ru\//, 'Trang nước ngoài (tiếng Nga)'],
  [/blum\.com\/(?!vn\/)/, 'Trang nước ngoài (không phải Blum Việt Nam)'],
  [/imou\.com\/(?!vn\/)/i, 'Trang nước ngoài (không phải Imou Việt Nam)'],
  [/bosch-home\.com\.vn\/en\//, 'Trang tiếng Anh (quảng cáo, máy hút bụi)'],
  [/electrolux\.vn\/en-vn\//i, 'Trang tiếng Anh (Electrolux)'],
  [/vn\.weber\/en\//i, 'Trang tiếng Anh (Weber)'],
  [/higold\.vn\/en\//i, 'Trang tiếng Anh (Higold)'],
  [/phutai\.com\.vn\/en\//i, 'Bản tiếng Anh trùng (Phú Tài)'],
  [/duytan\.com\/san-pham-gia-dung\//, 'Đồ nhựa gia dụng'],
  [/ancuong\.com\/.*(-en\.html|-en\/)/i, 'Bản tiếng Anh trùng (An Cường)'],
  [/\/(blog|y-tuong|news|news-events|newsroom|tin-tuc|tin-hoat-dong|sunhousetv|article[^/]*|meo-va-loi-khuyen[^/]*)(\/|$)/i, 'Bài viết / tin tức'],
  [/\/(gioi-thieu|lien-he|chinh-sach|tuyen-dung|category|product-category|dich-vu-khach-hang|wheretobuy|ho-tro|support|pages?|tim-kiem[^/]*|tim-dai-ly|cua-hang-trung-bay|du-an-noi-bat|ve-daikin|phuong-phap-thi-cong[^/]*)(\/|$)/i, 'Trang danh mục / giới thiệu'],
  [/jysk\.vn\/brands\//i, 'Trang danh mục thương hiệu'],
  [/\/(san-pham|tat-ca-san-pham|bo-san-pham|san-pham-ban-chay|san-pham-phu-tro|thiet-ke|du-an|projects|store|shop-system|he-thong-cua-hang|co-cau-to-chuc|hinh-thanh-phat-trien|muc-tieu-tam-nhin[^/]*|nang-luc-san-xuat|mo-hinh-phan-phoi|lich-su-thuong-hieu|danh-gia-cua-khach-hang|gallery|video)(-page\d+)?(\.html|\/)?$/i, 'Trang danh mục / giới thiệu'],
  [/\/collections\/[^/]+\/?$/i, 'Trang bộ sưu tập / danh mục'],
  [/(teka|cata)\.com\.vn\/(bep|bep-dien|bep-ga|bep-tu|bep-dien-ket-hop-tu|chau-rua|hut-mui[^/]*|lo-nuong|lo-vi-song|may-giat|may-huy-rac|may-pha-ca-phe|may-rua-chen|may-hut-mui|sen-va-voi-tam|tu-lanh|voi-lavabo|voi-rua)\/?$/i, 'Trang danh mục chung'],
  [/dulux\.vn\/vi\/(khuyen-mai-|giai-bong-da-|mau-dulux-cua-nam-|dulux-connect-app|dulux-phat-trien-ben-vung|dulux-phong-bao-ve|duluxpromise|lets-colour-magazine)/i, 'Bài viết / khuyến mãi hãng'],
  [/jysk\.vn\/(back-to-school|black-friday|end-of-season|tet-sum-vay|sinh-nhat-|san-pham-uu-dai-|sp-do-gia-dung|sp-phong-khach|trang-tri-gia-dung|giai-phap-)/i, 'Trang khuyến mãi / danh mục'],
  [/phutai\.com\.vn\/(en|vi)\/business\//, 'Trang giới thiệu của hãng'],
];
const OFF_NAME = [
  [/[Ѐ-ӿ]/, 'Trang nước ngoài (tiếng Nga)'],
  [/^(fehler|error) \d{3}\b|not found/i, 'Trang lỗi'],
  [/^\s*(400|401|403|404|500|502|503|504)\s*$/, 'Trang lỗi'],
  [/\b(too many requests|access denied|just a moment|attention required|cloudflare|bad gateway|service unavailable)\b/i, 'Trang lỗi'],
];
// So trên tên không dấu: mộ, quan tài; đồ trẻ em; gói dịch vụ bảo hành.
const OFF_NORM = [
  [/\b(bo mo|mo don|mo doi|lang mo|bia mo|quan tai|coffin|tomb|tombs|grave|gravestone|cemetery)\b/, 'Mộ / quan tài'],
  // Đồ sơ sinh / mẹ bầu (không tính đồ phòng trẻ em như bàn học, thảm, tủ — vẫn là nội thất).
  [/\b(cui|em be|cho be|ham sua|hut sua|pha sua|binh sua|an dam|me bau|so sinh|thai nhi|mang thai)\b/, 'Đồ sơ sinh / mẹ bầu'],
  [/\b(chai hdpe|chai pet|chai pp|hop hu|hu pp|bao bi|tuyen dung|dai dien kinh doanh|giam sat kinh doanh)\b/, 'Bao bì / tuyển dụng'],
  [/heart service|\bdich vu thue\b|\bthue may\b|\bnam dich vu\b/, 'Gói dịch vụ'],
];
// Bỏ slug URL viết thường kiểu "mat-top-compact", "monet-cherie-2", "bo-toi-p4", nhưng giữ mã SKU viết thường ngắn có số như "aqh-v700f", "aqs-af340s".
const isLowerSlug = (c) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(c)) return false;
  if (!/\d/.test(c)) return true;
  const parts = c.split('-');
  if (parts.length > 3) return true;
  if (parts.some((p) => /^[a-z]{5,}$/.test(p))) return true;
  if (/^[a-z]?\d$/.test(parts.at(-1)) && /^[a-z]+$/.test(parts[0])) return true;
  return false;
};
const cleanCode = (c, name) => (!c || isLowerSlug(c) || /_/.test(c) || /^(product|n\/a|cur\.sku)$/i.test(c) || norm(c) === norm(name) ? '' : c);

// Ảnh phải là đường dẫn http(s) có tên miền và không phải icon chính sách / placeholder / social-share / ảnh theme / ảnh danh mục.
const BAD_IMG_URL = /(topbar_policy|bo[-_]?cong[-_]?thuong|dathongbao|thongbaobct|favicon|no[-_]?image|noDefaultImage|placeholder|social-share|default-banner|bg-temp|\/wp-content\/themes\/|\/images\/tech\/|\/hinh-bai-viet\/|\/media\/catalog\/category\/|ancuong\.com\/pictures\/files\/banner\/|x1920x400_.*banner)/i;
const validImg = (u, base) => { if (!u || BAD_IMG_URL.test(String(u))) return false; try { const x = new URL(u, base || undefined); return /^https?:$/.test(x.protocol) && !!x.hostname; } catch { return false; } };

// Giá trong CSDL có 3 dạng: “8768500”, “8768500.0000” (S.home…), “1.093.000” (chấm ngăn nghìn). → số đồng, 0 = Liên hệ (bỏ giá ảo < 10.000đ).
export const parsePrice = (p) => {
  const s = String(p ?? '').trim();
  const n = /^\d{1,3}(\.\d{3})+$/.test(s) ? +s.replace(/\./g, '') : /^\d+(\.\d+)?$/.test(s) ? Math.round(+s) : 0;
  return n >= 10000 ? n : 0;
};

// Chuẩn hóa URL nguồn để phát hiện trùng lặp (bỏ http/https, www., dấu / cuối).
export const normUrl = (u) => {
  try {
    const x = new URL(String(u || '').trim());
    return (x.hostname.replace(/^www\./i, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch {
    return String(u || '').trim().toLowerCase();
  }
};

export const CATS = ['Sàn & ốp', 'Sơn & hoàn thiện', 'Thiết bị bếp', 'Thiết bị vệ sinh', 'Đèn & điện', 'Nội thất', 'Cửa & kính', 'Khác'];
export const RECAT = [
  ['Thiết bị vệ sinh', /\b(bon cau|lavabo|chau rua mat|sen tam|sen cay|voi sen|bon tam|bidet|nap bon cau|tieu nam|phong tam|nha tam|binh nong lanh|may nuoc nong|binh nuoc nong|nuoc nong|voi chau|thoat san|gat tan|moc ao|toilet|basin|shower|bathtub|faucet)\b/],
  ['Thiết bị bếp', /\b(bep tu|bep ga|bep gas|bep dien|bep hong ngoai|hut mui|hut khoi|lo nuong|lo vi song|may rua bat|may rua chen|chau rua bat|chau rua chen|voi rua bat|voi rua chen|chau bep|gia de dia|gia bat|gia dung bat|gia gia vi|gia xoong|thung gao|tu lanh|tu dong|tu mat|may loc nuoc|loc nuoc|loi loc|noi chien|am sieu toc|am dien|may xay|may ep|noi com|bep|dishwasher|oven|hob|hood|kitchen sink)\b/],
  // Điện máy, điều hòa, quạt, công tắc (trước nhóm “Sơn/trần” và “Cửa” để “áp trần”, “máy giặt cửa ngang” không lạc nhóm).
  ['Đèn & điện', /\b(den |den$|downlight|spotlight|led|cong tac|o cam|cau dao|aptomat|mcb|rcbo|day dien|quat|dieu hoa|may lanh|dan lanh|dan nong|ap tran|am tran|huong thoi|chiller|ahu|vrv|multi|cassette|cam bien|chuong cua|camera|smart home|nha thong minh|may loc khong khi|mang loc|hut am|bien tan|may giat|may say|tivi|lamp|chandelier|pendant light|lighting)\b/],
  ['Sàn & ốp', /\b(gach|san go|san nhua|spc|da op|op lat|granite|marble|quartz|thach anh|countertop|tam op|op tuong|mosaic|flooring)\b/],
  ['Sơn & hoàn thiện', /\b(son |son$|chong tham|keo dan|keo|vua|bot ba|tran|thach cao|tam tran|khung tran|giay dan tuong|silicone|ron|sika\w*|paint|adhesive|glue)\b/],
  ['Cửa & kính', /\b(cua|kinh|khoa cua|khoa van tay|khoa dien tu|khoa thong minh|ban le|tay nam|vach kinh|cua cuon|cua so|door|window|glass)\b/],
  ['Nội thất', /\b(sofa|ghe|ban|giuong|tu|ke|nem|dem|tham|rem|guong|decor|binh hoa|tranh|go|laminate|melamine|acrylic|veneer|mfc|mdf|hdf|plywood|wpb|be mat|van go|gom|su|curtain|rug|carpet|mattress|pillow|cushion|blanket|chair|desk|table|shelf|cabinet|wardrobe|mirror|panel|board|worktop|edge banding)\b/],
];

// Phân loại chuẩn theo hãng + tên + đường dẫn nguồn (KHÔNG dựa vào mô tả để tránh nhầm "light gray" → đèn, "sơn tĩnh điện" → sơn, "porcelain" bát đĩa → sàn ốp).
export function fixCategory(r) {
  let path = '';
  try { path = new URL(r.source_url).pathname.replace(/[-_/.]+/g, ' '); } catch {}
  const nameT = norm(r.name || '');
  const t = norm(`${r.name || ''} ${path}`);
  const sk = String(r.source_key || '');

  // 1. Sửa cứng theo đặc thù hãng (chữa lỗi bộ cào gắn sai từ khóa mô tả / màu sắc).
  if (sk === 'brand-dulux') return 'Sơn & hoàn thiện';
  if (sk === 'brand-eurowindow') return 'Cửa & kính';
  if (sk === 'brand-an-cuong') {
    if (/\b(keo|glue|adhesive)\b/.test(t)) return 'Sơn & hoàn thiện';
    if (/\b(san go|flooring|san nhua)\b/.test(t)) return 'Sàn & ốp';
    if (/\b(cua di|cua go|cua chong|interior door|exterior door|slim door|water resistant door|moisture resistant door|fire resistant door)\b/.test(t) && !/\b(cabinet|canh tu)\b/.test(t)) return 'Cửa & kính';
    return 'Nội thất';
  }
  if (sk === 'brand-kes') {
    if (/\b(san go|flooring)\b/.test(t)) return 'Sàn & ốp';
    return 'Nội thất';
  }
  if (sk === 'brand-s-home') {
    if (/\b(voi rua bat|voi rua chen|chau rua bat|chau rua chen|bep tu|bep dien|hut mui|lo nuong|lo vi song|may rua bat)\b/.test(nameT)) return 'Thiết bị bếp';
    if (r.category === 'Sơn & hoàn thiện' || !CATS.includes(r.category) || r.category === 'Khác') return 'Thiết bị vệ sinh';
  }
  if (sk === 'brand-higold') {
    if (/\b(sen tam|voi lavabo|bon cau|lavabo|nha tam|phong tam)\b/.test(nameT)) return 'Thiết bị vệ sinh';
    if (/\b(gia bat|gia dung bat|gia gia vi|gia de dao|gia xoong|ke goc|thung gao|thung rac|chau rua|voi rua|bep)\b/.test(nameT)) return 'Thiết bị bếp';
    return 'Nội thất';
  }

  // 2. Sửa lỗi chéo hãng rõ ràng theo tên sản phẩm (vd. máy hút mùi Canzy/vòi bếp bị nhét vào Sơn/Cửa vì mô tả có "sơn tĩnh điện"/"cửa kính").
  if (/\b(bep tu|bep dien tu|bep gas|bep ga|may hut mui|hut mui|lo nuong|lo vi song|may rua bat|may rua chen|noi chien khong dau|voi rua bat|voi rua chen|chau rua bat|chau rua chen)\b/.test(nameT)) return 'Thiết bị bếp';
  if (/\b(bon cau|lavabo|chau rua mat|sen tam|sen cay|voi sen|bon tam|tieu nam)\b/.test(nameT) && !/\b(mat lavabo|da )\b/.test(nameT)) return 'Thiết bị vệ sinh';

  // 3. Nếu đã có nhóm hợp lệ (khác "Khác") thì giữ; ngược lại đoán theo RECAT.
  if (CATS.includes(r.category) && r.category !== 'Khác') return r.category;
  if (/\b(tuyen dung|dai dien kinh doanh|giam sat kinh doanh|sales)\b/.test(t)) return 'Khác';
  for (const [c, re] of RECAT) if (re.test(t)) return c;
  return 'Khác';
}

// Nhiều hãng để cùng một ảnh (logo, ảnh chia sẻ Facebook, icon danh mục) cho nhiều mẫu; ảnh thật nằm trong gallery_urls.
// shared = ảnh xuất hiện ở ≥ SHARED_MIN dòng toàn bảng, HOẶC ≥ 3 dòng trong cùng 1 hãng và chiếm ≥ 30% số mẫu của hãng đó (chặn logo ở hãng nhỏ như Imou).
export const SHARED_MIN = 8;
export function sharedImages(rows) {
  const n = new Map(), byBrand = new Map(), brandTot = new Map();
  for (const r of rows) {
    const sk = r.source_key || r.source_name || '';
    if (sk) brandTot.set(sk, (brandTot.get(sk) || 0) + 1);
    for (const u of new Set([r.image_url, ...(Array.isArray(r.gallery_urls) ? r.gallery_urls : [])].filter(Boolean))) {
      n.set(u, (n.get(u) || 0) + 1);
      if (sk) {
        const bk = `${sk}|||${u}`;
        byBrand.set(bk, (byBrand.get(bk) || 0) + 1);
      }
    }
  }
  const out = new Set([...n].filter(([, k]) => k >= SHARED_MIN).map(([u]) => u));
  for (const [bk, k] of byBrand) {
    if (k < 3) continue;
    const sep = bk.indexOf('|||');
    const sk = bk.slice(0, sep), u = bk.slice(sep + 3);
    const tot = brandTot.get(sk) || 0;
    if (tot > 0 && k / tot >= 0.3) out.add(u);
  }
  return out;
}
// Ảnh hiển thị = ảnh đầu tiên hợp lệ và không dùng chung (ảnh chính → gallery → ảnh phối cảnh). '' nếu không có.
export function pickImages(r, shared) {
  const all = [...new Set([r.image_url, ...(Array.isArray(r.gallery_urls) ? r.gallery_urls : []), r.scene_image_url])]
    .filter((u) => u && !shared.has(u) && validImg(u, r.source_url));
  return { main: all[0] || '', gallery: all.slice(0, 8) };
}
export function judge(r) {
  const name = String(r.name || '').trim(), t = norm(name), src = norm(r.source_name), code = String(r.code || '');
  const blob = norm(`${name} ${r.description || ''}`);
  if (SPAM_SOURCES.has(src) || GAMBLING.test(blob)) return 'Trang rác / cờ bạc';
  if (!validImg(r.image_url, r.source_url)) return 'Không có ảnh';
  if (HIDE_SOURCES.has(src)) return 'Nguồn chưa đạt chuẩn sản phẩm';
  { const url = String(r.source_url || ''); for (const [re, why] of OFF_URL) if (re.test(url)) return why; }
  for (const [re, why] of OFF_NAME) if (re.test(name)) return why;
  for (const [re, why] of OFF_NORM) if (re.test(t)) return why;
  if (!name || name.length < 2) return 'Không có tên';
  if (src && (t === src || t === `${src} viet nam` || t === `${src} vina` || t === `${src} group` || t === `${src} germany` || t.startsWith(`${src} tai `))) return 'Trang giới thiệu / tin tức của hãng';
  const words = t.split(' ').length, hasNum = /\d/.test(t), hasCode = !!cleanCode(code, name);
  if (name.length > 90 && !hasNum) return 'Tên quá dài (bài viết)'; // tên dài có mã (Điện Quang, Tefal…) vẫn là hàng
  if (ARTICLE.test(t) || NUM_ARTICLE.test(t)) return 'Bài viết / tin tức';
  if (PROJECT_SLUG.test(code)) return 'Dự án / bài viết của hãng';
  if (NON_PRODUCT_EN.test(t)) return 'Trang không phải sản phẩm';
  if (BRAND_PAGE_STRICT.test(t)) return 'Trang giới thiệu / tin tức của hãng';
  if (BRAND_PAGE.test(t) && !hasNum && words <= 8) return 'Trang giới thiệu / tin tức của hãng';
  // Tiêu đề dài kiểu câu văn (≥ 6 từ, có hư từ, không số, không mã) → bài viết hoặc dự án.
  // Tiếng Việt kiểm tra CÓ DẤU (tránh "cửa"/"đế"/"thế" trùng "của"/"để"/"the"); tiếng Anh chỉ áp khi không có dấu tiếng Việt.
  const rawLow = name.toLowerCase().replace(/\s+/g, ' ');
  const restRaw = ` ${rawLow.split(' ').slice(1).join(' ')} `;
  const restNorm = ` ${t.split(' ').slice(1).join(' ')} `;
  if (words >= 6 && !hasNum && !hasCode && (SENTENCE_VI.test(restRaw) || (!HAS_VN_ACCENT.test(name) && SENTENCE_EN.test(restNorm)))) return 'Tiêu đề kiểu bài viết';
  // Cụm tiếng Việt ngắn, chung chung (≤ 3 từ, không số, không mã: “Máy Hút Mùi”, “Nhà thông minh”, “Liên hệ”) → trang danh mục.
  // Tên tiếng Anh/Pháp ngắn như “Wyoming Maple”, “Luxform®”, “Monet Chérie”, “Étoupe” là tên mẫu/vân màu thật nên giữ.
  const vietnamese = HAS_VN_ACCENT.test(name);
  if (words <= 3 && !hasNum && !hasCode && vietnamese) return 'Trang danh mục chung';
  return null;
}
