-- JEGA Living — lược đồ PostgreSQL (Neon). Chạy lại nhiều lần an toàn (idempotent).
-- Nguyên tắc:
--  * Khách chỉ đọc bảng công khai qua API của JEGA. SĐT/email đối tác nằm riêng ở pro_private, API khách không bao giờ select bảng này.
--  * Phần linh hoạt, còn đổi theo giao diện (facts, flows, rooms…) để jsonb; phần có quan hệ/đối soát (yêu cầu, credit) tách bảng.
--  * Không có RLS (Neon không có vai trò anon); quyền kiểm soát nằm ở lớp API.

-- gen_random_uuid() có sẵn từ PG13; pgcrypto chỉ là phòng hờ (môi trường không có extension thì bỏ qua).
do $$ begin create extension if not exists pgcrypto; exception when others then null; end $$;

create or replace function jega_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────── Khách & nhà ─────────
create table if not exists accounts (
  id                 uuid primary key default gen_random_uuid(),
  guest_id           text unique,                       -- phiên khách ẩn danh (trình duyệt)
  name               text,
  username           text,
  phone              text,
  email              text,
  marketing_consent  boolean not null default false,    -- đồng ý marketing tách riêng khỏi đồng ý gửi yêu cầu
  marketing_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists accounts_username_uidx on accounts (lower(username)) where username is not null;

create table if not exists homes (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references accounts(id) on delete cascade,
  name              text,
  facts             jsonb not null default '{}',        -- {key:{value,source,confidence,confirmed,at,note}}
  milestones        jsonb not null default '{}',        -- {id:{manual:'skipped'|'user_confirmed'}}
  flows             jsonb not null default '{}',        -- trạng thái làm dở từng luồng
  selected_results  jsonb not null default '{}',        -- {style:resultId, space:resultId…}
  state             jsonb not null default '{}',        -- rooms, variants, references (chưa ổn định → giữ jsonb)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index if not exists homes_account_idx on homes(account_id) where deleted_at is null;

create table if not exists home_docs (
  id           uuid primary key default gen_random_uuid(),
  home_id      uuid not null references homes(id) on delete cascade,
  name         text not null,
  mime         text,
  size_bytes   bigint,
  kind         text not null check (kind in ('plan','perspective','detail','schedule','photo')),
  storage_key  text,                                    -- khóa object storage riêng tư
  created_at   timestamptz not null default now()
);
create index if not exists home_docs_home_idx on home_docs(home_id);

-- Mỗi lần chạy một luồng tạo một phiên bản kết quả; thay đổi đầu vào không ghi đè (so basis để báo "Cần cập nhật").
create table if not exists home_results (
  id          uuid primary key default gen_random_uuid(),
  home_id     uuid not null references homes(id) on delete cascade,
  kind        text not null check (kind in ('needs','space','style','budget','tryon','boq')),
  n           int  not null,                            -- số phiên bản trong (home, kind)
  label       text,
  data        jsonb not null,
  basis       text,                                     -- hash đầu vào lúc tạo
  created_at  timestamptz not null default now(),
  unique (home_id, kind, n)
);

create table if not exists home_changelog (
  id         bigserial primary key,
  home_id    uuid not null references homes(id) on delete cascade,
  at         timestamptz not null default now(),
  label      text not null,
  target     text,
  via        text check (via in ('chat','button')),
  undoable   boolean not null default false
);
create index if not exists home_changelog_home_idx on home_changelog(home_id, at desc);

create table if not exists chat_messages (
  id       bigserial primary key,
  home_id  uuid not null references homes(id) on delete cascade,
  role     text not null check (role in ('user','assistant','note')),
  content  jsonb not null,
  at       timestamptz not null default now()
);
create index if not exists chat_messages_home_idx on chat_messages(home_id, id);

-- ───────── Đối tác (KTS / nhà thầu / NCC) ─────────
create table if not exists pros (
  id           text primary key,                        -- 'ex-<id>' (cào) hoặc 'pro-<uuid>' (tự tạo qua JEGA Pro)
  source       text not null check (source in ('directory','pro')),
  name         text not null,
  avatar       text,
  roles        text[] not null default '{}',
  fields       text[] not null default '{}',
  types        text[] not null default '{}',            -- architect | contractor | supplier…
  province     text,
  areas        text[] not null default '{}',
  styles       text[] not null default '{}',
  home_types   text[] not null default '{}',
  budget       jsonb,
  projects_done int default 0,
  bio          text,
  is_company   boolean not null default false,
  verified     boolean not null default false,          -- directory: hồ sơ nguồn xác thực; pro: JEGA xác minh
  consulting   boolean not null default false,
  portfolio    jsonb not null default '[]',             -- chỉ source='pro'
  published    boolean not null default true,
  claimed_at   timestamptz,
  posts        int default 0,
  views        int default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists pros_province_idx on pros(province) where published;
create index if not exists pros_types_idx    on pros using gin(types);
create index if not exists pros_areas_idx    on pros using gin(areas);
create index if not exists pros_styles_idx   on pros using gin(styles);

create table if not exists pro_projects (
  id          text primary key,
  pro_id      text not null references pros(id) on delete cascade,
  title       text not null,
  year        int,
  area_m2     numeric,
  home_types  text[] not null default '{}',
  house_name  text,
  cover       text,
  sort        int not null default 0
);
create index if not exists pro_projects_pro_idx on pro_projects(pro_id, sort);

-- CHỈ server (API nội bộ) được đọc. Không bao giờ trả ra giao diện khách.
create table if not exists pro_private (
  pro_id          text primary key references pros(id) on delete cascade,
  phone           text,
  phone_e164      text,
  phone_kind      text check (phone_kind in ('mobile','landline')),
  phones_all      text[] not null default '{}',
  emails          text[] not null default '{}',
  address         text,
  website         text,
  facebook        text,
  origin_url      text,
  scraped_at      timestamptz,
  contact_status  text not null default 'chua_lien_he'
                  check (contact_status in ('chua_lien_he','da_lien_he','dong_y','tu_choi','sai_so')),
  consent         boolean,
  consent_at      timestamptz,
  note            text
);

-- Mã sửa hồ sơ cho Pro tự xuất bản (chỉ lưu băm SHA-256) — tạm thay cho đăng nhập/OTP.
alter table pro_private add column if not exists edit_token_hash text;

-- ───────── Yêu cầu tư vấn / báo giá ─────────
create table if not exists requests (
  id            uuid primary key default gen_random_uuid(),
  home_id       uuid not null references homes(id) on delete cascade,
  kind          text not null,                          -- consult | quote | …
  status        text not null default 'sent',
  items         jsonb not null default '[]',            -- bản chụp danh mục lúc gửi (hoàn tác không đụng tới)
  items_hash    text,
  scope         jsonb not null default '{}',            -- {facts, docs, contact}
  contact       jsonb,                                  -- null nếu không chia sẻ liên hệ
  consent_at    timestamptz not null,
  consent_text  text not null,                          -- nguyên văn đồng ý
  deadline      timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists requests_home_idx on requests(home_id, created_at desc);

create table if not exists request_recipients (
  request_id   uuid not null references requests(id) on delete cascade,
  pro_id       text not null references pros(id),
  status       text not null default 'pending',         -- pending | viewed | responded | declined
  notified_at  timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (request_id, pro_id)
);
create index if not exists request_recipients_pro_idx on request_recipients(pro_id, status);

create table if not exists request_responses (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null,
  pro_id      text not null,
  body        jsonb not null,                           -- nội dung báo giá/tư vấn do đối tác tự soạn
  amount_vnd  bigint,                                   -- null nếu chưa báo số
  at          timestamptz not null default now(),
  foreign key (request_id, pro_id) references request_recipients(request_id, pro_id) on delete cascade
);

-- ───────── JEGA Pro: credit & mở khóa lead ─────────
create table if not exists credit_ledger (
  id             bigserial primary key,
  pro_id         text not null references pros(id),
  delta          int  not null,                         -- + nạp/tặng, − tiêu
  reason         text not null,
  ref            text,
  idem_key       text unique,                           -- chống ghi trùng khi thử lại
  balance_after  int  not null check (balance_after >= 0),
  at             timestamptz not null default now()
);
create index if not exists credit_ledger_pro_idx on credit_ledger(pro_id, id desc);

create table if not exists lead_unlocks (
  pro_id      text not null references pros(id),
  request_id  uuid not null references requests(id) on delete cascade,
  ledger_id   bigint references credit_ledger(id),
  at          timestamptz not null default now(),
  primary key (pro_id, request_id)
);
-- Báo lead sai (JL-31): đối tác báo trong 48 giờ sau khi mở → admin duyệt → hoàn credit (credit_ledger reason 'lead_refund').
alter table lead_unlocks add column if not exists report_reason text;
alter table lead_unlocks add column if not exists report_note text;
alter table lead_unlocks add column if not exists reported_at timestamptz;
alter table lead_unlocks add column if not exists report_status text;           -- pending | refunded | rejected
alter table lead_unlocks add column if not exists report_reviewed_at timestamptz;
alter table lead_unlocks add column if not exists report_reviewed_by uuid references accounts(id) on delete set null;

-- Đơn nạp credit qua QR PayOS (server/v1/topup.mjs). Đã trả → 1 dòng credit_ledger reason 'payos_topup', idem 'payos:<order_code>'.
create table if not exists credit_orders (
  order_code      bigint primary key,                   -- mã đơn gửi PayOS (duy nhất trên kênh thanh toán)
  pro_id          text not null references pros(id),
  account_id      uuid references accounts(id),
  pack            text not null,                        -- basic | vip | premium (public/js/credit-packs.js)
  credits         int  not null,
  amount_vnd      bigint not null,                      -- số tiền phải trả (đã trừ chiết khấu)
  status          text not null default 'pending',      -- pending | paid | cancelled | expired
  payment_link_id text,
  checkout_url    text,
  qr_code         text,                                 -- chuỗi VietQR PayOS trả về
  bin             text,
  account_number  text,
  account_name    text,
  description     text,
  expires_at      timestamptz not null,                 -- QR hiệu lực 4 giờ
  paid_at         timestamptz,
  paid_vnd        bigint,
  ledger_id       bigint references credit_ledger(id),
  via             text,                                 -- webhook | poll | admin
  raw             jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists credit_orders_pro_idx on credit_orders(pro_id, created_at desc);

-- ───────── Đo lường ─────────
create table if not exists events (
  id          bigserial primary key,
  account_id  uuid references accounts(id) on delete set null,
  home_id     uuid references homes(id) on delete set null,
  name        text not null,                            -- open | value | save | send | skip …
  props       jsonb not null default '{}',
  at          timestamptz not null default now()
);
create index if not exists events_name_at_idx on events(name, at desc);

-- ───────── updated_at tự động ─────────
do $$
declare t text;
begin
  foreach t in array array['accounts','homes','pros','requests','request_recipients'] loop
    execute format('drop trigger if exists %I on %I', t||'_touch', t);
    execute format('create trigger %I before update on %I for each row execute function jega_touch()', t||'_touch', t);
  end loop;
end $$;


-- ═════════ v2 (11/2026): tài khoản, phiên đăng nhập, đối tác nhận hồ sơ, SLA, quản trị ═════════
-- accounts dùng chung cho khách, đối tác và admin; vai trò ở cột roles. Khách chưa đăng nhập = tài khoản khách (guest_id), đăng nhập email thì gộp vào.
alter table accounts add column if not exists email_verified_at timestamptz;
alter table accounts add column if not exists roles text[] not null default '{customer}';
alter table accounts add column if not exists last_login_at timestamptz;
alter table accounts add column if not exists disabled_at timestamptz;
create unique index if not exists accounts_email_uidx on accounts (lower(email)) where email is not null;

-- Mã đăng nhập 6 số gửi qua email (chỉ lưu băm), hết hạn 10 phút, tối đa 5 lần thử.
create table if not exists login_codes (
  id          bigserial primary key,
  email       text not null,
  code_hash   text not null,
  ip          text,
  attempts    int  not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists login_codes_email_idx on login_codes (lower(email), created_at desc);
create index if not exists login_codes_ip_idx on login_codes (ip, created_at desc);
-- Đăng nhập khách bằng mã Zalo (11/2026): mã gắn SĐT, tài khoản xác thực SĐT. Mỗi SĐT đã xác thực chỉ 1 tài khoản.
alter table login_codes add column if not exists phone text;
alter table login_codes alter column email drop not null;
alter table login_codes add column if not exists code_cipher text,
  add column if not exists zalo_sent_at timestamptz,
  add column if not exists sms_sends int not null default 0,
  add column if not exists sms_last_sent_at timestamptz;
create index if not exists login_codes_phone_idx on login_codes (phone, created_at desc);
alter table accounts add column if not exists phone_verified_at timestamptz;
create unique index if not exists accounts_phone_verified_uidx on accounts (phone) where phone_verified_at is not null;
-- Token Zalo OA (refresh token chỉ dùng 1 lần → lưu cặp token mới nhất). Token mã hóa AES-256-GCM ("enc:v1:…");
-- lock_until/lock_owner = khóa gia hạn 30 giây; seed_hash = băm refresh token trong biến môi trường (đổi → nạp lại).
create table if not exists zalo_tokens (id int primary key default 1, access_token text, refresh_token text, expires_at timestamptz, updated_at timestamptz not null default now(),
  seed_hash text, lock_until timestamptz, lock_owner text, refreshed_at timestamptz, fail_count int not null default 0, last_error text, last_alert_at timestamptz);

-- Phiên đăng nhập: cookie httpOnly giữ token ngẫu nhiên, bảng chỉ lưu băm SHA-256 của token.
create table if not exists sessions (
  id            text primary key,
  account_id    uuid not null references accounts(id) on delete cascade,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  last_seen_at  timestamptz,
  ip            text,
  ua            text,
  admin_login   boolean not null default false,
  revoked_at    timestamptz
);
create index if not exists sessions_account_idx on sessions(account_id);

-- Tài khoản nào quản lý hồ sơ đối tác nào (KTS/nhà thầu/NCC). Hồ sơ cào chưa ai nhận = không có dòng ở đây.
create table if not exists pro_members (
  pro_id      text not null references pros(id) on delete cascade,
  account_id  uuid not null references accounts(id) on delete cascade,
  role        text not null default 'owner' check (role in ('owner','staff')),
  created_at  timestamptz not null default now(),
  primary key (pro_id, account_id)
);
create index if not exists pro_members_account_idx on pro_members(account_id);

alter table pros add column if not exists sla_misses   int not null default 0;     -- số lần trễ SLA 4 giờ làm việc → giảm điểm uy tín
alter table pros add column if not exists responses    int not null default 0;     -- số lần phản hồi khách đúng hạn
alter table pros add column if not exists profile      jsonb not null default '{}'; -- phần hồ sơ Pro tự soạn (điểm mạnh, catalog…)
alter table pros add column if not exists hidden_reason text;                      -- vì sao admin ẩn hồ sơ
alter table pros add column if not exists verified_at  timestamptz;

-- Lời mời nhận hồ sơ (admin gửi tới email KTS cung cấp). Chỉ lưu băm token.
create table if not exists pro_claims (
  id          uuid primary key default gen_random_uuid(),
  pro_id      text not null references pros(id) on delete cascade,
  email       text not null,
  token_hash  text not null unique,
  created_by  uuid references accounts(id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  used_by     uuid references accounts(id)
);

-- Nhà của khách: khóa phía trình duyệt để đồng bộ nhiều lần không tạo trùng.
alter table homes add column if not exists client_key text;
create unique index if not exists homes_client_uidx on homes(account_id, client_key);

-- Yêu cầu: consult (gửi 1 đơn vị) | quote (bóc tách gửi NCC) | lead (đăng nhu cầu tìm người làm, 3 phương án).
alter table requests add column if not exists account_id    uuid references accounts(id);
alter table requests add column if not exists code          text;
alter table requests add column if not exists mode          text;      -- lead: self | jega | open
alter table requests add column if not exists partner_type  text;      -- architect | contractor
alter table requests add column if not exists lead          jsonb;     -- {city,budget,style} dùng để xếp hạng/ghép
alter table requests add column if not exists credits_cost  int;
alter table requests add column if not exists note          text;
create unique index if not exists requests_code_uidx on requests(code) where code is not null;
create index if not exists requests_kind_idx on requests(kind, created_at desc);

-- Người nhận: SLA 4 giờ làm việc tính từ lúc được giao (notified_at) đến phản hồi đầu tiên (responded_at).
-- sla_owner='pro' khi đối tác đã có tài khoản; 'jega' khi hồ sơ chưa ai nhận → đội JEGA phải liên hệ thay, không trừ uy tín đối tác.
alter table request_recipients add column if not exists deadline_at   timestamptz;
alter table request_recipients add column if not exists responded_at  timestamptz;
alter table request_recipients add column if not exists sla_owner     text not null default 'pro';
alter table request_recipients add column if not exists item_ids      text[] not null default '{}';
alter table request_recipients add column if not exists source        text;      -- direct | chosen | jega | registered
alter table request_recipients add column if not exists closed_reason text;
create index if not exists request_recipients_due_idx on request_recipients(deadline_at) where status = 'pending';

-- Dòng thời gian của yêu cầu (gửi, giao, phản hồi, trễ SLA, từ chối…), dùng cho admin và khách.
create table if not exists request_events (
  id          bigserial primary key,
  request_id  uuid not null references requests(id) on delete cascade,
  pro_id      text,
  actor       uuid,
  kind        text not null,
  detail      jsonb not null default '{}',
  at          timestamptz not null default now()
);
create index if not exists request_events_req_idx on request_events(request_id, id);

-- Nhật ký thao tác nhạy cảm (xem SĐT đối tác, sửa hồ sơ, cấp credit, đổi vai trò…).
create table if not exists audit_log (
  id      bigserial primary key,
  actor   uuid references accounts(id) on delete set null,
  action  text not null,
  target  text,
  detail  jsonb not null default '{}',
  ip      text,
  at      timestamptz not null default now()
);
create index if not exists audit_log_at_idx on audit_log(at desc);

-- Lộ trình với từng đơn vị nhận (public/js/stages.js): sent → seen → contacted → consulting → won | lost.
-- stage_log: {stage: thời điểm} để khách và đối tác thấy mốc từng bước.
alter table request_recipients add column if not exists stage     text not null default 'sent';
alter table request_recipients add column if not exists stage_log jsonb not null default '{}';
update request_recipients rr set
    stage = case when rr.responded_at is not null then 'contacted' when exists (select 1 from lead_unlocks u where u.request_id = rr.request_id and u.pro_id = rr.pro_id) then 'seen' else 'sent' end,
    stage_log = jsonb_strip_nulls(jsonb_build_object('sent', to_json(rr.notified_at), 'contacted', to_json(rr.responded_at),
      'seen', (select to_json(u.at) from lead_unlocks u where u.request_id = rr.request_id and u.pro_id = rr.pro_id)))
  where rr.stage_log = '{}'::jsonb;

-- Link chia sẻ kết quả (/s/<id>): bản chụp HTML màn kết quả + ảnh riêng của khách (data:image). Xem server/v1/share.mjs.
create table if not exists shares (
  id          text primary key,
  kind        text not null,
  title       text,
  description text,
  html        text not null,
  images      jsonb not null default '[]',
  account_id  uuid,
  ip_hash     text,
  views       int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists shares_ip_idx on shares(ip_hash, created_at desc);

-- Token thật của mỗi lần gọi AI + tiền quy theo đơn giá (server/usage.mjs). visitor = mã băm IP, không lưu IP gốc, không lưu nội dung.
create table if not exists ai_usage (
  id            bigserial primary key,
  at            timestamptz not null default now(),
  route         text not null,
  step          text,
  provider      text not null,
  model         text,
  ok            boolean not null default true,
  visitor       text,
  tok_in        int not null default 0,
  tok_cached    int not null default 0,
  tok_img_in    int not null default 0,
  tok_out       int not null default 0,
  tok_img_out   int not null default 0,
  tok_reasoning int not null default 0,
  cost_usd      numeric(12,6)
);
create index if not exists ai_usage_at_idx on ai_usage(at desc);
create index if not exists ai_usage_visitor_idx on ai_usage(visitor, at desc);

-- Báo cáo vi phạm CSP ở chế độ chỉ ghi nhận (server/csp-report.mjs), gộp theo ngày. Không lưu IP hay dữ liệu cá nhân.
create table if not exists csp_reports (
  day        date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  directive  text not null,
  blocked    text not null,
  page       text not null,
  n          int  not null default 1,
  sample     text,
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  primary key (day, directive, blocked, page)
);

-- Mật khẩu = mã 6 số khách dùng để đăng nhập gần nhất (băm scrypt "salt:hex"); khóa 15 phút sau 8 lần sai (11/2026).
alter table accounts add column if not exists password_hash text;
alter table accounts add column if not exists pw_fails int not null default 0;
alter table accounts add column if not exists pw_locked_until timestamptz;

-- ═════════ 11/2026: JEGA Pro xác minh trước khi hiển thị, nhiều ảnh mỗi công trình, tài liệu xác minh lên server ═════════
-- Hồ sơ đối tác tự đăng ký (source='pro') chỉ hiện cho khách khi JEGA đã xác minh (verified). Hồ sơ danh bạ giữ nguyên.
-- verify_status: none (chưa gửi) | pending (chờ JEGA) | approved | rejected (cần bổ sung, lý do ở verify_note).
alter table pros add column if not exists verify_status text not null default 'none';
alter table pros add column if not exists verify_note text;
alter table pros add column if not exists verify_requested_at timestamptz;
update pros set verify_status = 'approved' where verified and verify_status = 'none';
update pros set verify_status = 'pending', verify_requested_at = coalesce(verify_requested_at, now()) where source = 'pro' and published and not verified and verify_status = 'none';
-- Thông tin nội bộ đối tác tự khai (khách không thấy): mã số thuế, ghi chú gửi JEGA.
alter table pro_private add column if not exists tax_code text;
alter table pro_private add column if not exists pro_note text;
-- Cam kết Điều khoản dịch vụ & SLA (public/js/pro-terms.js): phiên bản đã đồng ý + lúc đồng ý. Đổi phiên bản → phải đồng ý lại.
alter table pro_private add column if not exists terms_version text;
alter table pro_private add column if not exists terms_at timestamptz;

-- Ảnh hồ sơ đối tác (công trình, logo, bìa) — ảnh công khai, đã nén ở trình duyệt, phục vụ qua /api/v1/media/<id>.
create table if not exists pro_media (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid references accounts(id) on delete cascade,
  mime        text not null,
  data        text not null,                            -- base64
  bytes       int,
  created_at  timestamptz not null default now()
);
create index if not exists pro_media_account_idx on pro_media(account_id);

-- Tài liệu xác minh (hồ sơ năng lực, ĐKKD…) — RIÊNG TƯ: chỉ chủ hồ sơ và admin mở được.
-- pro_id null khi đối tác tải trước lúc tạo hồ sơ; gắn vào hồ sơ ngay khi hồ sơ được tạo.
create table if not exists pro_docs (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid references accounts(id) on delete set null,
  pro_id       text references pros(id) on delete cascade,
  kind         text not null default 'capability' check (kind in ('capability','license','other')),
  name         text not null,
  mime         text not null,
  data         text not null,                           -- base64
  bytes        int,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  note         text,
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz,
  reviewed_by  uuid references accounts(id) on delete set null
);
create index if not exists pro_docs_pro_idx on pro_docs(pro_id, created_at desc);
create index if not exists pro_docs_account_idx on pro_docs(account_id);

-- Project workspace snapshots, private file chunks and durable copilot operations.
create table if not exists workspaces (
  account_id uuid not null references accounts(id), project_key text not null,
  revision integer not null default 1, state jsonb not null,
  updated_at timestamptz not null default now(), primary key(account_id,project_key)
);
create table if not exists workspace_files (
  account_id uuid not null references accounts(id), project_key text not null, file_id text not null,
  part integer not null check(part >= 0), parts integer not null check(parts between 1 and 64),
  mime text not null, data bytea not null, digest text not null,
  primary key(account_id,project_key,file_id,part)
);
create table if not exists workspace_links (
  digest text primary key, account_id uuid not null references accounts(id), project_key text not null,
  file_id text not null, expires_at timestamptz not null
);
create index if not exists workspace_links_expiry on workspace_links(expires_at);
create table if not exists personal_preferences (
  account_id uuid primary key references accounts(id), revision integer not null default 1,
  preferences jsonb not null default '[]'
);
create table if not exists workspace_jobs (
  account_id uuid not null references accounts(id), id text not null, project_key text not null,
  kind text not null, state text not null, input jsonb not null, input_hash text not null,
  output jsonb, message text, created_at timestamptz not null default now(), finished_at timestamptz,
  primary key(account_id,id), unique(id)
);
create index if not exists workspace_jobs_account_created on workspace_jobs(account_id,created_at desc);

-- ═════════ Đối tác white-label (11/2026): living.jega.asia/<slug> — server/partners.mjs (cũng tự tạo khi chạy) ═════════
create table if not exists partners (slug text primary key, config jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists partner_members (partner_slug text not null references partners(slug) on delete cascade, account_id uuid not null references accounts(id) on delete cascade, role text not null default 'admin', created_at timestamptz not null default now(), primary key (partner_slug, account_id));
alter table accounts add column if not exists first_source text;
alter table homes add column if not exists source text;
alter table requests add column if not exists partner text;
create index if not exists requests_partner_idx on requests (partner, created_at desc) where partner is not null;
create index if not exists homes_source_idx on homes (source) where source is not null;

-- Cổng đối tác white-label #/pro/<slug> (server/v1/portal.mjs): giai đoạn chăm sóc + ghi chú của đối tác cho từng khách.
create table if not exists partner_leads (partner_slug text not null references partners(slug) on delete cascade,
  home_id uuid not null references homes(id) on delete cascade, stage text not null default 'moi', note text,
  updated_by uuid references accounts(id) on delete set null, updated_at timestamptz not null default now(), primary key (partner_slug, home_id));
create index if not exists accounts_first_source_idx on accounts (first_source) where first_source is not null;
-- Chi phí AI theo đối tác (C3): lượt gọi từ trang /<slug> ghi kèm slug.
alter table ai_usage add column if not exists partner text;
create index if not exists ai_usage_partner_idx on ai_usage(partner, at desc) where partner is not null;

-- ═════════ Nhánh "Trọn gói, dọn vào ngay" — Combo nội thất & Voucher (11/2026) ═════════
create table if not exists app_settings (
  key        text primary key,
  value      jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists combo_sets (
  id                 text primary key,
  supplier_key       text not null,
  supplier_name      text,
  room               text not null check (room in ('khach','ngu','an','tam')),
  name               text not null,
  image              text,
  images             jsonb not null default '[]',
  items              jsonb not null default '[]',       -- [{name, qty, size, material, color}]
  price_vnd          bigint,
  list_price_vnd     bigint,
  price_checked_at   date,
  tier               text check (tier in ('tiet_kiem','tieu_chuan','thoai_mai')),
  tier_override      text check (tier_override in ('tiet_kiem','tieu_chuan','thoai_mai')),
  delivery_days      int not null default 7,
  source_url         text,
  description        text,
  status             text not null default 'live' check (status in ('draft','pending','live','hidden','rejected')),
  reject_reason      text,
  created_by         text not null default 'admin' check (created_by in ('admin','ncc')),
  created_by_account uuid references accounts(id) on delete set null,
  reviewed_by        uuid references accounts(id) on delete set null,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists combo_sets_supplier_idx on combo_sets(supplier_key, status);
create index if not exists combo_sets_room_idx on combo_sets(room, status);

create table if not exists combo_bundles (
  id                 text primary key,
  supplier_key       text not null,
  supplier_name      text,
  unit_type          text not null check (unit_type in ('studio','1pn','2pn','3pn')),
  set_ids            text[] not null default '{}',
  addon_set_ids      text[] not null default '{}',
  tier               text check (tier in ('tiet_kiem','tieu_chuan','thoai_mai')),
  tier_override      text check (tier_override in ('tiet_kiem','tieu_chuan','thoai_mai')),
  name               text not null,
  delivery_days      int,
  status             text not null default 'live' check (status in ('draft','pending','live','hidden','rejected')),
  reject_reason      text,
  created_by         text not null default 'admin' check (created_by in ('admin','ncc')),
  created_by_account uuid references accounts(id) on delete set null,
  reviewed_by        uuid references accounts(id) on delete set null,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists combo_bundles_unit_idx on combo_bundles(unit_type, status);

create table if not exists combo_vouchers (
  id         uuid primary key default gen_random_uuid(),
  scope      text not null check (scope in ('set','bundle','supplier')),
  ref_id     text not null,
  kind       text not null check (kind in ('amount','percent','pending')),
  value      numeric not null default 0,
  conditions text,
  valid_days int not null default 30,
  set_by     text not null default 'admin' check (set_by in ('ncc','admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists combo_vouchers_ref_idx on combo_vouchers(scope, ref_id) where active;

create table if not exists voucher_codes (
  code             text primary key,                    -- JG-XXXXXX duy nhất
  voucher_id       uuid references combo_vouchers(id) on delete set null,
  bundle_id        text references combo_bundles(id) on delete set null,
  set_id           text references combo_sets(id) on delete set null,
  addon_set_id     text,
  supplier_key     text,
  request_id       uuid references requests(id) on delete set null,
  phone_hash       text not null,                       -- chống trùng cùng SĐT + cùng combo trong 30 ngày
  customer_name    text,
  combo_name       text,
  voucher_snapshot jsonb not null default '{}',
  issued_at        timestamptz not null default now(),
  expires_at       timestamptz not null,
  redeemed_at      timestamptz,
  redeemed_by      uuid references accounts(id) on delete set null
);
alter table voucher_codes add column if not exists ip_hash text;  -- chặn spam: tối đa 10 mã mới / IP / giờ
create index if not exists voucher_codes_dedup_idx on voucher_codes(phone_hash, issued_at desc);
create index if not exists voucher_codes_ip_idx on voucher_codes(ip_hash, issued_at desc);
create index if not exists voucher_codes_supplier_idx on voucher_codes(supplier_key, issued_at desc);

create table if not exists rent_reference (
  province           text not null,
  unit_type          text not null check (unit_type in ('studio','1pn','2pn','3pn')),
  empty_rent_vnd     bigint,
  furnished_rent_vnd bigint,
  note               text,
  updated_by         uuid references accounts(id) on delete set null,
  updated_at         timestamptz not null default now(),
  primary key (province, unit_type)
);
