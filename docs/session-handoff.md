# Session handoff

## 2026-12-12 — Local extraction complete (earlier checkpoint)

Extracted upstream main at `6114de9165936d2f746491de6401f6fad3ef9b3f`; seeded public Flexfit config/profile; implemented local PGlite bootstrap and restricted `/` app + `/flexfit/admin`; started local server at http://127.0.0.1:4321 (PID in `logs/server.pid`).

Checks passed: `npm run build`, 21 upstream partner tests, and standalone HTTP test covering brand, catalogue, exclusive Flexfit expert visibility, request ownership, local portal auth, server scope and persistence after restart. Chrome visibly loaded the Flexfit branded homepage.

At this earlier checkpoint, the database and deployment had not been set up. The following production section records the completed deploy.

## 2026-12-12 — Production deployed

- Production alias: https://flexfit-standalone.vercel.app (project `panamaai/flexfit-standalone`; deployment `dpl_DsMnVbCdDR5kBxEvLe62vk1XeYyR`, READY).
- Dedicated Neon schema and public Flexfit data seeded; 63 public projects. The connection URL exists only as a sensitive Vercel env value and was removed from the temporary local env file after seeding.
- `npm run build` passed locally and in Vercel. Production checks passed for branded pages, brand image, filtered expert list, v1 modules/account endpoints, and portal auth boundary.
- Portal login is protected and currently has no Flexfit member; bootstrap access requires the owner's verified email. `/api/v1/me` reports no session, Google login is disabled, and AI provider secrets were not supplied. Do not describe AI generation or portal admin as live until configured and tested.
- No Git push or source repository connection was made.

## 2026-12-14 — Flexfit expert-card copy

Changed the home flow card to Liên hệ ngay với Flexfit / Để nhận tư vấn phù hợp với bạn. 
pm run build passed; production deploy dpl_DsMnVbCdDR5kBxEvLe62vk1XeYyR is READY and the deployed /js/data.js contains both strings. No credentials or customer data were changed.

## 2026-12-14 — Direct Flexfit lead form deployed

- Added required phone, optional description and optional one-file photo/floor-plan upload (JPG/PNG/WEBP/PDF, max 15 MB) to the Flexfit-only expert contact form. Uploads stay in IndexedDB until submitted, then use the existing compressed private lead media path.
- Flexfit leads use an anonymous guest session without OTP; other JEGA expert lead flows keep their OTP gate. The API requires a valid phone for Flexfit leads and applies a per-phone 3/24h throttle.
- Local 
pm run build and Vercel build passed. Production deploy dpl_7iBd3ZpfAnnU8R7Vw2dsHupr5uQ6 is READY. Confirmed new copy/flow markers are served from production JS. No synthetic lead was written to production.

## 2026-12-14 — Flexfit Combo wording

- Combo API output strips the MOHO word from set/bundle names, descriptions and item text; supplier display names for internal `moho` rows show Flexfit. Static JSON fallback applies the same treatment to names, item text and supplier label.
- Existing IDs and supplier keys are preserved so linked sets/bundles and routing continue to work. Local build passed (`npm.cmd run build`, syntax checked 146 files and 511 profile assets); Vercel build passed (141 files and 511 assets).
- Production deployment `dpl_3M8pHCJ1ZhxCP4bb1BHaM6c4Eekx` reached READY and was aliased to https://flexfit-standalone.vercel.app. Verified public Combo API returns 12 bundles and 43 sets; customer-facing names/supplier labels show no uppercase MOHO matches and MOHO supplier labels read Flexfit.

## 2026-12-14 — Flexfit product quote recipient

- Product search and try-on quote requests now route all selected items to Flexfit's configured partner profile on the Flexfit channel; generic JEGA requests retain supplier routing. The quote dialog names Flexfit as the recipient and hides the supplier as a recipient cue.
- Local build passed (`npm.cmd run build`). Production deployment `dpl_AD1huZWQhTyy6CgsCAiVTQDBwDjz` reached READY and was aliased to https://flexfit-standalone.vercel.app.
- No synthetic quote was created in Production. The recipient assignment was verified in code and deployed; the live quote submission flow was not exercised with customer data.

## 2026-12-14 — Default product category

- The catalog in “Tìm sản phẩm và thử đồ” now starts with `Nội thất`; “Xóa lọc” restores that default. Other catalog categories remain selectable.
- Local build passed. Production deployment `dpl_C3CsRSJsd5NKttrjLjyjGLz8tLnn` reached READY and is aliased to https://flexfit-standalone.vercel.app. Verified the served JS has the new default and `/api/catalog?cat=Nội thất&p=flexfit` returns Nội thất products.

## 2026-12-14 — Consultation CTA wording

- Flexfit expert CTA cards now say `Nhận tư vấn từ Flexfit`; generic JEGA cards retain `Nhận tư vấn miễn phí`.
- Local build passed. Production deployment `dpl_CFsppH8WHdrHVE7Rhi8iHV7vcbLX` reached READY and is aliased to https://flexfit-standalone.vercel.app. Verified `/js/cta.js` returns HTTP 200 with both scoped strings.

## 2026-12-14 — Flexfit experts heading

- On the Flexfit route, the experts page heading now reads `Gửi thông tin để Flexfit tư vấn`; JEGA's shared label is unchanged.
- Local build passed. Production deployment `dpl_2U98LFJCkZGSugWAW6ahm6kwYguC` reached READY and is aliased to https://flexfit-standalone.vercel.app. Verified `/js/app.js` serves the Flexfit-scoped heading.

## 2026-12-14 — Revised Flexfit heading

- Updated the Flexfit experts page heading to `Gửi nhu cầu cho Flexfit`; JEGA's shared heading remains unchanged.
- Local build passed. Production deployment `dpl_3982Huug33eAPUG3cq2MYUD1AHNx` reached READY and is aliased to https://flexfit-standalone.vercel.app. Verified `/js/app.js` returns HTTP 200 with the revised wording.

