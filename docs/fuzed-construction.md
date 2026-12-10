# FuZed construction: two plastics in one disc

Built December 10, 2026 (task iao15d, Freddy approved), on `main` at `492d6f0`. Branch `claude/fuzed-jawbreaker-construction`.
Target disc: Discraft Worlds Jawbreaker Z FuZed Raptor.

## The concepts, as the code keeps them

- **FuZed is a construction** (`public/disc3d/fuzed.mjs`): two plastics molded into one disc. It is a fact about one bag copy,
  read from its plastic (`Z FuZed`, `Jawbreaker Z FuZed`, both Discraft options in `source-data/bag-plastics.json`). It is
  independent of the mold, the finish (clear or opaque), the colours, the inclusions and the stamp. It is not Halo (one plastic
  dyed twice, `halo.mjs`) and not an overmold (a separate rim piece with a smooth circular seam, `overmold.mjs`). Both of those
  paths are untouched. On an overmold mold, or on a Halo copy, FuZed is ignored.
- **The Buzzzsaw pattern is a material boundary, not geometry.** The mold's lathe is unchanged; no teeth are cut into the mesh
  and no Buzzz profile is borrowed. At radius `r` (share of R) and angle `a` in the disc's own frame, the rim plastic fills a
  ring whose inner edge is one smooth circle and whose outer edge is a row of raked, asymmetric teeth. Each tooth has a long
  curved back, a short steep face and a rounded tip. Concave gullets of the base plastic run out to a clear lip at the edge.
  `sawMask(r, a)` is the definition. The shader (`fuzed-shader.mjs`) evaluates the same function per fragment, antialiased by
  its own screen derivative. The tooth count is whole, so the pattern closes on itself with no seam.
- **Clear Z is a volume.** On a clear copy the whole disc draws through the existing clear passes (`clear.mjs`). Only the
  per-fragment solidity changes: the rim plastic hides `rimSolid` (0.9) of what is behind it, and the inclusions hide their
  alpha. The carrier, gullets and lip stay the clear plastic, so thickness still deepens the tint and a grazing wall still glows.
  The yellow never reaches the plate's colour. The rim plastic is its own uniform. A FuZed copy never takes a photo "true
  colour", because that is read from the rim band, which on FuZed is the rim plastic.
- **Jawbreaker is an inclusion layer.** It is not stamp ink, glitter or confetti, and has no flake sparkle. Coloured flecks are
  spread sparsely across the plate, and larger tapered ribbons sit from the shoulder out, in the brief's palette. They are
  drawn once per copy into a 512 px top-down texture, cached by seed. Both walls of a clear disc sample it at the same place, so
  the far wall's marks show through the near one with the disc's thickness between them, which gives a little depth.
  **They are procedural.** They are laid out by a seed from the copy's id: an illustration of the plastic, never this copy's
  own inclusions. The viewer's accessible label says so.
- **The stamp is the topmost layer.** The existing stamp and photo-stamp path is unchanged. From above it draws over both walls,
  so the clear volume does not tint it. A blue or silver Worlds stamp comes from the copy's own extracted stamp (photo-stamp
  "game asset" look) or its stamp ink choice. No new stamp artwork is added.

## Data: no schema change

