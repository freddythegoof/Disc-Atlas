# Clear discs: the seam line, fixed with a depth pre-pass

Nov 26 2026. Task oz34xw (diagnosis: task f0ksts, post o1mnq9). Branch `claude/clear-seam-depth-prepass`, off main `bef5bfa`.

## The fault

A faint radial line on clear lathe discs (Berg, Buzzz, Destroyer, Luna) once the opacity slider goes past frosted
(above 44, where `clearLook(opacity).solid` passes `CLEAR_RANGE.hides` .2). The geometry and normals were ruled out in the
diagnosis. Past `hides` the front wall's **filter** pass wrote depth while it drew. Where two front-facing layers overlap
(the top over the inside of the far rim wall), the farther layer was filtered too if its triangles came first in index
order, and rejected if they came second. A lathe's triangle order wraps at its seam, so the result changed there: a
radial step. Away from the seam the same race left a sawtooth along the inside of the far rim, and a dark ring round
the rim seen from the Top. That ring was double filtering, not the plastic.

## The fix (`public/disc3d/clear.mjs`)

- Each clear part's front wall has a `depth` pre-pass. It is a `MeshBasicMaterial` with colour writes off, depth writes
  on, front faces only, and the polygon offset (1, 1) the filter used to carry. It is `transparent`, so it sorts with
  the passes in the transparent list and does not run with the opaque objects.
- It draws at the front filter's own order (`CLEAR_ORDER.depth` = `front` = 5). three.js sorts transparent items by
  order, then far to near, then by object id. Every pass of one disc sits at the same depth, and the pre-pass mesh is
  made before the filter. So each disc draws its pre-pass and then its filter, and the farther disc still draws both
  first. Scenes with several clear copies (the bag, the racks, Lost) keep main's order between discs: a clear disc past
  `hides` hides the front wall of a disc behind it only from the point where its filter's depth used to. A first try at
  a separate order 4.5 drew every disc's pre-pass before any front wall. That would also have hidden a low-opacity disc
  behind a frosted one.