## 2026-12-14 — Fixed mobile Flexfit CTA

- Added a Flexfit-only fixed CTA above the mobile bottom tabs on customer screens; it opens the existing experts flow. Reserved mobile scroll space in workspace and chat, and excluded admin/pro routes and desktop layouts.
- Local and Vercel builds passed. Production deployment `dpl_Hab6CenqryRpit94RWjxBRu7Jqdd` reached READY and is aliased to https://flexfit-standalone.vercel.app. Verified the live page, JS, and cache-busted mobile CSS return HTTP 200 with the CTA/styles present.

## 2026-12-14 — Flexfit home resume wording

- Changed the expert flow name and journey milestone to `Gửi nhu cầu cho Flexfit`, fixing the home “Bạn đang làm dở” card as well as related flow labels.
- Local and Vercel builds passed. Production deployment `dpl_HrdrRAVQf9NZr62cA6jzmFhuYZLw` reached READY and is aliased to https://flexfit-standalone.vercel.app. The first deploy attempt hit a temporary Vercel API DNS failure; retry succeeded. Verified the Production `data.js` serves the new labels and no longer has the old flow name.

## 2026-12-14 — Persistent light/dark theme and contrast

- Added a top-bar theme toggle to customer and partner-admin views. First visit follows the device theme; manual selection persists in local storage across reloads and applies on desktop and mobile.
- Replaced fixed white surfaces on navigation, image controls, Google sign-in and `.tryon-expand` with theme tokens. Corrected theme-dependent selected, disabled, muted and warning text treatments for contrast.
- `npm.cmd run build` passed. Contrast calculations for the shared text/surface palette and key button combinations were 4.52:1 or higher in light theme and 4.73:1 or higher in dark theme.
- Production deployment `dpl_26sRdJx7XAXhtQWRrc1VnLJRsimN` is `READY` and aliased to https://flexfit-standalone.vercel.app. Verified the alias returns HTTP 200 for the page, CSS and JS; the theme bootstrap, dark CSS tokens, `.tryon-expand`, other button surfaces, mobile dark tokens and toggle JS are all present.
- Local `http://127.0.0.1:4321/` is running and returned HTTP 200. The browser preview reported `ERR_CONNECTION_REFUSED` for Windows loopback; Computer Use was then stopped by Escape, so no live browser visual check of the new theme toggle was completed.

## 2026-12-14 — Flexfit brand blue

- Replaced JEGA pink home accents and inherited green/beige surface colors with Flexfit blue (`#0b2b4c` in light mode, `#28578a` in dark mode) and blue-slate surfaces; left warning/error semantic colors intact.
- Local and Vercel builds passed. Deployment `dpl_9q3Fa2qgUDuK9QfbHhrshd3pkDwS` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and cache-busted app/mobile CSS return HTTP 200 and carry the blue-slate theme. Key text/surface and CTA pairs range from 5.54:1 to 14.44:1.


## 2026-12-14 — Free 3D via Zalo CTA

- Hid the hidden-features banner on Flexfit. The 3D home card now says “Nhận 3D miễn phí qua Zalo”, remains enabled without login, and opens the existing Flexfit lead form with required Zalo phone. Generic JEGA retains its prior banner and render behavior.
- Local build passed. Production deployment `dpl_G3DmnmiCrHBeBw29JyngLjmx3Pre` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and cache-busted JS return HTTP 200 and serve the new title and experts route.

## Correction — Flexfit 3D CTA

- Restored the card action to the normal `render` flow: choose/upload a 2D floor plan and create the 3D image. It stays visually enabled and no longer opens the Flexfit lead form.
- The banner remains hidden on Flexfit. Local/Vercel builds passed. Deployment `dpl_HEfoE4AqzCSL6WeDm29yAoAHadv1` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and versioned JS return HTTP 200; the home card has the 3D-free copy and sends `flow: f.id` (render), not the experts form.


## 2026-12-14 — Flexfit header logo

- Forced the Flexfit partner route to use `/assets/brand/flexfit.webp` in the header, preventing stale JEGA logo data from replacing the white-label brand. Kept generic JEGA and other partner logos unchanged.
- Local build passed. Deployment `dpl_BcY7ikFMb3ozSrUJ3a8YgqyXxehT` reached READY and aliases to https://flexfit-standalone.vercel.app. The page, cache-busted JS modules and Flexfit logo asset return HTTP 200.

## 2026-12-14 — Try-on popup branding correction

- The JEGA mark in the user's screenshot belonged to the separate in-page try-on popup, not the app header. Replaced both popup logos and its dialog label with Flexfit and bumped the lazy-loaded script URL.
- Local build passed. Deployment `dpl_14H2W4irS8cD9m97SierakjDbJow` reached READY and aliases to https://flexfit-standalone.vercel.app. Reloaded the live mobile-simulated page and visually confirmed the popup now shows Flexfit.

## 2026-12-14 — Removed “I don’t know where to start” from Flexfit

- Hid the home entry, removed the matching chat suggestion/route, and redirected legacy `#/start` URLs back to Flexfit home; generic JEGA keeps its flow.
- Local build passed. Deployment `dpl_3JqskGnbV2gYJXszJvYizYZW8QL6` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and versioned JavaScript modules return HTTP 200 with the Flexfit-specific logic.

## 2026-12-14 — Removed stars from Flexfit home headings

- Suppressed decorative star badges on the Flexfit home category cards; generic JEGA keeps its badges.
- Local build passed. Deployment `dpl_3PLEcW87v1Zb3QXvxa5ToRvTajTr` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and versioned JS return HTTP 200 with the partner-specific star setting.

## 2026-12-14 — Verified badge width

