# Working memory

- Workspace: `D:\ff`; requested outcome: run the Flexfit white-label part of JEGA independently here.
- Upstream: https://github.com/admin-panama/JEGA-Living-Production, branch `main`, commit `6114de9165936d2f746491de6401f6fad3ef9b3f`.
- Upstream white-label shares the frontend and backend with JEGA. Partner configuration lives in the database, not Git.
- Public Flexfit configuration and profile were read from `https://living.jega.asia/flexfit` and its public experts API on 2026-12-12 (Asia/Bangkok). Snapshots are in `config/`.
- Flexfit: `ex-3373`, exclusive architects/contractors, color `#0b2b4c`, chat and BOQ disabled; 63 public portfolio projects.
- Standalone runtime uses shared modules, a single-partner request boundary, local PGlite persistence, and the catalog snapshot bundled upstream. No production customer data or secrets were copied.

## Deployment — 2026-12-12

- Vercel project `panamaai/flexfit-standalone` is live at https://flexfit-standalone.vercel.app. Last deployment `dpl_JAwhfYG9hd7ZEAkwUwpnYJpX6Ej6` reached `READY` on production.
- Production `DATABASE_URL` is configured as a sensitive Vercel environment variable. The supplied Neon DB received the idempotent shared schema and only the public Flexfit partner config/profile plus 63 portfolio projects and module settings. No customer, lead, session, or account records were imported; the unsafe local bootstrap login is not used in production.
- Vercel API routes pin all requests to `p=flexfit`; `/api/v1/*` rewrites to a dedicated handler because nested dynamic routes were not dispatched consistently by the catch-all. API IP handling accepts Vercel's forwarded IP when `req.socket` is absent.
- Verified production: `/` and `/flexfit` return 200, Flexfit brand asset returns 200, `/api/experts?p=flexfit` returns only one Flexfit profile, `/api/v1/site/modules` and `/api/v1/me` return 200, unauthorized `/api/v1/portal/flexfit` returns the expected 401, and another partner portal is blocked with 404.
- Portal administration has no production member yet. Add the owner's verified login email to `partner_members` before expecting `/flexfit/admin` to show protected customer leads. Google sign-in is not configured (`google:false`). AI provider keys also remain unset; paid AI flows need their own production secrets and live-provider verification.
- Build checker and upload rules were adjusted for the extracted deployment package. `npm run build` passed locally and in the Vercel build. The local PGlite account remains local-only.

## 2026-12-14 — Flexfit lead form update

The Flexfit-only form now asks for a required phone number, optional description, and optional image/floor-plan file. On this white-label page the lead is submitted through an anonymous guest session without OTP; generic JEGA expert requests still use the existing OTP gate. The server validates the phone and throttles repeated Flexfit leads by phone. Attachment data stays in the browser until a compressed copy is submitted with the lead.

## 2026-12-14 — Flexfit Combo white-label

Public Combo responses and the static fallback remove the MOHO word from customer-facing names, product descriptions and item text. A supplier row keyed internally as `moho` is labeled Flexfit in the customer UI; internal IDs and supplier keys remain unchanged for data relationships.

## 2026-12-14 — Flexfit product quote routing

Quotes from product search and try-on share the `quote` request API. When the request partner is Flexfit, the server assigns every quote to the Flexfit partner profile regardless of catalog supplier keys; the generic JEGA catalog keeps its supplier routing. The quote dialog identifies Flexfit as the recipient on this channel.

The product catalog in this flow defaults to the `Nội thất` category; clearing filters returns to that category. Users can still pick other categories from the filter.

On mobile, the Flexfit customer app keeps a `Gửi nhu cầu cho Flexfit` CTA fixed above the bottom tabs on customer screens, with scroll clearance so it does not cover workspace or chat content. It is not shown in partner/admin routes or desktop layout.

The experts flow name and journey milestone label also use `Gửi nhu cầu cho Flexfit`, so home resume cards do not revert to `Tìm chuyên gia`.

## 2026-12-14 — Theme preference

The Flexfit app includes a persistent light/dark toggle. The first visit follows the device preference, and a selected theme is stored per browser and applies to desktop and mobile customer/admin views. For UI updates, use the theme tokens for surfaces and text; maintain at least 4.5:1 text contrast in both themes.

- Flexfit brand color is `#0b2b4c`; keep standalone accents and home feature cards blue rather than inheriting JEGA pink. Dark mode uses a lighter blue variant for readable controls.

