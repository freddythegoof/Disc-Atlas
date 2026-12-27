# Crawlable disc pages

Disc Atlas was one single-page app, so a search for "Kastaplast Berg flight numbers" had nothing to land on. The public Worker now serves plain HTML pages for every record in `public/data.json`. They are readable without JavaScript. `data.json` and the catalog pipeline are unchanged.

## URLs

| Path | Page |
| --- | --- |
| `/discs` | Every manufacturer, A–Z, with mold and rated counts |
| `/discs/<brand>` | One manufacturer's molds, grouped by atlas class, with flight numbers and stability |
| `/discs/<brand>/<disc>` | One mold (2,458 pages) |
| `/sitemap-discs.xml` | All of the above (2,678 URLs) |

**Slugs.** The brand slug comes from `brand`, the name the atlas shows, such as `innova`. The disc slug comes from the name the atlas shows (`catalogName || name`). Slugs are lowercase ASCII with hyphens. Accents are dropped, and letters that have no accent-free form are spelled out (`Løft Discs` → `loft-discs`, `ß` → `ss`), so no name loses a letter; a test checks every catalog name. `+` becomes `plus` and a trailing `-` becomes `minus`, so Burl, Burl+ and Burl- get three different pages. When two molds in a brand share a display name (Discmania's two "MD1" records), each one uses its PDGA record name for its slug, title and H1 (`new-md1`, `md1-midrange-driver`). If that still collides, the slug gets the first six characters of the ID. A test checks that all 2,458 paths and titles are unique.

**301 redirects** go to the one canonical URL from all of these:

- `/disc/<id>` and `/discs/<id>`, including retired IDs in `meta.idAliases`
- the PDGA manufacturer name (`/discs/innova-champion-discs/...` → `/discs/innova/...`)
- the PDGA record name when it differs from the atlas name
- `aliases`
- capitals, trailing slashes, double slashes and unslugged text (`/discs/Kastaplast/Berg X`)

An alternate path redirects only if exactly one mold claims it and no canonical page uses it. An ambiguous path such as `/discs/discmania/md1` returns a 404 with `noindex` instead of guessing. Unknown paths also return a 404 with `noindex`. The 404 page links to `/discs`.

## What a disc page shows

- **Title:** `Kastaplast Berg flight numbers: 1 / 1 / 0 / 2 | Disc Atlas`. Unrated records use `<Name>: PDGA approval and specs | Disc Atlas`. The brand is not repeated when the name already starts with it, as in "Prodigy NERF Putter".
- **Meta description:** up to 160 characters, cut at a word.
- **Page content:**
  - One H1.
  - Flight numbers.
  - The shared stability index and its label, marked provisional. This uses the same formula as `app.js`: `score` and `stability`.
  - Type: the catalog `category`. If there is none, the atlas class from speed, labeled "(by speed)".
  - Brand, plus the PDGA manufacturer name when it differs.
  - PDGA approval date, certification number and a link to the PDGA record.
  - The production label in the atlas's own wording, with its source.
  - Thumbtrack, PDGA dimensions, confidence and catalog notes, and rating-basis notes.
  - Source links.
- **Flight sketch:** a static inline SVG of the detail panel's RHBH path at full power. A test checks it against the `app.js` formula. It keeps the caption "illustrative, not measured". Unrated discs get no sketch. Their stability and flight path are "left unknown", as in the app.
- **Similar flights:** the six nearest rated molds in the same atlas class. Distance is 1.5×speed + turn + fade + 0.5×glide.
- **More from the brand:** up to 12 other molds, rated molds first, plus a link to the brand page.
- **Open in Atlas:** links to `/?disc=<id>`. `app.js` (`openLinkedDisc`) shows a rated disc on the map. It opens an unrated disc in the Directory with "All approval records". The link is `rel="nofollow"` so crawlers do not spend 2,458 fetches on the single-page app. The app page is canonical to `/` anyway.
- **Head:** canonical (always `https://discatlas.net/...`), Open Graph and `twitter:card` tags, and `og:image` set to `/art/disc-base.png`. That is the same share image the SEO basics use.
- **JSON-LD** uses `WebPage` with the disc name, canonical URL, and description, plus a `BreadcrumbList`. Its `mentions` entries use `PropertyValue` for brand, disc type, known flight numbers, provisional stability, PDGA certification and approval date, and dimensions with `CMT`/`GRM` units.
  The reference pages omit `Product` markup because Google requires offer, review, or aggregate rating data for Product snippets. The catalog provides reference specs and uses generic illustrations. [Google Product snippet requirements](https://developers.google.com/search/docs/appearance/structured-data/product-snippet)

Brand and `/discs` pages carry `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD.

## Look

The pages use the information-page shell: the header from `about.html` (theme toggle, site menu, account link), `theme.js`, `style.css`, `cosmic.css` and the brand CSS. All six themes apply before paint. `public/discs.css` is paint only and uses the theme tokens (`--surface`, `--line`, `--lime`, `--putter`/`--mid`/`--fairway`/`--distance`). It reuses the atlas's `.numbers`, `.index-row` and `.index-track`. The site menu gains one link, "All discs", on these pages only. No banner or other new UI was added.

## Speed and caching

- The Worker loads `data.json` from the `ASSETS` binding once per isolate and builds the index. On Node that takes about 4 ms to parse and about 10–15 ms to build. The redirect table is built only on the first URL that misses a canonical page. A deploy starts new isolates, so new data is picked up.
- Rendering one page takes about 0.25 ms. `/discs` and the sitemap take about 1–2 ms.
- HTML is sent with `Cache-Control: public, max-age=3600, stale-while-revalidate=86400`. The weak `ETag` is the first 16 hex characters of the data.json SHA-256 plus a render version (`RENDER_VERSION`, bump it when the markup changes). `If-None-Match` returns a 304. `HEAD` is supported. Anything other than GET or HEAD gets a 405.
- 301s are cached for a day. 404s are cached for five minutes.
- If the catalog cannot load, the Worker returns a 503 with `no-store` and `Retry-After`.
- Pages have no client JavaScript except the shared `theme.js` and `account.js`.

On a Workers Free plan (10 ms CPU per request), the first request in a cold isolate can go over the limit. If that shows up in production, move `buildCatalog` to build time and ship a compact index.

## Sitemaps, robots and the SEO basics (#92)

#92 builds `/sitemap.xml` as a static file in `scripts/build-workers.mjs` and owns `robots.txt`, the app pages' canonicals and the noindex headers. On top of that:

- `/sitemap-discs.xml` is generated by the Worker from the catalog: `/discs`, every brand page and every disc page.
- The build also appends the same disc URLs to `/sitemap.xml` (via `sitemapEntries` in `workers/disc-pages.mjs`), so it is one plain `urlset` with the five app pages plus every disc URL. `tests/seo.mjs` checks that both files list the same disc URLs.
- `robots.txt` lists both `Sitemap: https://discatlas.net/sitemap.xml` and `Sitemap: https://discatlas.net/sitemap-discs.xml`.
- The build log prints the disc page, brand page and redirect counts.

Every sitemap URL and canonical uses the `https://discatlas.net` apex, including requests that arrive on `workers.dev`. `/discs`, brand pages and disc pages send no `X-Robots-Tag` and no robots meta; only the 404 page is noindex. Account, sign-in and Bag views keep #92's `X-Robots-Tag: noindex, nofollow`.

`public/_headers` (#91) only applies to asset responses. The Worker builds these pages itself, so it sends the same security headers (HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) on every disc-page response. `tests/prelaunch-headers.mjs` checks them.

## Links from the home page and Directory

`scripts/build-workers.mjs` writes one block of plain links into `index.html` (`/`) and `catalog.html` (`/catalog`), so the links are in the HTML the Worker sends, not added by `app.js`:

- **Featured discs:** the first 12 entries of `public/featured.js`, the Directory's default Featured order. That list is an editorial pick, not popularity data ([featured-ranking.md](featured-ranking.md)), so the block says "Featured", not "popular". Reorder the list and the links follow on the next build. An ID without a disc page stops the build.
- **All discs by manufacturer:** `/discs`.

The Directory shows the block above the footer. The desktop map shows it as small print in the bottom-left corner; from 701 to 1200 px wide, only the `/discs` link fits there. Phones open on the Directory, so the phone map does not show it. My Bag hides it. The links are not in `web/index.html` because the Sites build (`app/route.ts`) serves that file and has no `/discs` pages. `tests/seo.mjs` follows every link from both pages' raw HTML.

## Files

- `workers/disc-pages.mjs`: catalog index, slugs, redirects, renderers, sitemaps and the request handler.
- `workers/public.mjs`: one route line, `isDiscPagePath(path)`.
- `scripts/build-workers.mjs`: appends the disc URLs to `sitemap.xml`, writes the home page and Directory links, and logs the counts.
- `public/robots.txt`: the `sitemap-discs.xml` line.
- `public/discs.css`: page styles.
- `public/app.js`: `openLinkedDisc()` for the `?disc=` deep link.
- `tests/disc-pages.mjs`, run with `pnpm test:disc-pages`. It builds `dist/workers-public` first. It covers slugs, uniqueness, Berg's title, canonical and JSON-LD, every page's honesty checks, redirects, headers, 304/HEAD/404/405/503, sitemaps, and the built Worker in Miniflare.