- Made the “Đã xác minh” badge fit the text width and stay on one line instead of filling the profile row.
- Local build passed. Deployment `dpl_AJ55fWnJr6ZmZE8SzzD5qGjrRHxB` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page and cache-busted CSS return HTTP 200 and serve the new badge sizing.

## 2026-12-14 — Location panel background

- Set the confirmed Flexfit location selector background to the same surface token as the cards below, keeping warning brown only for locations awaiting confirmation.
- Local build passed. Deployment `dpl_9QXNRgoeZmMxL2X6rdakvXH7Jz3Q` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page and versioned app CSS return HTTP 200 with the new rule.

## 2026-12-15 — Flexfit style quiz update

- Implemented the three required screens and nine supplied project photos, exported as optimized WebP totaling about 628 KB. Added a three-photo maximum and made feeling, photos, and palette required before continuing.
- Birthday and feng shui moved to an optional details section on the result. Existing result data remains rendered.
- `npm run build` passed. Production deployment `dpl_Aa1zBHxZ3D9XcCzxyBFZioT6E7oL` is READY and aliases to https://flexfit-standalone.vercel.app. Page, versioned assets, flow modules, and all nine photos returned HTTP 200. Mobile simulation showed three quiz screens, the 3x3 grid, the three-selection limit, and result content.
- A browser-based test entered temporary quiz answers in the local browser profile. Undo was in progress when the user stopped Computer Use with Escape. The test tab may still contain a temporary answer, so do not treat that tab's local quiz state as customer data.

## 2026-12-15 — Style summary copy on Flexfit

- Updated the style result summary subtitle to “Gửi kèm khi bạn gửi nhu cầu cho Flexfit” when the loaded partner slug is Flexfit. Generic JEGA keeps “Gửi kèm khi bạn nhờ KTS, nhà thầu”.
- Build passed. Deployment `dpl_7cjmjBvs14UnRNLYY9Z4SJ8C455v` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified production page, app entry, and style module return HTTP 200 and both partner-specific strings are served.

## 2026-12-15 — Flexfit result suggestion label

- Changed the small label above the style-result suggestion card to “Gợi ý” for Flexfit. The card action remains “Xem nhà tôi theo gu này”; generic JEGA retains “Bước tiếp theo”.
- `npm.cmd run build` passed. Deployment `dpl_CPJCiQ8Ed5LrZQTW31CWhjtgfH93` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified production page and versioned app/style/CTA modules return HTTP 200 with the updated partner-specific label.

## 2026-12-15 — Restored nine feeling choices on Flexfit

- Removed the renderer filter that left only four feeling cards on Flexfit. All nine existing choices now render; the three-screen flow and result engine are unchanged.
- Build passed and the partner test suite passed. `npm.cmd test` has a remaining unrelated integration-test failure because its lead fixture has no required phone number (`phone_required`, HTTP 400 at `tests/standalone.mjs:69`).
- Deployment `dpl_3kMTcHcHgxZnzhT5kfcjZXjdhCSP` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page, app entry, and style module return HTTP 200; production serves the unfiltered options renderer.

## 2026-12-15 — Flexfit personal-preferences brand

- Updated the empty “Sở thích cá nhân” prompt to use Flexfit on its white-label page and preserve JEGA on the shared generic page.
- Source encoding checked. Build passed and all 21 partner tests passed. Deployment `dpl_EU8JC4K36hBqmVuw6fDXdVVC5dDq` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the page and versioned app/home modules return HTTP 200 and serve the conditional brand names.

## 2026-12-15 — Flexfit login screen branding

- Updated the all-features login dialog on Flexfit to “Đăng nhập để sử dụng tính năng” and changed the code sender copy to Flexfit. Generic JEGA retains its original text.
- UTF-8 copy verified. Build passed and all 21 partner tests passed. Deployment `dpl_DWD9sVhqpRTnK9jHrT2SDAc3tYYC` reached READY and aliases to https://flexfit-standalone.vercel.app. Production page and versioned app/home modules returned HTTP 200 and served the conditional copies.

## 2026-12-15 — Rebalanced style recommendations for the nine Flexfit projects

- Scoring now normalizes the three current answer groups to feeling 35%, Flexfit project photos 45%, and palette 20%. Photo-tag contributions are averaged across the 1–3 chosen projects instead of added raw. Kept the automatic secondary-style threshold at 75%.
- Removed the legacy hidden dislike/rejected scoring path. Existing stored room needs remain usable.
- Added a style-scoring regression test and fixed the standalone test's stale lead fixture by providing its required phone contact.
- `npm.cmd run build` and full `npm.cmd test` passed, including 21 partner tests, scoring tests, and standalone HTTP checks.

- Final deployment `dpl_BmLz5ehxpRWv7XAcNFNh5ntjqyC9` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page, versioned app/style entries, and `engines.js` return HTTP 200 and serve the new weights and photo-averaging logic.

## 2026-12-15 — Province prompt outer surface

- Root cause of the remaining orange edge/background was the outer `.space-banner`, whose warning tokens remained after the inner `.place-box` was neutralized. Added a partner-specific wrapper class and neutral card styling. Auto-guessed locations awaiting confirmation retain the warning style.
- Build and full test suite passed. Production deployment pending verification.

- Deployment `dpl_HKVuRSVLuDxuoSy8Ghsvd2FJXw4K` reached READY at https://flexfit-standalone.vercel.app. Verified the page, versioned app, and stylesheet return HTTP 200 and contain the neutral wrapper styling while preserving the warning style for guessed locations.

## 2026-12-15 — Mobile product search readability

- Set explicit theme-based text, background and placeholder colors for the catalog product search field and removed native search appearance that can apply platform-specific dark styling.
- Placeholder contrast calculated at 5.84:1 light and 8.12:1 dark. Build and full test suite passed. Production deployment pending verification.

