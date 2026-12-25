# Decision log

## 2026-12-12 — Extract the existing white-label runtime

Keep shared runtime modules because Flexfit is configuration of JEGA, not a separate source package. Omit upstream deployment scripts, design archives, and unrelated tooling from the extracted app. Add only the Vercel handlers needed for its standalone deployment. Keep `.source/` only as an unmodified reference.

Use the real public partner configuration and portfolio, with a separate local PGlite database. Force every local API request into the Flexfit context so missing or altered `p` cannot fall back to the general marketplace. Serve the Flexfit customer app at `/` and retain `/flexfit/admin` for the partner portal.

Use a local-only development portal account; keep original authentication and partner membership checks. AI and external authentication providers remain unconfigured until credentials are explicitly supplied.

## 2026-12-12 — Deploy the isolated Flexfit site

Create a new project in the Panama Vercel team, use the user's dedicated Neon URL only as a sensitive production environment variable, and seed only public Flexfit data into that database. Do not create/import a weak default production account or bring over customer data. The database connection works for production API reads.

Use `vercel.json` to send `/` to the Flexfit page and `/api/v1/*` to `api/v1.js`, preserving the original API path through `__path`; ordinary `/api/*` calls use the shared catch-all but force the Flexfit partner scope. Vercel serverless requests may have `req.socket === null`, so derive IP from the forwarded header as a fallback.

Keep the portal without an initial production member until the owner supplies a verified account email; do not grant access to an invented local address. Google and AI provider credentials are separate setup items.

## 2026-12-14 — Flexfit expert card

Describe the exclusive expert-directory entry as a direct way to contact Flexfit and receive tailored advice. Keep its existing expert flow, which leads into Flexfit's exclusive profile and contact route.

## 2026-12-14 — Flexfit direct lead form

The Flexfit-only expert form requires a valid phone number, accepts an optional description and one optional JPG/PNG/WEBP/PDF attachment, and keeps explicit consent. It creates a guest session instead of requiring phone OTP. Attachments are saved in browser IndexedDB until sent, then compressed into the existing private home-profile media payload. The API validates phone independently and limits each phone to three Flexfit leads per 24 hours.

## 2026-12-14 — Hide MOHO wording in Flexfit Combo

Strip the MOHO word from customer-facing Combo copy at the API presentation boundary and the static fallback. Map the MOHO supplier label to Flexfit, while keeping source IDs and supplier keys intact so existing bundle links and routing continue to work. Deploy to the selected standalone Vercel project under the user's existing deployment request; do not push upstream.

## 2026-12-14 — Route Flexfit product quotes to Flexfit

For `quote` requests created in the Flexfit channel, assign all selected item IDs directly to the configured Flexfit partner profile instead of routing by each product's supplier. Keep supplier routing unchanged on the generic JEGA channel. Fail closed if Flexfit's recipient profile is not configured, so requests can never fall back to a supplier. Show Flexfit as the quote recipient in the try-on/product quote dialog.

## 2026-12-14 — Default Flexfit product search to interiors

Initialize the catalog category filter to `Nội thất` and return to that default when clearing filters. Keep the remaining category options available so visitors can broaden or change their search.

## 2026-12-14 — Flexfit consultation CTA

On Flexfit's expert CTA cards, say `Nhận tư vấn từ Flexfit` instead of describing the consultation as free. Keep the existing generic JEGA copy and supplier CTA unchanged.

## 2026-12-14 — Flexfit expert page heading

Show `Gửi thông tin để Flexfit tư vấn` as the page heading only when the experts directory is rendered on Flexfit's white-label route. Keep JEGA's shared heading unchanged.

Use the updated wording `Gửi nhu cầu cho Flexfit` for that Flexfit-only heading; keep JEGA's shared heading unchanged.

## 2026-12-14 — Fixed Flexfit CTA on mobile

Add a Flexfit-only mobile CTA above the bottom tabs across customer screens. Route it through the existing experts flow, and reserve bottom space in the workspace and chat so content and the composer remain reachable. Keep it off desktop and partner/admin routes.