- On the Flexfit home page, “Nhận 3D miễn phí qua Zalo” remains the normal 2D-to-3D render flow. Keep the card visually enabled without login and preserve the render flow action.


- Flexfit header/nav uses the app's `/assets/brand/flexfit.webp` logo directly, rather than any stale JEGA logo stored in partner configuration. Shared JEGA routes keep their original brand logo.

- The in-page try-on popup is rendered by `public/tryon/living-space-experience.js`, separate from the app header. When changing its white-label branding, update both the home and editor logos there and bump the loader URL in `public/js/flows/tryon.js`.

- On Flexfit, removed the home-page “Tôi chưa biết bắt đầu từ đâu” entry, its chat quick suggestion, and its phrase-based route to the triage screen. Legacy `#/start` visits return to the home page; generic JEGA keeps the flow.

- Flexfit home feature cards do not show the decorative star badges; keep the shared JEGA feature badges unchanged.

- Verified-status badges (`.ex-ok`) should size to their text with `fit-content`, stay on one line, and avoid stretching across the profile row.

- In Flexfit's experts request form, a confirmed location selector uses the same paper surface as the partner card instead of the warning-brown background. Keep the warning surface only when a guessed location still needs confirmation.

## 2026-12-15 — Flexfit style quiz shortened

- The Flexfit style quiz now has three input screens: feeling, real Flexfit project photos, and palette. The existing style engine still produces the result page with style name, colors, materials, and room suggestions.
- The photo step uses the nine project images from the customer archive, optimized to WebP at 960px. Their combined transfer size is about 628 KB. The UI enforces one to three selected photos.
- Birthday and feng shui inputs are optional details on the result page. They no longer add a questionnaire screen.
- Local `npm run build` passed. Production deployment `dpl_Aa1zBHxZ3D9XcCzxyBFZioT6E7oL` reached READY at https://flexfit-standalone.vercel.app. Verified the three-screen flow, 3x3 photo grid, selection limit, result fields, and HTTP 200 for all nine photos in mobile simulation.

## 2026-12-15 — Flexfit summary wording

- The style result summary uses “Gửi kèm khi bạn gửi nhu cầu cho Flexfit” on the Flexfit route. Generic JEGA retains “Gửi kèm khi bạn nhờ KTS, nhà thầu”.
- Local build passed. Production deployment `dpl_7cjmjBvs14UnRNLYY9Z4SJ8C455v` reached READY at https://flexfit-standalone.vercel.app. Verified the HTML, app entry, and style flow return HTTP 200 and serve the Flexfit copy and generic fallback copy.

## 2026-12-15 — Flexfit result label

- The small label above the style-result next suggestion now reads “Gợi ý” on Flexfit. Generic JEGA keeps “Bước tiếp theo”. The suggestion title and link are unchanged.
- Local build passed. Production deployment `dpl_CPJCiQ8Ed5LrZQTW31CWhjtgfH93` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified production page and cache-busted app/style/CTA modules return HTTP 200 and serve the Flexfit label logic.

## 2026-12-15 — Restore all feeling choices on Flexfit

- The Flexfit feeling screen now renders all nine choices already present in the shared style-question data. Previously its renderer filtered the screen to four choices. The three-screen sequence and result scoring remain unchanged.
- Local build passed. The partner test suite passed. The standalone integration suite currently fails because its legacy lead fixture omits a phone number now required by the API (`phone_required`, expected HTTP 200 but received 400).
- Production deployment `dpl_3kMTcHcHgxZnzhT5kfcjZXjdhCSP` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the production page, app entry and style flow return HTTP 200; the served renderer no longer filters the feeling options.

## 2026-12-15 — Flexfit personal-preferences copy

- The empty “Sở thích cá nhân” state now uses the loaded partner name: Flexfit on the Flexfit page, while the shared JEGA experience keeps JEGA.
- Source text was checked as UTF-8. `npm.cmd run build` and all 21 partner tests passed.
- Deployment `dpl_EU8JC4K36hBqmVuw6fDXdVVC5dDq` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page, app entry and home module return HTTP 200 and the home module includes both conditional partner names.

## 2026-12-15 — Flexfit login gate copy

- On Flexfit, the all-features login heading now says “Đăng nhập để sử dụng tính năng” and the Zalo code notice names Flexfit. Shared JEGA keeps its existing heading and JEGA wording.
- UTF-8 source text verified. `npm.cmd run build` and all 21 partner tests passed.
- Deployment `dpl_DWD9sVhqpRTnK9jHrT2SDAc3tYYC` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page, app entry and home module return HTTP 200 and the module contains both conditional copies.

