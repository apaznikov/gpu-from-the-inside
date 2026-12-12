# Visual audit before publication

Scope: every page of the built site, English and Russian (17 pages each: the landing page, 13
chapters, exercises, instructors, glossary), at 1280 px and 390 px wide, light and dark theme;
the print view of the instructors' page and its one-page handout; `site-src/css/site.css`,
`site-src/highlight.py`, the `<style>` blocks of the pages and the drawing code in
`site-src/js/*.js`. Prose, facts, numbers, data logic, `programs/` and `runs/` were not touched;
content issues belong to `audit/content.md`.

## How it was checked

- The site was built into a scratch directory with `OUT_DIR=… python3 site-src/build.py` and served
  over http. A script drove headless Chromium through the DevTools protocol: every page, both
  languages, at 390 and 1280 px, with `prefers-color-scheme` light and dark (136 loads per pass).
  For each load it took a full-page screenshot and measured, after fonts had loaded:
  - horizontal overflow (`scrollWidth > innerWidth`) and any element whose right edge passes the
    viewport outside a scrolling container;
  - every visible text node with a computed size below 13 px;
  - the computed font family of every text node (Russian pages: anything not Onest or IBM Plex
    Mono);
  - figures, SVGs, canvases and panels that are empty or under 24 px;
  - SVG text boxes that overlap each other or leave their SVG;
  - `<pre>` blocks without highlighting or without a Copy button;
  - heading, eyebrow, lead, caption and key-figure styles; band order; the hero's picture;
  - script exceptions and console errors (none on any page).
- The screenshots were looked at as contact sheets and, for every chart flagged above, as
  element screenshots.
- `grep` for hard-coded colours (`#hex`, `rgb()`, named colours) and for font sizes in the page
  styles and scripts.
- The output of `highlight.py` was dumped, token by token, for every code block the build
  produces (CUDA, WGSL, Python, PTX, SASS, MLIR, shell) and read through.
- Contrast ratios of the colour tokens were computed (WCAG formula) against the grounds they
  sit on.
- The instructors' page was printed to PDF through the DevTools protocol (A4, as is and with the
  `print-ho` class the "Print the handout" button sets), in both languages, and the pages were
  rendered and looked at.

## Result in short

The site was already consistent in its bones: identical `h1`/`h2`/`h3`, eyebrow, lead and caption
styles in all chapters and both languages, bands alternating everywhere, a chapter picture in
every hero, the same Predict / Think / Answer markup in all 13 chapters, labelled sliders, and no
horizontal overflow at 390 px on any page. The problems were in the details that seven authors
each solved alone: colour on accents in the dark theme, text under 13 px, Space Grotesk leaking
into Russian widgets, chart labels colliding at phone width, and highlighting.

## Problems found and what was done

### Colour

1. **White text on accent fills is unreadable in the dark theme** (every page that has a selected
   button, plus widgets). The dark copper, teal, gold and violet are light colours: white on them
   measured 2.7:1 (copper), 2.2:1 (teal), 2.0:1 (gold), 2.2:1 (violet). This affected `.btn.on`, `.btn.pri`
   (every "Run the measurement" and "Start with chapter 1" button), the current chapter on the die
   map, the hovered die block on the landing page, and the text inside coloured cells in ten
   chapter widgets (warp lanes, bank passes, sector cells, bit cells, tensor fragments, workers'
   warp list, fusion trips and kernels, races cells, exercises timeline, backend layout cells).
   *Fixed:* a new token `--on: light-dark(#fff, #16181a)` ("text on a fill") in `site.css`. Every
   `#fff` used as text colour on a fill, in `site.css`, the page styles and `warp.js`/`fusion.js`,
   now uses it. Graphite on the dark accents measures 6.7–9.0:1. The handout keeps its fixed paper
   colours, because it is printed.
2. **Light-theme text tokens below 4.5:1.** Copper text (eyebrows, `.tag.live`, option letters)
   was 4.06:1 on the page ground and 3.67:1 on alternate bands. Gold (`.tag.mod`, model labels) was
   3.87:1 and 3.50:1. Code comments (`--hc`) were 3.65:1 on the code ground. *Fixed* by darkening only the light
   halves of the tokens: `--cu` #b0591f → #a3511b (4.65:1 on the page ground), `--au` #8f7020 →
   #806319 (4.70:1), `--te` #0f7178 → #0d6a70 (5.27:1), `--hc` #7d7f82 → #68696c (4.99:1). The hues are
   unchanged, the dark theme is untouched, and the favicon keeps the old copper.