Use the same Flexfit wording for the experts flow name and journey milestone so progress and home resume UI remain consistent with the experts page title.

## 2026-12-14 — Persistent theme switch and contrast

Add a light/dark toggle to the customer and partner-admin top bars. First visit follows the device preference; a manual choice is stored in local storage and shared across desktop and mobile. Dark-mode colors are driven by theme tokens, and selected/disabled/muted copy must keep at least 4.5:1 text contrast. Theme-dependent button surfaces, including `.tryon-expand`, use surface tokens rather than fixed white.

## 2026-12-14 — Flexfit brand blue

- Replaced JEGA pink accents on the standalone home screen with Flexfit blue. Light theme uses the profile brand color `#0b2b4c`; dark theme uses a brighter blue `#28578a` and blue-tinted home feature cards. The light/dark surfaces and mobile shell also use a blue-slate palette. Existing warning/error colors remain semantic.
- Local `npm.cmd run build` passed. Key text/surface and CTA pairs range from 5.54:1 to 14.44:1. Production deployment `dpl_9q3Fa2qgUDuK9QfbHhrshd3pkDwS` reached READY at https://flexfit-standalone.vercel.app; page and all three stylesheet URLs return HTTP 200 with the updated blue theme.


## 2026-12-14 — Flexfit free 3D via Zalo CTA

- Removed the “Một số tính năng đang ẩn” login banner on the Flexfit home page. Replaced the 3D card copy with “Nhận 3D miễn phí qua Zalo”, removed its locked/gray state, and routed it to the existing Flexfit request form, where the required phone number is used for Zalo follow-up. The JEGA generic banner and 3D flow remain unchanged.
- Local and Vercel builds passed. Production deployment `dpl_G3DmnmiCrHBeBw29JyngLjmx3Pre` reached READY at https://flexfit-standalone.vercel.app. Verified the page and versioned JS return HTTP 200, the page loads the new script key, and the card copy and experts route are served.

## Correction — Flexfit 3D CTA destination

The Flexfit home card `Nhận 3D miễn phí qua Zalo` must open the existing `render` flow (choose/upload a 2D floor plan, then generate 3D). Keep the card visually enabled. Do not route it to the experts lead form.

## 2026-12-14 — Flexfit logo on the try-on screen

- The shared partner configuration can carry a stale JEGA logo. On the Flexfit route, render the local Flexfit brand asset directly in the shared header logo; keep partner-provided logos for other partner routes and JEGA branding on generic routes.
- Local build passed. Production deployment `dpl_BcY7ikFMb3ozSrUJ3a8YgqyXxehT` reached READY at https://flexfit-standalone.vercel.app. Verified page, versioned app/UI modules and `/assets/brand/flexfit.webp` return HTTP 200; the live page contains the Flexfit asset and runtime config.

## 2026-12-14 — Flexfit logo in try-on popup

- Replaced the popup's JEGA logo with the Flexfit logo in both the room-picker and editor views, and changed the dialog's accessible name. Bumped the dynamic script URL so browsers fetch the updated popup code. The app header change alone did not affect this separate popup.
- Local build passed. Production deployment `dpl_14H2W4irS8cD9m97SierakjDbJow` reached READY and aliases to https://flexfit-standalone.vercel.app. Reloaded the live try-on route and visually confirmed Flexfit branding; the popup script, logo asset and page return successfully.

## 2026-12-14 — Remove Flexfit triage entry

- Removed “Tôi chưa biết bắt đầu từ đâu” from Flexfit home and chat suggestions, and redirected its old route to Flexfit home. Generic JEGA retains the triage flow.
- Local and Vercel builds passed. Deployment `dpl_3JqskGnbV2gYJXszJvYizYZW8QL6` reached READY at https://flexfit-standalone.vercel.app. Verified the page and cache-busted app/home/copilot modules return HTTP 200 and include the Flexfit-specific removal logic.

## 2026-12-14 — Remove home feature stars on Flexfit

