# Rà soát từ ngữ Flexfit · 17/12/2026

Hai mục đầu đã kiểm tra trên website. Các mục sau dựa trên mã nguồn, có thể phụ thuộc dữ liệu, quyền hoặc tính năng đang bật. Số dòng tính tại thời điểm rà soát.

| Vị trí | Nội dung còn lại | Nguồn |
|---|---|---|
| Gửi nhu cầu | Ô đồng ý cho chuyên gia liên hệ, thông báo nhập điện thoại để chuyên gia gọi lại | public/js/contact-form.js 9, 21, 42 |
| Chính sách và điều khoản | Về JEGA Living, KTS, nhà thầu, chuyên gia, địa chỉ website, thông tin bên vận hành | public/chinh-sach.html 39–105 và các điều khoản phía dưới |
| Tư vấn mặt bằng, cải tạo | Cải tạo cần chuyên gia, KTS sẽ khảo sát, mặt bằng gửi kèm cho KTS | public/js/flows/space.js 194–199, public/js/actions.js 518, 587 |
| Nút cuối kết quả mặt bằng, 3D, chi phí | Nhờ chuyên gia xem mặt bằng này, Nhờ KTS dựng đúng nhà bạn, Nhận báo giá thật từ nhà thầu, Tìm chuyên gia hỗ trợ tôi. Kết quả phong cách đã có nhánh riêng cho Flexfit | public/js/cta.js 19–28, 49–50 |
| Ảnh 3D | Mặt bằng mới do KTS vẽ, Đăng nhập để JEGA dựng ảnh 3D, Gửi kèm cho KTS | public/js/flows/render.js 71, 153, 190, 194 |
| Combo, bài toán cho thuê | Muốn thiết kế riêng? Tìm KTS | public/js/flows/combo.js 1135 |
| Thử đồ, báo giá khi đồng bộ chưa xong | Yêu cầu đang chờ đồng bộ với JEGA | public/js/flows/tryon.js 184 |
| Hồ sơ nhà, trạng thái yêu cầu | JEGA đang tìm đơn vị khác, JEGA xử lý, mẹo tìm KTS cho từng hồ sơ | public/js/flows/home.js 267, 283, 314 |
| Hành trình, trạng thái dữ liệu | Chưa gửi nhu cầu tới chuyên gia, JEGA chưa kiểm tra, JEGA đoán | public/js/store.js 242–266, public/js/ui.js 29 |
| Tóm tắt tải về | Trên JEGA Living, CÂU HỎI CHO KTS | public/js/flows/brief.js 39, 60, 65 |
| Chia sẻ | Xem trên JEGA Living, living.jega.asia | public/js/share.js 8, 82 |
| Hỗ trợ | JEGA có thể giúp gì, Chưa hài lòng với chuyên gia, JEGA sẽ gọi lại | public/js/help.js 11–29 |
| Phong thủy | Nhờ chuyên gia chọn ngày đẹp | public/js/flows/homemap.js 54 |
| Đồng bộ nhiều thiết bị | JEGA sẽ lưu bản sao để khôi phục | public/js/app.js 200 |
| Email voucher combo | Mã voucher … ưu đãi combo — JEGA Living | server/v1/combo.mjs 568 |

## Cần phân biệt trước khi sửa

- Logo Flexfit by JEGA Living và chân trang Powered by JEGA Living là phần ghi nhận thương hiệu.
- Cần xác nhận đơn vị vận hành, địa chỉ liên hệ và điều khoản trước khi chỉnh thông tin pháp lý.
- Luồng dùng chung có thể bị ẩn trên Flexfit gồm danh bạ, bóc tách, chat, JEGA Pro, email đăng nhập và màn quản trị. Xem public/js/flows/directory.js, public/js/flows/boq.js, public/js/app.js, public/js/flows/home.js 343–344 và server/v1/auth.mjs 246.
- Không đổi hàng loạt khóa lưu trữ, tên trường API, mã định danh, URL tài nguyên hoặc địa chỉ nhận email.
- Chưa kiểm tra chữ nằm trong từng ảnh, dữ liệu động của khách hay email gửi thật.