3. **A fourth data colour borrowed from syntax highlighting.** Seven chapters (warp: nested
   branch; shared: third pass; async: copy-out D2H; matmul: one thread; profiling: kernel families;
   races; backend) used `var(--hf)`, the highlighter's function colour, as a fourth series colour.
   It was consistent across chapters but tied chart colours to code colours. *Fixed:* a named
   token `--vi` (same values, documented in `site.css` as the fourth series), and all such uses
   moved to it.
4. **Meaning of copper/teal/gold.** Checked in every chart and legend. Copper is the thing
   studied or the slow case, teal the answer or fast case, gold the common path or model values.
   This holds in every chapter: the divergence then-branch, the slow kernels in reduction and matmul
   charts, teal for the fast steps and cuBLAS, gold dashed for models and roofs. No change needed.
   Note for authors: profiling also colours kernel families with `--hn`, `--hp` and `--hs`. These are
   categorical, readable in both themes, but still code tokens (see Open items).
5. No other hard-coded colours: the remaining hex values are the handout's print colours
   (intended) and `rgb()` values that `workers.js` computes from the CSS tokens for canvas
   drawing.

### Type

6. **Space Grotesk on Russian pages.** Four widgets set `font: … "Space Grotesk"` explicitly, so
   their Russian labels fell back to a different face mid-page: memory hero caption (`.code1 span`),
   shared hero caption (`.c1 span`), tensor error label (`.fr .er small`, `.ov`), races static-analysis
   tabs (`.st4 button`, `.lk` labels, `.ev em`), and workers' instruction chip (`.ci span`). The site
   rule only covered `body`, `svg text` and `.btn`. *Fixed:* `site.css` now defines `--sans` (and
   `--mono`). The Russian root sets `--sans` to Onest, and `body` and `svg text` use it. Every
   `"Space Grotesk",sans-serif` in page styles became `var(--sans)`. Measured afterwards: no text
   node on any Russian page is set in Space Grotesk.
7. **Text below 13 px**, measured on every page. *Fixed (raised to 13 px):*
   - site-wide: `.tag` 12.5 → 13 px (on every page), SVG axis labels `svg .ax` 12 → 13 px, inline
     `code` inside 15 px captions (computed 12.9 px) → `max(.86em, 13px)`;
   - page styles: attention online-softmax cells; profiling metric names; shared bank axis and
     pass cells; exercises axis and order-bar code; fusion trip chips and live-bar labels; warp
     line/lane labels, code counters and mask table; tensor format names, error label, hardware
     notes, overflow note, lane buttons; reduction tree labels and warp heads; memory analyser code
     and mobile buttons; races tab notes, pattern code and line markers; workers axis, units,
     warp-list buttons and bus labels; fusion `#vK` and backend `#lC` code (inline 12.5 px,
     overridden in the page style);
   - scripts: chart labels at 12/12.5 px in `exercises.js`, `tensor.js`, `matmul.js` (including
     the hero labels that dropped to 11 px under 420 px), `profiling.js`, `races.js`, and the bar
     values in `reduction.js` (10–12 px).
   *Left on purpose* (see Open items): glyphs inside fixed-size cells.
8. **Heading, eyebrow, lead, caption styles**: identical on all 34 pages (h1 52 px, h2 36 px,
   h3 20 px, eyebrow 15 px/500 copper, lead 19 px, caption 15 px muted). Key figures are 38 px except
   for compact variants in matmul and tensor (`.kv.sm`, 26 px) and profiling and races (`.kv.k4`, 30 px),
   which sit in narrow hero or panel columns. Left as is (see Open items).

### Code and highlighting

9. **`highlight.py` tokenizer bugs** (seen in the dump of every code block):
   - shell: the option pattern matched inside words, so `site-src`, `01-workers`,
     `compute-sanitizer` and `matmul.ncu-rep` got option colour in the middle, and the `01` of `01-workers`
     got number colour. No shell keywords were known (`for`, `do`, `done` plain). *Fixed:* options and
     numbers only start after a space or line start, a keyword list was added, and `$var`/`${…}`/`$(`
     are coloured as variables. A `#` inside a word is no longer a comment.
   - SASS: the per-instruction encodings `/* 0x… */` were coloured as numbers inside plain text;
     only the `/*0000*/` addresses were comments. *Fixed:* any `/* … */` is a comment. `RZ`, `PT`,
     `UR`/`UP` registers and `SR_*` special registers are now registers.
   - PTX: `%tid.x` split into a register and a directive `.x`; `bra`/`ret` were not keywords.
     *Fixed.*
   - MLIR: dialect ops split at the dot (`[linalg].mul`, `[k:tensor]` coloured inside op names),
     `#gpu.block` split, `!tt.ptr` types plain. *Fixed:* `dialect.op` names are keywords,
     `#alias.attr` and `%values` are one token, and `!dialect.type` is a type.
   - CUDA: `threadIdx`, `blockIdx`, `blockDim`, `gridDim` and `warpSize` are now highlighted as built-in
     variables.
   - Escaping was correct (every token and gap goes through `html.escape`). Keywords were never
     matched inside identifiers (whole-word matching). Python, WGSL and C were otherwise right.