- Deployment `dpl_CNoV1i1M9tzPoFBKKDMMjqpy2P9z` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page and versioned CSS return HTTP 200 with explicit text, background, placeholder colors and disabled native search appearance.

## 2026-12-15 — Improve dark-theme switch visibility

- Fixed the dark-theme selector that unintentionally forced both checked and unchecked switch tracks to the same line color. The progress bar remains on the line token, while switches use separate slate-off and green-on colors.
- Build and full test suite passed. Production deployment pending.

- Deployment `dpl_B5xgaH4Uy2KzWLJjRCrQVboy7avE` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page and versioned CSS return HTTP 200 and production has distinct dark-theme switch states.

## 2026-12-15 — Dark switch contrast follow-up

- Increased visibility again after a new mobile screenshot. Dark off is slate with a lighter border, dark on is deep green with a bright green border. Light theme is unchanged.
- Build and full test suite passed. Deployment pending verification.

- Final follow-up deployment `dpl_CyYi2wEfVvr6BZcbbFQoxNcGACY6` reached READY at https://flexfit-standalone.vercel.app. Verified the page and versioned stylesheet return HTTP 200 and serve the clearer dark off/on track colors and outlines.

## 2026-12-15 — Try-on brand and dark-theme contrast

- Fixed the combo preview header that hardcoded “JEGA Living”. Flexfit now uses “Flexfit”; generic JEGA keeps its existing name. Also switched partner-facing combo/voucher copy and voucher artwork to the active partner.
- Added dark-theme surfaces and text for the one-item room visualizer (`space-experience.css`) and combo room preview (`combo.css`). Adjusted muted, accent, search, status, and disabled-control text colors.
- Bumped cache keys for the app shell, combo and try-on modules, combo stylesheet, and dynamically loaded try-on assets.
- `npm.cmd run build` passed. `npm.cmd test` passed all 21 partner tests, style scoring, and standalone HTTP checks. Calculated ratios for primary, muted, brand, and CTA text are 6.78:1–12.69:1 on the tested dark surfaces.
- After the user's follow-up authorization, deployment `dpl_H6swLC6DDzY4tpm987CwEmGY5cFc` reached READY and aliases to https://flexfit-standalone.vercel.app. Production page, cache-busted app/combo modules and both stylesheets returned HTTP 200. Live dark-mode navigation confirmed Flexfit branding and the combo voucher label “Ưu đãi riêng cho khách Flexfit”; the single-item visualizer opened with its sample-room and upload controls. Automated contrast calculations for the changed dark-theme text/surface pairs range from 6.78:1 to 12.69:1. The app also contains existing JEGA Living credit text in the general footer/logo subtitle, outside the requested combo preview branding.

## 2026-12-15 — Flexfit logo contrast follow-up

- The transparent Flexfit logo's navy lettering was hard to read against the dark mobile try-on header. Added a compact white, bordered, rounded backing in dark mode for the landing logo and editor header logo. Light mode is unchanged.
- Bumped the try-on module import and app-shell cache keys. An initial deploy still used the old cached app module, so the second deployment is the final version.
- Local `npm.cmd run build` and full `npm.cmd test` passed. Deployment `dpl_4RB1jgNozo3cJ4eSgNzUGU1wWKHu` is READY at https://flexfit-standalone.vercel.app. Production CSS loader and styles return HTTP 200, and mobile simulator verification confirms the logo on its light backing.

## 2026-12-15 — Keep the mobile product search visible

- On the single-item try-on popup, focusing the search field temporarily hides the selected-product summary card on mobile. This frees enough space above the keyboard while preserving the selected product. The card returns after search loses focus.
- Bumped the try-on flow, stylesheet, and app-shell cache keys. `npm.cmd run build` and full `npm.cmd test` passed.
- Deployment `dpl_HkivgZ4sj9cD7Xa7ThTH8pdLie68` reached READY at https://flexfit-standalone.vercel.app. Verified all three versioned production assets return HTTP 200.
- Codex in-app browser at 390×844 showed the input with query text at y=419–464, above the approximate keyboard boundary at y=544. The in-app browser did not render a real OS keyboard, so physical iPhone/Android keyboard behavior remains unverified.

## 2026-12-15 — Dark combo try-on button fix

- Added a dark-theme style for `.cb-img-try` using `--brand`, white text and a white icon. Light mode remains unchanged. Bumped the combo stylesheet cache key.
- `npm.cmd run build` and `npm.cmd test` passed before deployment.
- Production deploy `dpl_3tep7n2RhimuDGPAwfbNtb6xC5jz` reached READY and aliases to https://flexfit-standalone.vercel.app.
- Verified the combo detail in the Codex in-app browser. The screenshot during rollout showed the previous pale button. Reloading after the deployment was READY showed the blue button with white text and icon. The browser tab is left open on the combo detail.
## 2026-12-15 — Mobile dark-mode text/readability fixes

- Updated `public/css/combo.css` dark selectors for the investment verdict, highlighted KPI border, and the 9-case sensitivity cells. Light theme remains unchanged.
- Updated `public/js/flows/homemap.js` so compass star names render on two lines, and `public/css/app.css` with a larger compass plus dark-mode segment and bad-direction card colors.
- Bumped the app CSS, combo CSS, and style-flow cache keys in `public/flexfit-template.html` and `public/js/app.js`.
- `npm.cmd run build` passed. `npm.cmd test` passed 21 partner tests, style scoring, and standalone HTTP checks. Contrast calculations for key dark text/surface pairs exceeded 4.5:1.
- Local browser visual check was blocked: `npm start` logged the expected URL, but neither Codex IAB nor a host HTTP request could reach 127.0.0.1:4321. The server session was stopped. The in-app browser remains on the existing production combo list. No deploy was requested or performed.
## 2026-12-15 — Combo try-on white upload and Flexfit co-brand