| What | Where it already lives |
| --- | --- |
| Construction and inclusions | `plastic` (the two new Discraft options; an "Other" text equal to them works too) |
| Base plastic: clear or opaque, how clear | `finish`, `finish_opacity` |
| Plate tint | `color` (user-picked) |
| Rim plastic colour | `rim_color` when picked (the sheet's rim field now also shows, as "FuZed rim", for a FuZed copy); else `photo_rim_color` sampled from the copy's photo; else the illustration default `#e4ef1c` |

`validateDiscDetails` keeps `rim_color` for a FuZed copy as it does for an overmold mold. The server already stores the photo
headers it is sent, so nothing in `workers/` or `migrations/` changed. `public/data.json` is byte-identical.

**Photo sampling.** `disc-albedo.mjs sawColor` reads the same band as Halo's `bandColor`, but takes the *most saturated* colour
group holding at least 10% of the samples. The clear gullets and lip show whatever is under the disc, so they are the less
chromatic groups and are left out. The glare ceiling only drops samples that are also nearly grey, because a neon rim is often
brighter than the surface behind the gullets. Halo's "outermost group" rule would read the clear lip instead
(`tests/fuzed-construction.mjs` shows both on a synthetic photo). The sheet stores `sawColor` as `photo_rim_color` for a FuZed
copy only, and stores no `photo_true_color` for one.

A FuZed copy's photo stops at the saw ring's inner circle (`FUZED_SAW.inner`), so the procedural ring is drawn whole. It is never
half photo and half procedural teeth out of phase.

## Surfaces that wear it

| Surface | Path | Covered |
| --- | --- | --- |
| Detail viewer: panel, pop-out, atlas sidebar, Gallery Big | `disc3d/viewer.mjs` (props `fuzed`) | yes |
| Thumbnails: My Bag rows, detail heading, Gallery cards, the sheet's opacity preview | `atlas-map.js` markup `data-fuzed` to `thumbnails.mjs` to `atlas-art.mjs` | yes |
| Atlas markers on My Map and lenses | `atlas-map.js photoDisc` to `atlas-art.mjs` | yes |
| 3D bag: in its pocket, and pulled out (bag and detail looks) | `bag3d/viewer.mjs`, `disc-features.mjs`, `bag-layout.mjs` | yes |
| Storage: the pulled-out rack disc; Lost (graveyard) | `collection3d/stage.mjs discModel` | yes |
| Storage: discs standing in the racks (instanced batches) | `collection3d/racks.mjs` | **no** (not in v1) |

Every surface shares one set of uniforms (rim colour and inclusion texture) per copy model. Nothing is painted per frame.

## Measurements: provisional, no defensible reference

No FuZed photo exists in `tests/fixtures/`, and no product image was downloaded to measure from. A web search found retailer
listings for the FuZed Buzzzsaw Buzzz that describe "a saw blade design molded into the rim", but gave no dimensions or tooth
count. So **every saw value is an estimate**, gathered in `FUZED_SAW` for an eye check against a real disc:

| Value | Setting | Status |
| --- | --- | --- |
| Teeth | 18 | unmeasured |
| Ring's inner circle | 0.74 R | unmeasured |
| Gullet floor | 0.845 R | unmeasured |
| Tooth tip, where the clear lip starts | 0.945 R | unmeasured |
| Back : face : gullet floor, share of a period | 0.62 : 0.16 : 0.22 | unmeasured |
| Rake at the tip | 0.12 of a period | unmeasured |
| Direction | the long back climbs toward increasing angle (atan2(z, x) in the lathe's frame), and the tips lean the same way | unmeasured |
| Rim plastic solidity on a clear copy | 0.9 | unmeasured |
| Illustration default rim | `#e4ef1c` | from the brief's "saturated neon yellow", not sampled |

The Raptor's own dimensions come from its PDGA record (21.3 cm, rim width 1.9 cm, so the shoulder is at about 0.85 R). The
ring's inner circle is set inside the shoulder so that it shows on the flat top.

**Underside.** No reliable underside reference exists. The conservative choice is that the rim plastic is a volume through the
disc's thickness. The same `(r, a)` test holds on the top, the rim wall and the underside, so from below the ring shows through
the clear plate at the same place. This is flagged for Freddy's eye.

## Phase 0: what the model did before

Before this branch, the nearest category was **a clear one-piece disc** (plastic `Z`, finish Clear). Shots are in
`docs/fuzed-construction/before-*.png`, at Top, 3/4, low (78 degrees from the axis) and Bottom. They are drawn on this branch
without a FuZed model, which `tests/fuzed-construction-browser.mjs` holds pixel-identical to the plain clear path. What each
stage lost:

- **Construction.** No way to say FuZed: no plastic option, and no rim colour on a one-piece mold (validation dropped it).
- **Rim and saw.** Gone. The whole disc was one tint.
- **Photo sampling.** The true colour came from the photo's rim band. On a FuZed photo that band is the yellow rim plastic, so
  a FuZed copy's plate would have been tinted yellow. That is the contamination the brief warns about. Fixed: FuZed copies
  take no true colour.
- **Rim sample.** `photo_rim_color` was only stored for overmolds and Halo, and Halo's rule would have read the clear lip.
- **Inclusions.** Only inside the photo, if any. Nothing on a copy without a photo, or outside the shoulder.
- **Stamp.** Unchanged, and correct already: topmost, untinted from above.

The result is in `docs/fuzed-construction/fuzed-*.png`, at the same four angles.

## Not in v1

- **Exact inclusions.** No extraction of a copy's real Jawbreaker inclusions from its photo. The layer is procedural, by seed.
- **Measured saw.** No measured tooth count, radii or rake (see the table above). No phase alignment to a photo's real teeth,
  which is why the photo stops inside the ring.
- **Underside.** A conservative volume model with no reference.
- **Auto-detection.** The construction is chosen by plastic, never detected from a photo.
- **Other FuZed patterns.** Only the saw. Other FuZed designs would each need their own boundary function.
- **Storage racks.** The in-rack instanced discs. The pulled rack disc and Lost are covered.
- **2D fallbacks** where WebGL is unavailable (the atlas's orbs). They keep the plain disc colour.

## Tests

- `node --test tests/fuzed-construction.mjs`: the plastics list, the construction's identity, the saw's geometry
  (inner circle, lip, period, no seam, open gullets, asymmetry, rake), the copy model's colour precedence, the inclusion
  marks, validation, and photo sampling.
- `node tests/fuzed-construction-browser.mjs`: the shared viewer on SwiftShader. The rim plastic is where `sawMask` says. The
  plate, gullets and lip are unchanged from the plain clear disc. There is no seam (checked against the lathe's own facet
  baseline), and inclusions sit near the rim, by seed. Spin, tilt and a theme change keep the saw. An opaque copy works, and a
  plain clear control is pixel-identical before and after. It prints frame times. Run it with `FUZED_SHOTS=1` to rewrite the
  Phase 0 and result shots.
- `node tests/fuzed-app-browser.mjs`: the real app on local D1 with a GPU. It covers the sheet (options, the "FuZed rim" field,
  and save), the detail viewer and its label, the Gallery thumbnail model, and the 3D bag in the pocket and pulled out, each
  against a plain Z copy of the same mold.
- `npm run test:fuzed` runs the first two. `npm run test:fuzed:app` runs the third.

## Perf (Dec 10, 2026, this Windows desktop, nothing else running)

Detail viewer, 640x480 at 1x, headless Chromium on SwiftShader (software GL), mean of 40 synchronous frames at the 3/4 view:

| Copy | Frame time |
| --- | --- |
| Clear Raptor | 144.6 ms |
| Clear Jawbreaker Z FuZed Raptor | 177.8 ms (+23%) |
| Opaque Raptor | 57.6 ms |
| Opaque Jawbreaker Z FuZed Raptor | 65.7 ms (+14%) |

Software GL magnifies fragment cost. The added cost is one `atan`, the tooth profile and one texture read per fragment, with no
extra pass and no per-frame texture work. GPU frame times were not measured: the viewer's frames on the RTX 3070 were not
separately timed.