- Disable decorative star badges on Flexfit home cards while keeping generic JEGA card badges unchanged.
- Local and Vercel builds passed. Deployment `dpl_3PLEcW87v1Zb3QXvxa5ToRvTajTr` reached READY at https://flexfit-standalone.vercel.app. Verified production page/app/home module return HTTP 200 and the home renderer disables featured stars when partner slug is Flexfit.

## 2026-12-14 — Fit verified badge to its text

- Updated `.ex-ok` as an inline-flex badge with `width: fit-content`, `max-width: 100%`, and no wrapping so its background ends at the label text.
- Local and Vercel builds passed. Deployment `dpl_AJ55fWnJr6ZmZE8SzzD5qGjrRHxB` reached READY at https://flexfit-standalone.vercel.app. Verified the page and cache-busted app CSS return HTTP 200; the production rule includes fit-content and nowrap.

## 2026-12-14 — Flexfit location panel surface

- Changed the confirmed “Nhà bạn ở tỉnh/thành nào?” panel to the paper surface token to match the partner card in light and dark themes. The `.guess` confirmation state retains its warning surface.
- Local and Vercel builds passed. Deployment `dpl_9QXNRgoeZmMxL2X6rdakvXH7Jz3Q` reached READY at https://flexfit-standalone.vercel.app. Verified the page and cache-busted CSS return HTTP 200 with the Flexfit-specific surface rule.

## 2026-12-15 — Three-screen style quiz

Keep only feeling, project-photo selection, and color palette as required questions so the quiz stays quick on mobile. Use the nine real Flexfit projects from the supplied archive and limit picks to three. Move birth date and feng shui to an optional expandable section on the result. Keep the current style scoring and result renderer so the project recommendations, colors, materials, and room-by-room advice remain intact.

## 2026-12-15 — Brand the style summary prompt

Show Flexfit customers that the saved style brief is intended to accompany a request to Flexfit. Keep the shared JEGA prompt for the generic JEGA flow. Select the wording from the loaded partner slug in the result renderer so the two experiences do not share a stale label.

## 2026-12-15 — Flexfit result suggestion label

Use “Gợi ý” as the secondary result-card label for Flexfit. Preserve “Bước tiếp theo” on generic JEGA routes. Leave the existing suggestion action and title intact.

## 2026-12-15 — Preserve full feeling variety on Flexfit

Flexfit uses the same complete nine-option feeling question as the shared style data. Do not reduce its options to a short subset. Keep the existing three-screen flow, one-to-three project-photo selection, palette step, and result calculations intact.

## 2026-12-15 — Partner-aware personal-preferences copy

Use the active partner name in the empty personal-preferences prompt. Flexfit should say “Flexfit”; the shared generic flow should continue to say “JEGA”.

## 2026-12-15 — Partner-aware login gate copy

For Flexfit's unlock dialog, use “Đăng nhập để sử dụng tính năng” and name Flexfit as the sender of the Zalo code. Preserve current JEGA wording in the generic experience.

## 2026-12-15 — Score style using the current Flexfit questions

Use fixed normalized groups for the three required answers. Feeling contributes 35 points, selected real Flexfit projects contribute 45, and the chosen palette contributes 20. Normalize each photo's style tags and average across one to three selections so the score reflects the mix of references without increasing just because the customer selected more cards. Keep the 75% closeness threshold for an automatic secondary style. Legacy removed dislike/rejected answers do not affect current style ranking.

Implementation verification — full build and test suite passed. Production deployment `dpl_BmLz5ehxpRWv7XAcNFNh5ntjqyC9` reached READY at https://flexfit-standalone.vercel.app. Production engine and versioned entry modules returned HTTP 200.

## 2026-12-15 — Fix the outer province prompt warning surface

When the Flexfit province selector is empty or being edited, neutralize both the inner place control and the enclosing warning banner so it matches the card surface. Keep the warning colors for an automatically guessed province awaiting confirmation.

Production verification — deployment `dpl_HKVuRSVLuDxuoSy8Ghsvd2FJXw4K` is READY at https://flexfit-standalone.vercel.app. Page, app entry, and stylesheet returned HTTP 200. The CSS retains the warning selector for guessed locations.