## 2026-12-15 — Rebalanced the three-step style score

- Replaced raw additive style points with weighted, normalized evidence from the current questions: feeling 35%, selected Flexfit projects 45%, and palette 20%.
- Each selected project photo is normalized against its own strongest tag and the selected-photo maps are averaged. Choosing three photos therefore expresses a blend without multiplying the photo group's influence. The automatic secondary style still requires at least 75% of the primary score.
- Removed scoring effects from legacy hidden `dislike` and `rejected` answers. Existing room-priority behavior from stored cleaning preference remains intact.
- Added `tests/style-scoring.mjs` to verify weights, photo averaging and the current mappings. Updated the stale local lead fixture with the required contact phone so the entire test command passes.

- Final production deployment `dpl_BmLz5ehxpRWv7XAcNFNh5ntjqyC9` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page, new app/style entry URLs and `engines.js` return HTTP 200; the live engine contains the 35/45/20 weights and per-photo averaging rule.

## 2026-12-15 — Neutralize the Flexfit province prompt wrapper

- The inner `.place-box` already used the paper surface for Flexfit, but its wrapping `.space-banner` still applied the warning background and text color in the empty location state. Added a Flexfit-only neutral wrapper class and set its surface, border, and text to card tokens. Guessed locations awaiting confirmation retain the warning treatment.
- `npm.cmd run build` and full `npm.cmd test` passed.

- Production deployment `dpl_HKVuRSVLuDxuoSy8Ghsvd2FJXw4K` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page, cache-busted app entry, and stylesheet return HTTP 200 and include the neutral parent surface rule while retaining guessed-location warning styling.

## 2026-12-15 — Search-field contrast on mobile product catalog

- The mobile product-search input now explicitly uses theme text and surface tokens. Its placeholder uses the theme muted token at full opacity; native search appearance is disabled to avoid a platform-provided dark fill. Calculated placeholder contrast is 5.84:1 in light theme and 8.12:1 in dark theme.
- UTF-8 source checked. `npm.cmd run build` and full `npm.cmd test` passed. Production deployment pending.

- Production deployment `dpl_CNoV1i1M9tzPoFBKKDMMjqpy2P9z` reached READY at https://flexfit-standalone.vercel.app. Verified the page and cache-busted stylesheet return HTTP 200 and serve the explicit search colors and placeholder rule.

## 2026-12-15 — Distinguish switch states in dark theme

- The dark-theme rule that reset the progress bar also applied to every switch track, overriding the checked green state. Scoped the progress-bar rule and gave dark-theme switches distinct unchecked slate and checked green tracks. Light theme behavior is unchanged.
- `npm.cmd run build` and full `npm.cmd test` passed. Production deployment pending verification.

- Deployment `dpl_B5xgaH4Uy2KzWLJjRCrQVboy7avE` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and versioned stylesheet return HTTP 200; production contains the distinct dark-theme off/on rules and keeps progress styling separate.

## 2026-12-15 — Increase dark switch visibility further

- Follow-up screenshot still showed insufficient separation on phones. Strengthened dark-theme unchecked tracks to slate with a light outline and checked tracks to deep green with a brighter green outline. Light theme remains unchanged.
- `npm.cmd run build` and full `npm.cmd test` passed. Production deployment pending.

- Deployment `dpl_CyYi2wEfVvr6BZcbbFQoxNcGACY6` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page and updated stylesheet return HTTP 200 and serve the brighter off/on tracks with their separate outlines.

## Try-on and combo theming

- The single-item room visualizer is `public/tryon/living-space-experience.js` plus `public/tryon/space-experience.css`; `public/js/flows/tryon.js` loads both.
- The combo room preview is rendered in `public/js/flows/combo.js` and styled in `public/css/combo.css`.
- Dark-mode surfaces and text in both try-on views use the app theme tokens from `app.css` (`--paper`, `--cream`, `--surface-soft`, `--line`, `--navy`, `--muted`, `--brand`, `--brand-ink`). Keep secondary text at or above 4.5:1 against its surface.
- Combo customer-facing copy and voucher branding follow the active partner. Flexfit should not inherit JEGA customer-brand text. Preserve actual supplier names where present.

- Production deployment `dpl_H6swLC6DDzY4tpm987CwEmGY5cFc` is READY at https://flexfit-standalone.vercel.app. Live dark-mode checks confirmed Flexfit combo voucher copy and the one-item try-on popup. The general footer/logo subtitle still contains the existing JEGA Living credit, outside the combo preview scope.

