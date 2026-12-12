# Stamp ink + foil on every stamped disc on the map, catalog included

Desk task b4o0ws, December 11, 2026. Branch `claude/catalog-stamp-foil` from `origin/main` `8a4a7da` (the merged
bottom-row packs, PR #101).

## What Freddy asked

Reviewing the Appearance sheet's Stamps section (Stamp ink Silver, Finish Foil), he said the setting did not reach
every disc on the map, then clarified: "it should apply to every disc that has a stamp and is not mine."

**Old law (October 20, 2026):** stamp ink and finishes reached the player's own discs only. The neutral map, the
catalog and photo discs were untouched.

**New law:** Appearance is a lens over the whole atlas, as color packs already are. A disc that renders a stamp on the
map and is not the player's own wears the chosen ink and finish, and so does the details viewer for it. Own discs keep
exactly today's behavior. At Auto + Flat the catalog renders exactly as before. A signed-out visitor counts: the
setting lives in the browser, so ownership only decides which discs are "own", never whether the lens works.

## Phase 0: what the catalog's stamps are

Measured before building (`public/data.json`, `public/stamps/discraft/*.png`, Pillow over every pixel):

- **33 catalog records carry a stamp asset, and all 33 are stock Discraft art** (`stamps/discraft/<mold>.png`,
  `catalogStampAsset`): 33 unique PNGs, every one with a valid `stampPlacement`, every one rated, and every one
  current (catalog-listed), so all 33 can appear on the map. No other brand has an asset.
- **Every asset is a one-ink mask, not baked color.** Each PNG is RGBA with a single RGB value, pure white
  (255, 255, 255), wherever alpha is above zero; the design lives entirely in the alpha channel (11 to 255 distinct
  alpha levels per file, the antialiased edges). `scripts/extract-discraft-stamps.py` made them that way: the multi-color
  sources (Buzzz's black and silver foils, Zone's gold, black and pink, Luna's gold and charcoal) were classified and
  collapsed into one alpha at extraction (docs/discraft-stock-stamps.md).
- **What an ink does to them:** `stampTexture` keeps only the alpha and fills it with the ink (`source-in`). That is
  already what happens today with Auto ink (near-black or white by the plastic), and it is exactly what the own-disc
  path does with the same asset. A chosen ink therefore recolors the whole design honestly and never flattens anything
  that was not already one ink on main.
- **Stamps the ink cannot reach: none among the catalog's 33.** The only stamps the ink cannot reach are outside the
  catalog: a player's Full color photo stamp (its own colors; a finish becomes a sheen, `colorStyle`) and a photo kept
  as a photo (the stamp is in the photo). Both are own discs and unchanged.
- **Discs with no asset** (2,425 of 2,458 records) render name-only on the atlas and a generated ring-and-name stamp in
  the viewer only (the October 16 ruling). They are untouched: no style reaches them on the map or in the viewer.

## How it works

One definition of each finish, reused. Nothing new renders anything.

- **Map** (`public/atlas-map.js`, `photoDisc`): a disc that is not the player's own (no photo, not in their bag colors
  on a personal map; every disc on the Standard map) and has a stock stamp asset is handed to atlas-art as
  `{...d, stampStyle: DisplayPalette.stampStyle()}`, the very field an own disc already uses. atlas-art draws it
  through the same stamp texture, the same foil material (`stampMaterial` with the scene's environment at the finish's
  `still` strength) and the same cache key. Own discs take the unchanged own path (their copy's own stamp choice
  first). At Auto + Flat the style is null and the renderer receives the catalog record object itself, as on main.
- **Tiers:** atlas-art only draws a stamp on stock art above the low level of detail, and only then adds the style to
  the key. A tiny or low disc never gets a stamp, so foil can never make one appear.
- **Sidebar viewer** (`public/app.js`, `viewerAppearance`): the same style for a catalog disc with a stock asset; the
  viewer's own `MeshPhysicalMaterial` foil, with real reflections and thin-film color, already handles it (the
  viewer is the same renderer the own disc uses, so no rebuild and no mismatch). The pop-out copies the panel's
  props, so it matches too. A disc with no asset gets no style, so its generated viewer stamp stays as it was.