## 2026-12-15 — Mobile product-search text contrast

Explicitly style the product catalog search input with the current theme's primary text and surface colors, and its placeholder with the full-opacity muted token. Disable native search appearance to prevent mobile browser styling from reducing contrast. The resulting placeholder contrast exceeds 4.5:1 in both themes.

Production verification — `dpl_CNoV1i1M9tzPoFBKKDMMjqpy2P9z` reached READY at https://flexfit-standalone.vercel.app. The page and versioned stylesheet return HTTP 200 with the explicit search-field colors.

## 2026-12-15 — Dark-theme switch state contrast

Keep the progress bar and switch tracks on separate rules. In dark theme, use slate for unchecked switches and green for checked switches so the two states stay distinguishable. Preserve the light-theme switch palette.

Production verification — deployment `dpl_B5xgaH4Uy2KzWLJjRCrQVboy7avE` reached READY at https://flexfit-standalone.vercel.app. Page and versioned stylesheet returned HTTP 200 with distinct dark-theme checked/unchecked switch colors.

## 2026-12-15 — Stronger mobile dark switch contrast

After a follow-up screenshot, further increase the track contrast. Use a light slate outline for unchecked and a brighter green outline for checked in dark theme. Keep the light theme untouched.

Production verification — deployment `dpl_CyYi2wEfVvr6BZcbbFQoxNcGACY6` reached READY at https://flexfit-standalone.vercel.app. Page and versioned stylesheet returned HTTP 200 with the strengthened dark-theme track and outline colors.

## 2026-12-15 — Partner brand and dark contrast in try-on

Make combo preview labels, voucher copy, voucher artwork, and follow-up messages use the active partner name. Flexfit displays “Flexfit” while generic JEGA retains JEGA wording. Keep real supplier names in supplier fields.

For the single-item and combo room-preview screens, map dark surfaces and text to the app theme tokens. Use high-contrast muted and brand text for secondary labels, focus states, and links so the dark theme remains readable. Keep light-theme styles unchanged.

Production verification — after the user's deploy instruction, deployment `dpl_H6swLC6DDzY4tpm987CwEmGY5cFc` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified page, cache-busted JS and CSS return HTTP 200. Live browser confirmed the Flexfit combo voucher copy and the single-item visualizer's dark-mode layout.

## 2026-12-15 — Improve Flexfit logo contrast in dark try-on

The transparent Flexfit logo has dark navy lettering, which blends into the dark popup surfaces. Preserve the approved logo asset and place it on a small white rounded backing in dark mode. Apply this to the home popup and editor sidebar header, leaving light mode unchanged. Bump the module and shell cache keys whenever changing the popup stylesheet loader.

Production verification — deployment `dpl_4RB1jgNozo3cJ4eSgNzUGU1wWKHu` reached READY and aliases to https://flexfit-standalone.vercel.app. The production mobile simulator shows the logo on the new light backing.

## 2026-12-15 — Keep mobile try-on search visible above the keyboard

The search field was placed below the current-product summary, putting it beyond the popup's bottom edge when the mobile keyboard appeared. On small screens, hide that summary only while the search input has focus. This retains selection state and restores the summary on blur. Use the `:has()` focus selector supported by current mobile browsers.

Production verification — deployment `dpl_HkivgZ4sj9cD7Xa7ThTH8pdLie68` reached READY and aliases to https://flexfit-standalone.vercel.app. Codex in-app browser at 390×844 confirmed the focused search input and query text render at the top of the keyboard zone. Native phone keyboard behavior was not directly exercised.

## 2026-12-15 — Dark combo try-on CTA

On dark backgrounds, the translucent white surface of the combo try-on button made its white text unreadable. Use the Flexfit brand-blue surface with white text and icon in dark mode. Preserve the existing light-mode styling. Verify after the production alias has moved to the READY deployment, since a page open during deployment may still show the previous version.
## 2026-12-15 — Dark-mode investment and compass readability

