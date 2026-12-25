// Form liên hệ dùng chung cho mọi chỗ khách gửi thông tin tới chuyên gia (Tìm người làm, Nhờ tư vấn từ danh bạ/hồ sơ).
// Số điện thoại bắt buộc (cũng là SĐT Zalo nhận mã đăng nhập); email không bắt buộc.
// Chỉ MỘT ô đồng ý: vừa đồng ý gửi thông tin, vừa cho Flexfit liên hệ trực tiếp.
import * as S from './store.js';
import { net } from './api.js';
import { esc } from './ui.js';
import { LOCATIONS } from './data.js';

export const CONSENT_TEXT = 'Tôi đồng ý gửi thông tin trên và cho Flexfit liên hệ trực tiếp với tôi.';

export function knownPhone() {
  return [S.home().contactDraft?.phone, S.db.account.phone, net.me?.phone].find(okPhone) || '';
}
export function contactFields({ forcePhone = false, leadDetails = false, followUp = false } = {}) {
  const phone = (followUp && S.home().flows.experts.contact?.phone) || knownPhone();
  if (phone && !forcePhone) return '<input type="hidden" name="consent" value="on">';
  const a = {...S.db.account,...S.home().contactDraft}, email = a.email || net.me?.email || net.me?.contactEmail || '', referralCode = a.referralCode || net.me?.referralCode || '';
  const city = S.home().facts.location?.value;
  const cities = city && !LOCATIONS.includes(city) ? [city, ...LOCATIONS] : LOCATIONS;
  const inputs = `<div class="contact-fields">
    <label>${forcePhone ? 'Số điện thoại (bắt buộc)' : 'Số điện thoại (Zalo)'} <input name="phone" type="tel" inputmode="tel" autocomplete="tel" required pattern="[+]?[0-9 .]{9,16}" value="${esc(phone)}" placeholder="VD: 0912 345 678" data-msg="Bạn nhập số điện thoại để Flexfit gọi lại nhé."></label>
    <label>Tên <input name="name" autocomplete="name" value="${esc(a.name || '')}" placeholder="Anh/chị …"></label>
    ${leadDetails ? `<label>Nhà bạn ở tỉnh/thành nào?
      <select name="location"><option value="">Không bắt buộc</option>${cities.map(c => `<option ${city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
    <label>Email <input name="email" type="email" autocomplete="email" value="${esc(email)}" placeholder="Không bắt buộc"></label>
    <label>Mã giới thiệu <input name="referralCode" maxlength="64" autocomplete="off" value="${esc(referralCode)}" placeholder="Không bắt buộc (nếu có mã voucher)"></label>
  </div>`;

  const details = leadDetails ? `<label class="ff-note">Mô tả thêm
      <textarea name="note" rows="4" maxlength="1000" placeholder="Ví dụ: Căn hộ 75 m², 2 phòng ngủ, ngân sách 250 triệu đồng, muốn hoàn thiện trong 2 tháng."></textarea></label>
    <div class="ff-upload"><b>Ảnh/mặt bằng</b>
      <label class="ff-file"><span>Chọn tệp</span><input name="attachment" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-describedby="lead-file-help"></label>
      <span class="ff-filename" aria-live="polite">Chưa chọn tệp</span>
      <small id="lead-file-help">Không bắt buộc · JPG, PNG, WEBP hoặc PDF · tối đa 15 MB</small></div>` : '';
  return `${inputs}${details}
  <label class="check"><input type="checkbox" name="consent" required data-msg="Bạn tick ô đồng ý để gửi nhé."> ${CONSENT_TEXT}</label>`;
}

// Kiểm tra trước khi gửi: trả về câu nhắc nếu thiếu SĐT, rỗng nếu đủ.
// Cùng luật với server (server/v1/util.mjs phone): bỏ khoảng trắng/dấu chấm, số VN bắt đầu 0 hoặc +84, 9–11 chữ số sau đầu số.
export const okPhone = (v) => /^(\+?84|0)\d{8,10}$/.test(String(v || '').replace(/[^\d+]/g, ''));
export function contactMissing({ email, phone } = {}) {
  if (!okPhone(phone ?? knownPhone())) return 'Bạn nhập số điện thoại để Flexfit gọi lại nhé.';
  return '';
}
// Ghi thông tin vào tài khoản và trả về khối liên hệ gửi kèm yêu cầu. Thiếu SĐT → null.
export function saveContact({ name, email, phone, referralCode } = {}) {
  const a = S.db.account, t = (v) => (v == null ? '' : String(v).trim());
  if (t(email)) a.email = t(email);
  if (t(name)) a.name = t(name);
  if (t(referralCode)) a.referralCode = t(referralCode).slice(0, 64);
  phone ??= knownPhone();
  if (t(phone)) a.phone = t(phone);
  if(S.home().contactDraft)for(const [key,value] of Object.entries({name,email,phone,referralCode}))if(t(value))S.home().contactDraft[key]=t(value);
  S.persist();
  // Dự án/địa chỉ nằm trong hồ sơ nhà; gửi cùng phần liên hệ để đối tác chỉ thấy sau khi mở lead.
  const out = { name: a.name || null, phone: a.phone || net.me?.phone || null, email: a.email || net.me?.email || net.me?.contactEmail || null, referralCode: a.referralCode || net.me?.referralCode || null, address: S.home().facts.address?.value || null };
  return okPhone(out.phone) ? out : null;
}
