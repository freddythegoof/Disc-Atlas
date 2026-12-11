# Bottom-row packs: real variety, and build your own pack

Branch `claude/bottom-row-packs-variety`, first built on `origin/main` at `f4613cb` (December 11, 2026), then brought
up to current `origin/main` at `aa2dc0f` (PR #97, overmold opacity) with a merge, so the open PR never needed a
force-push. PR #101 only. Nothing is merged or deployed.

The first commit (`992bf1c`) came from a desk seat. The brief asked for the build at Opus high, so the Opus seat
reviewed it against the brief and both rulings, completed what was missing, and re-ran every check itself on the merged
tree. The section **Opus pass** below lists exactly what that pass changed and found.

## Start gate: file overlap

Checked on December 11 against `origin/main` at `aa2dc0f`, every open PR, and every worktree on this PC (committed
and uncommitted changes):

- **Open PRs.** #99 (legal audit), #96 (Jawbreaker splatter), #82 (manufacturer pages), #72 (Wham-O filter) and #71
  (Hyzer lookup) touch none of `public/display-palette.js`, `public/appearance.js` or `public/appearance.css`. #101 is
  this branch.
- **Worktrees.** No other worktree has committed or uncommitted changes to those three files.
- **Main since the base.** The only new commit, `aa2dc0f` (#97), touches none of them. The merge was clean.

**Verdict: no overlap.** Nothing else in flight touches the palette or Appearance files. Build 2 (catalog foil) stays
gated behind this branch.

The problem: every bottom-row pack was put together from the same hue-locked class rows (Driver always orange, Fairway
blue, Midrange green, Putter pink), so Neon, Pastel, Vintage and Jewel all looked like the same rainbow. Each of those
four packs now has its own swatches, built from Freddy's Black-theme anchors. Grayscale is no longer a pack. The freed
tile became **+ Your pack**, a builder that is locked to slots.

Scope rulings confirmed by Freddy (Dec 11): Option A for layout (long rows wrap to two lines under 560 px, and swatches
stay full size), Grayscale removed from Packs, and the base is current `origin/main`.

## What landed

- **Packs, row 2:** Neon, Pastel, Vintage, Jewel, then **+ Your pack**. Row 1 (Classic, Harbor, Sunset, Field,
  Floodlight) is unchanged, and so is the default.
- **15 new class swatches and 2 new accents**, each one named. Each is a real swatch in its row and can be tweaked
  like any other. No existing swatch value changed. The four grays stay in the rows, so a saved Grayscale mix still
  loads, but no pack uses them now.
- **Your packs:** saved personal packs show up as tiles (a name and five dots) in a **Your packs** section below the
  curated rows. The section only appears once one exists. Each tile has Edit and Delete.
- Product code changed only in `public/display-palette.js` (the catalog and the personal-pack store),
  `public/appearance.js` and `public/appearance.css` (the sheet and builder), plus tests and this doc.
  `public/data.json` is byte-identical. There are no marker, 3D, bag or theme changes.

## Final values

Each swatch has two values. Light and Paper wear the light value. Midnight, Charcoal, Dusk and Black wear the dark
value, which is the Black anchor.

The light value is the anchor deepened at the same hue into the catalog's light band:

- **Lightness:** the anchor's L minus 06C's dark lift (.06, or .03 for deep blues), held to L .43–.75.
- **Chroma:** held to C .045–.21 and inside the sRGB gamut.

The cap is .75, not the catalog's .77, so the very light anchors still hold up on Paper.

| Row | Swatch | Pack | Light / Paper | Dark (Black = anchor) |
| --- | --- | --- | --- | --- |
| Driver | Volt | Neon | `#c1b102` | `#ffea00` |
| Driver | Peach | Pastel | `#d9a16c` | `#ffd0a6` |
| Driver | Barn red | Vintage | `#9e2518` | `#b33a2b` |
| Driver | Ruby | Jewel | `#bf0136` | `#d0003c` |
| Fairway | Cyan | Neon | `#07c3da` | `#00e5ff` |
| Fairway | Powder | Pastel | `#78b5e5` | `#a8d8ff` |
| Fairway | Slate | Vintage | `#2d5a6c` | `#3e6b7e` |
| Fairway | Sapphire | Jewel | `#0055cb` | `#0b5ed7` |
| Midrange | Spring | Neon | `#01d06b` | `#00ff85` |
| Midrange | Seafoam | Pastel | `#7ac096` | `#b4ebc8` |
| Midrange | Olive | Vintage | `#696c35` | `#7a7e46` |
| Putter | Fuchsia | Neon | `#da49b1` | `#ff00c8` |
| Putter | Lilac | Pastel | `#ba9ee7` | `#d9c2ff` |
| Putter | Mustard | Vintage | `#c5912a` | `#d9a441` |
| Putter | Amethyst | Jewel | `#6a15aa` | `#7b2cbf` |

The new accents use the anchor as their fill. The rest of the token family follows the existing accents' OKLCH
pattern: ink at L .47, tint at L .96 or .25, edge at L .66. As a check, that generator reproduces the existing Gold and
Coral families to within one or two units.

- **Blaze** (Neon): `#ff5c00`. Light ink `#9a3501`.
- **Parchment** (Vintage): `#e8dcc3`. Light ink `#695937`.

All the accent contrast tests pass. Blaze's button ink on its fill measures 5.52:1.

| Pack | Driver | Fairway | Midrange | Putter | Accent |
| --- | --- | --- | --- | --- | --- |
| Neon | Volt | Cyan | Spring | Fuchsia | Blaze |
| Pastel | Peach | Powder | Seafoam | Lilac | Pink (existing) |
| Vintage | Barn red | Slate | Olive | Mustard | Parchment |
| Jewel | Ruby | Sapphire | Bluish green (existing, Classic's) | Amethyst | Gold (existing) |

**Row counts:**

| Row | Before | After |
| --- | --- | --- |
| Driver | 9 | 13 |
| Fairway | 9 | 13 |
| Midrange | 9 | 12 |
| Putter | 9 | 13 |
| Accent | 9 | 11 |

Under 560 px every class and accent row wraps to two lines, with 34 px swatches (Option A). On desktop, a 4 px gap
floor keeps 13 swatches at a full 34 px on one line. The browser suite checks both widths.

## Deviations from the anchors, and why

**Black values.** Three anchors sat closer to an existing swatch than a row's own 0.03 floor allows (the test "Within
a row, every swatch is its own color"). Adding them would have put two near-identical swatches in one row, so each of
these packs uses the existing swatch instead:

| Slot | Anchor | Uses | OKLab distance |
| --- | --- | --- | --- |
| Pastel accent | `#FFB7D5` | Pink `#ffafd4` | 0.019 |
| Jewel Midrange | `#00A676` | Bluish green `#009e73` (Light `#008c67`) | 0.024 |
| Jewel accent | `#FFB703` | Gold `#f8c20d` | 0.028 |

Every other Black value is the anchor exactly. A test pins them.

**Light/Paper values.** Each of these moved lightness or chroma. No hue moved.

- **Ruby** light is at L .51 (a .034 lift, not .06). With the standard lift it sat only 0.056 from Barn red on
  Light/Paper. Now it is 0.077 apart (0.074 on Black).
- **Fuchsia** light is at L .64 (a .033 lift). With the standard lift it landed 0.017 from Magenta, under the row
  floor. Now it is 0.041 apart.
- **Pastel** light values are at L .75 with chroma raised by .02. That keeps them distinct from Glacier and Lavender
  (row floor 0.032), and their contrast on Paper (1.92 and up) matches the catalog's softest existing swatches
  (Marigold 1.94, Lime 1.97). At the .77 cap they measured 1.80.
- **Neon:** Volt and Spring stay 0.186 apart on Black and 0.152 on Light, so the green did not need deepening.

## Measured numbers

**Colorblind label.** These were measured two ways, and both give the same numbers:

- with the unit harness, in both swatch tones;
- with the 06C browser harness, on all six themes, reading rendered tokens. I ran a scratch copy of `tests/palette.mjs`
  over every pack with its floor assertions turned into records.

The floor is 0.065.

| Pack | Normal vision | Protan / deutan | Label |
| --- | --- | --- | --- |
| Classic | 0.160 | 0.076 | Colorblind-safe (unchanged) |
| Harbor | 0.164 | 0.077 | Colorblind-safe (unchanged) |
| Sunset | 0.175 | 0.100 | Colorblind-safe (unchanged) |
| Field | 0.090 | 0.012 | None (unchanged) |
| Floodlight | 0.182 | 0.131 | Colorblind-safe (unchanged) |
| Neon | 0.152 | 0.061 | None |
| Pastel | 0.080 | 0.003 | None |
| Vintage | 0.135 | 0.050 | None |
| Jewel | 0.157 | **0.040** | **None. Jewel lost its label.** It was 0.068 before. Ruby and Amethyst collapse under deuteranopia. |

The colors were not tuned to keep Jewel's label. The 06C suite (`tests/palette.mjs`) reads the labeled set from the
catalog, so it now covers exactly Classic, Harbor, Sunset and Floodlight, plus the default.

**Personal packs ship unlabeled, always.** The label law earns the label with the 06C browser harness: rendered tokens
on all six themes under three visions. Running that harness for a user's pack is not cheap, because it needs the
browser suite, not a page script. A faster in-page re-implementation of the measure would be a second measure that
could disagree with the law's harness. So a personal pack never shows the label, and it never shows a warning or a
score either. A personal pack can match a labeled curated pack exactly (for example, all five slots from Harbor). It
still shows no label, by the same rule.

**Per-class distinctness, per pack.** This is the closest pair under normal vision, taking the worse tone:

| Pack | Closest pair | Distance |
| --- | --- | --- |
| Neon | Driver / Midrange | 0.152 |
| Pastel | Fairway / Putter | 0.080 |
| Vintage | Fairway / Midrange | 0.135 |
| Jewel | Fairway / Putter | 0.157 |

The full pairwise lists are in the unit test diagnostics.

**Between-pack variety.**

- No bottom-row pack shares a class swatch with any other pack, except Jewel's reused Midrange.
- Every pair of packs that includes a bottom-row pack averages at least 0.1 per class, in both tones (a test
  asserts it). On Black, the closest such pair is Vintage and Field at 0.117. The closest pair overall is still
  Sunset and Classic at 0.080, both in the untouched top row.

**Mix-and-match floor (it was 0.072 after Oct 20).**

| Set | Combinations | Closest | Distance |
| --- | --- | --- | --- |
| Hue-locked swatches only (06C, Oct 20 rows, grays) | 6,561 | unchanged | **0.072** |
| Full catalog | 26,364 | Orange / Blue / Bluish green / **Mustard** (dark) | **0.021** |
| Builder (9 choices per slot) | 6,561 | Classic ×3 + Vintage putter (dark) | **0.021** |

In the full catalog, 1,248 of 52,728 combination-tones fall under 0.065. In the builder, 162 of 13,122 do. This is
the expected cost of breaking hue lock: a mustard Putter beside the orange Driver is hard to tell apart. The unit test
pins both numbers, so a change cannot slip through unnoticed.

**Marker boundary.** Every pack reads through the theme's marker edge on all six themes (6.0 to 11.6:1 against the
map). The weakest new fills on Paper are Neon at 1.84 and Pastel at 1.92, in line with Sunset (1.94) and Floodlight
(1.97). No rendering change was needed.

## Open items for Freddy

- **The sheet note (settled).** Freddy's ruling: drop the claim that every mix reads well. The note now starts "All
  colors are curated."
- **Neon on Paper and Light.** Volt deepens to `#c1b102` so it holds an edge on Paper, and on the light themes it
  reads olive-gold, not sign yellow. Cyan, Spring and Fuchsia keep more of their voltage. Moving Volt lighter would
  put it back under Paper legibility. The contact sheet shows it. Your eye decides.
- **Pastel on Paper.** Its weakest fill sits at about 1.9:1 against the map. The marker edge carries the 3:1 boundary
  (the 06C boundary check passed for every pack on every theme). The softness is intended; judge it on the sheet.

## Build your own pack

**The builder.** Opened from **+ Your pack**, or from Edit on a saved pack.

- **Name:** defaults to "My pack", then "My pack 2", and so on. Names are cleaned and capped at 32 characters.
- **Slots:** five (Driver, Fairway, Midrange, Putter, Accent). Each slot offers exactly nine choices: that slot's
  color from Classic, Harbor, Sunset, Field, Floodlight, Neon, Pastel, Vintage and Jewel. Each choice is labeled with
  its pack, in two lines of 5 + 4 that mirror the curated rows.
- **No free hex** and no cross-slot colors.
- **Duplicates show honestly labeled.** Two slots have a color that two packs share. Midrange: Classic and Jewel both
  use Bluish green. Accent: Field and Jewel both use Gold. Each appears twice, once under each pack's name, so every
  slot always shows all nine packs in the same order. Picking either one gives the same color. The only difference is
  the pack that gets stored.
- **Live preview:** four discs plus the accent, in the builder itself. This is a deviation from the brief, which asked
  for the sheet's existing preview to show the pack. The builder is a modal on top of the Appearance sheet, so the
  sheet's own preview is hidden behind it while you build. The builder's preview uses the same strip and disc art, and
  it follows every tap in the current theme's tone. The atlas and the sheet change only on Save.

**Saving.**

- Nothing is written until Save, so Cancel (or Escape, or the backdrop) leaves the appearance exactly as it was.
- Save stores the pack and applies it.

**Storage.**

- Packs live in a new `localStorage` key, `disc-atlas-packs`: `{packs: [{id, name, slots}], applied}`. They are
  local to the browser, with no account sync.
- Each slot stores the curated pack it came from, never a hex. Theme variants therefore flow through, and so would a
  later recolor of a curated pack.
- The `disc-atlas-display` setting keeps its shape. Applying a personal pack writes the same four ids and accent as
  any pack.

**Using a saved pack.**

- One tap applies all five settings, and the pack shows as on. This holds even when its colors match a curated pack's.
- Tweaking a swatch turns it into "Your mix". The saved pack does not change.
- Delete asks once, in the tile (Delete, then Delete or Keep). Deleting the active pack leaves its colors on as a mix.
- Reset to defaults puts the colors back and keeps the saved packs.

**Edited storage.** Bad entries are dropped or fall back the same way the setting does. A slot that names no curated
pack, such as a hex or a removed pack like `grayscale`, takes Classic's color.

## Saved mixes load byte for byte

To prove it, I loaded the same stored strings into `f4613cb`'s `display-palette.js` and into this one, in Light and
Black, and compared three things: the normalized setting, the CSS written before first paint, and what was left in
storage. I used a scratch script; its output is below.

```
IDENTICAL light/black old Jewel (brick, cobalt, pine, plum, gold)
IDENTICAL light/black old Grayscale
IDENTICAL light/black old Neon
IDENTICAL light/black personal tweak (old Jewel, Driver to Ember, silver rainbow stamp)
IDENTICAL light/black Harbor tweak, Oct 20
IDENTICAL light/black pre-stamp mix (no stamp key)
IDENTICAL light/black untouched (nothing saved)
ALL IDENTICAL
```

The Opus pass re-ran the proof against the merge base (`origin/main` at `aa2dc0f`'s `display-palette.js`) on all six
themes. It used a separate scratch script, which loads each file in a VM with the same stored string and compares the
normalized setting, the CSS written before first paint, and storage afterward. There were eight cases: old Jewel, old
Grayscale, old Neon, old Pastel, old Vintage, a personal tweak of old Jewel (Driver Ember, silver ink, rainbow
finish), a Grayscale mix with one gray swapped, and nothing saved. Result: `ALL IDENTICAL (6 themes x 8 cases)`. The
written CSS was non-empty (3,897 characters for old Grayscale on Black), so the match is not two empty strings.

The unit suite pins old Jewel, the personal tweak and old Grayscale literally, using the CSS lines the old build wrote.
These mixes now show as "Your mix" (old Field still shows as Field), because the recolored packs no longer match them.
There is no migration.

One consequence: a setting saved by *this* build that uses a new swatch, such as Volt, would fall back to Classic for
that slot if the site were rolled back to older code.

## Captures

All captures are in `images/bottom-row-packs-variety/`, written by `node tests/bottom-row-packs-evidence.mjs`.

**The contact sheet.** For each pack, the same atlas view (all discs) is shown above its bottom-row Packs crop.

![Black, desktop](images/bottom-row-packs-variety/contact-black-1440.jpg)
![Paper, desktop](images/bottom-row-packs-variety/contact-paper-1440.jpg)
![Black, phone](images/bottom-row-packs-variety/contact-black-390.jpg)
![Paper, phone](images/bottom-row-packs-variety/contact-paper-390.jpg)

**Option A on a phone.** Two lines per row, at 34 px.

![Rows, phone](images/bottom-row-packs-variety/rows-390.jpg)

**The builder and the saved tile.** Driver from Vintage, Fairway from Harbor, Midrange from Neon, Putter from Jewel,
Accent from Sunset.

![Builder, desktop](images/bottom-row-packs-variety/builder-1440.jpg)
![Builder, phone](images/bottom-row-packs-variety/builder-390.jpg)

**The same saved pack on Black and on Paper, never rebuilt.** The theme is switched after saving. Each slot wears its
source pack's value for that theme.

![Saved pack, Black and Paper, desktop](images/bottom-row-packs-variety/mine-1440.jpg)
![Saved pack, Paper and Black, phone](images/bottom-row-packs-variety/mine-390.jpg)

## Opus pass

What the Opus seat changed on top of `992bf1c`:

- **Merged `origin/main` (`aa2dc0f`)** into the branch. The merge was clean, and no palette or Appearance file was
  involved.
- **Browser suite:** the saved personal pack is now checked on Light, Black and Paper without being rebuilt. On each
  theme, the root tokens must be that theme's values from the source packs, the pack must still show as on, and the
  atlas, legend and chips must agree. Light and Paper share a tone, so the check is the deepened values on Paper and
  the anchors on Black.
- **Evidence script:** it now also writes `mine-1440.jpg` and `mine-390.jpg`, showing the same saved pack on Black and
  Paper.
- **This write-up:** the overlap verdict, the builder's duplicate rule, the preview deviation, why personal packs ship
  unlabeled, the open items, and the re-run results below.

No product code changed in this pass. The review found no defect in `public/display-palette.js`,
`public/appearance.js` or `public/appearance.css` that needed a change.

`tests/more-packs-evidence.mjs` (the October 20 evidence script) still names `grayscale`. That pack no longer exists,
so `applyPack('grayscale')` is now a no-op. The script is history for `docs/more-packs.md` and is left as it was.

## Commands and results

Everything ran on Windows, in the worktree `.claude/worktrees/bottom-row-packs-f4613cb`. The browser suites ran in
Chromium with GPU flags through `tests/display-harness.mjs`.

**Opus pass,** run on the merged tree (`origin/main` `aa2dc0f` plus this branch):

| Command | Result |
| --- | --- |
| `node --test tests/display-palette.mjs` | Pass, 29/29. Per-pack numbers as in the tables above. |
| `node tests/display-customization-browser.mjs` | Pass ("Display customization browser suite passed"). Includes the new Black and Paper personal-pack checks. |
| `tests/palette.mjs` (06C), served by `startServer()` from `tests/display-harness.mjs` with `ATLAS_URL` set to it | Pass, 108 records: the default (types and brands) plus Classic, Harbor, Sunset and Floodlight, each × 6 themes × 3 visions. |
| A scratch copy of `tests/palette.mjs` over all nine packs, with the floor assertion turned into a record (the boundary assertion kept) | Exit 0, so every pack clears the 3:1 marker boundary on every theme. Its numbers match the label table above exactly. |
| `npm run test:appearance` | Pass, 8/8 |
| `npm run build` | Pass |
| `npx eslint` on the five changed JS files | 0 errors. 1 warning, pre-existing (`commit()`'s ternary). |
| `npm run lint` (whole repo) | Exit 1. 52 errors, all pre-existing and all outside this change: `public/bag3d/vendor/three/*`, `tests/photo-retake-browser.mjs`, `tests/photo-stamp-color-assets-browser.mjs`, `tests/photo-stamp-one-click-evidence.mjs`. |
| `git diff --quiet origin/main -- public/data.json` | Byte-identical |
| The compatibility scratch script (old `display-palette.js` vs new, 6 themes × 8 cases) | `ALL IDENTICAL` |
| `node tests/bottom-row-packs-evidence.mjs` | Captures written, including the new `mine-*.jpg` |
| `graphify update .` | Ran locally (AST only); the graph files are left out of this PR |

**First pass** (`992bf1c`, on `f4613cb`), kept for the record. These were not re-run by the Opus pass:

| Command | Result |
| --- | --- |
| `node --test tests/display-palette.mjs` on `f4613cb` (baseline) | Pass, 21/21. Mix floor 0.072. |
| `NODE_PATH=<pnpm sharp> node tests/photo-stamp-color-assets-browser.mjs` | **Fail (pre-existing).** Times out on the album's "Next disc" button. It fails identically on an untouched `f4613cb` checkout. Its Appearance-sheet assertion (the Full color note) passed before the failure. |

The browser suite covers:

- each recolored pack setting all five settings, shown in the rows, root tokens on Light and the Black anchors, and
  the accent fill in the preview;
- a tweak becoming "Your mix";
- two pack rows of five, with "+ Your pack" last and no Grayscale;
- Option A at 390 px (two lines, 34 px, no sideways scroll);
- the builder fitting a phone, and Escape cancelling only the builder.

It also covers the build-your-own flow end to end:

- Five slots × nine labeled curated choices, each showing its own slot's color, with no color inputs.
- Cancel mid-build leaves tokens and storage untouched.
- A pack mixed from Vintage, Harbor, Neon, Jewel and Sunset is saved by source pack and applied.
- Its tile is on, with no label, and the curated rows are unchanged.
- The same pack on Light, Black and Paper, never rebuilt, with each slot in its source pack's tone.
- Away to Harbor and back in one tap.
- Edit one slot in place.
- A swatch tweak leaves the saved pack unmutated.
- The pack survives a reload.
- Delete asks; Keep keeps it.
- Arrow keys through three saved packs, with wraparound: focus stays on the applied pack's tile, also after a theme
  change and after another pack is added, renamed or deleted.
- Deleting the active pack leaves its colors on, and the section and key go.
- Atlas, legend and chips agree throughout.

Not run: the other repo suites (bag, photo, atlas and so on). This change does not touch their code.

Not verified: the visual feel of the new packs, which is Freddy's gate.

There is no CI in this repo. Every result above is a local run.