Use dark green and burgundy surfaces for the combo sensitivity cells and investment verdict in dark mode, with high-contrast light text. Keep the light-mode palette unchanged. On the direction compass, retain full star names but split their two words across two SVG lines to avoid clipping in narrow viewports. Use dark segment fills with light labels in dark mode, and a dark red surface for the bad-direction cards.
## 2026-12-15 — Combo try-on white mode upload clarity and co-brand

- In the combo room-upload screen, the Flexfit partner header uses the existing Flexfit logo asset, which includes the JEGA Living signature, alongside the try-on subtitle. The generic JEGA route keeps its existing brand name without an extra redundant endorsement.
- Improved the upload dropzone in white mode with a pale blue surface, a stronger blue-gray dashed border, and darker title/help text. Existing dark-mode selectors remain in place.
- Updated native-module and stylesheet cache keys. Local build and all tests passed. Production deployment dpl_51yNgwsXWTuK4axQ48n2YT295k9j reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the deployed CSS and JS contain the updated dropzone styles and Flexfit co-brand.

## 2026-12-15 — Combo gallery navigation in dark mode

- Raised the combo gallery previous/next buttons slightly, removed inherited button padding, and set a compact line-height so the chevrons stay centered in their circles.
- In dark mode, the navigation controls now use the Flexfit blue surface with white chevrons. Light mode remains unchanged.
- Updated the combo stylesheet cache key. `npm.cmd run build` and `npm.cmd test` passed. No production deployment was requested or made.


## 2026-12-15 — Use the Flexfit logo in combo try-on

- Replaced the temporary textual `by JEGA Living` line in the Flexfit combo try-on header with the existing `/assets/brand/flexfit.webp` logo. Kept the `Thử combo vào phòng` label and added a white backing in dark mode for logo legibility.
- Updated combo flow and CSS cache keys. Build and all tests passed. Production deployment dpl_E4Kh3oS8JyVSoxqQvBaZtiJ519Dd reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the JS and CSS contain the logo markup/styles and the logo asset returns HTTP 200.

## 2026-12-15 — Hide extra plan-library card descriptions

- Removed the trailing descriptive label from each predefined floor-plan card in the space-advice flow. The image, plan specification, and project name remain visible. Search continues to index the full underlying plan name.
- Bumped app and space-flow module cache keys. Build and all tests passed. Production deployment dpl_5QKqsaxXkU1u4yKdfb5VENoAaq5B reached READY and aliases to https://flexfit-standalone.vercel.app. Verified the deployed space-flow module contains the updated plan-card markup.


## 2026-12-15 — Configure Gemini paid and Muse keys

- Added encrypted Production variables `GEMINI_API_KEY_PAID` and `MUSE_API_KEY` to `panamaai/flexfit-standalone`. Values were not read back or logged.
- Redeployed local Flexfit source as `dpl_BhCApcJZDH2AZydBXgN2DoxEHq4a`, which reached READY and aliases to https://flexfit-standalone.vercel.app. The deployment build completed; API credentials were not independently validated.

## 2026-12-15 — Username/password for Flexfit administration

- The standalone Flexfit partner portal signs in with a username and password. A role-scoped partner_admin account must also belong to the Flexfit partner record. JEGA ADMIN_EMAILS no longer grants administrator access during email or Google login.
- Keep customer login flows independent. Email membership alone no longer grants access to this standalone partner portal. Throttle repeated password failures with the existing account lock fields.
- Production deployment remains a separate user request. The requested production admin account was created directly in Neon with a scrypt password hash and the partner_admin role scoped to Flexfit. The local development seed remains separate and is not copied into production.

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


## 2026-12-15 — Deploy admin dark-mode contrast fix

- Production deployment dpl_EvTVeAFeQVzyt44WiQ8gdVKuzNPP reached READY for panamaai/flexfit-standalone and aliases to https://flexfit-standalone.vercel.app.
- Verified the admin route and cache-busted app.css return HTTP 200. The served page references the new CSS key, and the stylesheet contains the theme-token stat-card and placeholder rules.


## 2026-12-15 — Clarify portal empty customer list

