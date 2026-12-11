# Overmold discs: two opacities

Branch `claude/overmold-dual-opacity`, off `origin/main` ef0d721.

**Freddy's ask (Crosswalk task brief f2plfe):** overmolded discs often have different opacities on the flight plate and the rim
(a clear or translucent plate with an opaque rim, or the reverse). Give them two independent sliders, Flight plate opacity and
Rim opacity, instead of one shared control. One-piece discs keep the single slider. Copies saved with the old single value
migrate cleanly: both parts default to it.

## For Freddy: what is yours to call

1. **Apply migration 0020 before the Worker deploys.** A Worker that selects `rim_opacity` before the column exists fails every
   bag read, as with 0018.
2. **Existing clear overmold copies change look.** Before this, a clear overmold drew only its flight plate clear; its rim piece
   was always opaque. The brief's migration rule (both parts default to the saved value) means those copies now draw their rim
   clear at the plate's value too. An owner who wants the old look moves Rim opacity to Opaque. If you would rather existing
   copies keep an opaque rim, it is a one-line change in `rimOpacityOf` (`bag-values.js`), with no data change.

## 1. Data: migration 0020

```sql
ALTER TABLE bag_discs ADD COLUMN rim_opacity INTEGER
 CHECK(rim_opacity IS NULL OR (typeof(rim_opacity)='integer' AND rim_opacity BETWEEN 0 AND 100));
```

`finish_opacity` stays the flight plate's (and a one-piece disc's whole) opacity. `rim_opacity` is the rim piece's, stored only
on a clear copy of an overmold mold; the validator stores `NULL` on an opaque copy and on any one-piece mold, whatever it is sent.
`NULL` means the rim follows the plate, so every existing row reads `NULL` and draws both parts at its one saved value, with no
backfill. An edit that does not mention it (an older client) keeps the saved value.

The sheet saves `NULL` whenever the rim slider sits where the plate slider does, so a copy whose two parts agree keeps following
the plate.

## 2. Drawing

- `rimOpacityOf(item)`: the rim's opacity as drawn: `rim_opacity`, else `finish_opacity`, else null (today's clear look).
- `renderFinish(item)`: a copy is drawn opaque only when both parts are at 100.
- `clearSplit(finish, {overmold, opacity, rimOpacity})` (`bag-values.js`, re-exported by `disc3d/clear.mjs`): which parts draw
  clear. Each part is clear unless it is at 100, where it is the opaque plastic. A one-piece disc is unchanged.

Every renderer takes the rim's value beside the plate's: the detail panel, pop-out and Gallery Big (`disc3d/viewer.mjs`), the
list and gallery-grid thumbnails and My Map (`disc3d/atlas-art.mjs`, via `data-rim-opacity`), the bag's pockets and pulled
discs (`bag3d/viewer.mjs` through `clearRig`), Storage's racks and pulled rack disc, and Lost (`collection3d`). A clear rim
draws through the same kind of passes a one-piece disc's Halo band uses; an opaque part keeps the mesh's own material. Storage
racks batch overmold copies by both values, so each distinct rim value on a mold adds a batch.

## 3. Tests

`npm run test:overmold-opacity`: `tests/overmold-opacity.mjs` (validator, Worker round trip, migration, `rimOpacityOf`,
`renderFinish`, `clearSplit`) and `tests/overmold-opacity-browser.mjs` (the sheet on an overmold and a one-piece mold, a
legacy copy loading into both sliders, list and gallery thumbnails, the panel viewer's parts and the page through each part on
Paper against Midnight, the pop-out, the bag, Gallery Big).