- The front filter no longer writes depth and has no polygon offset at any opacity. Past `hides` it and the shine test
  against the pre-pass (three.js's default LessEqual). The pre-pass sits a hair behind the nearest front surface, so that
  surface passes and every layer behind it fails. Each pixel is filtered once, whatever the triangle order.
- At and below `hides` the pre-pass material is `visible:false`. three.js does not queue it, so there is no extra draw
  call. The other passes are unchanged there, so the render matches main.
- `clearMeshes` makes the pre-pass mesh first and lists it last (`clear-front-depth`). Each pass mesh now carries `userData.clearPass`
  `{wall, kind}`. The viewer (`disc3d/viewer.mjs`) and the atlas art (`disc3d/atlas-art.mjs`) read that instead of
  working the pass out from the list index. `clearRig` (the bag, the collection scenes) picks it up through
  `partsFor(wall,'depth')`. Storage's racks (`collection3d/racks.mjs`) add an instanced pre-pass per clear piece. It is
  made before the filter and has no instance colour.

## Before and after

All shots come from the panel viewer at 2x, rendered by main `bef5bfa` (left) and this branch (right). Each shot is
turned a quarter turn, so the seam sits on the inside of the right rim. The lower row is a 2x crop of that spot.

| Disc | High (90) | Frosted (60) | Low (15): identical |
| --- | --- | --- | --- |
| Berg | `docs/clear-seam-depth-prepass/berg-o90.png` | `docs/clear-seam-depth-prepass/berg-o60.png` | `docs/clear-seam-depth-prepass/berg-o15.png` |
| Destroyer | `docs/clear-seam-depth-prepass/destroyer-o90.png` | `docs/clear-seam-depth-prepass/destroyer-o60.png` | `docs/clear-seam-depth-prepass/destroyer-o15.png` |

`docs/clear-seam-depth-prepass/berg-top-o60.png` shows the Berg from the Top at 60. The dark ring at the rim on main was
double filtering, and it is gone on the branch.

**Expected change in the look.** Above 44 the band where the top overlaps the far rim's inside is lighter than on main.
Some of main's darker band was the same layer filtered twice. Below and at 44 nothing changes. The step at 44 to 45
(`hides`) is still there by design, and it is a little smaller (mean change 92 against 123 on main, from the Top).

## Verification

- **Seam gone** (turn invariance: with the stamp hidden, a true lathe draws the same picture turned by whole segments;
  the count is pixels differing by more than 6 between turn 0 and a quarter turn):

  | | main | branch |
  | --- | --- | --- |
  | Berg 60 | 1519 px, max 114 | 0 px, max 2 |
  | Berg 90 | 1472 px, max 29 | 0, max 1 |
  | Destroyer 90 | 681 px, max 28 | 0, max 1 |
  | Buzzz 90 | 1096 px, max 28 | 1 px, max 14 |
  | Luna 90 | 1300 px, max 28 | 0, max 1 |
  | Berg opaque / today / 44 | 0 | 0 |

- **Unchanged where it should be.** 212 renders were diffed from main to the branch, raw RGBA from the drawing buffer.
  The molds were Berg, Destroyer, Buzzz, Luna and Inertia (an overmold). The views were 3/4, Top and Bottom. The looks
  were Opaque, Clay, and Clear at null, 0, 15, 30, 40, 44, 45, 60, 90 and 99. A Halo band and a true colour were added
  on top. All 140 opaque, clay and clear ≤ 44 renders are **byte-identical**, with the same draw-call count. All 72
  renders above 44 changed, except Inertia's Top and Bottom. Inertia is an overmold: its rim is the opaque piece, so from
  those views no second clear front-facing layer lies behind its plate.
- **Several clear discs.** The check used two convex clear discs (flattened spheres, so neither has front layers of its
  own to overlap), one behind the other, over an opaque board, built with `clearPart` and `clearRig` as the bag does.
  It drew them on main and on the branch for each pair of opacities, back then front: today/today, 0/30, 30/44, 30/60,
  30/90, 90/30, 60/90 and 90/90. Every pair with the back disc at or below 44 is byte-identical, including a
  low-opacity disc behind a frosted or near-opaque one. Pairs with the back disc above 44 differ in 3 to 6 channels at
  its silhouette.
- **Cost.** One draw call per clear part per disc, and only above 44: 8 to 9 calls for a plate, 12 to 14 with a Halo
  band (the band is a second group). It adds the triangles of one more pass of the front wall (Berg 90,880 to 105,440).
  Frame time on the Mac (headless Chromium, `--enable-gpu`, 1280x960, median of 7 rounds of 200 frames, each frame
  synced with a 1-pixel `readPixels`), main to branch:

  | Case | main | branch |
  | --- | --- | --- |
  | Berg opaque | 1.278 ms | 1.276 ms |
  | Berg today | 2.084 ms | 2.071 ms |
  | Berg 90 | 2.055 ms | 2.011 ms |
  | Destroyer 90 | 1.968 ms | 1.933 ms |
  | Berg + Halo 90 | 2.160 ms | 2.106 ms |
  | Berg 60 (9 rounds, a noisy machine) | 2.322 ms | 2.134 ms |

  All of these are within run-to-run noise. The pre-pass shades nothing, and the filter's farther layers now fail the
  depth test early. Not measured on a phone.
- **Regression test:** `npm run test:clear-seam` (`tests/clear-seam-browser.mjs`). It renders Berg, Destroyer, Buzzz and
  Luna clear at today's look, 44, 45, 60 and 90, from 3/4 and from the Top. It asserts each draws the same picture turned
  by whole lathe segments, and that the pre-pass adds one draw call above 44 and none at or below. It passes on the
  branch. Run against main's `public/` it fails at the first case past `hides` (Berg 45, 3/4: 1382 pixels differ).
- Suite results are in the PR description.