- The combo try-on upload area now has a pale blue background, a more visible dashed border, and high-contrast navy text in white mode. Dark-mode styling is unchanged.
- The Flexfit room-upload view now displays `Flexfit` plus `by JEGA Living`; generic JEGA keeps its existing `JEGA Living` title.
- Bumped combo flow and CSS cache keys. `npm.cmd run build` and `npm.cmd test` passed. Production deployment `dpl_51yNgwsXWTuK4axQ48n2YT295k9j` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified both updated CSS and JS assets through `vercel curl`. The Vercel remote build was used to avoid pulling production environment secrets into the local checkout.

## 2026-12-15 — Combo gallery arrows

- Gallery arrows now sit slightly higher and have zero padding and a compact line box to keep them aligned. Dark mode uses Flexfit blue controls and white chevrons for contrast; light mode is unchanged.
- Bumped the combo CSS cache key. Build and all tests passed. Changes remain local because this request did not ask for another deployment.


## 2026-12-15 — Replace combo header text with logo

- The Flexfit combo try-on header now uses the existing Flexfit logo image rather than adding a separate `by JEGA Living` text label. Dark mode places the logo on a white backing. Generic JEGA keeps its text brand.
- Build and all tests passed. Production deployment `dpl_E4Kh3oS8JyVSoxqQvBaZtiJ519Dd` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the deployed JS and CSS and confirmed the logo asset returns HTTP 200.

## 2026-12-15 — Floor-plan sample descriptions

- Removed the extra final description line under sample floor-plan cards in the space-advice library. Retained the plan image, specification, and project name. Full plan names still participate in search.
- Bumped app and space-flow cache keys. `npm.cmd run build` and `npm.cmd test` passed. Production deployment `dpl_5QKqsaxXkU1u4yKdfb5VENoAaq5B` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the deployed space-flow module contains the updated plan-card markup.


## 2026-12-15 — Configure Gemini paid and Muse keys

- Added encrypted Production variables `GEMINI_API_KEY_PAID` and `MUSE_API_KEY` to `panamaai/flexfit-standalone`. Values were not read back or logged.
- Redeployed local Flexfit source as `dpl_BhCApcJZDH2AZydBXgN2DoxEHq4a`, which reached READY and aliases to https://flexfit-standalone.vercel.app. The deployment build completed; API credentials were not independently validated.

## 2026-12-15 — Flexfit portal username/password auth

- Implemented username/password portal login, unique case-insensitive usernames, role-scoped partner admin auth, a session flag that blocks email-login sessions from the portal, account lockout after repeated failed passwords, and removal of ADMIN_EMAILS auto-promotion from email and Google login.
- Updated the local seed to use a standalone admin partner account. Customer login behavior is unchanged.
- Verified npm.cmd run build and npm.cmd test passed. The Neon production database has the additive username/admin_login columns and a username admin account assigned only to Flexfit. Deployment dpl_7fLc4R4eGL6fw9PV4T8PiA9eGwPo reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the portal page and JS module return HTTP 200, the login API rejects an unknown username without error, and the requested admin credentials authenticate successfully. The portal API returns only Flexfit. The test session was logged out immediately.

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

## 2026-12-15 — Flexfit lead form verification status

- Portal customer table and detail show `Chưa xác thực` for form-only contacts and `Đã xác thực` after OTP verification. CSV exports contain the same state.
- Contact metrics count request form submissions with a phone/email and verified customer accounts. The verified-account branch is restricted to customer-role accounts to exclude partner admin logins.
- Regression test confirms the lead form initially remains unverified, is counted as a contact, then changes to verified after OTP. `npm.cmd test` and `npm.cmd run build` passed.
- Production deployment `dpl_DxeuYHnytQKWcXb1j6XkhsGpE8j5` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified `/flexfit/admin`, app module, and versioned portal module return HTTP 200 and include the new labels. Unauthenticated portal API returns expected 401. Project is `panamaai/flexfit-standalone`.
## 2026-12-16 — Desktop entry
Reuse the mobile needs list and FLEXFIT_PROJECTS on Flexfit. From 981px show a selectable nine-photo gallery, 5,000 projects from the profile, hotline and Zalo OA. Build and full tests passed.

Desktop gallery v2 uses full width, a vertical thumbnail strip from 1300px and profile-based factory copy. Production dpl_AjtZK8CnFYBPcp1hdhgv85paEY1i READY.