- The portal headline metrics count page-view events and account records independently, while the customer table is built from saved home profiles. Guest account records can exist before a home profile, so nonzero visits/accounts with an empty table is expected.
- Replaced the ambiguous empty row with an explanation that displays the separate visit/account totals and says a customer appears after saving a home profile. Bumped the pro-portal module import cache key.
- `npm.cmd run build` and `npm.cmd test` passed. Production deployment `dpl_7sgwHBtERSX8BoGFaHiQHs3AiujM` reached READY and aliases to https://flexfit-standalone.vercel.app. Verified admin route, app module, and pro-portal module return HTTP 200 and the served JS contains the new explanation.

## 2026-12-15 — Count form leads and expose verification state

Treat an unverified contact form as a lead, not as an authenticated customer. Reuse each request's phone/email and account verification timestamps. Show a clear verification state in the portal and export. Count form submitters in the contacts metric, while requiring the `customer` role for verified-account-only counts so partner staff accounts do not inflate customer metrics.
## 2026-12-16 — Desktop entry
Reuse the mobile needs list and FLEXFIT_PROJECTS on Flexfit. From 981px show a selectable nine-photo gallery, 5,000 projects from the profile, hotline and Zalo OA. Build and full tests passed.

Desktop gallery v2 uses full width, a vertical thumbnail strip from 1300px and profile-based factory copy. Production dpl_AjtZK8CnFYBPcp1hdhgv85paEY1i READY.

Gallery v3 cycles every five seconds unless hidden, reduced motion or picker interaction. Hover the down arrow for thumbnails. Build and tests passed. Production dpl_4Qp9SR6DhtquZ3Aj4EWWRxKEgoKn READY.
Desktop needs cards use a shared left inset and left-aligned text to keep rows aligned across different title lengths. Thumbnails are 100x76 in 96px minimum rows. Production dpl_HumrGi3UFwAQRmaVPuWT8ZTwtzEZ READY.
Flexfit welcome v1 uses a per-browser first-view flag, skips logged-in or in-progress homes, and offers replay. Three scripted branches use openFlow. Build and tests passed. Production dpl_5iXQ9fGfRqoBnn8FqnbC8erDs3Mn verified replay, all branch choices and combo navigation. Old local DB lacks accounts.username.
Contact login preserves guest identity and stores contact_email only. Never merge by unverified identifiers. AI gate allows contact sessions.
Portal routes require ff_admin_s and sessions.admin_login. Reject old shared admin sessions on customer routes.
Flexfit repeat leads require note or new attachment. Compare normalized phone, normalized note and SHA256 of submitted image preview within 24h under transaction lock. Same-code retries remain idempotent.

## 2026-12-17 — Port upstream budget estimate updates (17/12 approval)

- Synced the three upstream budget commits (`df72e5c`, `7880c49`, `f3099b0`) from `admin-panama/JEGA-Living-Production` into the standalone Flexfit workspace across `data.js`, `engines.js`, `flows/budget.js`, `flows/home.js`, `actions.js`, and `copilot.js`.
- Preserved all Flexfit-only customizations (style scoring, branding, welcome flow, portal auth) and kept runtime independent of `.source/`.
- Added regression coverage in `tests/budget.mjs` and wired it into `npm test`. Local only; no upstream push or production deploy performed.


## 2026-12-17 — Flexfit 2026 VAT-inclusive budget pricing & simplified UI

- Adopted Flexfit's 2026 Lite and Standard PDF price lists (VAT-inclusive) with Premium at `1.2×` Standard; separated `f-kitchen-top` (tủ bếp trên sát trần) as an optional off-by-default item.
- Added 8% VAT to BENCO finishing/renovation unit rates so all budget outputs and notes consistently reflect VAT-inclusive estimates.
- Renamed tiers to `Lite` / `Standard` / `Premium`, removed the 10% contingency, replaced min–max ranges with a single approximate figure (`~XXX tr`), and moved `qty × unit rate` into a per-row expandable arrow toggle.