- The Flexfit logo asset uses dark navy lettering on transparency. In the single-item try-on popup, give the logo a compact white backing in dark mode, including the editor header logo. When the popup stylesheet or loader changes, bump the try-on module import in `public/js/app.js` and the app-shell import in `public/flexfit-template.html` to bypass browser cache.
- Logo backing deployed as `dpl_4RB1jgNozo3cJ4eSgNzUGU1wWKHu` and visually checked on the mobile simulator. Production computed style reports a white background and a 1px light border around the wordmark.

- In the mobile single-item visualizer, focus on the product search hides the current-product summary card temporarily, moving the focused input above the on-screen keyboard. The selected product and try-on state remain intact; the card returns when focus leaves search. The rule is limited to widths up to 820px and uses `:has(.vx-search:focus)`.
- The search-focus fix shipped as `dpl_HkivgZ4sj9cD7Xa7ThTH8pdLie68`. In the Codex in-app browser at 390×844, the input stayed visible with typed text and its bottom at 464px. The browser did not emulate a real OS keyboard, so this is responsive viewport verification rather than a physical-phone keyboard test.

## 2026-12-15 — Combo try-on CTA contrast

- The combo-detail “Thử vào phòng tôi” CTA uses the Flexfit blue brand surface and white icon/text in dark mode. Light mode keeps its existing translucent white treatment.
- Production deployment `dpl_3tep7n2RhimuDGPAwfbNtb6xC5jz` reached READY and aliases to https://flexfit-standalone.vercel.app. In the Codex in-app browser, the first screenshot was captured while the deployment was still pending; reloading after READY confirmed the blue CTA with clearly legible white text and icon.
## 2026-12-15 — Dark-mode readability in investment and direction cards

- Added dark-specific deep green/burgundy surfaces and light text for the combo investment verdict and sensitivity matrix. Kept light-theme colors unchanged.
- Increased the home-map compass's mobile size, split each two-word feng shui label into two SVG lines, and assigned dark-theme segment/text colors for stronger contrast. Dark-mode bad-direction cards also use a dark red surface with readable text.
- Cache-busted `app.css`, `combo.css`, and the style flow import. Build and the full test suite passed. Local browser preview was unavailable because the Codex browser could not connect to 127.0.0.1:4321. No production deployment was made.

## 2026-12-15 — Flexfit admin sign-in

- /flexfit/admin uses username and password through the auth/admin/login endpoint. A username/password session is required. Staff may use their account roles, while partner_admin accounts must also be assigned to Flexfit. The email allowlist no longer grants admin roles, and email membership alone does not unlock the portal.
- Customer Zalo login remains unchanged. Username schema is added idempotently by the auth migration. Production has a dedicated admin account assigned to Flexfit only. The account password is stored as a scrypt hash. Local development uses a separate demo account in server/flexfit-local.mjs.

## 2026-12-15 — Deploy username/password admin login

- Production deployment dpl_7fLc4R4eGL6fw9PV4T8PiA9eGwPo reached READY at https://flexfit-standalone.vercel.app.
- Verified /flexfit/admin and public/js/pro-portal.js return HTTP 200 and the served module has the username/password form without the email-allowlist copy.
- The production login API rejected a nonexistent username. The provisioned admin username/password successfully authenticated, the portal returned only Flexfit, and the test session was logged out.
## 2026-12-15 — Remove customer-site link from admin

- Removed the public partner-site link from the Flexfit admin customer-list heading in public/js/pro-portal.js. Other navigation and customer profile links remain.
- npm.cmd run build and npm.cmd test passed. Not deployed in this change.

## 2026-12-15 — Admin dark-mode contrast review

- Admin statistic cards now use the theme paper, text, border, and muted-text tokens instead of a white fallback that made light text nearly invisible in dark mode. Portal input placeholders now use the muted theme token at full opacity.
- WCAG contrast for the dark stats card is 12.69:1 for title text and 8.12:1 for supporting text. 
pm.cmd run build and 
pm.cmd test passed. Local only, not deployed.


## Deployment preference

- User requests that future Flexfit code changes be deployed after local build and tests pass. Keep the current task's deployment state unchanged unless the user asks to deploy this existing change.


## 2026-12-15 — Deploy admin dark-mode contrast fix

- Production deployment dpl_EvTVeAFeQVzyt44WiQ8gdVKuzNPP reached READY for panamaai/flexfit-standalone and aliases to https://flexfit-standalone.vercel.app.
- Verified the admin route and cache-busted app.css return HTTP 200. The served page references the new CSS key, and the stylesheet contains the theme-token stat-card and placeholder rules.


