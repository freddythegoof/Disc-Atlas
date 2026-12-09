# Legal and accessibility checklist audit — December 8, 2026

Task q09w8m: the 20-item website legal checklist, applied to Disc Atlas as it is, not as a template.
Branch `claude/legal-compliance-audit` from `origin/main` `ef0d721`. Disclosure fixes only: nothing here changes
what Disc Atlas collects. `public/data.json`, the catalog pipeline and the migrations are untouched.

Every change traces to an inventory line below (`I-n`). Items that need facts the repository does not hold are
left for Freddy at the end; no business detail, contact, retention period or permission is invented.

## 1. Inventory (from the public build: `workers/public.mjs` + `public/` + `web/index.html`)

### Pages

| # | Route | Source | Notes |
| --- | --- | --- | --- |
| I-1 | `/` (Flight Atlas, Directory, My Bag, Coach, detail panel) | `web/index.html` | Main app. `/?bag=1`, `/?coach=1` open My Bag and Coach. |
| I-2 | `/signin`, `/profile`, `/account-settings` | `public/account-page.html` via the Worker | One page, three views. |
| I-3 | `/privacy` | `public/privacy.html` | Was "Updated October 3, 2026". |
| I-4 | `/terms` ("Use & disclosures") | `public/terms.html` | Was "Updated September 24, 2026". |
| I-5 | `/about` | `public/about.html` + `about-hero.js` | Was "Updated September 24, 2026". |
| I-6 | `/api/account`, `/api/bag/**`, `/api/coach`, `/api/disc-requests`, `/auth/google/*`, `/auth/signout` | `workers/*.mjs` | Everything else under `/api/` returns 503. |

`public/bag.js` (with the old ChatGPT-era profile and "Delete your saved data" dialogs) is not loaded by any page;
its `#profileDialog` and `#deleteDataDialog` markup in `web/index.html` has no opener on the public build.

### Forms (points of collection)

| # | Form | Collects | Stored | Notice before this change |
| --- | --- | --- | --- | --- |
| I-7 | Request a disc (`#discRequestForm`) | disc name, manufacturer, optional flight numbers, link, note, email; honeypot | D1 `disc_requests`; hashed IP + hour in `disc_request_throttle`, purged by the 15-minute cron | Email hint only |
| I-8 | Sign-in (`/signin`) | Google subject, email, verified flag, name (OpenID `openid email profile`) | D1 `auth_users`, `auth_sessions`, `auth_oauth_states` | "By continuing, you agree to the Terms…" |
| I-9 | Atlas Coach (`#coachForm`) | question text + chat history (page memory only) | Daily count in `atlas_coach_usage`; monthly spend in `atlas_coach_budget` (no identity) | Disclosure line with Privacy link |
| I-10 | Disc photo (`createPhotoEditor`, inside Add/Edit disc) | photo processed in the browser to square WebP ≤1024 px; stamp assets PNG/WebP ≤2048 px; sampled colors | R2 `disc-atlas-textures` (private), D1 `bag_discs.texture_key/photo_*`, `bag_photo_stamps` | "Only you can see it." |
| I-11 | Add/Edit disc, Lost disc, Bag builder, Account settings name, Delete account | bag/disc fields listed in I-12; display name | D1 `bags`, `bag_discs`, `auth_users` | Covered by sign-in notice and `/privacy` |

### Data stored server-side (D1 `disc-atlas-accounts`, R2 `disc-atlas-textures`)

| # | Data | Privacy page before | Status |
| --- | --- | --- | --- |
| I-12 | `bags`: model, capacities, colorway, sort mode, rack style. `bag_discs`: mold, plastic, wear, weight, notes, color, rim color, finish, opacity, stamp ink/finish, in bag, pocket, stability note, sort order, added date, status, lost date/course/hole/story | Listed only model, capacity, mold, plastic, wear, weight, notes, added date | **Flagged → fixed** (full list) |
| I-13 | Disc photos, stamp images and sampled colors (R2 + D1) | Not described (only "photos are not sent as coach context") | **Flagged → fixed** (new "Disc photos" section) |
| I-14 | Account deletion cascades to bag, discs, photo stamps and coach counts; R2 objects queued by triggers | Listed bag, discs, sessions, coach counts | **Flagged → fixed** (adds photos and stamp images) |
| I-15 | Saved bag used by My Bag, My Map, collections (in the browser) | "V1 does not use your bag for a personal map" | **Contradiction → fixed** (My Map ships) |
| I-16 | Coach: catalog context only; OpenAI `store:false`; Workers AI default (`COACH_PROVIDER=workers-ai`) | Matches | Already covered |
| I-17 | Disc requests and IP-hash throttle | Matches | Already covered |