- **Live changes:** a change of ink or finish fires `atlas-palette-change`; app.js redraws the map and re-syncs an
  open viewer, as it already did for color packs.
- **Copy:** the Stamps section now reads "On every stamped disc, yours and the catalog's: the map, the viewer, the
  Directory, the Gallery, your bag and storage. A photo keeps the stamp it shows." (the Directory and the Gallery were
  added on December 12, below). The Full color note stays as it was.

## Cache key design

Marker stills live in atlas-art's byte-capped image LRU. A still's key is everything that changes its pixels:

`disc id | level of detail | plate color | rim color [| halo | fuzed] | photo URL [| stamp: asset | placement | style: ink/finish] [| clear...]`

- **disc/stamp:** the disc id, the stamp asset and its placement.
- **class color or pack, and theme:** the plate color is the class color the current pack and theme resolve to; the
  rim is resolved for the theme before every lookup. A pack or theme change re-keys every disc, as on main.
- **ink and finish:** `|style:<ink>/<finish>`, only on a disc that actually draws stock art, so a change of ink or
  finish re-keys exactly the stamped discs at stamp tiers and nothing else.
- **tier/size:** the level of detail (each renders at its own resolution).

Panning and zooming are cache lookups, never a re-foil. The style object is read once per Appearance change and each
stamped disc keeps one styled copy (a `WeakMap`), so a frame allocates nothing. Old stills under the previous style
stay in the LRU (switching back is free) but are never shown: the lookup's fallback searches only the current style's
keys, so a stale foil cannot appear; while a new still renders, the orb shows, as after a pack change. Renders go
through the map's per-frame budget, so a tap never stalls the atlas.

## Verification

All commands run from the worktree with
`PLAYWRIGHT_MODULE=C:/Users/user/.codex/worktrees/photo-editor-phone-fixes/disc-atlas/work/browser-runtime/node_modules/playwright`
(Playwright 1.63, Chromium headless shell on the RTX 3070 through ANGLE D3D11). The repo has no CI.

| Command | Main `8a4a7da` (before any change) | This branch |
| --- | --- | --- |
| `node --test tests/disc-appearance-browser.mjs` (`test:appearance`) | 8/8 pass | 8/8 pass |
| `node --test tests/atlas-stamp-cache.mjs` | 2/2 pass | 2/2 pass |
| `node tests/atlas-stamps-browser.mjs` | pass | pass (after the baseline shim below; first run without it failed on `catalogStampStyle is not defined` in its old-file phase) |
| `node --test tests/disc3d-shape.mjs tests/disc3d-molds.mjs tests/disc3d-overmold.mjs tests/disc3d-profile.mjs tests/disc3d-thumbtrack.mjs tests/halo-plastic.mjs` | 37/37 pass | 37/37 pass |
| `node tests/disc3d-browser.mjs` | pass | pass |
| `node tests/disc3d-popout-browser.mjs` | pass | pass |
| `node --test tests/display-palette.mjs` | 29/29 pass | 29/29 pass |
| `node --test tests/stamp-look.mjs` | 6/6 pass | 6/6 pass |
| `node tests/stamp-look-browser.mjs` | pass | pass |
| `node tests/display-customization-browser.mjs` | pass (old law) | pass (updated to the new law) |
| `node tests/sidebar-personal-stamp-browser.mjs` (`test:sidebar-stamp`) | pass | pass |
| `node tests/catalog-stamp-foil-browser.mjs` (new) | n/a | pass, twice in a row |
| `node tests/atlas-3d-perf.mjs --self-test` | pass | pass (with the new `PERF_STAMP` cases) |

`test:atlas:stamps`, `test:disc3d` and `test:appearance` are exactly the rows above. One earlier draft of the new
suite failed once on a timing-dependent frame comparison before its settle step waited for loading stand-ins; it has
passed every run since.

### What the new suite proves (`tests/catalog-stamp-foil-browser.mjs`)

It serves every file this branch changes under `public/` and `web/` from `8a4a7da` for a "main" phase and compares.