Gallery v3 cycles every five seconds unless hidden, reduced motion or picker interaction. Hover the down arrow for thumbnails. Build and tests passed. Production dpl_4Qp9SR6DhtquZ3Aj4EWWRxKEgoKn READY.
Gallery v4 supersedes v3. Guard customElements registration for duplicate module URLs. Production dpl_3Eg2Ezoqsi1Wb2DeP1FVE5fEb6Zt verified autoplay, hover, selection and hide.
Desktop entry needs cards centered at 96px minimum height. Build and tests passed. Production dpl_FebcttUvJUPMjmBCBDTEpmxGCR4M READY.
Desktop needs cards use a shared left inset and left-aligned text to keep rows aligned across different title lengths. Thumbnails are 100x76 in 96px minimum rows. Production dpl_HumrGi3UFwAQRmaVPuWT8ZTwtzEZ READY.
Desktop gallery v6 reserves contact space by shrinking the photo. Build and tests passed. Production dpl_5R9SePUnB7rZ2FQMFCifPwxyoeqQ verified at 1920x935, 1366x768 and 1536x720 with at least 23px below both links.
Account dialog now shows contact fields before login with a separate sign-in heading for guests. Build and tests passed. Production dpl_E9Veg33axbWamsPWpb8yTmkBqN9G READY.
Desktop needs cards separated by 12px with 16px corners and 3px hover lift. Build and tests passed. Production dpl_3i8GzeYvgeVVv9tZD52W38SHBqf1 READY.
Flexfit welcome v1 uses a per-browser first-view flag, skips logged-in or in-progress homes, and offers replay. Three scripted branches use openFlow. Build and tests passed. Production dpl_5iXQ9fGfRqoBnn8FqnbC8erDs3Mn verified replay, all branch choices and combo navigation. Old local DB lacks accounts.username.
Welcome v2 removes the repeated chat logo, combines the greeting and question and uses project thumbnails. Tests passed. Production dpl_CyWHxHnPcZ7qTmKZvHKVa1tdd7mq READY.
2026-12-16 Contact login deployed dpl_Gmv3uUnsryJsdHCBSpDSpnee2ABQ. Build, tests and isolated duplicate contact session checks passed.
2026-12-16 Split portal/customer login deployed dpl_H73prZLtJGUFNXcPYqD72CV52j36. Build and npm test passed including independent logout in one cookie jar.
Render output auto-scroll for current home on desktop and mobile. Build and tests passed. Production dpl_GdzHMzfT1hgquMFtdMGGxEHbzcgf.
Mobile survey v11 uses remaining shell height and max-content answer rows. Build and tests passed. Production dpl_BGPpt1hekUYivR3LbKQRfT6qVEoi CSS verified. IAB localhost timed out.
Mobile survey v12 hides CTA and bottom tabs only while ff-chat is present. Production dpl_7AJ2ihvfGi3i6ZSbdJPxbjUY3ZFU. Build and tests passed.
Flexfit experts portfolio cycles every 5s. Simulated 63 entries, wrap, pause. Production dpl_FmeXfjAbBkMQPp8v2ZPNPqqtoW9b.
Mobile top bar shows journey button with count and stale indicator, no thumbnails. Build and tests passed. Production dpl_3x7JA1ZqL52nzh1rf8iMeaZKRzuS.
2026-12-17 Lead follow-up form and duplicate protection deployed dpl_Bxmi9jkyHtr9vdoAahQ1ywEruRUL. Build and tests passed. No production lead created.
2026-12-17 Flexfit profile: residential filter, original titles and fullscreen gallery. 44 projects, 40 multi-image. Build and tests passed. Production dpl_CixuqWwLds3Xmy3Qt3nM7P4x85x9.
2026-12-17 Optional location in contact row, full-width note, styled upload and compact desktop project card. Production dpl_z5FCnZ3LgxFyVrpGSNDxKpbCKKRM. Build and tests passed.
2026-12-17 Desktop lead layout v18: narrow single-column fields, profile above full 5:4 gallery. Production READY.
Desktop inquiry v19: profile aligned with title, gallery aligned with form and capped by viewport. Production READY.
v20 fixed invalid nested :has selector. Production IAB 1280x720 form and image both at y195. Local start failed on missing accounts.username.
Inquiry2 production: progress in form outside gallery, fixed CTA hidden on experts and brief. Build/tests passed. IAB 390px verified only form submit.
v21 desktop profile and gallery share themed border and rounded corners. Production READY.
v22 desktop inquiry title in left form, back below logo. Production IAB verified both cards start y102.
v23 desktop inquiry cards stretch equally. Production verified matching top and bottom at 1280x720 and 1920x1080.
2026-12-17 copy1 deployed. Customer CTAs, notices, sharing, contact consent and voucher copy reviewed against flexfit-copy-audit (pre-change). Retain legal operator and co-brand attribution. Build/test passed, eight production HTTP checks passed. No live email sent.
Style feeling1 production: 3:2 contain, max 1200, 3/2 columns, independent preview. Build/tests and 9 production assets verified. IAB unavailable for interaction.
Notices1 production READY. Flexfit labels for customer, partner, admin, SMS and mail templates. Separate mailSiteUrl for mail links, preserved OAuth and payment settings. Build and tests passed including customer mail assertion. No real notifications sent.
Style hold1 production: removed zoom buttons and added 550ms press on image. Build and tests passed.
Style back1 production: text back above step 2 and 3. No redundant back on step 1. Build/tests passed.

## 2026-12-17 — Budget estimate update from JEGA-Living-Production

- Cloned upstream reference into `.source/` (gitignored) and ported commits `df72e5c`, `7880c49`, and `f3099b0` covering the 17/12-approved budget estimate (`Khái toán ngân sách`): ±10% spread, updated Flexfit/BENCO unit rates, 5 optional built-in items, 2-branch `Căn hộ` / `Nhà tầng` questionnaire, split stairs (`n-stairs` + `n-railing`), plumbing/rewire (`n-plumbing`), ceiling paint (`n-ceiling-paint`), and updated exclusions.
- Added `tests/budget.mjs` to `npm test` and bumped cache-busting query strings (`v=20261217-budget1`).
- Verified `npm.cmd run check` (148 files, 511 assets) and full `npm.cmd test` (21 partner tests, style scoring, 3 budget tests, standalone HTTP checks) all pass. Local server started at http://127.0.0.1:4321. No Git push or Vercel deploy performed.


## 2026-12-17 — Flexfit 2026 VAT-inclusive budget update (local ready)

- Updated `public/js/data.js`, `public/js/engines.js`, `public/js/ui.js`, `public/js/flows/budget.js`, `public/js/store.js`, `public/js/actions.js`, `public/js/copilot.js`, `public/js/chat-content.js`, `public/css/app.css`, `public/flexfit-template.html`, `public/js/app.js`, and `tests/budget.mjs`.
- Verified UTF-8 integrity (0 mojibake), `npm.cmd run build` (148 files, 511 assets), and full `npm.cmd test` (21 partner tests, style scoring, 3 budget tests, standalone HTTP checks).
- Live locally at http://127.0.0.1:4321/#/budget with cache key `v=20261217-budget2`. Pending user confirmation to deploy to Vercel production.

- Updated Lite / Standard / Premium furniture unit rates directly from the 3 official PDFs in `Báo giá tham khảo/` (`v=20261217-budget3`).