## 2026-12-15 — Clarify portal empty customer list

- The portal headline metrics count page-view events and account records independently, while the customer table is built from saved home profiles. Guest account records can exist before a home profile, so nonzero visits/accounts with an empty table is expected.
- Replaced the ambiguous empty row with an explanation that displays the separate visit/account totals and says a customer appears after saving a home profile. Bumped the pro-portal module import cache key.
- `npm.cmd run build` and `npm.cmd test` passed. Production deployment `dpl_7sgwHBtERSX8BoGFaHiQHs3AiujM` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified admin route, app module, and pro-portal module return HTTP 200 and the served JS contains the new explanation.

## 2026-12-15 — Flexfit customer verification in portal

- Flexfit lead forms use the existing guest account, home profile, and request records. Portal rows now show `Chưa xác thực` until customer phone/email verification is recorded, then show `Đã xác thực` after OTP login.
- The `Để lại liên hệ` metric includes contact details submitted on Flexfit requests and verified customer accounts while excluding partner-admin-only accounts. CSV exports include verification status.
- Partner tests cover the guest form-to-OTP status transition and contact metric. Full `npm.cmd test` and `npm.cmd run build` passed. Production deployment `dpl_DxeuYHnytQKWcXb1j6XkhsGpE8j5` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the admin page and cache-busted portal module return HTTP 200 and serve both status labels and CSV column. Unauthenticated portal API returned the expected 401.
## 2026-12-16 — Desktop entry
Reuse the mobile needs list and FLEXFIT_PROJECTS on Flexfit. From 981px show a selectable nine-photo gallery, 5,000 projects from the profile, hotline and Zalo OA. Build and full tests passed.

Desktop gallery v2 uses full width, a vertical thumbnail strip from 1300px and profile-based factory copy. Production dpl_AjtZK8CnFYBPcp1hdhgv85paEY1i READY.

Gallery v3 cycles every five seconds unless hidden, reduced motion or picker interaction. Hover the down arrow for thumbnails. Build and tests passed. Production dpl_4Qp9SR6DhtquZ3Aj4EWWRxKEgoKn READY.
Desktop needs cards use a shared left inset and left-aligned text to keep rows aligned across different title lengths. Thumbnails are 100x76 in 96px minimum rows. Production dpl_HumrGi3UFwAQRmaVPuWT8ZTwtzEZ READY.
Flexfit welcome v1 uses a per-browser first-view flag, skips logged-in or in-progress homes, and offers replay. Three scripted branches use openFlow. Build and tests passed. Production dpl_5iXQ9fGfRqoBnn8FqnbC8erDs3Mn verified replay, all branch choices and combo navigation. Old local DB lacks accounts.username.
Temporary Flexfit customer login uses name, phone and email via PATCH me contactLogin. Admin credentials and verified status remain separate.
Admin uses auth/admin/me and auth/admin/logout, separate from customer me and auth/logout.

## 2026-12-17 — Budget estimate synced with upstream JEGA-Living-Production

- Ported upstream commits `df72e5c`, `7880c49`, and `f3099b0` for the budget estimate flow (`Khái toán ngân sách`) into Flexfit without altering Flexfit-specific branding or style scoring.
- Spread tightened to ×0.9–×1.1; wardrobe rates updated to 3.0/3.6/5.8 tr/m² (master 5.8 m², secondary 3.6 m²); `f-fridge` (4.9/5.3/8.4) and `f-laundry` (4.6/5.0/8.0) updated per Flexfit 2026; added 5 optional built-in items (`f-kitchen-acc`, `f-builtin-desk`, `f-bookshelf`, `f-display`, `f-altar`, default off).
- Split budget questions into two branches (`Căn hộ` / `Nhà tầng`), with tiered-house fields (`floors`, `areaWork`, `HANDOVER_TIERED`), automatic handover mapping on `homeType` switch, tiered calculations (60% floor, 2.9× wall, `baths = floors`, `curtains = beds + floors`, `n-stairs` + `n-railing`, `n-exterior`, `r-roof`, `n-plumbing`, `n-ceiling-paint`), and tiered exclusions.
- Added `tests/budget.mjs` and bumped module cache keys (`v=20261217-budget1`). Local `npm.cmd run check` and full `npm.cmd test` passed. Local only, not deployed or pushed.


## 2026-12-17 — Flexfit 2026 VAT-inclusive pricing & single-figure budget UI

