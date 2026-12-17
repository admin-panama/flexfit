# Thư viện bên thứ ba (chép về, ghim phiên bản)

Trước 16/11/2026 các tệp này được tải từ trang ngoài lúc chạy. Nay phục vụ từ chính JEGA để mã lạ không thể chen vào
(audit P04). Muốn nâng phiên bản: tải tệp mới vào thư mục có số phiên bản mới, đổi đường dẫn trong mã, cập nhật bảng dưới.

| Tệp | Nguồn gốc | SHA-256 |
|---|---|---|
| `lottie-5.12.2/lottie.min.js` | cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/ (khớp SRI cdnjs công bố) | a0757321f974527bda3cc2593bf56cc7ffe4578421249ced6ae49ffb1c529f90 |
| `pdfjs-4.0.379/pdf.min.mjs` | cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/ | 61c2ab9c464aabd52ae06ed7d175949c78f2b476cf477cab55a80ae9a6ce12d2 |
| `pdfjs-4.0.379/pdf.worker.min.mjs` | như trên | c0408d13d3a128743ea53b0162205487c27ad8312bef6b97eb5b4a07e27395c3 |
| `qrcode-generator-1.4.4/qrcode.min.js` | cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/ | 164fc2c1c9eaf0a03aa8dfdb855e82e41a5c6922fbad8bb3238116207e26bef7 |
| `exceljs-4.4.0/exceljs.min.js` | cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/ | 7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9 |
| `xlsx-0.20.3/xlsx.mjs` | cdn.sheetjs.com/xlsx-0.20.3/package/ | 1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db |

Dùng ở: `public/js/wait.js` (hoạt cảnh màn chờ), `public/js/pdf-image.js` (đổi trang PDF thành ảnh), `public/js/actions.js` (đọc báo giá Excel ở bước Bóc tách), `public/js/boq-xlsx.js` (xuất bảng báo giá có ảnh — ExcelJS), `public/js/pro-live.js` (vẽ mã QR nạp credit).