Integrated Flexfit origin/main through 852ec1c with local 57c68df. Retained style back button and new VAT-inclusive Flexfit rates.

## 2026-12-17 — Combo Nhà phố / nhà tầng

- Ported upstream `JEGA-Living-Production` commits `84f57eb`, `17baf64`, `2942c1d`, and `5d1cc8a` into Flexfit standalone (`public/js/combo-rules.js`, `public/css/combo.css`, `public/js/flows/combo.js`, `server/v1/core.mjs`, `server/v1/combo.mjs`) and bumped cache keys to `v=20261217-nhapho1`.
- Added end-to-end `nhapho` combo and voucher pricing checks to `tests/standalone.mjs`. Verified UTF-8 integrity, `npm.cmd run build` (149 files, 511 assets), and full `npm.cmd test` (21 partner tests, style scoring, 3 budget tests, standalone HTTP checks).
2026-12-18: 3D picker uses nine FLEXFIT_PROJECTS and render-styles.js for prompt and preview. Shared facts keep quiz keys. Build and npm test passed.
2026-12-18: Desktop 3D setup splits the floor plan and 3x3 style picker at 900px workspace width. Mobile and replacement library stay stacked. Build and tests passed.
2026-12-18: Full-width desktop render setup without enclosing borders, dark task error and retry colors 10.3:1. Build and tests passed.
2026-12-18: Desktop plan preview spans shared grid rows 2-4, from style tiles to note input. Build and tests passed.
2026-12-18: Recompute mobile consultation bar after mounting each workspace. Hide for visible same-destination consultation actions including 3D results. Build, tests and mock CTA state checks passed.
Mobile home menu always keeps the fixed Flexfit CTA despite the contact tile. Survey stays hidden. Build, tests and state checks passed.
Desktop render setup header spacing halved, mobile unchanged. Build and tests passed.

## 2026-12-18 — Flexfit Privacy Policy & Terms update

- Updated `public/chinh-sach.html`, `public/js/consent.js`, `public/flexfit-template.html`, and `public/js/flows/home.js` (`v=20261218-policy1`).
- Replaced JEGA pink styling and legal entity details with Flexfit blue + dark mode support and Công ty Cổ phần Flexfit legal info from `flexfit.vn` (JEGA Việt Nam listed as technical processor). Aligned all product/login/partner/disclaimer copy with live Flexfit standalone behavior.
- Local `npm.cmd run build` and `npm.cmd test` run to verify syntax, partner, style, budget, and standalone checks. Local only, not deployed yet.
2026-12-18: Style result uses 125 WebP photos across nine Flexfit Lookbook groups. Three 4:3 previews, fullscreen gallery. Legacy unmapped styles show a labeled selected project group if available. Build/tests passed.
Desktop 3D title now shares grid row with style label, no bottom margin. Build and tests passed.
Quiz now ranks selected Flexfit projects using their catalog captions. 1215 single-photo combinations, legacy override, blend, build and tests passed.
Room suggestions use 24 matched Lookbook images and three existing style illustrations for missing rooms. All 27 assets, build and tests checked.

## 2026-12-18 — Branch `thao-update`: Budget VAT cleanup & `Phối nhiều món`

- Created branch `thao-update` from `main`.
- Updated `public/js/flows/budget.js` and `public/js/data.js` (`v=20261218-vat1`) to show VAT only once at `Tổng ước tính` and once in `Đã gồm:`.
- Ported `Phối nhiều món` (`#/tryon/compose`) from upstream `JEGA-Living-Production` (`4765666` + `6143a54`) across `public/js/flows/compose-room.js`, `public/js/tryon-guide.js`, `public/css/compose-room.css`, `public/js/flows/tryon.js`, `public/js/app.js`, `public/flexfit-template.html`, `public/tryon/rooms/rough-living-room.jpg`, `server/tryon.mjs`, `server/catalog.mjs`, and `tests/tryon.mjs` (`v=20261218-compose1`).
- Adapted `compose-room.css` to Flexfit's CSS tokens and light/dark contrast requirements (`--brand-ink` on dark surfaces, white checkmarks on `--brand`, explicit search/select contrast, white thumbnail backing in dark mode, and hiding `#flexfit-mobile-cta` on `#/tryon/compose`).
- Verified `npm run build` (153 files, 511 assets) and full `npm test` (partners, style-scoring, budget, tryon, standalone) all pass. Changes remain uncommitted/local on `thao-update` unless requested to commit/push/deploy.

## 2026-12-18 — Branch `thao-update`: Budget VAT removal & −20% unit rates

- Removed all customer-facing VAT wording from the budget module (`public/js/flows/budget.js`, `public/js/engines.js`, `public/js/actions.js`, `public/js/chat-content.js`) and reduced all budget item unit rates by 20% via `RATE_FACTOR = 0.8` in `public/js/engines.js`.
- Updated `tests/budget.mjs` and bumped cache keys to `v=20261218-budget4` in `public/js/app.js` and `public/flexfit-template.html`.
- Verified `npm run build` (153 files, 511 assets) and full `npm test` (21 partner tests, style scoring, 3 budget tests, tryon compose test, standalone HTTP checks) all pass on `thao-update`.

## 2026-12-18 — Branch `khai-toan-3D`: Tính giá sơ bộ từ 3D

