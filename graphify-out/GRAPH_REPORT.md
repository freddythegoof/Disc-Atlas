# Graph Report - catalog-stamp-foil  (2026-12-12)

## Corpus Check
- 548 files · ~6,409,916 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 317 file(s) not represented in the graph (top: .log 239, .gz 23, .css 18)

## Summary
- 3945 nodes · 8683 edges · 191 communities (147 shown, 44 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 294 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5e053266`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- app.js
- workers/auth.mjs
- Bag scene
- bag.js
- theme
- scripts
- disc-photo.mjs
- sampling-audit-draw.mjs
- package.json
- disc3d-popout-browser.mjs
- hyzer-face.mjs
- manufacturer-diff.py
- initAtlasMap
- createPublicWorker
- my-bag.js
- atlas-map.js
- Shared 3D disc viewer
- AuditTests
- SceneView
- bag3d/viewer.mjs
- accent-follows-appearance-evidence.mjs
- ref_node_fs
- halo-band-v2.mjs
- collection-scenes.js
- bag-values.js
- dependencies
- account.js
- public/disc-stamp-delight.mjs
- Account and bag SQL schema
- atlas-gesture-probe.mjs
- atlas-depth-browser.mjs
- atlas-targets.mjs
- pnpm-install.mjs
- atlas-art.mjs
- bag-layout.mjs
- disc-albedo.mjs
- atlas-persist-browser.mjs
- devDependencies
- photo-stamps.mjs
- apple-design-2-browser.mjs
- photo-editor-races.mjs
- compilerOptions
- atlas-groups.js
- accent-done-button-evidence.mjs
- catalog-stamp-thumbnails-browser.mjs
- bag-interactions-browser.mjs
- components.json
- Detail and pop-out viewer bridge
- photo-true-color.mjs
- api.cjs
- public/disc-stamp-extract.mjs
- atlas-organic-browser.mjs
- Catalog generation and stamp validation
- about-hero.js
- capture-2d.mjs
- colourdiff.mjs
- tests/auth.mjs
- sites-env.sh
- photo-flow.mjs
- halo-plastic-browser.mjs
- prompt-4-leftovers-browser.mjs
- vite.config.ts
- state
- racks.mjs
- atlas-3d-browser.mjs
- disc-register.mjs
- common.mjs
- workers/disc-pages.mjs
- pathlib
- tests/disc-stamp-clear.mjs
- atlas-speed-band-browser.mjs
- workers/bag.mjs
- disc3d/viewer.mjs
- photo-stamp-identity-browser.mjs
- display-palette.mjs
- workers/coach.mjs
- gallery-fixes-browser.mjs
- hyzer-coach-browser.mjs
- disc-stamp-worker.mjs
- stage.mjs
- photo-albedo.mjs
- atlas-layout.js
- MergedRecords
- .zoom
- public/disc-stamp-color.mjs
- buildClusters
- palette.mjs
- photo.mjs
- bag-staging-browser.mjs
- ref_node_module
- StampManifestTests
- render
- discraft-stamps-batch1-browser.mjs
- stamp-blotch-veto.mjs
- display-palette.js
- draw
- atlas-motion.js
- coach.js
- fuzed.mjs
- install-pnpm.sh
- discraft_batch2_test.py
- pathlib
- drizzle-kit
- catalog-stamp-foil-browser.mjs
- apple-design-3-browser.mjs
- ref_node_module
- AllDiscsGallery
- FractionAuditTests
- next
- clear-true-color-browser.mjs
- overmold.mjs
- atlas-depth.mjs
- install-ci.sh
- shape.mjs
- app/route.ts
- 0000_powerful_pepper_potts.sql
- eslint.config.mjs
- public.mjs
- cloudflare-env.d.ts
- overrides
- personal-lens.mjs
- discraft-stamps-batch2-browser.mjs
- postcss.config.mjs
- raw.d.ts
- build-verified.sh
- disc-request.js
- spin-color-default-browser.mjs
- compose-discraft-fraction-proofs.py
- shopping.js
- bag-tweaks-browser.mjs
- discraft-fraction-audit-browser.mjs
- disc-photo-qa.mjs
- photo-level-measure.mjs
- bag-v13-browser.mjs
- atlas-layout.mjs
- rack-motion.mjs
- bag-demo-browser.mjs
- display-harness.mjs
- presentAtlas
- more-packs-evidence.mjs
- atlas-speed-band.mjs
- 0017_disc_requests.sql
- bag-popup-browser.mjs
- atlas-3d-perf.mjs
- dropdown-indicator-browser.mjs
- bag-collections-browser.mjs
- bottom-row-packs-evidence.mjs
- photo-stamp-one-click-evidence.mjs
- photo-stamp-sync.mjs
- schema.ts
- LostScene
- slider-drag-browser.mjs
- engines
- personal-map-worker.mjs
- Page
- HttpCache
- photo-stamp-color-assets-evidence.mjs
- proof-discraft-batch2.py
- playwright
- disc-appearance-browser.mjs
- hyzer.mjs
- directory-layout-browser.mjs
- atlas-organic.mjs
- photo-stamp-color-assets-browser.mjs
- qa.mjs

## God Nodes (most connected - your core abstractions)
1. `scripts` - 75 edges
2. `createDiscViewer()` - 72 edges
3. `BagScene` - 63 edges
4. `mountBag()` - 47 edges
5. `mountRacks()` - 45 edges
6. `createAtlasArt()` - 44 edges
7. `render()` - 39 edges
8. `theme()` - 38 edges
9. `state()` - 36 edges
10. `delightPixels()` - 35 edges

## Surprising Connections (you probably didn't know these)
- `page()` --indirect_call--> `theme()`  [INFERRED]
  tests/hyzer-coach-browser.mjs → public/collection-scenes.js
- `layout()` --indirect_call--> `columns()`  [INFERRED]
  public/collection3d/graveyard.mjs → tests/bag-3d-layout.mjs
- `sampled()` --calls--> `delightPixels()`  [EXTRACTED]
  tests/halo-band-sampling.mjs → public/disc-albedo.mjs
- `labAt()` --calls--> `rgbToLab()`  [EXTRACTED]
  tests/disc-stamp-delight.mjs → public/disc-stamp-extract.mjs
- `inclusionCanvas()` --indirect_call--> `CANVAS()`  [INFERRED]
  public/disc3d/fuzed-shader.mjs → tests/atlas-depth-browser.mjs

## Import Cycles
- None detected.

## Communities (191 total, 44 thin omitted)

### Community 0 - "app.js"
Cohesion: 0.05
Nodes (89): activeLens(), addDestinationControl(), applyTheme(), atlasPriority(), bagColors(), brandColor(), brandList(), brandPalette (+81 more)

### Community 1 - "workers/auth.mjs"
Cohesion: 0.20
Nodes (19): keys(), base64url(), body(), cookie(), createAuth(), account(), callback(), session() (+11 more)

### Community 2 - "Bag scene"
Cohesion: 0.07
Nodes (24): build(), buildMine(), open(), paint(), paintDots(), preview(), render(), save() (+16 more)

### Community 3 - "bag.js"
Cohesion: 0.10
Nodes (49): dynamic, GET(), GET(), DELETE(), photoBytes(), POST(), PUT(), save() (+41 more)

### Community 4 - "theme"
Cohesion: 0.03
Nodes (47): theme(), {chromium}, server, checks, {chromium}, command(), errors, perf (+39 more)

### Community 5 - "scripts"
Cohesion: 0.03
Nodes (75): scripts, build, build:workers, db:generate, deploy:workers, dev, install:ci, lint (+67 more)

### Community 6 - "disc-photo.mjs"
Cohesion: 0.07
Nodes (51): photoLook(), albedoCanvas(), bandRatio(), canvasBitmap(), canvasBlob(), checkPhotoSize(), colorStampBlob(), createPhotoEditor() (+43 more)

### Community 7 - "sampling-audit-draw.mjs"
Cohesion: 0.10
Nodes (23): a, args, base(), brandCount, byId, cellPool(), cells, excludedIds (+15 more)

### Community 8 - "package.json"
Cohesion: 0.05
Nodes (40): name, packageManager, private, type, version, @base-ui/react, class-variance-authority, @cloudflare/vite-plugin (+32 more)

### Community 9 - "disc3d-popout-browser.mjs"
Cohesion: 0.07
Nodes (19): byName(), {chromium}, errors, server, settle(), show(), types, view() (+11 more)

### Community 10 - "hyzer-face.mjs"
Cohesion: 0.17
Nodes (23): dot(), ease(), face(), FACES, KEYS, lerp(), LIVELY, mix() (+15 more)

### Community 11 - "manufacturer-diff.py"
Cohesion: 0.11
Nodes (29): atomic_write(), base_name(), candidate_url(), clean(), compare(), config(), escape(), flights() (+21 more)

### Community 12 - "initAtlasMap"
Cohesion: 0.21
Nodes (19): animateZoom(), cameraMoving(), catchAtlasIntro(), changeZoom(), clearClusterTimers(), closeCluster(), initAtlasMap(), loadAtlasArt() (+11 more)

### Community 13 - "createPublicWorker"
Cohesion: 0.10
Nodes (17): STAMP_FINISHES, STAMP_INKS, fixture(), item, setup(), item, setup(), database() (+9 more)

### Community 14 - "my-bag.js"
Cohesion: 0.05
Nodes (60): defaultPocket(), seeThroughPlastic(), wearLabel(), addMenu, addMenuOpen(), bagColorInputs, bagColorMap, bagColorRoles (+52 more)

### Community 15 - "atlas-map.js"
Cohesion: 0.06
Nodes (45): atlasPositions, CAMERA_AXES, cameraSpring, catalogLensNow(), catalogStampDisc(), catalogStampStyle(), clusterPicks, comparisonMarkup() (+37 more)

### Community 16 - "Shared 3D disc viewer"
Cohesion: 0.13
Nodes (41): camera(), lightTheme(), angleDelta(), createDiscViewer(), applyMaterials(), applyPose(), applyTurn(), attach() (+33 more)

### Community 18 - "SceneView"
Cohesion: 0.07
Nodes (27): epitaph(), EPITAPHS, graveColumns(), hash(), lifespan(), MAX_LEAN, MAX_TURN, PLOT_DEPTH (+19 more)

### Community 19 - "bag3d/viewer.mjs"
Cohesion: 0.07
Nodes (44): attachDiscFeatures(), createDiscState(), normalizeHex(), parseDiscParams(), validateSlot(), advanceTime(), poseAt(), clamp() (+36 more)

### Community 20 - "accent-follows-appearance-evidence.mjs"
Cohesion: 0.15
Nodes (20): BEFORE, box(), CHOSEN, clip(), closeMenu(), compose(), LIME, load() (+12 more)

### Community 21 - "ref_node_fs"
Cohesion: 0.06
Nodes (23): checkCatalogIdentity(), ids, items, results, results, verifyPhotoDecode(), baseline, characterize (+15 more)

### Community 22 - "halo-band-v2.mjs"
Cohesion: 0.07
Nodes (45): frontAt(), FRONT_RING, ASYM_FEATHER, asymFront(), drawnFront(), DYE, [dye,wash,plate,ink], dyeShare() (+37 more)

### Community 23 - "collection-scenes.js"
Cohesion: 0.23
Nodes (25): albumItems(), CLASSES, discCard(), EMPTY, escape(), flight(), title(), bagLayout() (+17 more)

### Community 24 - "bag-values.js"
Cohesion: 0.09
Nodes (35): DEMO_BAG, DEMO_DISCS, discs, BAG_BUILDER_CAPACITY, BAG_COLORS, bagBuilderCapacityError(), bagBuilderColors(), bagComparator() (+27 more)

### Community 25 - "dependencies"
Cohesion: 0.08
Nodes (26): dependencies, @base-ui/react, class-variance-authority, clsx, cmdk, date-fns, drizzle-orm, embla-carousel-react (+18 more)

### Community 26 - "account.js"
Cohesion: 0.50
Nodes (6): api(), clearAccountState(), refresh(), renderPage(), signOut(), sync()

### Community 27 - "public/disc-stamp-delight.mjs"
Cohesion: 0.11
Nodes (27): box(), CLONE_STEPS, cloneCores(), delightStamp(), distanceTo(), encode(), f(), fillHoles() (+19 more)

### Community 28 - "Account and bag SQL schema"
Cohesion: 0.10
Nodes (23): auth_oauth_states, auth_oauth_states_expiry, auth_sessions, auth_sessions_expiry, auth_sessions_user, auth_users, atlas_coach_budget, atlas_coach_usage (+15 more)

### Community 29 - "atlas-gesture-probe.mjs"
Cohesion: 0.14
Nodes (16): args, at(), {chromium}, dpr, errors, GESTURES, intro(), open() (+8 more)

### Community 30 - "atlas-depth-browser.mjs"
Cohesion: 0.12
Nodes (15): CAMERAS, CANVAS(), checks, {chromium}, clean(), errors, gapArt(), SCENE() (+7 more)

### Community 32 - "pnpm-install.mjs"
Cohesion: 0.14
Nodes (12): NpmCacheProgress, runNpmInstall(), CACHE_SEEDS, holdInstallLocks(), InstallProgress, main(), openLock(), openReport() (+4 more)

### Community 33 - "atlas-art.mjs"
Cohesion: 0.12
Nodes (28): getAtlasArt(), HOLD_LIMIT, LARGE_LODS, LOD_MARGIN, lodFor(), LODS, ORDER, thumbnailLod() (+20 more)

### Community 34 - "bag-layout.mjs"
Cohesion: 0.07
Nodes (43): assignSides(), BAG_BOX, brickRows(), byKey(), clamp(), depthOrder(), DISC, fan() (+35 more)

### Community 35 - "disc-albedo.mjs"
Cohesion: 0.13
Nodes (32): encodeHalo(), bandColor(), bandDistance(), bandGroups(), bandModel(), bandRead(), basis(), compress() (+24 more)

### Community 36 - "atlas-persist-browser.mjs"
Cohesion: 0.15
Nodes (13): checks, {chromium}, clickLands(), completeDot(), errors, mapOwned(), onMap(), READABLE() (+5 more)

### Community 37 - "devDependencies"
Cohesion: 0.10
Nodes (20): devDependencies, @cloudflare/vite-plugin, @cloudflare/workers-types, drizzle-kit, eslint, eslint-config-next, playwright, react-server-dom-webpack (+12 more)

### Community 38 - "photo-stamps.mjs"
Cohesion: 0.13
Nodes (35): account(), adoptUp(), api(), assetOf(), blobOf(), broken, cached(), changed() (+27 more)

### Community 39 - "apple-design-2-browser.mjs"
Cohesion: 0.13
Nodes (6): checks, {chromium}, errors, only, server, types

### Community 40 - "photo-editor-races.mjs"
Cohesion: 0.09
Nodes (8): isHalo(), keepSnapshotAsset(), apiSource, bagSource, closeSource, editorFixture(), saveSource, stampStubs

### Community 41 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 42 - "atlas-groups.js"
Cohesion: 0.20
Nodes (17): artRoom(), build(), curate(), gapAlpha(), gapDepth(), gapDrop(), gapLabelAlpha(), gapSize() (+9 more)

### Community 43 - "accent-done-button-evidence.mjs"
Cohesion: 0.15
Nodes (15): ACCENTS, actions(), BEFORE, CHOSEN, closeSheet(), doneStates(), load(), openSheet() (+7 more)

### Community 44 - "catalog-stamp-thumbnails-browser.mjs"
Cohesion: 0.09
Nodes (18): BAG, changed, {chromium}, colorArt, errors, git(), KIND, looks (+10 more)

### Community 45 - "bag-interactions-browser.mjs"
Cohesion: 0.11
Nodes (11): checks, {chromium}, errors, GOTO, MAIN, metrics, PUTTERS, server (+3 more)

### Community 46 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, registries, rsc (+9 more)

### Community 47 - "Detail and pop-out viewer bridge"
Cohesion: 0.19
Nodes (14): caption(), clay(), closePopout(), load(), lockScroll(), markup(), openPopout(), popoutDialog() (+6 more)

### Community 48 - "photo-true-color.mjs"
Cohesion: 0.16
Nodes (16): applyClearPhotoRows(), clearPhotoPixels(), EDGE, edgeRadius(), fitCircle(), hexBytes(), labOf(), planClearPhoto() (+8 more)

### Community 49 - "api.cjs"
Cohesion: 0.12
Nodes (11): assert, {createRequire}, fs, {Miniflare}, req, root, assert, ctx (+3 more)

### Community 50 - "public/disc-stamp-extract.mjs"
Cohesion: 0.09
Nodes (36): close(), components(), distanceTo(), extractPhotoStamp(), f(), fillFromRing(), gaussian(), ghosts() (+28 more)

### Community 51 - "atlas-organic-browser.mjs"
Cohesion: 0.15
Nodes (13): checks, {chromium}, errors, layout(), near(), SCENARIOS, server, settled() (+5 more)

### Community 52 - "Catalog generation and stamp validation"
Cohesion: 0.15
Nodes (9): brandnorm(), norm(), validate_stamp_fields(), validate_stamp_manifest(), merges(), candidates(), load_alias(), norm() (+1 more)

### Community 53 - "about-hero.js"
Cohesion: 0.28
Nodes (12): active(), canvas, desktop, eligible(), fallback(), frame(), hero, motion (+4 more)

### Community 54 - "capture-2d.mjs"
Cohesion: 0.14
Nodes (13): bagItems, {chromium}, discs, face(), heading(), json(), MOODS, only (+5 more)

### Community 55 - "colourdiff.mjs"
Cohesion: 0.07
Nodes (22): a, b, [disc,box,out], H, heat, L, P, T (+14 more)

### Community 56 - "tests/auth.mjs"
Cohesion: 0.16
Nodes (6): jose, delete(), googleFetch, reply, worker, googleFixture()

### Community 57 - "sites-env.sh"
Cohesion: 0.14
Nodes (13): HOME, MINIFLARE_REGISTRY_PATH, npm_config_audit, npm_config_cache, npm_config_fund, npm_config_update_notifier, sites-env.sh script, SITES_ENV_READY (+5 more)

### Community 58 - "photo-flow.mjs"
Cohesion: 0.04
Nodes (44): RETAKE, {chromium}, command(), metrics, server, haveRaptor, photoSource, photoSource (+36 more)

### Community 59 - "halo-plastic-browser.mjs"
Cohesion: 0.09
Nodes (23): chroma(), {chromium}, command(), dE(), dist(), hex(), lab(), metrics (+15 more)

### Community 60 - "prompt-4-leftovers-browser.mjs"
Cohesion: 0.18
Nodes (5): pause(), pw, report, selectDisc(), server

### Community 61 - "vite.config.ts"
Cohesion: 0.18
Nodes (6): vinext, vite, readExecutionProfile(), cli, [command, ...args], localBindingConfig

### Community 62 - "state"
Cohesion: 0.05
Nodes (35): state(), {chromium}, command(), server, command(), {chromium}, command(), errors (+27 more)

### Community 63 - "racks.mjs"
Cohesion: 0.07
Nodes (62): rackStyle(), ABOVE_GROUND, engraving(), dress(), stoneGeometries, STONES, stoneShape(), BAYS_PER_TIER (+54 more)

### Community 64 - "atlas-3d-browser.mjs"
Cohesion: 0.18
Nodes (8): checks, {chromium}, errors, SCENE(), server, settled(), show(), VIEWPORTS

### Community 65 - "disc-register.mjs"
Cohesion: 0.12
Nodes (34): along(), apply(), autoRegister(), CENTRE_CAP, cropThrough(), designCentre(), eigen(), ellipseFrom() (+26 more)

### Community 66 - "common.mjs"
Cohesion: 0.05
Nodes (41): only, only, berg, exists, EXTRA, framing, IN, level() (+33 more)

### Community 67 - "workers/disc-pages.mjs"
Cohesion: 0.06
Nodes (71): atlas, catalog, discCatalog, output, pages, urls, data, built (+63 more)

### Community 68 - "pathlib"
Cohesion: 0.12
Nodes (8): digest(), measure(), extract(), slug(), digest(), run(), slug(), extract()

### Community 69 - "tests/disc-stamp-clear.mjs"
Cohesion: 0.18
Nodes (14): clearPhoto(), disc(), GLARE, glareCase(), HAIR, inBox(), NAVY, NAVY_BOX (+6 more)

### Community 70 - "atlas-speed-band-browser.mjs"
Cohesion: 0.18
Nodes (10): CAMERAS, {chromium}, errors, failures, RENDERED(), server, settled(), show() (+2 more)

### Community 71 - "workers/bag.mjs"
Cohesion: 0.08
Nodes (33): BAG_COLORWAY, DEFAULT_BAG_SETTINGS, validateUpload(), fixture(), chunk(), extended(), fixture(), fixture() (+25 more)

### Community 72 - "disc3d/viewer.mjs"
Cohesion: 0.11
Nodes (24): FINISH_OPACITY, CLEAR_RANGE, clearBackdrop(), clearLook(), clearMeshes(), clearPage(), clearPart(), clearRig() (+16 more)

### Community 73 - "photo-stamp-identity-browser.mjs"
Cohesion: 0.11
Nodes (13): {chromium}, ink(), server, at, baseline, compare(), noise, runs (+5 more)

### Community 74 - "display-palette.mjs"
Cohesion: 0.15
Nodes (15): ANCHORS, contrast(), distance(), lab(), linear(), luminance(), MATRICES, minDistance() (+7 more)

### Community 75 - "workers/coach.mjs"
Cohesion: 0.21
Nodes (12): database(), setup(), askCoach(), cleanupCoachUsage(), coachContext(), createCoach(), groundedReply(), headers (+4 more)

### Community 76 - "gallery-fixes-browser.mjs"
Cohesion: 0.13
Nodes (8): {chromium}, baseCommit, {chromium}, command(), errors, file(), report, server

### Community 77 - "hyzer-coach-browser.mjs"
Cohesion: 0.11
Nodes (14): bagItems, checks, {chromium}, discs, engineRequests, errors, FACE, faceOf() (+6 more)

### Community 78 - "disc-stamp-worker.mjs"
Cohesion: 0.10
Nodes (34): delightPixels(), plateColor(), inkBounds(), bestShift(), box(), CHROMA, encode(), field() (+26 more)

### Community 79 - "stage.mjs"
Cohesion: 0.09
Nodes (49): clearSplit(), coarse(), DISC_BUDGET, discColors(), discMaterial(), discModel(), parts, personalStampStyle() (+41 more)

### Community 80 - "photo-albedo.mjs"
Cohesion: 0.24
Nodes (11): SOFTEN_GLARE, ab(), enc(), lin(), luma(), lumAt(), photo(), enc() (+3 more)

### Community 81 - "atlas-layout.js"
Cohesion: 0.28
Nodes (10): adapt(), adaptStrength(), bandSlope(), bounds(), fit(), inBand(), positions(), scatter() (+2 more)

### Community 83 - ".zoom"
Cohesion: 0.39
Nodes (8): dotArtRadius(), drawCompareHighlights(), keepPinned(), mapMarkerScale(), markerLabel(), markerTarget(), nameGrid(), yieldNames()

### Community 84 - "public/disc-stamp-color.mjs"
Cohesion: 0.28
Nodes (14): plastic(), box(), distanceTo(), encode(), extractStampColor(), finv(), gaussian(), kmeans() (+6 more)

### Community 85 - "buildClusters"
Cohesion: 0.21
Nodes (16): buildClusters(), cancelRegroup(), ensureGroupWorker(), flightLevel(), hydrateGaps(), hydrateGroups(), layoutZoom(), levelReaches() (+8 more)

### Community 86 - "palette.mjs"
Cohesion: 0.22
Nodes (8): {chromium}, contrast(), errors, full(), linear(), luminance(), matrices, report

### Community 87 - "photo.mjs"
Cohesion: 0.18
Nodes (17): CLEAR, haloCoord(), smooth(), discGeometry(), groupRim(), lathePoints(), liftThumbtack(), topLayerGeometry() (+9 more)

### Community 88 - "bag-staging-browser.mjs"
Cohesion: 0.14
Nodes (10): bigDemo, checks, {chromium}, command(), demoSource, errors, EXTRA, metrics (+2 more)

### Community 89 - "ref_node_module"
Cohesion: 0.03
Nodes (59): output, server, projectRoot, bag, delay, discs, items, port (+51 more)

### Community 91 - "render"
Cohesion: 0.16
Nodes (28): api(), endDrag(), focusFirst(), foundDisc(), gallery, hasBagConfiguration(), keepTrueColor(), loadBag() (+20 more)

### Community 92 - "discraft-stamps-batch1-browser.mjs"
Cohesion: 0.15
Nodes (10): assignments, baseline, batch, {chromium}, controls, molds, newMolds, requests (+2 more)

### Community 93 - "stamp-blotch-veto.mjs"
Cohesion: 0.27
Nodes (5): lin(), printSupport(), SEPARATE, disc(), sharp

### Community 94 - "display-palette.js"
Cohesion: 0.27
Nodes (8): accentTokens(), classColor(), commit(), css(), get(), normalize(), paint(), toneOf()

### Community 95 - "draw"
Cohesion: 0.21
Nodes (13): artFrame(), artZooming(), cameraLooksStill(), draw(), drawSatelliteLeaders(), fadeOut(), remeasureLabels(), renderMarkers() (+5 more)

### Community 96 - "atlas-motion.js"
Cohesion: 0.32
Nodes (3): dismiss(), reveal(), slide()

### Community 97 - "coach.js"
Cohesion: 0.28
Nodes (14): allowance(), api(), append(), appendDraft(), hyzerLabels(), mood(), open(), render() (+6 more)

### Community 98 - "fuzed.mjs"
Cohesion: 0.10
Nodes (27): bladeAt(), flowField(), FUZED_DEFAULT_RIM, FUZED_PLASTICS, hasInclusions(), inclusionMarks(), isFuzed(), isHex() (+19 more)

### Community 99 - "install-pnpm.sh"
Cohesion: 0.39
Nodes (7): acquire_shared_lock(), can_write_directory(), release_shared_lock(), report_store(), install-pnpm.sh script, XDG_CACHE_HOME, XDG_DATA_HOME

### Community 103 - "catalog-stamp-foil-browser.mjs"
Cohesion: 0.08
Nodes (19): BAG, buzzz, changed, {chromium}, combos, errors, finishes, git() (+11 more)

### Community 104 - "apple-design-3-browser.mjs"
Cohesion: 0.17
Nodes (6): checks, {chromium}, errors, only, server, types

### Community 105 - "ref_node_module"
Cohesion: 0.03
Nodes (40): {chromium}, {chromium}, {chromium}, {chromium}, command(), errors, server, baseline (+32 more)

### Community 106 - "AllDiscsGallery"
Cohesion: 0.21
Nodes (8): AllDiscsGallery, activateBag(), closeBagTips(), directory(), leaveBag(), positionBagTips(), setBagView(), undockDetail()

### Community 108 - "next"
Cohesion: 0.33
Nodes (3): metadata, nextConfig, next

### Community 109 - "clear-true-color-browser.mjs"
Cohesion: 0.12
Nodes (20): asset, dE(), flag, haveRaptor, hex(), hsv(), lab(), med() (+12 more)

### Community 110 - "overmold.mjs"
Cohesion: 0.28
Nodes (8): DEFAULT_DISC_COLOR, DEFAULT_RIM_COLOR, KEYS, LIST, OVERMOLD_DISCS, overmoldColors(), parseColor(), toHex()

### Community 111 - "atlas-depth.mjs"
Cohesion: 0.15
Nodes (9): boxes(), CHROME, discs, LEVELS, positions, prints, rooms(), runtime (+1 more)

### Community 112 - "install-ci.sh"
Cohesion: 0.40
Nodes (4): NPM_CONFIG_FETCH_RETRIES, NPM_CONFIG_FETCH_TIMEOUT, NPM_CONFIG_MAXSOCKETS, install-ci.sh script

### Community 113 - "shape.mjs"
Cohesion: 0.07
Nodes (63): bagDiscGeometry(), discParts(), isOvermold(), CLAY_TONES, esc(), LABELS, n(), PROFILE_FRAME (+55 more)

### Community 115 - "0000_powerful_pepper_potts.sql"
Cohesion: 0.50
Nodes (3): `bag_items`, `coach_usage`, `profiles`

### Community 116 - "eslint.config.mjs"
Cohesion: 0.50
Nodes (3): eslintConfig, eslint, eslint-config-next

### Community 117 - "public.mjs"
Cohesion: 0.15
Nodes (13): createDiscPages(), digest(), catalogIdentities, cleanupCatalogRequestEmails(), cleanupDiscRequestThrottle(), createDiscRequests(), FLIGHT, headers (+5 more)

### Community 119 - "overrides"
Cohesion: 0.67
Nodes (3): sharp, overrides, miniflare

### Community 120 - "personal-lens.mjs"
Cohesion: 0.39
Nodes (6): syncMyMap(), COPY_BIAS_SHIFT, moldShifts(), personalPositions(), context, molds

### Community 121 - "discraft-stamps-batch2-browser.mjs"
Cohesion: 0.12
Nodes (13): assignments, baseline, batch, {chromium}, controls, drops, molds, newMolds (+5 more)

### Community 140 - "disc-request.js"
Cohesion: 0.36
Nodes (5): clearErrors(), fieldsFor(), fillBrands(), open(), showErrors()

### Community 141 - "spin-color-default-browser.mjs"
Cohesion: 0.17
Nodes (4): {chromium}, errors, server, types

### Community 142 - "compose-discraft-fraction-proofs.py"
Cohesion: 0.53
Nodes (4): compose(), disc_crop(), font(), percent()

### Community 143 - "shopping.js"
Cohesion: 0.60
Nodes (5): offers(), render(), row(), searchName(), tracking()

### Community 144 - "bag-tweaks-browser.mjs"
Cohesion: 0.15
Nodes (10): checks, {chromium}, command(), errors, GOTO, MAIN, metrics, PUTTERS (+2 more)

### Community 146 - "discraft-fraction-audit-browser.mjs"
Cohesion: 0.05
Nodes (27): canvases, {chromium}, controls, mainFiles, oldData, overlay, pixelDifferences, results (+19 more)

### Community 147 - "disc-photo-qa.mjs"
Cohesion: 0.30
Nodes (10): exposure(), GATE, glare(), luma(), luma1024(), photoGate(), sharpness(), disc() (+2 more)

### Community 148 - "photo-level-measure.mjs"
Cohesion: 0.43
Nodes (4): angleOf(), luma(), renderedStampAngle(), stampAngle()

### Community 149 - "bag-v13-browser.mjs"
Cohesion: 0.18
Nodes (8): checks, {chromium}, command(), errors, server, shots, themes, widths

### Community 152 - "atlas-layout.mjs"
Cohesion: 0.19
Nodes (9): catalogBase, context, filters(), fixtures, random(), rated, score(), sizes (+1 more)

### Community 153 - "rack-motion.mjs"
Cohesion: 0.23
Nodes (11): clamp(), DEFAULT_RACK_COLOR, discPose(), easeInOut(), mix(), RESTAGE_MS, SLIDE_MS, stage() (+3 more)

### Community 154 - "bag-demo-browser.mjs"
Cohesion: 0.20
Nodes (7): bagCalls, checks, {chromium}, command(), errors, server, shots

### Community 155 - "display-harness.mjs"
Cohesion: 0.04
Nodes (34): scene, log(), photo, results, directoryLink, form, mapLink, sheet (+26 more)

### Community 156 - "presentAtlas"
Cohesion: 0.27
Nodes (12): boundedCamera(), featuredDisc(), focusFeatured(), immersiveMap(), introCreep(), introReady(), measureMap(), presentAtlas() (+4 more)

### Community 157 - "more-packs-evidence.mjs"
Cohesion: 0.31
Nodes (5): openSheet(), packs(), region(), setTheme(), wait()

### Community 158 - "atlas-speed-band.mjs"
Cohesion: 0.18
Nodes (9): base, CHROME, off(), prints, rated, runtime, SIZES, STATES (+1 more)

### Community 159 - "0017_disc_requests.sql"
Cohesion: 0.60
Nodes (4): disc_request_throttle, disc_request_throttle_hour, disc_requests, disc_requests_status

### Community 160 - "bag-popup-browser.mjs"
Cohesion: 0.14
Nodes (10): bigDemo, checks, {chromium}, command(), demoSource, errors, EXTRA, metrics (+2 more)

### Community 161 - "atlas-3d-perf.mjs"
Cohesion: 0.39
Nodes (8): decide(), deviceReps(), DEVICES, FLIGHT(), main(), median(), parseReps(), parseStamp()

### Community 162 - "dropdown-indicator-browser.mjs"
Cohesion: 0.17
Nodes (9): checks, {chromium}, command(), controls, errors, server, shots, THEMES (+1 more)

### Community 163 - "bag-collections-browser.mjs"
Cohesion: 0.18
Nodes (9): {chromium}, COLORS, command(), errors, MOLDS, PLASTICS, report, server (+1 more)

### Community 164 - "bottom-row-packs-evidence.mjs"
Cohesion: 0.33
Nodes (6): closeSheet(), openSheet(), PACKS, region(), setTheme(), wait()

### Community 165 - "photo-stamp-one-click-evidence.mjs"
Cohesion: 0.31
Nodes (7): cases, frame(), framing, record(), results, shots(), wait()

### Community 166 - "photo-stamp-sync.mjs"
Cohesion: 0.36
Nodes (7): C, form(), P, png(), put(), sharp, webp()

### Community 167 - "schema.ts"
Cohesion: 0.33
Nodes (4): bagItems, coachUsage, profiles, drizzle-orm

### Community 168 - "LostScene"
Cohesion: 0.17
Nodes (6): rackCount(), CollectionScene, esc(), LostScene, plural(), StorageScene

### Community 169 - "slider-drag-browser.mjs"
Cohesion: 0.24
Nodes (10): assertRangeDrag(), checkRangeDefaults(), dragRange(), {chromium}, errors, probe(), results, server (+2 more)

### Community 175 - "photo-stamp-color-assets-evidence.mjs"
Cohesion: 0.31
Nodes (8): bagShots(), cases, CHOSEN, finishOnly, frame(), results, viewerShots(), wait()

### Community 177 - "proof-discraft-batch2.py"
Cohesion: 0.60
Nodes (3): main(), slug(), tile()

### Community 181 - "disc-appearance-browser.mjs"
Cohesion: 0.25
Nodes (7): by(), catalog, {chromium}, examples, items, server, settings

### Community 182 - "hyzer.mjs"
Cohesion: 0.47
Nodes (5): brow(), c, hyzer, onPlate(), sunk()

### Community 184 - "directory-layout-browser.mjs"
Cohesion: 0.18
Nodes (9): checks, {chromium}, desktop, errors, metrics, phone, server, shots (+1 more)

### Community 186 - "atlas-organic.mjs"
Cohesion: 0.24
Nodes (6): curate(), field(), footprint, groups(), prints(), runtime

### Community 190 - "photo-stamp-color-assets-browser.mjs"
Cohesion: 0.33
Nodes (6): dE(), hex(), inksIn(), lab(), photo(), sharp

### Community 193 - "qa.mjs"
Cohesion: 0.62
Nodes (6): edgeSharpness(), exposure(), gate, glare(), luma(), sharpness()

## Knowledge Gaps
- **52 isolated node(s):** `@base-ui/react`, `@hookform/resolvers`, `@shadcn/react`, `class-variance-authority`, `clsx` (+47 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 1694 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **44 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `inCollection()` connect `app.js` to `bag-tweaks-browser.mjs`?**
  _High betweenness centrality (0.062) - this node is a cross-community bridge._
- **Are the 13 inferred relationships involving `createDiscViewer()` (e.g. with `applyPose()` and `attach()`) actually correct?**
  _`createDiscViewer()` has 13 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@base-ui/react`, `@hookform/resolvers`, `@shadcn/react` to the rest of the system?**
  _52 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.053750597228858096 - nodes in this community are weakly interconnected._
- **Why does `jose` connect `tests/auth.mjs` to `package.json`, `workers/auth.mjs`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `Bag scene` be split into smaller, more focused modules?**
  _Cohesion score 0.07116104868913857 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._