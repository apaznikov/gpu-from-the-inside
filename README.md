# GPU from the inside

An interactive course on how GPUs execute programs, for students who know C and want to understand why one
kernel is fast and another is slow: warps and divergence, coalescing, shared-memory banks, reduction, matrix
multiply, tensor cores and precision, fusion, profiling and the roofline, streams and overlap, attention tile by
tile, a compiler backend down to PTX and SASS, and data races. Thirteen chapters, one exercise per chapter graded in
the browser, a glossary and an instructors' page.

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
| `programs/` | The CUDA programs behind the recorded numbers, one folder per chapter, a shared timing header, `Makefile` and `run.sh`. |
| `runs/2026-12-12/` | The recorded run the site shows: each program's output (`.tsv`), its standard error and exit status (`.err`), compiler output (PTX, SASS), the race detector's report, the GPU's `nvidia-smi -q`, `SHA256SUMS`, and a README on how it was made and what the checksums cover. |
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
languages, or when the published run fails its `SHA256SUMS` or a program's `.err` does not end in `exit 0`. The
recorded tables reach the widgets through `docs/data.js`.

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
`run.sh` stops if a program was not built, and exits 1 if a benchmark failed. The site shows the newest run
directory, so a run on another GPU replaces the recorded numbers everywhere, while the prose, the SASS commentary and
the datasheet values still describe the RTX 2080 Ti.