10. **Code written by widgets at run time was never highlighted**, because the build highlights
    only static code. This affected the matmul live kernel text (`#bK`, in a code box with Copy),
    fusion WGSL sources (`#vK`), backend generated CUDA/WGSL (`#gO`) and Triton layout (`#lC`),
    workers launch code in three languages (`#gCode`), the races hero fix (`#zX`) and the eight
    pattern snippets (`#fP`), and memory's two AoS/SoA snippets. *Fixed:* `common.js` now
    has a JavaScript port of the same tokenizer (CUDA, WGSL, Python, MLIR, PTX, same classes) as
    `G.hl`, plus an observer that re-highlights any `<pre data-hl="lang">` whenever a widget changes
    its text. A code box the build highlighted keeps its language automatically. The language is given by a
    `data-hl` attribute on the static `<pre>` or by one `dataset.hl` line in the widget, where the
    language changes with a tab (workers, backend). Widgets that read kernel source with
    `textContent` are unaffected.
11. **Highlight colours in both themes**: every class (k, t, n, s, c, f, p, v) is at least 4.5:1 on
    the code ground in both themes after the `--hc` change (light: keyword 6.2, string 5.9, number
    5.8, comment 5.0; dark: all above 4.8).
12. **Copy buttons**: present on every build-time code box (both languages). Raw run records
    (`.run`) and widget readouts have no Copy button, by design.

### Charts and layout

13. **Horizontal overflow at 390 px**: none on any page in either language or theme, before and
    after the fixes. Wide tables and code scroll inside their containers.
14. **Chart labels colliding or clipped** (SVG text boxes measured on every page). *Fixed:*
    - matmul roofline (both widths): "register tiles" ran off the right edge (390 px) and onto the
      "FP32 peak" label (1280 px, Russian at both widths); the x-axis title was cut off at 390 px; the
      first x tick overlapped the lowest y label. Point labels that do not fit now go to the left of
      their point. The peak label moved to the empty left end of the flat roof. The axis title breaks
      before its parenthesis when narrow. The first tick is left-aligned. Labels on lines carry a halo.
    - profiling rooflines: "1/16" over "10 G" in the corner; the last tick "256" clipped; ceiling
      labels crossing lines. First and last ticks aligned inward; ceiling labels have a halo.
    - tensor precision charts: "1e-9" over "1e-16" and "64" over "1e-8" in the corners; "4,096"
      over "16,384" at 390 px. First ticks are aligned inward; the narrow layout drops the last length.
    - attention recorded chart: the "77.10" label above the last point was clipped at the top
      (top margin 10 → 24 px).
    - exercises roofline: "roof (datasheet, about)" clipped at 390 px. It now ends at the right
      edge when it does not fit.
    - races hero timeline: event labels on one row overlapped ("s[3] = …" / "reads s[252]") at
      390 px. A label that would overlap the previous one on its row goes below the line. The
      Russian legend ran out of the SVG; it now takes two lines when it does not fit (figure 230 →
      252 px tall under 600 px).
    - workers bandwidth curve (Russian): "128 тыс" over "1 млн". Ticks are now thinned by the
      widest label, not by a fixed width rule.
    - async timelines (Russian): the lane label "загрузка" was cut by the 40 px margin; the margin
      now follows the longest label.
    - fusion recorded chart: the last tick "2²⁶" was clipped (right margin 10 → 18 px).
    - A shared `svg .lb` class (a halo in the panel colour) was added to `site.css` for labels
      that sit on lines.
15. **Empty or collapsed figures**: none. The only element under 24 px is the workers scheduler
    strip canvas (22 px), which is a one-row strip by design.
