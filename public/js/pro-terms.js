// Điều khoản dịch vụ & SLA cho đối tác JEGA Pro. Đối tác phải tích cam kết mới gửi duyệt hồ sơ / mở liên hệ khách.
// Sửa nội dung có ý nghĩa → tăng TERMS_VERSION: mọi đối tác phải đọc và cam kết lại (server so phiên bản đã lưu).
import { TIERS, GRADES, MIN_COST, priceAt } from './lead-price.js';

export const TERMS_VERSION = '2026-11-17';
export const TERMS_TITLE = 'Điều khoản dịch vụ & cam kết SLA — JEGA Pro';
export const TERMS_AGREE = 'Tôi đã đọc và cam kết thực hiện Điều khoản dịch vụ & SLA phản hồi khách của JEGA Pro.';

const priceLine = () => TIERS.map((t) => `${t.label.toLowerCase()}: ${GRADES.slice().reverse().map((g) => `hạng ${g.id} ${priceAt(t, g.id)}`).join(', ')}`).join('; ');

// [tiêu đề, các ý]. slaHours lấy từ server (mặc định 4).
export const termsSections = (slaHours = 4) => [
  ['1. Vai trò của JEGA', [
    'JEGA Living giới thiệu chủ nhà có nhu cầu tới kiến trúc sư, nhà thầu, nhà cung cấp (gọi chung là đối tác). Hợp đồng thiết kế, thi công, cung cấp ký trực tiếp giữa đối tác và khách; đối tác tự chịu trách nhiệm về chất lượng, tiến độ, bảo hành của mình.',
  ]],
  ['2. Hồ sơ và xác minh', [
    'Thông tin, ảnh công trình, hồ sơ năng lực, giấy tờ đối tác cung cấp là thật, đúng của đơn vị mình hoặc đơn vị có quyền sử dụng.',
    'Hồ sơ chỉ hiển thị cho khách sau khi JEGA xác minh. JEGA có thể yêu cầu bổ sung, tạm ẩn hoặc gỡ hồ sơ khi thông tin sai lệch, hết hiệu lực hoặc có phản ánh vi phạm.',
  ]],
  ['3. Cam kết phản hồi khách (SLA)', [
    `Phản hồi khách trong ${slaHours} giờ làm việc kể từ lúc được giao yêu cầu hoặc đăng ký nhận lead. Giờ làm việc: thứ 2–thứ 6 8:00–17:30, thứ 7 8:00–12:00; không tính chủ nhật và ngày lễ.`,
    'Phản hồi được tính khi đối tác gửi tin cho khách trên JEGA hoặc bấm "Đã gọi khách" sau khi đã liên hệ thật.',
    'Quá hạn: đối tác mất lượt nhận khách đó (JEGA chuyển cho đơn vị khác), bị ghi một lần trễ hạn và giảm thứ tự ưu tiên khi JEGA chọn đơn vị cho khách.',
    'Cập nhật đúng tiến độ với từng khách (đã liên hệ, đang tư vấn/báo giá, ký hợp đồng hoặc không thành) để khách và JEGA theo dõi.',
  ]],
  ['4. Credit và giá mở liên hệ', [
    `Xem nhu cầu khách miễn phí; dùng credit khi mở số điện thoại/email/địa chỉ của khách. Giá theo ngân sách và hạng chất lượng hồ sơ khách, tối thiểu ${MIN_COST} credit (${priceLine()}). Giá được hiện trước khi bấm mở.`,
    'Mỗi khách chỉ trừ credit một lần; mở lại không trừ thêm. Credit đã dùng để mở liên hệ không hoàn lại, trừ khi JEGA xác nhận thông tin liên hệ của khách bị sai.',
  ]],
  ['5. Bảo vệ thông tin khách', [
    'Chỉ dùng thông tin khách để tư vấn, báo giá đúng nhu cầu khách đã gửi. Không bán, chia sẻ cho bên thứ ba, không đưa vào danh sách quảng cáo, không liên hệ tiếp khi khách đã từ chối.',
    'Tuân thủ quy định pháp luật Việt Nam về bảo vệ dữ liệu cá nhân.',
  ]],
  ['6. Ứng xử với khách', [
    'Tư vấn, báo giá trung thực, rõ hạng mục; không gây sức ép, không đòi khách đặt cọc khi chưa có thỏa thuận bằng văn bản.',
    'Khi khách phản ánh vi phạm, JEGA có thể tạm ẩn hồ sơ, ngừng giới thiệu khách hoặc khóa tài khoản trong lúc xem xét.',
  ]],
  ['7. Thay đổi điều khoản', [
    'Khi JEGA cập nhật điều khoản, đối tác được thông báo và cần xác nhận lại trước khi tiếp tục mở liên hệ khách.',
  ]],
];