- Created branch `khai-toan-3D` from `thao-update`.
- Implemented the new `estimate3d` module (`public/js/estimate3d-rates.js`, `public/js/flows/estimate3d.js`, `public/css/estimate3d.css`, `server/estimate3d.mjs`, `POST /api/estimate3d/analyze`) under `Đã có thiết kế` (`group: 'post'`), with unit rates dynamically derived from the Budget module (`RATE_REF`, `RATE_MARKET`, `LEVELS`, `RATE_FACTOR = 0.8`).
- Updated `public/js/flows/home.js` (`needs.build.choices`) to replace `Mình cần chuẩn bị bao nhiêu tiền?` with `Mình muốn nhận giá sơ bộ từ bản vẽ 3D` pointing to `estimate3d`.
- Enhanced `public/js/pdf-image.js` with `pdfToImages()` for multi-page 3D PDF uploads and bumped cache keys to `v=20261218-e3d1` in `public/js/app.js` and `public/flexfit-template.html`.
- Added `tests/estimate3d.mjs` to `npm test`. Verified `npm run build` (157 files, 511 assets) and full `npm test` (21 partner tests, style scoring, 3 budget tests, estimate3d tests, tryon compose test, standalone HTTP checks) all pass. Local only, not committed/pushed/deployed.


## 2026-12-18 — Full customer dossier share button (`Chia sẻ hồ sơ`)

- Implemented `public/js/dossier-share.js` and `shareDossier()` in `public/js/share.js` to assemble a single shareable `/s/<id>` page containing Mặt bằng, Phong cách (Style), Ảnh 3D sơ bộ, and Dự toán ngân sách (plus house facts & completion status pills).
- Added the `Chia sẻ hồ sơ` button right below `Xem đầy đủ: thông tin nhà, tài liệu →` in `#journey` (`public/js/app.js`) and in the `#/home` header (`public/js/flows/home.js`), styled in `public/css/app.css` with cache keys bumped to `v=20261218-dossier1`.
- Updated `server/v1/share.mjs` to support `kind: 'dossier'`, up to 8 embedded images, and Flexfit branding on `/s/<id>`.
- Verified `npm run build` (158 files, 511 assets) and full `npm test` (including new `dossier` share checks in `tests/standalone.mjs`) all pass. Local only, not committed/pushed/deployed.
Merged thao-update 113d2ca and khai-toan-3D 8df2cfb into main with existing Lookbook and render updates. Build and full npm test passed including estimate3d, budget, compose and dossier.
Render recovery: register V1 background promise with Vercel waitUntil. Build, full test suite and node --experimental-test-module-mocks tests/render-recovery.mjs passed (182s simulated). No live AI run.
3D render: build, npm test, mocked render-checkpoint and render-recovery passed. Real provider latency remains unverified.
Reverted cf11748 at user request. Start in light mode on every page load. Desktop taste styles follow the explicit website toggle only.

## 2026-12-21 — training-update

Style now displays “Nên nhờ chuyên gia tư vấn”. The training branch retains combo, dossier, Style and sticky-budget changes. Ordinary 3D rendering and try-on use their pre-session behavior.
Merged training-update 99ed3dd into main, kept both documentation histories. Build, npm test and both mocked render recovery tests passed.
Flexfit Living web logos and favicon assets from supplied ZIP. Responsive rules in public/assets/brand/chen-logo.css. Build and npm test passed.
Step 1 uses nine Flexfit feeling photos and 3:1 style affinities. Existing results retained. Build and npm test passed.
Style step 3 now offers two palettes per selected project. Retained previous palette data for saved portraits. Build and npm test passed.
Flexfit AI usage report shows successful units, prices and pre-VAT totals. Collection tracking and estimate image counts begin with this release.
GA4/SEO preview dpl_8MxFNAtWdfgUioKSmSRE5PwnSxkQ only. Preview has no env, dynamic routes redirect to root. Local seeded HTTP and GA4 simulation passed. Wait for explicit production approval.
Production 440f3a4 rolled back to dpl_Aev5JGpwYuJNWkQWJo38chYdiWT3 after two initial GA requests. Corrective branch only. Real gtag isolated tests passed in three sessions with collection blocked.


## 2026-12-23 — Temporarily hide `Tính giá sơ bộ từ 3D` (`estimate3d`)

- Disabled `estimate3d` in `public/js/modules.js` (`defaultOn: false`), `config/flexfit.public.json`, `config/site-modules.public.json`, and `server/flexfit.seed.json`.
- Updated `public/js/flows/home.js` so `welcomeChat` (`Thi công`) falls back to `budget` when `estimate3d` is off, `renderKnown` (`Đã lưu`) filters by `isOn(...)`, and `renderMetrics` skips disabled flows. Bumped cache keys to `v=20261223-hide-e3d1` in `public/js/app.js` and `public/flexfit-template.html`.
- Verified `npm run build` (160 files, 511 assets) and full `npm test` all pass. Local only; not pushed or deployed.


## 2026-12-25 — Branch `minor-update`: Referral / voucher code input

- Created branch `minor-update` from `training-update`.
- Added optional `Mã giới thiệu` (`referralCode`) input to customer login (`public/js/flows/home.js`), account editing (`public/js/actions.js`, `public/js/store.js`), shared contact/lead/quote forms (`public/js/contact-form.js`, `public/js/flows/tryon.js`, `public/js/sync.js`), and Combo voucher/B2B forms (`public/js/flows/combo.js`).
- Updated backend (`server/v1/auth.mjs`, `server/v1/customer.mjs`, `server/v1/combo.mjs`, `server/v1/portal.mjs`) and partner portal UI (`public/js/pro-portal.js`, `public/js/pro-leads.js`) to store, search, display, and export `Mã giới thiệu`. Bumped cache keys to `v=20261225-ref1`.
- Added end-to-end assertions in `tests/standalone.mjs`. `npm run build` and full `npm test` passed. Local only on branch `minor-update`.

- Replaced colloquial "Ốp combo" / "ốp lên mặt bằng" copy in `public/js/flows/combo.js` and `server/combo-plan.mjs` with upstream `JEGA-Living-Production` wording (`73ee66b`, `905af38`), bumped cache key to `v=20261225-ref2`, verified build + `combo-plan.mjs`, and started local server at http://127.0.0.1:4321.