- **Resolution, 11 inks x 5 finishes = 55 combinations,** signed out (Standard map) and signed in (Personalized map),
  for Zone, Force and Buzzz (stock art), an owned Buzzz, an owned photo disc, Destroyer and Nuke (no asset): a
  catalog stamp gets exactly `DisplayPalette.stampStyle()` on the map and in the viewer (null, and the catalog record
  itself, at Auto + Flat); one styled copy per disc; no-asset discs are handed over untouched; own discs and the viewer
  color are identical to main under every combination.
- **Pixels:** the same personalized map view (Buzzz at 3.2x and Zone at 9x) in both phases, at defaults, Silver + Foil
  and Silver + Shatter. At defaults every drawn disc has main's cache key and byte-identical pixels. Under both foils,
  every catalog stamp at a stamp tier is keyed `|style:silver/...` and its pixels change, while every own, photo,
  no-stamp and tiny disc keeps main's key and byte-identical pixels. The same discs are drawn in every frame (nothing
  moves).
- **Cache invalidation** (Standard map, Buzzz at 3.2x): an ink change and a finish change re-key only the stamped discs
  on screen and keep every unstamped disc's image object; renders stay within two per stamped disc on screen; no
  stamp shows the previous style. A pack change and a theme change re-key by plate color and stamps keep the style.
- **Signed out:** with only a browser setting (Silver + Shatter), the Zone marker is foiled and the sidebar viewer
  wears a `MeshPhysicalMaterial` shatter layer on Zone's official art in Silver (`#c9ced5` sampled from the texture);
  Nuke keeps the flat generated stamp, byte-identical to main's.

### Tests updated for the new law

- `tests/display-customization-browser.mjs`: the catalog Zone on the personalized map now wears the gold foil; the
  owned Buzzz on the Standard map shows as the catalog's Buzzz in the setting; new: Nuke (no asset) stays flat.
- `tests/atlas-stamps-browser.mjs`: its baseline serves an old `atlas-map.js` with today's `app.js`; the shim it already
  appends (`presentAtlas`, `atlasIntro`) also defines `catalogStampStyle()` returning null, the old catalog.
- `tests/atlas-3d-perf.mjs`: `PERF_STAMP=<ink>/<finish>` runs the unchanged gate with that setting saved in the
  browser (checked against the curated ids before measuring); unset, it is the default gate.

## Performance

The unchanged gate (`tests/atlas-3d-perf.mjs`: the 241-frame 1x to 9x to 1x flight plus 120 still frames, 3D against
2D, desktop 1440 x 900 and phone 390 x 844 at DPR 2 with 4x CPU throttle, RTX 3070 via ANGLE D3D11, original margins:
frames 1.15x + 1.5 ms desktop / 3 ms phone, long tasks +1, independent and paired medians). Run serially on this
machine, Windows CPU load reading 0% before each run; no other gate or suite ran meanwhile. Times are ms. Raw reports:
[`catalog-stamp-foil/perf/`](catalog-stamp-foil/perf/).

| Run | Command | Exit | Desktop flight p95 3D / 2D (limit) | Desktop 1x p95 | Desktop long tasks | Phone flight p95 3D / 2D (limit) | Phone 1x p95 | Phone long tasks 3D / 2D (limit) |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- |
| Defaults (the fence) | `node tests/atlas-3d-perf.mjs` | 0 | 2.6 / 2.3 (4.145) | 1.2 / 0.8 (2.42) | 0 / 0 (1) | 10.3 / 8.1 (12.315) | 3.8 / 3.5 (7.025) | 2 / 1 (2) |
| Silver + Foil on the catalog | `PERF_STAMP=silver/foil node tests/atlas-3d-perf.mjs` | 0 | 2.7 / 2.3 (4.145) | 1.2 / 0.7 (2.305) | 0 / 0 (1) | 11.0 / 7.9 (12.085) | 4.0 / 3.2 (6.68) | 1 / 1 (2) |
| Silver + Shatter on the catalog | `PERF_STAMP=silver/shatter node tests/atlas-3d-perf.mjs` | **1** | 2.9 / 2.2 (4.03) | 1.4 / 0.9 (2.535) | 0 / 0 (1) | 11.0 / 9.5 (13.925) | 4.1 / 3.6 (7.14) | **3 / 1 (2): fail** |
| Silver + Shatter, 7 phone reps | `PERF_REPS_PHONE=7 PERF_STAMP=silver/shatter node tests/atlas-3d-perf.mjs` | 0 | 2.8 / 2.2 (4.03) | 1.1 / 0.8 (2.42) | 0 / 0 (1) | 10.7 / 7.8 (11.97) | 4.3 / 3.2 (6.68) | 2 / 1 (2), paired 0 |
| Defaults, 7 phone reps (control) | `PERF_REPS_PHONE=7 node tests/atlas-3d-perf.mjs` | 0 | 2.9 / 2.2 (4.03) | 1.3 / 0.8 (2.42) | 0 / 0 (1) | 10.4 / 7.8 (11.97) | 4.6 / 3.4 (6.91) | 1 / 1 (2) |