### Cookies

| # | Cookie | Set by | Lifetime | Purpose | Privacy page before |
| --- | --- | --- | --- | --- | --- |
| I-18 | `__Host-atlas-session` | `workers/auth.mjs` | 30 days or sign-out; Secure, HttpOnly, SameSite=Lax | Sign-in session | "may use necessary cookies" |
| I-19 | `__Host-atlas-oauth` | `workers/auth.mjs` | 10 minutes | OAuth state/browser binding | same |

No other cookie is set by application code, and no script reads or writes `document.cookie`. Cloudflare's own
edge cookies depend on zone settings that are not in the repository. **Result: necessary cookies only →
cookies section added to `/privacy`, no consent banner.**

### Browser storage

| # | Key | Store | Written by | Privacy page before |
| --- | --- | --- | --- | --- |
| I-20 | `disc-atlas-theme` | localStorage | `theme.js` | "light, midnight, charcoal or black theme" (Paper and Dusk missing) |
| I-21 | `disc-atlas-hyzer` | localStorage | `coach.js` | Listed |
| I-22 | `disc-atlas-display` | localStorage | `display-palette.js` | Not listed |
| I-23 | `atlas-default-map` (migrates and removes legacy `atlas-lens`) | localStorage | `app.js` | Not listed |
| I-24 | `disc-atlas-gallery-view` | localStorage | `all-discs-gallery.js` | Not listed |
| I-25 | `disc-atlas-viewer-spin` | localStorage | `disc3d/viewer.mjs` | Not listed |
| I-26 | `atlas-intro-seen` | sessionStorage | `atlas-map.js` | Not listed |
| I-27 | `disc-atlas-photo-stamps` (index) and IndexedDB `disc-atlas-photo-stamps` (stamp image bytes) | localStorage + IndexedDB | `disc3d/photo-stamps.mjs` | Not listed; **not cleared on sign-out** |
| I-28 | `atlas-wheel` | localStorage, read only | `atlas-map.js` (developer A/B opt-in, never written) | Not needed |

All flagged keys are now named in the new "Browser storage" section. I-27 is disclosed with the shared-device
advice; clearing it on sign-out would change storage behavior and is left as a decision (D-7).

### Third-party requests, embeds and links