- Replaced the temporary `1.2×` Premium multiplier with exact unit rates from `Báo giá tham khảo/Premium.pdf` and updated Standard from `Báo giá tham khảo/Standard.pdf` (Plywood E0 kitchen/fridge, Picomat vanity/laundry).

## 2026-12-17 — Add Nhà phố / nhà tầng to Combo module

- Synced upstream `JEGA-Living-Production` commits `84f57eb`, `17baf64`, `2942c1d`, and `5d1cc8a` into Flexfit standalone across `combo-rules.js`, `combo.css`, `flows/combo.js`, `server/v1/core.mjs`, and `server/v1/combo.mjs`.
- Preserved Flexfit white-label copy (`withoutMohoText`, Flexfit supplier label, Flexfit voucher/logo branding) while relaxing existing DB `unit_type` CHECK constraints idempotently and seeding the 3 `nhapho` bundles once via `app_settings`.
- House room counts (`bedrooms`, `living`, `baths`) adjust bundle sets/prices and bath add-ons dynamically on both client and server (`claimVoucher`). Default rental ROI baseline for `nhapho` is 20M empty / 30M furnished.


## 2026-12-18 — Flexfit Privacy Policy & Terms alignment

- Assigned **Công ty Cổ phần Flexfit** (MST `0107295571`, `cskh@flexfit.vn`, `1900 633 588`, target domain `flexfit.vn`) as the data controller and moved **Công ty Cổ phần JEGA Việt Nam** to section 4 as the technical platform processor.
- Aligned all policy/terms claims with the live Flexfit standalone experience: quick contact login (name/phone/email), exclusive Flexfit routing for consultations/quotes/vouchers, removal of disabled features (BOQ, AI chat, `Tải bản sao hồ sơ nhà` button), and explicit reference disclaimers for Lite/Standard/Premium budget estimates and Combo/Voucher pricing.
- Styled `public/chinh-sach.html` and `public/js/consent.js` with Flexfit blue tokens, Flexfit favicon, and `flexfit-theme` dark mode support.
Use exact project captions for results and render prompts. Legacy scoring labels remain internal to preserve feeling and palette weights. Explicit changes take priority.

## 2026-12-18 — Branch `thao-update`: Deduplicate budget VAT copy & port `Phối nhiều món`

- Kept VAT disclosure in the budget flow to exactly two places: the `Đã gồm VAT` badge next to `Tổng ước tính` and the `Đã gồm:` breakdown line. Removed repeated VAT wording from the tier line and reference disclaimer.
- Ported upstream `Phối nhiều món` (`#/tryon/compose`, 2–10 catalog items via Gemini `composeContent`, room + optional style reference, local IndexedDB history) from `JEGA-Living-Production` (`4765666` + `6143a54` catalog `TRY_CATS`) while adapting `public/css/compose-room.css` to Flexfit's blue light/dark token palette and hiding `#flexfit-mobile-cta` on `#/tryon/compose` to prevent mobile footer overlap.

## 2026-12-18 — Branch `thao-update`: Hide VAT wording and discount all budget unit rates by 20%

- Removed every customer-facing mention of VAT in the budget module (UI header badge, `Đã gồm:` breakdown, share text, save message, CSV export total row, chat card, and `r-partition` assumption) so the estimate does not state whether VAT is included or excluded.
- Applied `RATE_FACTOR = 0.8` in `budgetItems()` (`public/js/engines.js`) rather than mutating each rate table independently, guaranteeing an exact 20% reduction across all 4 rate sources (`RATE_REF`, `RATE_MARKET`, inline `rates`, inline `rate`) while keeping the original Flexfit/BENCO reference tables auditable.

## 2026-12-18 — Branch `khai-toan-3D`: 3D preliminary quote module (`estimate3d`)