- Updated furniture unit rates in `public/js/data.js` and `public/js/engines.js` from Flexfit's 2026 VAT-inclusive Lite (Dongwha E1) and Standard (KES E2) PDFs, with Premium set to `1.2×` Standard. Split `f-kitchen-top` (`Tủ bếp trên sát trần`, 3.0/3.4/4.0 tr/md, default off) from `f-kitchen` (10.0/14.0/16.8 tr/md), updated `f-wardrobe` (4.4/4.7/5.6), `f-entry` (22.3/24.2/29.0), `f-beds` (10.1/10.9/13.0), `f-vanity` (3.5/5.2/6.3), `f-wallpanel` (1.5/1.6/1.9), `f-fridge` (4.9/5.3/6.3), and `f-laundry` (4.6/5.0/5.9).
- Applied +8% VAT to previously pre-VAT BENCO finishing/renovation rates (`n-paint`, `n-paint-raw`, `n-ceiling`, `n-exterior`, `n-plumbing`, `r-tile-removal`, `r-wall-removal-110`, `r-partition`) so the entire estimate is VAT-inclusive.
- Renamed the 3 tiers to `Lite`, `Standard`, and `Premium`; removed the 10% contingency from calculation, UI slider, notes, chat cards, and CSV export; switched budget display from ranges to single approximate values (`~325 tr`); hid `qty × rate` inside a collapsible arrow (`<details class="bdetail">`) per item row.
- Updated `tests/budget.mjs` and bumped cache keys to `v=20261217-budget2`. `npm.cmd run build` and full `npm.cmd test` passed. Local only, awaiting final check before production deploy.

- Updated all 3 furniture tiers directly from `Báo giá tham khảo/{Lite,Standard,Premium}.pdf` (213.2M / 257.5M / 341.1M, VAT-inclusive): Standard upgraded to Plywood E0 kitchen/fridge and Picomat vanity/laundry; Premium uses real Plywood E0 + Laminate An Cường + BLUM + Vicostone D rates instead of the temporary `1.2×` placeholder. Bumped cache key to `v=20261217-budget3`.

## 2026-12-17 — Combo Nhà phố / nhà tầng synced from upstream JEGA-Living-Production

- Ported upstream combo commits `84f57eb`, `17baf64`, `2942c1d`, and `5d1cc8a`: added `nhapho` (`Nhà phố / nhà tầng`) as the 5th unit type (3 tiers, seeded once via `combo_seed_nhapho` flag, relaxed `combo_bundles` and `rent_reference` CHECK constraints for existing DBs), stripped `· MOHO ...` model suffixes from seeded bundle names, added per-house room selectors (`bedrooms`, `living`, `baths`) on the combo detail page with live price/item recomputation and bath-addon scaling (recomputed server-side on voucher claim), and set default `nhapho` rental baseline to 20M empty / 30M furnished.
- Bumped combo cache keys to `v=20261217-nhapho1`. Added standalone HTTP regression test for 15 bundles (3 `nhapho`), MOHO-free names, and 5PN/2-living/2-bath voucher pricing. `npm.cmd run build` and full `npm.cmd test` passed.


## 2026-12-18 — Flexfit Privacy Policy & Terms update

- Rewrote `public/chinh-sach.html` to reflect **Công ty Cổ phần Flexfit** (MST `0107295571`, representative Đặng Hương Giang, `cskh@flexfit.vn`, hotline `1900 633 588`, domain `flexfit.vn`) as the data controller and **Công ty Cổ phần JEGA Việt Nam** as the technical platform processor in section 4.
- Aligned policy and terms with actual Flexfit behavior: contact login (name + phone + email, sharing with Flexfit for consultation), exclusive Flexfit routing (all inquiries, quotes, and combo vouchers go directly to Flexfit), removed disabled/non-existent UI items (BOQ, AI chat messages, `Tải bản sao hồ sơ nhà` button), and added reference disclaimers for budget tiers (`Lite`/`Standard`/`Premium`) and Combo/Voucher pricing.
- Switched `public/chinh-sach.html` and `public/js/consent.js` to Flexfit blue (`#0b2b4c`) + Flexfit favicon (`/assets/brand/flexfit.webp`) and added full light/dark theme support synced with `flexfit-theme`. Bumped `consent.js` cache key to `v=20261218-policy1` and updated Flexfit privacy email fallback in `public/js/flows/home.js`.

## 2026-12-18 — Branch `thao-update`: Budget VAT copy & Multi-item room composer (`Phối nhiều món`)