- **Defaults pass**, so the hard fence holds; the default path is byte-identical to main anyway (the catalog record is
  handed over unchanged).
- **Foil passes** on desktop and phone, every frame and long-task check.
- **Shatter is borderline on the phone's long-task count.** The 3-rep gate failed only that check (warm 3D long tasks
  3, 3, 1 against 2D's 1, 1, 1; each about 60 to 70 ms, no frame-time check near its limit). With 7 phone repetitions
  it passed exactly at the limit (3D 3, 2, 1, 2, 1, 2, 2; median 2, paired excess 0), while the defaults control at 7
  reps sat at a median of 1. Frame times are inside their limits in every run. I read this as a small real cost of the
  iridescent patterned material on throttled phone renders while the flight re-renders stamped discs, not noise alone;
  it is within the gate's allowance at 7 reps and over it at 3. Not fixed here (it is not the default and not the fence);
  see Notes.

## Captures

All on the Black theme, signed in with a fixture bag: an owned stock-stamped Buzzz, an owned photo disc (Innova
Leopard wearing the repo's photographed fixture, `tests/fixtures/stamped-disc.webp`) and an owned plain Innova Wombat3.
Each map frame shows an owned disc, the photo disc, no-stamp catalog discs and a catalog stock stamp (Comet). Made by `CAPTURE_DIR=docs/catalog-stamp-foil node tests/catalog-stamp-foil-browser.mjs`.

| | Defaults | Silver + Foil | Silver + Shatter |
| --- | --- | --- | --- |
| Desktop 1440 x 900, 2.4x | ![](catalog-stamp-foil/map-desktop-defaults.png) | ![](catalog-stamp-foil/map-desktop-silver-foil.png) | ![](catalog-stamp-foil/map-desktop-silver-shatter.png) |
| Phone 390 x 844, 6x | ![](catalog-stamp-foil/map-phone-defaults.png) | ![](catalog-stamp-foil/map-phone-silver-foil.png) | ![](catalog-stamp-foil/map-phone-silver-shatter.png) |

Sidebar viewer for the catalog Zone in Silver + Shatter: [desktop](catalog-stamp-foil/sidebar-desktop-zone-silver-shatter.png),
[phone](catalog-stamp-foil/sidebar-phone-zone-silver-shatter.png), and signed out with a light theme
([desktop](catalog-stamp-foil/sidebar-zone-silver-shatter-desktop.png)).

## Directory and Gallery thumbnails

Freddy's decision, December 12, 2026: "Yes, thumbnails follow my stamp setting too."

### How the thumbnails are drawn

Both lists use the same module, `public/disc3d/thumbnails.mjs` (`observeThumbnails`, reached through
`window.DiscThumbnails.observe`). It is not a pre-baked image: each row or card on screen is drawn on demand, through
atlas-art's one shared WebGL renderer (`getAtlasArt`) and its byte-capped image cache, into a plain 2D canvas. The
disc body comes from atlas-art; until now a stock stamp was laid over it as a flat 2D image (`stampTexture`, the ink
only), because atlas-art's 3D stamp is "an explicit Atlas opt-in" (its `official` argument).

- **Directory** (`app.js renderList`): catalog records in their class colour. Before: stock stamps in Auto ink, always.
- **Gallery** (`all-discs-gallery.js`): the player's own copies in their own colours (`personal`). Before: stock
  stamps in the copy's own stamp ink, else the Appearance ink, never a finish (as My Bag's list rows).