- Placed `estimate3d` (`Tính giá sơ bộ từ 3D`) in `group: 'post'` (`Đã có thiết kế`) and replaced the `Thi công` welcome choice `Mình cần chuẩn bị bao nhiêu tiền?` with `Mình muốn nhận giá sơ bộ từ bản vẽ 3D` routing to `estimate3d`, while keeping `budget` intact under `Chưa có thiết kế`.
- Derived all 30 canonical 3D catalog unit rates in `public/js/estimate3d-rates.js` directly from `RATE_REF`, `RATE_MARKET`, `LEVELS`, and `RATE_FACTOR` so `estimate3d` and `budget` always share one pricing source of truth across `Lite` / `Standard` / `Premium`.
- Added client-side multi-page PDF-to-JPEG rendering (`pdfToImages`, up to 6 pages at 1600px) so large 3D PDFs preview cleanly in the browser and fit within Vercel's 4.5 MB request body limit, while retaining raw PDF fallback.


## 2026-12-18 — Full customer dossier share (`dossier`)

- Reused the existing `/api/v1/shares` + `/s/<id>` sandboxed snapshot pipeline instead of introducing a separate public-link mechanism, adding `kind: 'dossier'` and raising `MAX_IMGS` to 8 so both uploaded floor plans and 3D render images fit in one shareable page.
- Prioritized 3D render images as `images[0]` so Zalo/Facebook `og:image` previews display the 3D visual first, while rendering sections in logical order (Overview → Mặt bằng → Phong cách → Ảnh 3D sơ bộ → Dự toán ngân sách).
- Placed the button directly under `Xem đầy đủ: thông tin nhà, tài liệu →` in the `#journey` popover (reachable from every screen) and also at the top of `#/home` for consistency. Applied Flexfit brand color (`#0b2b4c`) and Flexfit logo on `/s/<id>` pages.
V1 function cap 300s, render running window 240s, client poll 255s. Check existing job before retry. Wait screen avoids synthetic completion indicators.
3D workspace jobs checkpoint the cutaway and layout before rooms to avoid re-billing completed steps on retry. Image budgets 100s each, layout 40s, interruption 275s, browser 290s, function 300s.

## 2026-12-21 — training-update

Keep the combo flow and its shared scale reference. Remove this session’s ordinary render and try-on changes at the team’s request.
AI report uses integer hundredths of VND. Exclude layout, failures and unknown quantities. Show one monthly fee only in the 30-day estimate.
Supersedes monthly estimate: all periods show AI usage only, excluding maintenance.
Flexfit analytics only on the production origin after consent. Use fixed screen names and manual page_view. Allow crawling noindex paths. Keep public canonical URLs in server HTML.
Set send_page_view false globally before js initialization and again in config. Testing only the application dataLayer missed an automatic first hit.


## 2026-12-23 — Temporarily hide `estimate3d` (`Tính giá sơ bộ từ 3D`)

- Turned off `estimate3d` via the module/feature toggle (`defaultOn: false` in `public/js/modules.js` and `estimate3d: false` in Flexfit/site configs and seed) instead of removing code, so the card, direct route (`#/estimate3d`), and AI endpoints (`/api/estimate3d/*`) are hidden/blocked while development continues.
- Made the Flexfit welcome survey (`Thi công`) and `Hồ sơ nhà` (`Đã lưu`) respect `isOn('estimate3d')` so no stale 3D-pricing wording or entry remains visible while the module is off.


## 2026-12-25 — Branch `minor-update`: Optional referral / voucher code input

- Added an optional `Mã giới thiệu` (`referralCode`, up to 64 characters) field to both customer login (`contactLogin` and account profile) and all customer submission forms (Flexfit lead form, consultation/quote contact form, Combo voucher & B2B forms) so customers with a voucher/referral code can enter it at either step without blocking customers who do not have one.
- Stored the value both on the customer account (`accounts.referral_code`, migrated idempotently in `ensurePwCols`) and per request (`requests.contact.referralCode`), preserving it across guest-to-member merges and surfacing it in confirmation emails and the `/flexfit/admin` portal (table, detail, search, and CSV export).

- Aligned Combo 2D-to-3D wording with upstream `JEGA-Living-Production` (`73ee66b`, `905af38`), removing colloquial "Ốp" across the combo detail banner, floor-plan upload modal, result sidebar, and `bad_combo` API error message in favor of "Thử combo này trong căn nhà của bạn" / "Thử trong nhà tôi" / "Combo đang thử".