- Simplified VAT copy in `public/js/flows/budget.js` and `public/js/data.js` (`RATE_SOURCE.note`) so VAT is only shown once next to `Tổng ước tính` (`Đã gồm VAT` badge) and once in `Đã gồm:` (`vật tư + công lắp đặt, đã bao gồm VAT`), removing redundant VAT mentions in the tier subtitle and disclaimer lines.
- Ported the upstream `Phối nhiều món` (`compose-room`) module from `admin-panama/JEGA-Living-Production` commit `4765666` (plus `TRY_CATS` bathroom fixture filtering from `6143a54`) into `public/js/flows/compose-room.js`, `public/js/tryon-guide.js`, `public/css/compose-room.css`, `public/js/flows/tryon.js`, `public/js/app.js`, `public/flexfit-template.html`, `public/tryon/rooms/rough-living-room.jpg`, `server/tryon.mjs`, `server/catalog.mjs`, and `tests/tryon.mjs`.
- Styled `public/css/compose-room.css` strictly with Flexfit's theme tokens (`--paper`, `--cream`, `--surface-soft`, `--line`, `--navy`, `--muted`, `--brand`, `--brand-hover`, `--brand-soft`, `--brand-ink`, `--on-solid`) and verified dark-mode contrast (using `--brand-ink` for header links/buttons, white checkmarks on `--brand`, explicit search/select theme colors, white backing for product thumbnails in dark mode, and hiding `#flexfit-mobile-cta` on `#/tryon/compose` so it does not cover the sticky composer footer).
- Verified `npm run build` (153 files, 511 assets) and full `npm test` (21 partner tests, style scoring, 3 budget tests, tryon compose test, standalone HTTP checks) all pass on branch `thao-update`. Local only, not pushed or deployed.

## 2026-12-18 — Branch `thao-update`: Remove budget VAT display & reduce all unit rates by 20%

- Removed all customer-facing VAT indicators from the budget estimation module across `public/js/flows/budget.js` (header badge, `Đã gồm:` line, share subtitle), `public/js/engines.js` (`r-partition` assumption), `public/js/actions.js` (save toast and Excel/CSV total row), and `public/js/chat-content.js` (chat budget card).
- Applied a uniform 20% reduction (`RATE_FACTOR = 0.8`, rounded to 4 decimals) to all budget item unit prices (`it.rateK`) in `public/js/engines.js`, covering `RATE_REF`, `RATE_MARKET`, inline `rates`, and inline `rate` across all three tiers (`Lite`/`Standard`/`Premium`) and both apartment and tiered-house branches.
- Updated `tests/budget.mjs` and bumped cache keys to `v=20261218-budget4` in `public/js/app.js` and `public/flexfit-template.html`. `npm run build` and full `npm test` passed on `thao-update`. Local only, not pushed or deployed.

## 2026-12-18 — Branch `khai-toan-3D`: Tính giá sơ bộ từ 3D module & welcome survey update

- Created branch `khai-toan-3D` from `thao-update`.
- Added new module `estimate3d` (`Tính giá sơ bộ từ 3D`) in `FLOWS` under `group: 'post'` (`Đã có thiết kế`), registered in `public/js/modules.js`, `public/js/data.js`, `public/js/store.js`, `public/js/cta.js`, `public/js/gate.js`, `config/flexfit.public.json`, and `config/site-modules.public.json`.
- Updated the Flexfit welcome survey (`public/js/flows/home.js`, `needs.build.choices`) so the first choice under `Thi công` now reads `Mình muốn nhận giá sơ bộ từ bản vẽ 3D` (`Tính giá sơ bộ từ 3D`) instead of `Mình cần chuẩn bị bao nhiêu tiền?`.
- Built `public/js/estimate3d-rates.js` deriving all 30 standard item unit rates directly from the budget pricing foundation (`RATE_REF`, `RATE_MARKET`, `LEVELS`, and `RATE_FACTOR = 0.8` exported from `engines.js`) across `Lite` / `Standard` / `Premium`.
- Built backend `server/estimate3d.mjs` and `POST /api/estimate3d/analyze` (wired in `server/api.mjs` and `server.mjs` with `denyFeature` + `requireLogin` trial gate) using Gemini Vision (with OpenAI/Anthropic fallback) to extract room-grouped items, visual quantity estimates, and canonical `rateKey`s from 1–8 3D images or PDFs.
- Built `public/js/flows/estimate3d.js`, `public/css/estimate3d.css`, and multi-page `pdfToImages()` in `public/js/pdf-image.js`, supporting drag-and-drop upload, PDF page rendering, live 3-tier switching, inline qty editing, item toggles, manual item addition, CSV/Excel export, and Flexfit lead handoff.
- Added `tests/estimate3d.mjs` to `npm test`. `npm run build` (157 files, 511 assets) and full `npm test` passed on `khai-toan-3D`. Local only, not pushed or deployed.