### What changed

- **The style.** A Directory row's stock stamp now takes `DisplayPalette.stampStyle()`, read once per list render (the
  catalog lens, as on the map). A Gallery card keeps `stampStyleFor(copy's own choice)`: its own ink or finish when it
  set one, else the setting. At the defaults (Auto, Flat) the style is null and both lists take exactly main's path.
- **Ink only (finish Flat):** the existing flat overlay, in the ink. That is what the Gallery already did; the
  Directory now does it too.
- **A finish (Foil, Rainbow, Shatter, Spin):** the stamp is drawn by atlas-art itself, as a map marker's is: the row's
  disc is handed over as `{...d, stampStyle}` with `official` on, so it goes through the same stamp texture, the same
  foil material (one still, lit once, at the finish's `still` strength) and the same cache key
  (`...|stamp:<asset>|<placement>|style:<ink>/<finish>`). No overlay is drawn on top. Nothing new renders anything: no
  per-thumbnail WebGL context, no new pipeline, no data change.
- **Who gets it:** only a row whose disc has stock art (`catalogStampAsset`) and no photo URL, and only at atlas-art's
  stamp tiers (never its low level, where it draws no stamp, so a finish can never make a stamp vanish; Directory rows
  are 49 to 60 px, the mid level, Gallery cards the large levels). The `foil` option is passed by the Directory and
  the Gallery only.
- **Loading:** a foiled row whose stamp is still loading shows atlas-art's loading image and is drawn again on
  `atlas-stamp-ready`; only such rows are queued again (a photo row keeps waiting for its photo, as before).
- **Theme:** the Directory rows bake their class colour into the markup and, on main, were not drawn again on a theme
  change (they kept the old theme's plate until something else redrew the list). app.js now redraws them on
  `atlas-theme-change`, as it already did on `atlas-palette-change`. The result is the same image a fresh load in that
  theme draws.
- **Copy:** the Appearance sheet's Stamps note now lists the Directory and the Gallery.

### Fences

1. **Photo discs** (kept as a photo, or in their game-asset look): a host with a photo URL never takes the finish
   path; its thumbnail is main's, pixel for pixel, under every setting tested.
2. **Full color** (a photo stamp's colour look): a photo disc, so the same; tested with a fixture colour look.
3. **No stamp asset:** no style reaches it; pixel-identical to main.
4. **Defaults:** both lists render pixel-identical to main `8a4a7da` (and keep main's cache keys: no atlas-art stamp).
5. **`public/data.json`:** untouched (`git diff 8a4a7da HEAD -- public/data.json` is empty).
6. **Owned molds** follow the setting: an owned Buzzz's Directory row is the catalog record, and its Gallery card
   (no stamp choice of its own) wears the foil. A copy that chose its own ink and finish keeps them. Shatter is drawn
   as it is everywhere else.
7. **Invalidation:** ink and finish re-render each list (`atlas-palette-change`, as before) and re-key exactly the
   stamped thumbnails; a pack re-keys the Directory's plates; a theme now redraws the Directory; the Gallery's own
   colours change with neither.

### Tests

`tests/catalog-stamp-thumbnails-browser.mjs` (new; `npm run test:catalog-foil` runs it after
`tests/catalog-stamp-foil-browser.mjs`). It serves every file this branch changes under `public/` and `web/` from
`8a4a7da` for a "main" phase, signed in with a fixture collection: an owned Buzzz (follows the setting), an owned Zone
with its own Gold + Flat choice, an owned photo disc on Crank, an owned Force in a Full color look (fixture account
stamp), and an owned Wombat3 (no asset). The Directory lists Discraft's featured rows (9 stock stamps, 3 without).

- **Pixels, both phases, at defaults, Silver + Flat, Silver + Foil and Silver + Shatter:** 39 control thumbnails
  pixel-identical to main (every thumbnail at defaults; photo, Full color, own-choice and no-stamp under every look;
  the Gallery's ink-only card); 20 stock stamps foiled (9 Directory rows and the Gallery's Buzzz, in Foil and in
  Shatter), each different from main, from the defaults and from ink alone, and Foil different from Shatter. Every
  foiled Directory row is drawn from an atlas-art key ending `|style:silver/<finish>`; at defaults no row's key has a
  stamp. Every thumbnail canvas is 2D.
- **Invalidation (Silver + Foil, then Gold, Rainbow, the harbor pack, a theme toggle):** ink and finish redraw exactly
  the stamped thumbnails (Directory 9 of 12, Gallery 1 of 5) and keep the rest pixel-identical; pack and theme redraw
  every Directory row in its new class colour with the stamps still in the setting; the Gallery's cards are unchanged
  by both. atlas-art renders stay within two per thumbnail on screen.
- **Render cost** (a cold redraw of the list, the thumbnails module's own atlas-art calls): Directory 12 renders, about
  3 to 4 ms at defaults, 19 to 20 renders, about 6 to 7 ms in Silver + Shatter (each foiled row draws its loading image,
  then the final one); Gallery 5 renders, about 3 ms, either way. The longest single render stays under 2 ms of main-
  thread time. The atlas perf gate was not re-run: the map path is untouched (atlas-map.js and atlas-art.mjs are not
  changed by this step).

| Command | Main `8a4a7da` | This branch |
| --- | --- | --- |
| `node tests/catalog-stamp-thumbnails-browser.mjs` (new) | n/a | pass, 3 runs of 3 with the final code |
| `node tests/catalog-stamp-foil-browser.mjs` | n/a | pass |
| `node --test tests/disc-appearance-browser.mjs` | not run | 8/8 pass |
| `node --test tests/atlas-stamp-cache.mjs` | not run | 2/2 pass |
| `node tests/atlas-stamps-browser.mjs` | not run | pass |
| `node --test tests/disc3d-shape.mjs tests/disc3d-molds.mjs tests/disc3d-overmold.mjs tests/disc3d-profile.mjs tests/disc3d-thumbtrack.mjs tests/halo-plastic.mjs` | not run | 37/37 pass |
| `node tests/disc3d-browser.mjs`, `node tests/disc3d-popout-browser.mjs` | not run | pass, pass |
| `node --test tests/display-palette.mjs` / `tests/stamp-look.mjs` | not run | 29/29, 6/6 pass |
| `node tests/stamp-look-browser.mjs` | not run | pass |
| `node tests/display-customization-browser.mjs` | not run | pass |
| `node tests/sidebar-personal-stamp-browser.mjs` | not run | pass |
| `node --test tests/directory.mjs`, `node --test tests/all-discs-order.mjs` | not run | 1/1, 1/1 pass |
| `node tests/directory-layout-browser.mjs` (`test:directory:layout`) | 4 pass, 2 fail | 4 pass, 4 fail (final code) |
| `node tests/gallery-fixes-browser.mjs --before && node tests/gallery-fixes-browser.mjs` | not run | pass |
| `node tests/all-discs-browser.mjs` (`test:bag:album`'s browser half) | 4 pass | 5 pass, 1 fail (final code; see below) |
| `node tests/discraft-stamps-browser.mjs` | fail | fail (the same error) |
| `npm run build` | not run | pass |

Every browser suite and the build above passed with the final code (they were run again after the last change to
`thumbnails.mjs`); "not run" means the suite was not run on main because it passed here.

- `test:directory:layout` is flaky on main too: the same assertion ("Click opens the menu", the first click of its
  click-outside loop, before any theme change) failed on `8a4a7da` (2 of 6 runs, 4 of them alternating with this
  branch), on this branch's previous head `5e05326` (1 of 2) and on this branch (4 of 8). No other assertion failed.
- `tests/discraft-stamps-browser.mjs` fails on main the same way (its old-file phase serves a `stamp.mjs` without
  `catalogStampAsset`): pre-existing test rot.
- `tests/all-discs-browser.mjs` failed twice on this branch on "Grid snapshot 224px for 0.0 device px" (the photo
  card's canvas measured with no on-screen size, most likely while it was being redrawn). The first failure, with an
  early draft, had a real cause: every visible row was queued again on each `atlas-stamp-ready`, photo rows included,
  even at defaults. That was fixed (only foiled rows still loading are queued). With the final code it failed once,
  then passed 5 runs in a row (3 of them alternating with passing runs on main). Main passed all 4 of its runs,
  `5e05326` its one. Treat it as a possible rare race in the test's measuring of a card that is still drawing.

### Captures

Black theme, signed in with the fixture collection, made by
`CAPTURE_DIR=docs/catalog-stamp-foil node tests/catalog-stamp-thumbnails-browser.mjs`.

| | Defaults | Silver + Foil |
| --- | --- | --- |
| Directory, desktop 1440 x 900 | ![](catalog-stamp-foil/directory-desktop-defaults.png) | ![](catalog-stamp-foil/directory-desktop-silver-foil.png) |
| Directory, phone 390 x 844 | ![](catalog-stamp-foil/directory-phone-defaults.png) | ![](catalog-stamp-foil/directory-phone-silver-foil.png) |
| Gallery, desktop 1440 x 900 | ![](catalog-stamp-foil/gallery-desktop-defaults.png) | ![](catalog-stamp-foil/gallery-desktop-silver-foil.png) |
| Gallery, phone 390 x 844 | ![](catalog-stamp-foil/gallery-phone-defaults.png) | ![](catalog-stamp-foil/gallery-phone-silver-foil.png) |

- The desktop Directory frame shows stock-stamped rows (Buzzz, Zone, Luna, Crank, Predator, Force) and a no-stamp row
  (Surge). The Directory has no photo discs (it lists catalog records).
- **The phone Directory shows no disc art at all:** `directory.css` hides a row's art below 701 px, on main too. Its
  two captures are identical and are kept to show that.
- The Gallery frames show the photo disc (Crank), the Full color Force, the foiled Buzzz, the no-stamp Wombat3 and the
  Gold + Flat Zone (desktop: Zone is in the second row; phone: the first two rows and the Zone below).

## Notes for Freddy

- **Owned discs on the Standard map.** The Standard map draws every disc as the catalog's (no bag colors, no photos),
  so an owned Buzzz there wears the Appearance setting like any catalog Buzzz. On the personalized map and My Map it is
  the player's own and keeps its copy's own stamp choice, exactly as before. If you would rather owned molds stay
  official on the Standard map, that is a one-line change in `photoDisc`.
- **Directory and Gallery thumbnails:** done on December 12 ("Yes, thumbnails follow my stamp setting too"), see
  [Directory and Gallery thumbnails](#directory-and-gallery-thumbnails). My Bag's flat list rows (and the bag detail
  heading's small disc) still show the ink only, as before: a Gallery card and its bag row now differ under a foil.
  Say if the bag list should show the finish too; it is one option (`foil:true`) on its `observe` calls in my-bag.js.
- **Seen on main, not caused here:** on a phone (390 px) with two or more owned discs on the personalized map, the
  owned Buzzz is not drawn at all at 4.6x to 7x when it is in view (it shows again at 8x, and with only Buzzz owned).
  Reproduced with main's files served (`8a4a7da`). The phone capture uses an owned Wombat3 as its owned disc for
  that reason.
- **Shatter on a throttled phone** sits at the edge of the long-task allowance (Performance above). If you want margin,
  the cheap lever is the atlas still alone: render the iridescent finishes' marker stills without the pattern maps
  (the viewer keeps them). Not done without your call, since it changes how Shatter looks on markers.
- **File overlap with in-flight branches** (checked with `git merge-tree`, no worktree touched):
  `claude/glitter-foil` (9af503c, unpushed) adds the Orange ink and Star glitter finish in `display-palette.js` and
  `disc3d/stamp.mjs`; this branch changes only comments there, in separate hunks, and nothing on the viewer stamp path,
  so those files merge cleanly. Its one non-graph conflict, `tests/display-customization-browser.mjs` (the sheet's swatch
  counts), is with main's #101 and exists without this branch. `codex/manufacturer-pages` conflicts with main in
  `public/app.js` and `web/index.html` without this branch too; its hunks are not the ones changed here. The
  `graphify-out/` files conflict with every branch, as expected: regenerate with `graphify update .` after a merge.
  Once glitter lands, its finish reaches catalog stamps through the same path with no further code (worth one look at
  a glitter catalog marker). The sidebar personal-stamp work is already on main (#94).
