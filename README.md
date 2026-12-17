# Flexfit — white label chạy độc lập

Tách từ `admin-panama/JEGA-Living-Production`, nhánh `main`, commit `6114de9165936d2f746491de6401f6fad3ef9b3f`.

## Production

Site: https://flexfit-standalone.vercel.app

Vercel project `panamaai/flexfit-standalone` uses a dedicated Neon database. It contains public Flexfit configuration and 63 public projects; no production customer data was imported. The portal has no member yet: an owner's verified email must be explicitly granted access. Production has encrypted `GEMINI_API_KEY_PAID` and `MUSE_API_KEY` variables. Provider access has not been validated. Google sign-in remains unconfigured.

## Chạy trên máy

Yêu cầu Node.js 22.16+ (đã dùng Node 24 để kiểm tra).

```powershell
npm install
npm start
```

- Trang Flexfit: http://127.0.0.1:4321
- Cổng quản trị Flexfit: http://127.0.0.1:4321/flexfit/admin
- Tài khoản quản trị **chỉ dùng local**: `admin@flexfit.local`, mật khẩu `123456`.
- Có thể sao chép `.env.example` thành `.env.local` để đổi cổng hoặc thêm khóa AI.
- Dừng bằng Ctrl+C. Lần mở sau vẫn giữ dữ liệu trong `data/pglite/`.

## Phạm vi bản tách

Giữ giao diện, logo, màu sắc và công tắc tính năng Flexfit từ cấu hình công khai ngày 12/12/2026. Chat và bóc tách khối lượng tắt như trang gốc. Hồ sơ công khai Flexfit có 63 dự án. Catalog dùng snapshot có sẵn trong repo; ảnh từ nhà cung cấp bên ngoài vẫn cần Internet.

Frontend/backend dùng chung được giữ để các luồng Flexfit tiếp tục hoạt động. Mọi API của bản này được gắn vào Flexfit, đường quản trị JEGA và các đối tác khác bị chặn. Không sao chép dữ liệu tài khoản/khách hàng production. Production dùng database Neon riêng.

AI dựng ảnh, đọc mặt bằng và thử nội thất cần cấu hình nhà cung cấp; Google/Zalo và gửi email/SMS thật chưa được nối. Đăng nhập portal local dùng tài khoản thử ở trên. Email phát sinh khi chưa cấu hình dịch vụ chỉ được ghi vào console theo chế độ dev gốc.

## Các thư mục chính

- `config/`: cấu hình và hồ sơ Flexfit công khai; sửa cấu hình rồi khởi động lại.
- `public/`, `server/`, `server.mjs`: runtime tách từ JEGA.
- `scripts/start-local.mjs`, `server/flexfit-local.mjs`: khởi động và tạo dữ liệu local.
- `docs/`: nguồn gốc, quyết định và bàn giao.
- `.source/`: checkout gốc để đối chiếu, được bỏ qua bởi Git; ứng dụng không đọc thư mục này.

```powershell
npm run check
npm test
```

Deploy production qua project Vercel `panamaai/flexfit-standalone`; dùng `vercel --scope panamaai deploy --prod`.