| # | Party | When | Receives | Privacy page before | Status |
| --- | --- | --- | --- | --- | --- |
| I-29 | Google (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` JWKS) | Sign-in only; token exchange is server-side | Browser visits Google's consent page; Worker receives sub, email, verified flag, name | Google named, fields named | Expanded in "Services and links" |
| I-30 | Cloudflare (Workers, D1, R2, Workers AI) | Every request | IP, user agent, requests | D1 named | Named with what it receives |
| I-31 | OpenAI (`api.openai.com`) | Only if `COACH_PROVIDER=openai` | Coach messages + catalog context | Named | Already covered |
| I-32 | **jsDelivr** (`cdn.jsdelivr.net/npm/three@0.180.0`) | Every eligible `/about` visit (desktop, dark theme, WebGL2) | IP, user agent, referrer | **Not disclosed** | **Removed**: `about-hero.js` now imports the identical r180 copy at `/bag3d/vendor/three/` |
| I-33 | Outbound links: retailers (10 configured, none affiliate-approved), manufacturers, PDGA, DiscIt, Marshall Street, Innova | User click only, `rel="noopener"` | Referrer origin (`strict-origin-when-cross-origin`) | Retailers named | Extended to all outbound links |
| I-34 | Fonts (8 TTF + 1 WOFF2 in `public/fonts`), three.js, GSAP, libheif, WebP encoder (`public/vendor`) | — | Served locally | "Fonts and catalog illustrations are served locally" | Verified true |

No analytics, tag manager, pixel, beacon, service worker, iframe, video, map or social embed exists in `public/`
or `web/`. `affiliate-config.js` has every program `approved:false`; `shopping.js` records no clicks.

### Image classes (item 18)

| # | Class | Where it ships | Basis on file |
| --- | --- | --- | --- |
| I-35 | Procedural 3D discs and generated name stamps (three.js lathe from PDGA dimensions; canvas-drawn lettering) | Every mold: atlas, directory thumbnails, detail viewer, bag | Drawn by Disc Atlas code |
| I-36 | Discraft stock stamp art, 33 PNGs in `public/stamps/discraft/` (`source-data/stamp-manifest.json`) | 33 Discraft molds | `rightsBasis: "Discraft permission, 2026-10-15, free resource"`. Sources: 3 discraft.com, **30 retailer product photos** (Infinite Discs 13, Marshall Street 12 via S3, Reaper Discs 4) — stamp ink extracted from the retailer photo |
| I-37 | `public/art/disc-base.png` | Not referenced by any page; only `check-catalog-rights.mjs` requires it to exist | Initial commit; provenance not recorded |
| I-38 | User-uploaded disc photos and stamp images made from them | Owner's private bag only | Terms "Your uploads" |
| I-39 | Disc Atlas brand marks, Hyzer mascot, bag and rack 3D models (`charcoal-bag.glb` is "a clean, unbranded web approximation" per `public/bag3d/README.md`) | Site chrome, My Bag | Own work |
| I-40 | Other manufacturers' official artwork | **None ships** | — |

Copy that describes images today: `/terms` ("generic original AI-generated artwork … do not show … stamp"),
`/about` ("an original generic illustration"), the atlas method dialog in `web/index.html` ("does not reproduce
manufacturer stamps"; "Illustrations identify catalog records, not actual stock, colors, plastics or stamps"),
`app.js` summary ("original labeled illustrations for every record") and `data.json` `meta.note` ("Catalog
imagery uses original generic illustrations", produced by the pipeline). All are inaccurate for I-36, and
"AI-generated" describes no displayed class. **Stopped for Freddy (D-5)**: correct wording depends on the scope of
the Discraft grant, which is not in the repository.

### Claims (items 15, 16)

| # | Finding | Status |
| --- | --- | --- |
| I-41 | No testimonials, reviews, star ratings, user counts or "best/#1/most accurate" claims anywhere in site copy | Already covered |
| I-42 | `/terms` "Bag suggestions use saved playing information … recommendation algorithm" and `/about` "Bag coverage is based on … your optional playing profile … fitting algorithm": the public build has no playing profile and no bag recommendations (`bag-engine.js` is used only by the unloaded `bag.js`) | **Unsupported → fixed** to describe what ships |
| I-43 | Flight ratings framed as provisional/illustrative in `/terms`, `/about`, the method dialog, the map caption and the Coach system prompt | Already covered, unchanged |
| I-44 | Method dialog "Catalog check · September 24, 2026 — All 2,434 records match the full PDGA export" while the catalog now holds 2,458 records (fall 2026 PDGA merge, `meta.date` December 1, 2026) | Dated, so not false; flagged (D-8) — re-run the check or re-date it |

## 2. Changes

| Change | Traces to |
| --- | --- |
| `/privacy`: full bag field list; "Disc photos" section; My Map sentence; "Cookies" section (two named cookies, no banner because none are non-essential); "Browser storage" with every key; "Services and links" naming Google, Cloudflare, OpenAI, outbound links and the no-embed fact; deletion now names photos and stamp images; section anchors; date | I-12–I-15, I-18–I-34 |
| `/terms`: one refund sentence; recommendation paragraph replaced with what ships; date. Image paragraph untouched (D-5) | Items 5, 16; I-42 |
| `/about`: "Independent recommendations" → "Independent of retailers" with true copy; date | I-42 |
| `about-hero.js`: three.js from `/bag3d/vendor/three/` instead of jsDelivr (same r180); `scripts/about-hero.test.mjs` now asserts no third-party request; `docs/about-hero.md` | I-32 |
| Form notices: disc request ("Stored for review only and never shown publicly. Privacy"), sign-in (what Google shares, the sign-in cookie), photo ("Stored privately with your account, without location data; only you can see it. Privacy"), Coach link to `/privacy#coach` | I-7–I-10 |
| Contrast: Light `--muted` `#687384` → `#5e6979`, Paper `--muted` `#76695a` → `#6b5f51`; `textarea::placeholder` uses `--muted` like inputs (was the UA grey, 3.42:1 on dark sheets) | Item 12 audit |
| Hidden photo file inputs get accessible names | Item 13/14 audit |

### Accessibility audit (items 10–14)

A scratch Playwright audit (not committed) ran the built Worker with the auth fixture at 1440×1000 and 390×844
(touch, 2×) in all six themes across 14 states: atlas, directory, detail, disc request, coach signed out/in, demo
bag, signed-in bag, add/edit disc, `/privacy`, `/terms`, `/about`, `/signin`, `/account-settings`. Contrast is
computed from rendered colors (WCAG 2.x, 4.5:1 text, 3:1 large); text over gradients or the map is measured
against a screenshot with the text hidden.

- Alt text: the only `<img>` is the bag photo thumbnail ("Your disc photo"). Disc art is canvas inside named
  buttons/rows (canvases `aria-hidden`); the 3D viewer and 3D bag canvases have `role="img"` and descriptive
  labels. Decorative SVGs are `aria-hidden`. No change needed.
- Contrast: before, 29 distinct failing element/text pairs (Light 109 and Paper 49 instances, dark themes 6–8);
  after, none outside modal-occluded content and one swatch false positive. Fixed by the two `--muted` tokens,
  the About light-tone `--muted` (`#73675e` → `#6e6259`, Paper hero date 4.40 → 4.74) and `textarea::placeholder`.
- Keyboard: every Tab stop had a visible outline or ring; dialogs keep focus while modal and close on Escape;
  no trap or off-screen stop found. Order follows the visual order.
- Labels: no ambiguous "OK"/"Submit"/icon-only control; icon buttons have names ("Close disc request", "Site
  menu", "Edit Destroyer"). The five hidden photo file inputs had none; named now.

## 3. Decisions for Freddy (nothing below is in the pages until decided)

- **D-1 Public operator/contact line (items 17, 19).** `/privacy` and `/terms` still say "contact the person who
  invited you"; that language is untouched. Before public launch both pages need a monitored address (privacy
  requests, corrections, rights concerns) and an operator line. Exact address and name: not in the repository.
- **D-2 Florida sole-proprietor line (item 17).** Whether to ship "Disc Atlas is operated by <legal name>, a sole
  proprietor in Florida, USA", and whether to show a city or mailing address.
- **D-3 Public launch changes.** Pages marked "Invited preview" and `noindex,nofollow` (`/privacy`, `/terms`,
  `/about`, `/signin`, `/`); the "provider-retention review" and "backup and log retention periods are not yet
  verified" lines; the commission disclosure that must appear beside shopping links if any affiliate program is
  approved.
- **D-4 Rights language (item 19).** Signed-in users can see and edit their bag and delete their account (with
  photos, stamps and coach counts). There is no data export, so access/portability requests would be manual.
  A visitor without an account holds only disc requests (with an optional email) and a one-hour IP hash; once
  D-1 exists, `/privacy` can say: "To ask what we hold about you, or to correct or delete a disc request you sent
  without an account, write to <contact> with the disc name and roughly when you sent it." Whether to add GDPR/
  CCPA-style rights wording (access, correction, deletion, no sale or sharing for advertising, no discrimination
  for exercising rights) and an age line (no account is offered to children under 13; Google accounts carry their
  own age rules) is a Freddy/counsel decision. Whether the Florida Digital Bill of Rights or CCPA thresholds
  apply is not decided here.
- **D-5 Image wording (item 18) — stopped.** See options in the task report; the same choice must be applied to
  `/terms`, `/about`, the method dialog, `app.js` and, through the pipeline, `meta.note`.
- **D-6 Discraft grant scope (item 18).** 30 of 33 Discraft stamp assets were extracted from retailer product
  photos (Infinite Discs, Marshall Street, Reaper Discs). Confirm the Discraft grant covers Discraft stamp art
  taken from those photos, or re-source those 30 from discraft.com images.
- **D-7 Photo-stamp cache on sign-out.** `disc-atlas-photo-stamps` survives sign-out (disclosed now). Clearing it
  on sign-out is a storage-behavior change; approve separately if wanted.
- **D-8 Dated catalog claims.** Re-run and re-date "Catalog check · September 24, 2026 — All 2,434 records…",
  and update `meta.note` image wording through `prepare_data.py` when D-5 is decided.
- **D-9 Other legal risks (item 20).** (a) Atlas Coach runs Meta Llama 3.3 on Workers AI: check whether the Llama
  3.3 license's "Built with Llama" attribution applies to this use. (b) `/terms` has no governing-law, liability
  or warranty clause; add only with counsel. (c) Unused ChatGPT-era dialogs (`#profileDialog`,
  `#deleteDataDialog`) remain in `web/index.html`; harmless but stale. (d) Brand and mold names, PDGA
  references and the unbranded bag model rely on the existing nominative-use and independence statements.
