// Bộ tuyển chọn cho MVP. Khuyến nghị tham khảo không thay thế hồ sơ kỹ thuật.
const record = (id, topics, title, content, source, locator, conditions = [], review = 'editorial') => ({ id, topics, title, content, source, locator, conditions, review, asOf: '2026-11-05', jurisdiction: 'Tham khảo thiết kế; không phải quy chuẩn Việt Nam' });
const flex = 'Knowledge base/';
export const KNOWLEDGE = [
  record('needs', ['style','space','room'], 'Bắt đầu từ nếp sống', 'Hỏi điều khó chịu ở nhà hiện tại, cảm giác mong muốn và ba ưu tiên. Chỉ hỏi thông tin còn thiếu; cho khách sửa cách hiểu.', flex+'FLEXFIT - BỘ BÍ KÍP BÁC SỸ KHÔNG GIAN 12.2025.pptx', 'Slide 7–9'),
  record('measure', ['space','room'], 'Đo hiện trạng trước khi chốt bố trí', 'Đối chiếu kích thước phòng, cửa, cửa sổ và vị trí điện nước. Thiếu kích thước thì đánh dấu chưa xác minh khả năng lắp vừa.', 'https://www.ikea.com/au/en/customer-service/knowledge/articles/gb706511-9657-490c-gd7f-f3627d6gg16b.html', 'Measurement guidance'),
  record('circulation', ['space','room'], 'Kiểm tra lưu thông và khoảng mở', 'Đánh giá cửa, cánh tủ và thiết bị khi mở; không chỉ xét đồ nội thất ở trạng thái đóng. Các khoảng cách cụ thể cần nguồn và chuyên môn duyệt.', 'https://nkba.org/kitchen-planning-guidelines/', 'Kitchen planning guidelines', ['Bếp và vùng di chuyển liên quan']),
  record('kitchen-zones', ['space','room'], 'Bếp phù hợp thói quen', 'Tìm hiểu thói quen mua thực phẩm, nấu ăn, dọn rửa và số người cùng dùng bếp để phân vùng lưu trữ, chuẩn bị, nấu và vệ sinh.', 'https://www.blum-inspirations.com/en-us/ideas/checklist-ten-steps-to-your-dream-kitchen', 'Planning checklist', ['Phòng bếp']),
  record('material', ['room','tryon','boq'], 'Tách lõi, bề mặt và phụ kiện', 'So sánh vật liệu theo cấu tạo, điều kiện sử dụng và thông số hãng. Không xác nhận lõi ván hoặc phụ kiện ẩn chỉ từ ảnh.', 'https://ancuong.com/online-catalogue/catalogue-giai-phap.html', 'Catalog giải pháp'),
  record('mdf', ['room','boq'], 'Thông số MDF theo đúng dòng sản phẩm', 'An Cường phân biệt MDF chống ẩm tiêu chuẩn và dòng V313. Tra đúng mã và tài liệu trước khi kết luận về khả năng chịu ẩm.', 'https://ancuong.com/loi-van/van-mdf-chong-am.html', 'MDF chống ẩm', ['Đồ gỗ công nghiệp']),
  record('price', ['budget','boq','room'], 'Phạm vi dự toán', 'Giữ cùng phạm vi khi so sánh mức đầu tư. Ghi riêng phần thiếu giá, thuế, vận chuyển, lắp đặt và ngày dữ liệu; không cam kết sai số khi chưa kiểm chứng.', 'JEGA-Living-New-Project-Brief.md', 'Luồng 3 và 5'),
  record('reference', ['style','room'], 'Ghi lý do thích ảnh', 'Lưu ảnh cùng chi tiết thích và không thích: màu, chất liệu, ánh sáng, bố trí. Không suy mọi món đồ trong ảnh đều là lựa chọn của khách.', 'https://www.houzz.com/magazine/how-to-create-and-use-ideabooks-stsetivw-vs~19764256', 'Ideabook notes'),
];
const styles = [
 ['Hiện đại',4,'Đường nét sạch, hình khối rõ, màu trung tính và công năng gọn gàng.'],
 ['Tối giản',8,'Giảm đồ và chi tiết để dành không gian; xem giới hạn màu trong tài liệu như gợi ý, không áp thành quy tắc bắt buộc.'],
 ['Bắc Âu',12,'Tối giản nhưng ấm cúng, gỗ sáng, vải thô và hình khối giản dị.'],
 ['Japandi',16,'Kết hợp tinh thần Nhật Bản và Bắc Âu; vật liệu tự nhiên, đường nét mềm, tông sáng ấm.'],
 ['Tân cổ điển',20,'Tỷ lệ cân bằng, phào chỉ tiết chế, trắng kem và bề mặt bóng mờ.'],
 ['Tân cổ đa sắc',24,'Ngôn ngữ Neo-Art trong bộ Flexfit: cân bằng hình khối với màu trầm và yếu tố hiện đại.'],
 ['Hiện đại thô mộc',28,'Ưu tiên bề mặt mờ, vật liệu thô, cảm giác tự nhiên và công năng thực dụng.'],
 ['Nhiệt đới',32,'Gỗ, mây tre, cây xanh và sắc tự nhiên. Không tự suy khả năng mở rộng cửa từ hình tham khảo.'],
];
for (const [name, page, text] of styles) KNOWLEDGE.push(record('style-'+page,['style','room'],name,text,flex+'2. MATRIX STYLE.pdf','Trang '+page));
// Bộ nghiên cứu nội bộ “2. Phong cách nội thất 3D” (mỗi phong cách: đường nét · chất liệu · màu · decor).
const research = [
 ['Zen','ZEN.pdf','Tối giản kết hợp truyền thống Nhật: đường ngang tĩnh, nét dọc nghiêm, đường tròn hài hòa; be, nâu đất, xanh rêu; sỏi, bê tông, vải lanh, gỗ, tre; ưu tiên ánh sáng tự nhiên.'],
 ['Đài Loan','TAIWAN.pdf','Pha Minimalism và hiện đại: đường thẳng dài hoặc bo cong mềm; kính sóng, kim loại, gỗ; trung tính, kim loại, trầm tối, nhấn màu ở decor.'],
 ['Đương đại','CONTEMPORARY.pdf','Gốc cổ điển biến hóa hiện đại: hình khối sạch, dáng sinh học; kính, kim loại phản xạ cao với đá, gỗ; đen trắng trung tính, nhấn kim loại, đỏ, xanh lam, cam cháy; decor nghệ thuật, điêu khắc.'],
 ['Sang trọng','LUXURY.pdf','Vật liệu cao cấp (đá cẩm thạch, kim loại mạ vàng, gỗ tự nhiên, da), chi tiết tinh xảo, đồ thiết kế riêng; màu trầm sang.'],
 ['Sang trọng hiện đại','0. Interior Design Style.pdf','Modern Luxury: màu hiện đại (xám, đen, trắng, be, kim loại thép) và màu sang (đỏ, tía, ngọc lục bảo, vàng hồng) theo tỉ lệ khoảng 3:2; đường thẳng sạch.'],
 ['Tân cổ điển','NEO CLASSIC.pdf','Lược bớt chi tiết cổ điển, hiện đại hóa hoa văn; be, trung tính làm nền, nhấn đỏ đô, xanh rêu, vàng, xanh dương đậm; tranh, tượng.'],
 ['Tân cổ điển hiện đại','0. Interior Design Style.pdf','Modern Classic: đối xứng, đường cong mềm; nâu, be, đen, xám, xanh xám; marble, da, vân gỗ, kim loại vàng/đồng, nhung; kịch tính chỉ là điểm nhấn.'],
 ['Công nghiệp','INDUSTRIAL.pdf','Phô kết cấu: tường gạch thô, sàn bê tông/gỗ, trần lộ dầm và ống, cửa sổ thép lớn, cầu thang thép; tông tối xám, ghi.'],
 ['Mộc mạc','RUSTIC.pdf','Rustic: gỗ, đá thô, vải bố, canvas, lò sưởi, ít bề mặt bóng; tông tự nhiên trung tính, vật liệu mang dấu thời gian; đồ thủ công.'],
 ['Art Deco','ART DECO.pdf','Hình học, đối xứng; vật liệu đắt tiền bóng bẩy (da, kim loại, đá, kính, giấy dán tường); cặp màu tương phản đỏ, xanh lục, xanh lam, kim loại bạc, chrome.'],
 ['Retro','RETRO VS VINTAGE.pdf','Tái hiện thập niên 60–70 bằng đồ mới: màu tươi tương phản, họa tiết đơn giản, thiết kế mid-century.'],
 ['Vintage','RETRO VS VINTAGE.pdf','Đồ có tuổi 20–100 năm, màu dịu, họa tiết hoa văn mềm mại; giữ dấu ấn thời gian.'],
];
for (const [name, file, text] of research) KNOWLEDGE.push(record('style3d-'+name, ['style','room'], name, text, '2. Phong cách nội thất 3D/'+file, 'Tài liệu nội bộ'));
// Mô tả bằng mắt từ moodboard; không phải mã sơn hoặc màu vật liệu được hãng xác nhận.
export const COLOR_FAMILIES = [
 {id:'warm-dark',name:'Nâu ấm và sắc tối',pages:[4],tones:['nâu','be','đen'],style:['Hiện đại']},
 {id:'neutral-cool',name:'Trung tính lạnh',pages:[5,6],tones:['trắng','xám','đen'],style:['Hiện đại','Tối giản']},
 {id:'soft-warm',name:'Trung tính sáng ấm',pages:[7,10,11,13],tones:['kem','be','gỗ sáng'],style:['Tối giản','Bắc Âu','Japandi']},
 {id:'muted-purple',name:'Tím trầm làm điểm nhấn',pages:[8],tones:['tím xám','nâu','kem'],style:['Hiện đại']},
 {id:'classic-soft',name:'Kem và điểm nhấn xanh dịu',pages:[15],tones:['kem','be','xanh dịu'],style:['Tân cổ điển']},
 {id:'natural-earth',name:'Màu đất và vật liệu tự nhiên',pages:[17],tones:['nâu','kem','gỗ'],style:['Hiện đại thô mộc']},
].map(c=>({...c,source:flex+'3. MATRIX COLOR.pdf',review:'editorial',asOf:'2026-11-05'}));
for(const c of COLOR_FAMILIES) KNOWLEDGE.push(record('color-'+c.id,['style','room'],c.name,'Moodboard gợi ý '+c.tones.join(', ')+'. Hỏi khách thích tông nền hay điểm nhấn; cần mẫu vật liệu thật để chốt màu.',c.source,'Trang '+c.pages.join(', '),['Gợi ý phối màu; không phải mã màu sản xuất']));
export const LAYOUT_TEMPLATES = [
 {id:'BI-0000-0000', room:'Bếp', name:'Bếp thẳng', widthMm:3300, depthMm:600, source: flex+'1. Thư viện layout/10. BẾP I.png', conditions:['Kiểm tra chiều dài tường khả dụng','Xác nhận cửa, vị trí cấp thoát nước và thiết bị'], review:'needs_expert'},
 {id:'BI-1111-0000', room:'Bếp', name:'Bếp thẳng có đảo', widthMm:2400, depthMm:2200, source:flex+'1. Thư viện layout/10. BẾP I.png', conditions:['800 mm trong mẫu là số đo bản vẽ, không phải khuyến nghị tối thiểu','Chưa dùng để khẳng định đảo phù hợp khi chưa kiểm tra lưu thông'], review:'needs_expert'},
];
export function retrieveKnowledge({topic='room', query='', room=''} = {}) {
 const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const terms = norm(query+' '+room).split(/\s+/).filter(t=>t.length>2);
 return KNOWLEDGE.filter(k=>k.review==='editorial' && k.topics.includes(topic) && (!(k.id==='kitchen-zones'||k.id==='circulation') || !room || /bep|kitchen/.test(norm(room+' '+query)))).map(k=>({ ...k, score: terms.filter(t=>norm(k.title+' '+k.content).includes(t)).length })).sort((a,b)=>b.score-a.score).slice(0,5);
}