16. **First screen**: every chapter hero has the eyebrow, title, lead and its interactive picture in
    a `.panel.chip`. At 1280 px the picture starts at 390–560 px and fills the rest of the first
    screen; at 390 px it follows the lead. The landing page shows the die map beside the title.
    Bands alternate (hero, plain, alt, …) on all pages. Two-column sections end within a few lines of
    each other; where one column is much shorter (warp's compiler section, the race catalogue), it is
    a single widget beside long text, which is acceptable.
17. **Sticky top bar and "On this page" row**: the top bar sticks at all widths; the row sticks
    under it above 900 px and scrolls with the page below that; it scrolls horizontally when its links
    do not fit. The die strip hides under 760 px, the Exercises/Glossary links under 520 px.
18. **Callouts, tags, controls**: every chapter has its Predict (`.co.predict`, copper square)
    before its measurement and a Think (`.co.think`, gold square) with a `details.reveal` answer. The
    exercises use `.co.check` (teal). Tags `recorded`/`model`/`live` come from the shared classes
    everywhere. All sliders have a `<label for>` with the value at the right. All primary actions
    are `.btn.pri`, and every live section shows the `.status` line (async has no live bench, by design
    of its content).

### Print

19. The instructors' page was printed to A4 PDF in both languages and both themes. The handout
    ("Print the handout", `body.print-ho`) fits on **one page** in every case, on white paper with
    its fixed print colours, two columns, code in IBM Plex Mono (Onest in Russian). The whole page
    prints to 10 pages with top bar, chapter row, prev/next and buttons hidden. Nothing was
    changed here.

## Files changed

- `site-src/css/site.css`: tokens `--on`, `--vi`, `--sans`, `--mono`; light values of `--cu`, `--te`,
  `--au`, `--hc`; Russian font via `--sans`; `.tag` and `svg .ax` at 13 px; inline `code` minimum
  13 px; `svg .lb` halo; `#fff` on fills → `--on`.
- `site-src/highlight.py`: shell, SASS, PTX, MLIR and CUDA fixes above.
- `site-src/js/common.js`: `G.hl` and run-time highlighting of `pre[data-hl]`.
- `site-src/js/{async,attention,backend,exercises,fusion,matmul,profiling,races,reduction,tensor,warp,workers}.js`:
  label sizes, positions and margins; `--hf` → `--vi`; `#fff` → `--on`; `dataset.hl` lines.
- `<style>` blocks of `site-src/pages/{en,ru}/{async,attention,backend,exercises,fusion,index,matmul,memory,profiling,races,reduction,shared,tensor,warp,workers}.html`
  (the EN and RU style blocks are kept identical), plus `data-hl` attributes on five `<pre>` elements and
  the `--hf`/`#fff` token swaps in inline legend swatches. No prose, numbers, ids or data logic
  were changed. The content audit was editing the same page files at the same time; its prose
  changes are its own.
- `docs/` was not regenerated by this audit: run `python3 site-src/build.py` to publish the
  fixes.

## Open items

- **Glyphs inside fixed-size cells stay below 13 px**: lane numbers in warp's divergence grid
  (10 px) and fragment cells (12 px when cells are wide); shared's bank-pass cells (9 px);
  tensor's bit cells and fragment cells (9.5–11 px); memory and workers cell labels (11 px);
  backend layout cells (9 px); races cells (10 px); exercises timeline (11 px); async in-bar chunk
  numbers (11 px, drawn only when they fit); attention's online-softmax cells under 600 px
  (10–11 px); and warp's lane header under 520 px (11 px). These are digits inside 16–24 px squares.
  At 13 px they would not fit without changing the cell geometry of each widget. They repeat
  information that is also given in text or on hover. Raising them means redesigning those widgets.
- **Profiling hero at 390 px**: the rotated "DRAM ≈ 616 GB/s" label crosses the label of the
  selected kernel when that kernel is matmul register tiles. Both have a halo and stay legible.
  Moving either label would need a layout rule per kernel.
- **Key-figure size variants** (`.kv.sm` 26 px in matmul/tensor, `.kv.k4` 30 px in
  profiling/races): deliberate compact variants for narrow columns. If the site should have one
  size, make them a single shared class in `site.css`.
- **Profiling kernel-family colours** use `--hn`, `--hp`, `--hs` (code tokens) for six
  categories. Readable in both themes; a set of categorical tokens in `site.css` would be cleaner.
- **Bar charts written by hand**: fusion's live bars (two rows per kernel), the exercises' order
  bars and warp's mask bars use their own markup instead of `G.bars`. They follow the same colours
  and fonts, but their row height and label column differ slightly from the shared `.br` rows.
- **AUTHORING.md is behind the style**: `AUTHORING.md` lists the colour tokens. It should now
  also name `--on` (text on fills), `--vi` (fourth series), `--sans`, `svg .lb` and `data-hl`. It is a
  shared file outside this audit's remit.
- The PTX/SASS answer in backend's Predict (`#pL`) mixes PTX and SASS lines and is left plain.
- Widget code blocks (`#gO`, `#gCode`, `#zX`, `#fP`, `#lC`, `#vK`) have no Copy button; only
  build-time code boxes do.
