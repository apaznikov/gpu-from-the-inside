# GPU from the inside

An interactive course on how GPUs execute programs, for students who know C and want to understand why one
kernel is fast and another is slow: warps and divergence, coalescing, shared-memory banks, reduction, matrix
multiply, tensor cores and precision, fusion, profiling and the roofline, streams and overlap, attention tile by
tile, a compiler backend down to PTX and SASS, data races, the parallel patterns (scan, histogram, stencil, SpMV) with
their libraries, and work across several GPUs. Fifteen chapters, one exercise per chapter graded in the browser, six
programming assignments with test harnesses, a glossary and an instructors' page.

**Read it at <https://apaznikov.github.io/gpu-from-the-inside/>**, or in Russian at
<https://apaznikov.github.io/gpu-from-the-inside/ru/> (English is the original).

Each chapter has three kinds of numbers, and the pages mark which is which:

- **recorded**: copied from a run of the CUDA programs in `programs/` on an NVIDIA GeForce RTX 2080 Ti, stored in
  `runs/` with checksums; never typed by hand;
- **model**: computed on the page by a formula or a simulator, to explain;
- **live**: measured in the reader's browser through WebGPU, on whatever GPU it finds.

## Layout

| Path | Contents |
|---|---|
| `programs/` | The CUDA programs behind the recorded numbers, one folder per chapter, a shared timing header, `Makefile`, `run.sh` and `run-extra.sh`; `programs/assignments/` holds the programming assignments, a starter and a test harness each. |
| `runs/2026-12-20/` | The second recorded run: the programs added after the first (chapters 14 and 15, new sections of chapters 5, 6, 10 and 13, the assignment harnesses), with its pre-registration `PREREG.md`, committed before the run, and a README that compares each prediction with the result. It adds files beside the first run and replaces none. |
| `runs/2026-12-20b/`, `runs/2026-12-20c/` | Two runs of the assignment harnesses on the same day, each with its pre-registration and README: starters, references and cheats (20b), then the same after a harness fix, with a correct solution on a non-blocking stream as a control (20c). The instructors' page shows 20c. |
| `runs/2026-12-12/` | The first recorded run, the source of chapters 1 to 13: each program's output (`.tsv`), its standard error and exit status (`.err`), compiler output (PTX, SASS), the race detector's report, the GPU's `nvidia-smi -q`, `SHA256SUMS`, and a README on how it was made and what the checksums cover. |
| `site-src/` | The generator (`build.py`, `highlight.py`) and its checks (`gates.py`), page sources (`pages/en/`, `pages/ru/`), widgets (`js/`), the style (`css/site.css`), interface strings (`i18n/`), the chapter list, `AUTHORING.md` on how a chapter is written, and `tools/` (a headless reader test, a prose linter, a guard on the facts a page states). |
| `docs/` | The generated site, served by GitHub Pages: English in `docs/`, Russian in `docs/ru/`. |
| `audit/` | Reviews of the site before publication. |

## Use

Regenerate the site (Python 3, no dependencies):

```sh
python3 site-src/build.py
```

The build writes the site into a temporary folder, checks it there, and replaces `docs/` only if every check passes.
It refuses when a page is missing in one language, when a code or run file a page quotes does not exist or a quoted
line range lies outside the file, when any
output file contains a local path, when a link or `#anchor` points nowhere, when a page loads a script that does not
exist, when an id repeats on a page, when two Predict blocks share an id or give different answers in the two
languages, or when any run folder fails its `SHA256SUMS` or a program's `.err` does not end in `exit 0`. The
recorded tables reach the widgets through `docs/data.js`, each with the date of the run it comes from.

A reader's test of the built site (Playwright with Chromium; `--live` also runs the WebGPU benches on a software
adapter, which proves the code path, never the numbers):

```sh
python3 site-src/tools/smoke.py docs
```

Serve it locally (fonts load only over http):

```sh
python3 -m http.server -d docs 8765
```

Rerun the programs (an NVIDIA GPU, CUDA 12; set `ARCH` for your GPU, e.g. `ARCH=sm_86`):

```sh
cd programs && make ARCH=sm_75 && RUN_DATE=$(date +%F) ./run.sh
```

A new run lands in `runs/<date>/` with the GPU's `nvidia-smi -q` and a `SHA256SUMS` over every file, `.err` included;
`run.sh` stops if a program was not built, and exits 1 if a benchmark failed. The programs added later are built with
`make extra` and run with `run-extra.sh` (see its comment). For every record file the site takes the newest run
directory that holds a file of that name, so a run on another GPU replaces the recorded numbers file by file, while the prose, the SASS commentary and
the datasheet values still describe the RTX 2080 Ti.