## 2026-12-18 — Share full customer home dossier (`Chia sẻ hồ sơ`)

- Added full-dossier sharing (`kind: 'dossier'`) combining Mặt bằng, Phong cách (Style), Ảnh 3D sơ bộ, and Dự toán ngân sách (with `estimate3d` fallback if `budget` is not yet configured) into a single read-only `/s/<id>` link.
- Placed the `Chia sẻ hồ sơ` button in two locations: directly beneath `Xem đầy đủ: thông tin nhà, tài liệu →` inside the global `Hồ sơ nhà` popover (`#journey` in `public/js/app.js`), and in the full `Hồ sơ nhà` page header (`#/home` in `public/js/flows/home.js`).
- Added `public/js/dossier-share.js`, wired `shareDossier()` in `public/js/share.js`, updated `server/v1/share.mjs` (`KINDS.dossier`, `MAX_IMGS = 8`, Flexfit logo & brand color on `/s/<id>`), styled `.jp-foot`, `.jp-share`, and `.dossier-*` in `public/css/app.css`, and bumped cache keys to `v=20261218-dossier1`.
- Added dossier share HTTP checks to `tests/standalone.mjs`. `npm run build` (158 files, 511 assets) and full `npm test` passed. Local only, not pushed or deployed.

## 2026-12-21 — training-update

Combo floor-plan rendering, dossier sharing, the sticky budget result and Style updates are included. The ordinary render and try-on modules are handled on another branch.


## 2026-12-23 — Temporarily hide `estimate3d` (`Tính giá sơ bộ từ 3D`)

- Temporarily disabled `estimate3d` while still in development: set `defaultOn: false` in `public/js/modules.js`, `estimate3d: false` in `config/flexfit.public.json`, `config/site-modules.public.json`, and `server/flexfit.seed.json`.
- Updated `public/js/flows/home.js` so that when `estimate3d` is off, the Flexfit welcome survey (`Thi công`) falls back to `budget` (`Ước tính chi phí`) wording/choice, `Hồ sơ nhà` (`Đã lưu`) hides disabled modules, and `renderMetrics` skips disabled flows.
- Bumped cache keys to `v=20261223-hide-e3d1` in `public/js/app.js` and `public/flexfit-template.html`. Kept all `estimate3d` source files and tests intact so it can be re-enabled cleanly later. `npm run build` and full `npm test` passed. Local only, not deployed.


## 2026-12-25 — Branch `minor-update`: Optional referral / voucher code field

- Created branch `minor-update` from `training-update`.
- Added an optional `Mã giới thiệu` (`referralCode`, max 64 chars) input to Flexfit customer login (`contactLogin`), the account dialog (`#acc-ref`), shared contact/lead/quote forms (`contactFields()` used by `expertsConfirm`, `consult`, `tryQuoteSend`), and Combo voucher/B2B forms (`comboVoucherSubmit`, `comboB2bSubmit`).
- Added idempotent `accounts.referral_code` column in `server/v1/auth.mjs`, exposed `referralCode` on `/api/v1/me` and `PATCH /api/v1/me`, stored `contact.referralCode` on `requests` (and synced to `accounts.referral_code`) in `server/v1/customer.mjs` and `server/v1/combo.mjs`, and surfaced `Mã giới thiệu` in `/flexfit/admin` customer table, detail view, search filter, and CSV export (`server/v1/portal.mjs`, `public/js/pro-portal.js`, `public/js/pro-leads.js`).
- Bumped cache keys to `v=20261225-ref1` in `public/js/app.js` and `public/flexfit-template.html`.
- Added referral code assertions to `tests/standalone.mjs`. `npm run build` (160 files, 511 assets) and full `npm test` passed. Local only, not pushed or deployed.

- Also synced Combo 3D wording from upstream `JEGA-Living-Production` (`73ee66b`, `905af38`): replaced all customer-facing "Ốp combo" / "ốp lên mặt bằng" phrasing in `public/js/flows/combo.js` and `server/combo-plan.mjs` with "Thử combo này trong căn nhà của bạn" / "Thử trong nhà tôi" / "Combo đang thử". Bumped cache key to `v=20261225-ref2`.